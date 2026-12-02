import assert from 'node:assert/strict';
import type { ArtisanProfile, Invoice, InvoiceSequenceState, Quote, QuoteItem } from '../src/types/index.ts';
import { calculateTotals, groupItemsByRoom, hasAnyRoomAssigned } from '../src/utils/calculator.ts';
import {
  computeInvoiceKPIs,
  createInvoiceFromQuote,
  getNextInvoiceNumber,
  getQuoteInvoicingOptions,
  issueInvoice,
  markInvoiceAsPaid,
  toCents,
  updateDraftInvoice,
} from '../src/utils/invoiceManager.ts';

const baseArtisan: ArtisanProfile = {
  companyName: 'SARL BÂTI-EXPRESS',
  artisanName: 'Marc Durand',
  trade: 'Plombier Chauffagiste',
  legalFormAndCapital: 'SARL au capital de 5 000 €',
  isAutoEntrepreneur: false,
  siret: '892 451 209 00014',
  rcsOrRma: 'RM Paris',
  tvaIntra: 'FR42892451209',
  address: '15 Rue des Artisans',
  postalCode: '75011',
  city: 'Paris',
  phone: '06 12 34 56 78',
  email: 'contact@bati-express.fr',
  decennaleCompany: 'AXA France IARD',
  decennaleAddress: '313 Terrasses de l’Arche, 92727 Nanterre',
  decennalePoliceNumber: 'DEC-8849201-BTP',
  decennaleCoverageArea: 'France métropolitaine',
  ribIban: 'FR76 3000 6000 0112 3456 7890 189',
  ribBic: 'AGRIFRPP',
  defaultHourlyRate: 60,
};

function makeQuote(
  id: string,
  number: string,
  items: QuoteItem[],
  depositPercent = 30,
  discountType: 'percent' | 'fixed' = 'percent',
  discountValue = 0
): Quote {
  const totals = calculateTotals(items, depositPercent, discountType, discountValue);
  return {
    id,
    number,
    createdAt: '02/12/2026',
    validUntil: '01/01/2027',
    status: 'signe',
    docType: 'devis',
    client: {
      name: 'M. Philippe Martin',
      phone: '06 98 76 54 32',
      email: 'p.martin@gmail.com',
      address: '24 Avenue de la République',
      postalCode: '75011',
      city: 'Paris',
    },
    items,
    discountType,
    discountValue,
    depositPercent,
    ...totals,
  };
}

const refDate = new Date(2026, 11, 2); // 2 décembre 2026

// ============================================================================
// TEST 1 : Numérotation chronologique stricte & non-réutilisation
// ============================================================================
let invoices: Invoice[] = [];
let counter: InvoiceSequenceState = { year: 2026, lastNumber: 0 };

const n1 = getNextInvoiceNumber(invoices, counter, refDate);
assert.equal(n1.invoiceNumber, 'FAC-2026-001');
assert.equal(n1.nextCounter.lastNumber, 1);

// Même si aucune facture n'est dans la liste (ex: compteur déjà à 3), on passe à 004 sans jamais réutiliser
const n4 = getNextInvoiceNumber([], { year: 2026, lastNumber: 3 }, refDate);
assert.equal(n4.invoiceNumber, 'FAC-2026-004');

// ============================================================================
// TEST 2 : Prorata multi-TVA (5.5%, 10%, 20%) + remise 7% + Acompte 30% + Solde
// ============================================================================
const multiVatItems: QuoteItem[] = [
  {
    id: 'i1',
    designation: 'Isolation ballon thermodynamique',
    category: 'fourniture',
    room: 'Buanderie',
    quantity: 1,
    unit: 'forfait',
    unitPriceHT: 333.33,
    vatRate: 5.5,
    totalHT: 333.33,
  },
  {
    id: 'i2',
    designation: 'Remplacement chauffe-eau 200L',
    category: 'main_d_oeuvre',
    room: 'Salle de bain',
    quantity: 1,
    unit: 'u',
    unitPriceHT: 685.5,
    vatRate: 10,
    totalHT: 685.5,
  },
  {
    id: 'i3',
    designation: 'Fourniture mitigeur design neuf',
    category: 'fourniture',
    room: 'Salle de bain',
    quantity: 2,
    unit: 'u',
    unitPriceHT: 117.77,
    vatRate: 20,
    totalHT: 235.54,
  },
  {
    id: 'i4',
    designation: 'Forfait déplacement et évacuation gravats',
    category: 'deplacement',
    quantity: 1,
    unit: 'forfait',
    unitPriceHT: 85,
    vatRate: 10,
    totalHT: 85,
  },
];

const quoteMulti = makeQuote('q-multi', 'DEV-2026-010', multiVatItems, 30, 'percent', 7);

// Cas 1 avant toute facture : Acompte ET Totalité disponibles, pas Solde
const optBefore = getQuoteInvoicingOptions(quoteMulti, invoices);
assert.equal(optBefore.canCreateDeposit, true);
assert.equal(optBefore.canCreateFinal, true);
assert.equal(optBefore.canCreateBalance, false);

// Création Facture d'acompte (30 %)
const depRes = createInvoiceFromQuote({
  quote: quoteMulti,
  type: 'deposit',
  artisan: baseArtisan,
  existingInvoices: invoices,
  counterState: counter,
  referenceDate: refDate,
});
invoices = [depRes.invoice, ...invoices];
counter = depRes.nextCounter;

assert.equal(depRes.invoice.invoiceNumber, 'FAC-2026-001');
assert.equal(depRes.invoice.type, 'deposit');
assert.equal(depRes.invoice.status, 'draft');
// Multi-TVA => 3 lignes ventilées (5.5%, 10%, 20%)
assert.equal(depRes.invoice.items.length, 3);
assert.ok(depRes.invoice.items[0].designation.includes('Acompte de 30% sur devis n° DEV-2026-010'));
assert.ok(depRes.invoice.vatBreakdown[5.5] && depRes.invoice.vatBreakdown[5.5]!.baseHT > 0);
assert.ok(depRes.invoice.vatBreakdown[10] && depRes.invoice.vatBreakdown[10]!.baseHT > 0);
assert.ok(depRes.invoice.vatBreakdown[20] && depRes.invoice.vatBreakdown[20]!.baseHT > 0);

// Cas 2 après acompte : seul le Solde est autorisé (anti-doublon)
const optAfterDep = getQuoteInvoicingOptions(quoteMulti, invoices);
assert.equal(optAfterDep.canCreateDeposit, false);
assert.equal(optAfterDep.canCreateFinal, false);
assert.equal(optAfterDep.canCreateBalance, true);
assert.throws(() =>
  createInvoiceFromQuote({
    quote: quoteMulti,
    type: 'deposit',
    artisan: baseArtisan,
    existingInvoices: invoices,
    counterState: counter,
    referenceDate: refDate,
  })
);

// Création Facture de solde
const balRes = createInvoiceFromQuote({
  quote: quoteMulti,
  type: 'balance',
  artisan: baseArtisan,
  existingInvoices: invoices,
  counterState: counter,
  referenceDate: refDate,
});
invoices = [balRes.invoice, ...invoices];
counter = balRes.nextCounter;

assert.equal(balRes.invoice.invoiceNumber, 'FAC-2026-002');
assert.equal(balRes.invoice.type, 'balance');
assert.equal(balRes.invoice.deductedDepositInvoiceNumber, 'FAC-2026-001');
assert.equal(balRes.invoice.deductedDepositTTC, depRes.invoice.totalTTC);

// Vérification EXACTE au centime : Acompte TTC + Net à payer TTC === Total TTC du devis
assert.equal(
  toCents(depRes.invoice.totalTTC) + toCents(balRes.invoice.netToPayTTC),
  toCents(balRes.invoice.totalTTC),
  `Acompte (${depRes.invoice.totalTTC}) + Solde (${balRes.invoice.netToPayTTC}) doit égaler Total (${balRes.invoice.totalTTC})`
);

// Non-régression Zones/Pièces (calculator.ts) sur la facture de solde
assert.equal(hasAnyRoomAssigned(balRes.invoice.items), true);
const groups = groupItemsByRoom(balRes.invoice.items);
assert.equal(groups.length, 3); // Buanderie, Salle de bain, Prestations générales / Divers
assert.equal(groups[0].roomName, 'Buanderie');
assert.equal(groups[1].roomName, 'Salle de bain');
assert.equal(groups[2].isUncategorized, true);

// Impossible de recréer une deuxième facture de solde ou finale
assert.throws(() =>
  createInvoiceFromQuote({
    quote: quoteMulti,
    type: 'balance',
    artisan: baseArtisan,
    existingInvoices: invoices,
    counterState: counter,
    referenceDate: refDate,
  })
);

// ============================================================================
// TEST 3 : Franchise en base de TVA 0 % (Auto-entrepreneur — art. 293 B du CGI)
// ============================================================================
const autoArtisan: ArtisanProfile = { ...baseArtisan, isAutoEntrepreneur: true };
const quoteAE = makeQuote('q-ae', 'DEV-2026-011', multiVatItems, 35, 'fixed', 50);

const aeDep = createInvoiceFromQuote({
  quote: quoteAE,
  type: 'deposit',
  artisan: autoArtisan,
  existingInvoices: invoices,
  counterState: counter,
  referenceDate: refDate,
});
invoices = [aeDep.invoice, ...invoices];
counter = aeDep.nextCounter;

assert.equal(aeDep.invoice.invoiceNumber, 'FAC-2026-003');
assert.equal(aeDep.invoice.isAutoEntrepreneur, true);
assert.equal(aeDep.invoice.totalTVA, 0);
assert.equal(aeDep.invoice.totalTTC, aeDep.invoice.totalHT);
assert.equal(aeDep.invoice.items.length, 1); // 1 seule ligne claire en franchise 0%
assert.equal(aeDep.invoice.items[0].vatRate, 0);

const aeBal = createInvoiceFromQuote({
  quote: quoteAE,
  type: 'balance',
  artisan: autoArtisan,
  existingInvoices: invoices,
  counterState: counter,
  referenceDate: refDate,
});
invoices = [aeBal.invoice, ...invoices];
counter = aeBal.nextCounter;

assert.equal(aeBal.invoice.invoiceNumber, 'FAC-2026-004');
assert.equal(aeBal.invoice.totalTVA, 0);
assert.equal(aeBal.invoice.totalTTC, aeBal.invoice.totalHT);
assert.equal(
  toCents(aeDep.invoice.totalTTC) + toCents(aeBal.invoice.netToPayTTC),
  toCents(aeBal.invoice.totalTTC)
);

// ============================================================================
// TEST 4 : Règle d'inaltérabilité (draft -> issued -> paid) & KPIs
// ============================================================================
let invDraft = depRes.invoice;
// Modification autorisée en brouillon
invDraft = updateDraftInvoice(invDraft, {
  serviceDate: '2026-12-05',
  dueTerm: '15d',
});
assert.equal(invDraft.serviceDate, '2026-12-05');
assert.equal(invDraft.dueDate, '2026-12-17');

// Paiement refusé tant que la facture est encore brouillon
assert.throws(() => markInvoiceAsPaid(invDraft, 'Virement', '2026-12-02'));

// Verrouillage (émission)
const invIssued = issueInvoice(invDraft, refDate);
assert.equal(invIssued.status, 'issued');
assert.ok(invIssued.issuedAt);

// Modification strictement refusée une fois émise
assert.throws(() => updateDraftInvoice(invIssued, { serviceDate: '2026-12-20' }));

// Passage en payée autorisé
const invPaid = markInvoiceAsPaid(invIssued, 'Virement', '2026-12-02');
assert.equal(invPaid.status, 'paid');
assert.equal(invPaid.paymentMethod, 'Virement');
assert.equal(invPaid.paidAt, '2026-12-02');

// Vérification KPIs Factures (1 payée ce mois, 1 émise en attente, 2 brouillons)
const balIssued = issueInvoice(balRes.invoice, refDate);
const kpis = computeInvoiceKPIs([invPaid, balIssued, aeDep.invoice, aeBal.invoice], refDate);
assert.equal(kpis.collectedThisMonthCount, 1);
assert.equal(kpis.collectedThisMonthTTC, invPaid.netToPayTTC);
assert.equal(kpis.pendingPaymentCount, 1);
assert.equal(kpis.pendingPaymentTTC, balIssued.netToPayTTC);
assert.equal(kpis.draftCount, 2);

console.log('✅ Tous les tests Facturation 1-Clic (numérotation, prorata multi-TVA, franchise 0%, Acompte+Solde=Total, inaltérabilité, KPIs) sont PASSÉS !');
