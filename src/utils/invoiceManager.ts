import type {
  ArtisanProfile,
  Invoice,
  InvoiceDueTerm,
  InvoicePaymentMethod,
  InvoiceSequenceState,
  InvoiceType,
  Quote,
  QuoteItem,
  VatRate,
} from '../types/index.ts';
import { calculateTotals } from './calculator.ts';

export const INVOICE_LEGAL_LATE_PAYMENT_CLAUSE =
  "En cas de retard de paiement : pénalités égales à 3 fois le taux d'intérêt légal. Pour les professionnels : indemnité forfaitaire pour frais de recouvrement de 40 € (art. L.441-10 C. com.). Pas d'escompte pour paiement anticipé.";

export function toCents(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function roundCents(amount: number): number {
  return fromCents(toCents(amount));
}

export function todayISO(referenceDate: Date = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateFR(dateStr?: string | null): string {
  if (!dateStr) return '';
  if (dateStr === 'À réception') return 'À réception';
  // Déjà au format JJ/MM/AAAA
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) return dateStr;
  // Format ISO YYYY-MM-DD
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('fr-FR');
  }
  return dateStr;
}

export function computeDueDate(issueDateISO: string, dueTerm: InvoiceDueTerm): string {
  if (dueTerm === 'receipt') return 'À réception';
  const match = issueDateISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const baseDate = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  const daysToAdd = dueTerm === '15d' ? 15 : 30;
  baseDate.setDate(baseDate.getDate() + daysToAdd);
  return todayISO(baseDate);
}

/**
 * Extrait le numéro séquentiel d'une facture au format FAC-AAAA-NNN pour une année donnée.
 */
function parseInvoiceSequenceForYear(invoiceNumber: string, year: number): number {
  const match = invoiceNumber.match(/^FAC-(\d{4})-(\d+)$/);
  if (!match) return 0;
  if (Number(match[1]) !== year) return 0;
  return parseInt(match[2], 10) || 0;
}

/**
 * Génère le prochain numéro de facture strictement chronologique au format FAC-AAAA-001.
 * Garantit qu'aucun numéro déjà émis ou enregistré dans le compteur persistant ne peut être dupliqué ni réutilisé.
 */
export function getNextInvoiceNumber(
  existingInvoices: Invoice[],
  counterState?: InvoiceSequenceState | null,
  referenceDate: Date = new Date()
): { invoiceNumber: string; nextCounter: InvoiceSequenceState } {
  const year = referenceDate.getFullYear();

  const maxFromExisting = existingInvoices.reduce((max, inv) => {
    const seq = parseInvoiceSequenceForYear(inv.invoiceNumber, year);
    return seq > max ? seq : max;
  }, 0);

  const persistedLast =
    counterState && counterState.year === year ? counterState.lastNumber : 0;

  const nextSeq = Math.max(maxFromExisting, persistedLast) + 1;
  const invoiceNumber = `FAC-${year}-${String(nextSeq).padStart(3, '0')}`;

  return {
    invoiceNumber,
    nextCounter: {
      year,
      lastNumber: nextSeq,
    },
  };
}

export interface QuoteInvoicingOptions {
  depositInvoice?: Invoice;
  finalOrBalanceInvoice?: Invoice;
  relatedInvoices: Invoice[];
  canCreateDeposit: boolean;
  canCreateFinal: boolean;
  canCreateBalance: boolean;
  isFullyInvoiced: boolean;
  hasAnyInvoice: boolean;
}

/**
 * Détermine les actions de facturation autorisées pour un devis sans jamais permettre de doublon.
 */
export function getQuoteInvoicingOptions(
  quote: Quote,
  invoices: Invoice[]
): QuoteInvoicingOptions {
  const relatedInvoices = invoices.filter((inv) => inv.quoteId === quote.id);
  const depositInvoice = relatedInvoices.find((inv) => inv.type === 'deposit');
  const finalOrBalanceInvoice = relatedInvoices.find(
    (inv) => inv.type === 'balance' || inv.type === 'final'
  );

  const hasDepositRule = (quote.depositPercent || 0) > 0 && (quote.depositPercent || 0) < 100;

  return {
    depositInvoice,
    finalOrBalanceInvoice,
    relatedInvoices,
    canCreateDeposit: !depositInvoice && !finalOrBalanceInvoice && hasDepositRule,
    canCreateFinal: !depositInvoice && !finalOrBalanceInvoice,
    canCreateBalance: Boolean(depositInvoice) && !finalOrBalanceInvoice,
    isFullyInvoiced: Boolean(finalOrBalanceInvoice),
    hasAnyInvoice: relatedInvoices.length > 0,
  };
}

/**
 * Normalise les lignes du devis selon le régime TVA de l'artisan (franchise art. 293 B -> TVA 0 %)
 * et recalcule les totaux de référence exacts au centime.
 */
function computeReferenceQuoteTotals(quote: Quote, isAutoEntrepreneur: boolean) {
  const normalizedItems: QuoteItem[] = quote.items.map((item) => {
    const lineHT = roundCents((item.quantity || 0) * (item.unitPriceHT || 0));
    return {
      ...item,
      vatRate: isAutoEntrepreneur ? 0 : item.vatRate,
      totalHT: lineHT,
    };
  });

  const totals = calculateTotals(
    normalizedItems,
    quote.depositPercent,
    quote.discountType,
    quote.discountValue
  );

  // Recalcul exact en centimes à partir de la ventilation TVA pour garantir
  // que sum(baseHT) === totalHT, sum(vatAmount) === totalTVA et totalHT + totalTVA === totalTTC.
  let totalHTCents = 0;
  let totalTVACents = 0;
  const cleanBreakdown: { [key in VatRate]?: { baseHT: number; vatAmount: number } } = {};

  (Object.entries(totals.vatBreakdown) as [string, { baseHT: number; vatAmount: number }][]).forEach(
    ([rateKey, entry]) => {
      if (!entry || entry.baseHT <= 0) return;
      const rate = parseFloat(rateKey) as VatRate;
      const baseCents = toCents(entry.baseHT);
      const vatCents = isAutoEntrepreneur || rate === 0 ? 0 : toCents(entry.vatAmount);
      cleanBreakdown[rate] = {
        baseHT: fromCents(baseCents),
        vatAmount: fromCents(vatCents),
      };
      totalHTCents += baseCents;
      totalTVACents += vatCents;
    }
  );

  // Si aucune ligne (> 0), on retombe sur les totaux calculés
  if (totalHTCents === 0 && totals.totalHT > 0) {
    totalHTCents = toCents(totals.totalHT);
    totalTVACents = isAutoEntrepreneur ? 0 : toCents(totals.totalTVA);
  }

  const totalTTCCents = totalHTCents + totalTVACents;

  return {
    items: normalizedItems,
    totalBrutHT: totals.totalBrutHT,
    discountAmountHT: totals.discountAmountHT,
    totalHT: fromCents(totalHTCents),
    totalTVA: fromCents(totalTVACents),
    totalTTC: fromCents(totalTTCCents),
    vatBreakdown: cleanBreakdown,
  };
}

export interface CreateInvoiceResult {
  invoice: Invoice;
  nextCounter: InvoiceSequenceState;
}

/**
 * Crée une nouvelle facture ('deposit' | 'balance' | 'final') en statut 'draft' depuis un devis.
 * Lève une erreur explicite si une facture en double est tentée ou si l'acompte préalable manque pour un solde.
 */
export function createInvoiceFromQuote(params: {
  quote: Quote;
  type: InvoiceType;
  artisan: ArtisanProfile;
  existingInvoices: Invoice[];
  counterState?: InvoiceSequenceState | null;
  referenceDate?: Date;
  dueTerm?: InvoiceDueTerm;
  reservedInvoiceNumber?: string;
  reservedCounterState?: InvoiceSequenceState;
}): CreateInvoiceResult {
  const {
    quote,
    type,
    artisan,
    existingInvoices,
    counterState,
    referenceDate = new Date(),
    dueTerm = 'receipt',
    reservedInvoiceNumber,
    reservedCounterState,
  } = params;

  const options = getQuoteInvoicingOptions(quote, existingInvoices);

  if (type === 'deposit' && !options.canCreateDeposit) {
    throw new Error("Une facture d'acompte ou finale existe déjà pour ce devis (ou aucun acompte n'est prévu).");
  }
  if (type === 'final' && !options.canCreateFinal) {
    throw new Error('Une facture existe déjà pour ce devis : impossible de créer une facture directe en doublon.');
  }
  if (type === 'balance' && !options.canCreateBalance) {
    throw new Error("Impossible de créer une facture de solde (aucun acompte préalable ou solde déjà facturé).");
  }

  const isAutoEntrepreneur = Boolean(artisan.isAutoEntrepreneur);
  const localNumbering = getNextInvoiceNumber(
    existingInvoices,
    counterState,
    referenceDate
  );
  const invoiceNumber = reservedInvoiceNumber || localNumbering.invoiceNumber;
  const nextCounter = reservedCounterState || localNumbering.nextCounter;

  const issueDate = todayISO(referenceDate);
  const serviceDate = issueDate;
  const dueDate = computeDueDate(issueDate, dueTerm);
  const ref = computeReferenceQuoteTotals(quote, isAutoEntrepreneur);

  const invoiceId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // --- CAS 1 : FACTURE D'ACOMPTE (prorata strict par taux de TVA) ---
  if (type === 'deposit') {
    const depositPercent = quote.depositPercent > 0 ? quote.depositPercent : 30;
    const rateEntries = (
      Object.entries(ref.vatBreakdown) as [string, { baseHT: number; vatAmount: number }][]
    )
      .filter(([, v]) => v && v.baseHT > 0)
      .sort(([a], [b]) => parseFloat(a) - parseFloat(b));

    const isMultiVat = !isAutoEntrepreneur && rateEntries.length > 1;
    const depositItems: QuoteItem[] = [];
    const depositBreakdown: { [key in VatRate]?: { baseHT: number; vatAmount: number } } = {};

    let depositTotalHTCents = 0;
    let depositTotalTVACents = 0;

    if (rateEntries.length === 0) {
      // Devis vide ou à 0 €
      const rate: VatRate = isAutoEntrepreneur ? 0 : 10;
      depositItems.push({
        id: `${invoiceId}-dep-0`,
        designation: `Acompte de ${depositPercent}% sur devis n° ${quote.number}`,
        category: 'forfait',
        quantity: 1,
        unit: 'forfait',
        unitPriceHT: 0,
        vatRate: rate,
        totalHT: 0,
      });
      depositBreakdown[rate] = { baseHT: 0, vatAmount: 0 };
    } else {
      rateEntries.forEach(([rateKey, vals], idx) => {
        const rate = (isAutoEntrepreneur ? 0 : parseFloat(rateKey)) as VatRate;
        const depBaseCents = toCents(vals.baseHT * (depositPercent / 100));
        const depVatCents = isAutoEntrepreneur || rate === 0
          ? 0
          : toCents(fromCents(depBaseCents) * (rate / 100));

        const depBaseHT = fromCents(depBaseCents);
        const depVat = fromCents(depVatCents);

        depositTotalHTCents += depBaseCents;
        depositTotalTVACents += depVatCents;

        const existingRate = depositBreakdown[rate];
        if (existingRate) {
          depositBreakdown[rate] = {
            baseHT: fromCents(toCents(existingRate.baseHT) + depBaseCents),
            vatAmount: fromCents(toCents(existingRate.vatAmount) + depVatCents),
          };
        } else {
          depositBreakdown[rate] = { baseHT: depBaseHT, vatAmount: depVat };
        }

        const designation = isMultiVat
          ? `Acompte de ${depositPercent}% sur devis n° ${quote.number} (part TVA ${rate}%)`
          : `Acompte de ${depositPercent}% sur devis n° ${quote.number}`;

        depositItems.push({
          id: `${invoiceId}-dep-${idx}`,
          designation,
          category: 'forfait',
          quantity: 1,
          unit: 'forfait',
          unitPriceHT: depBaseHT,
          vatRate: rate,
          totalHT: depBaseHT,
        });
      });
    }

    const depositTTCCents = depositTotalHTCents + depositTotalTVACents;

    const invoice: Invoice = {
      id: invoiceId,
      invoiceNumber,
      quoteId: quote.id,
      quoteNumber: quote.number,
      type: 'deposit',
      status: 'draft',
      issueDate,
      serviceDate,
      dueTerm,
      dueDate,
      client: { ...quote.client },
      items: depositItems,
      discountType: 'percent',
      discountValue: 0,
      discountAmountHT: 0,
      isAutoEntrepreneur,
      depositPercent,
      totalBrutHT: fromCents(depositTotalHTCents),
      totalHT: fromCents(depositTotalHTCents),
      totalTVA: fromCents(depositTotalTVACents),
      totalTTC: fromCents(depositTTCCents),
      netToPayTTC: fromCents(depositTTCCents),
      vatBreakdown: depositBreakdown,
    };

    return { invoice, nextCounter };
  }

  // --- CAS 2 : FACTURE DE SOLDE (reprend le devis intégral + déduit l'acompte facturé) ---
  if (type === 'balance') {
    const depositInv = options.depositInvoice!;
    const totalTTCCents = toCents(ref.totalTTC);
    const deductedCents = toCents(depositInv.totalTTC);
    const netToPayCents = Math.max(0, totalTTCCents - deductedCents);

    const invoice: Invoice = {
      id: invoiceId,
      invoiceNumber,
      quoteId: quote.id,
      quoteNumber: quote.number,
      type: 'balance',
      status: 'draft',
      issueDate,
      serviceDate,
      dueTerm,
      dueDate,
      client: { ...quote.client },
      items: ref.items.map((item) => ({ ...item })),
      discountType: quote.discountType,
      discountValue: quote.discountValue,
      discountAmountHT: ref.discountAmountHT,
      isAutoEntrepreneur,
      depositPercent: depositInv.depositPercent ?? quote.depositPercent,
      deductedDepositInvoiceId: depositInv.id,
      deductedDepositInvoiceNumber: depositInv.invoiceNumber,
      deductedDepositInvoiceDate: depositInv.issueDate,
      deductedDepositTTC: fromCents(deductedCents),
      totalBrutHT: ref.totalBrutHT,
      totalHT: ref.totalHT,
      totalTVA: ref.totalTVA,
      totalTTC: fromCents(totalTTCCents),
      netToPayTTC: fromCents(netToPayCents),
      vatBreakdown: ref.vatBreakdown,
    };

    return { invoice, nextCounter };
  }

  // --- CAS 3 : FACTURE DIRECTE 100 % ('final') ---
  const invoice: Invoice = {
    id: invoiceId,
    invoiceNumber,
    quoteId: quote.id,
    quoteNumber: quote.number,
    type: 'final',
    status: 'draft',
    issueDate,
    serviceDate,
    dueTerm,
    dueDate,
    client: { ...quote.client },
    items: ref.items.map((item) => ({ ...item })),
    discountType: quote.discountType,
    discountValue: quote.discountValue,
    discountAmountHT: ref.discountAmountHT,
    isAutoEntrepreneur,
    totalBrutHT: ref.totalBrutHT,
    totalHT: ref.totalHT,
    totalTVA: ref.totalTVA,
    totalTTC: ref.totalTTC,
    netToPayTTC: ref.totalTTC,
    vatBreakdown: ref.vatBreakdown,
  };

  return { invoice, nextCounter };
}

/**
 * Met à jour uniquement les champs autorisés d'une facture en brouillon ('draft') :
 * dates, échéance, notes et libellés de lignes (sans altérer les montants ni le numéro).
 */
export function updateDraftInvoice(
  invoice: Invoice,
  patch: {
    issueDate?: string;
    serviceDate?: string;
    dueTerm?: InvoiceDueTerm;
    notes?: string;
    itemDesignations?: Record<string, string>;
  }
): Invoice {
  if (invoice.status !== 'draft') {
    throw new Error('Facture verrouillée : une facture émise ou payée ne peut plus être modifiée.');
  }

  const nextIssueDate = patch.issueDate ?? invoice.issueDate;
  const nextDueTerm = patch.dueTerm ?? invoice.dueTerm;
  const nextDueDate = computeDueDate(nextIssueDate, nextDueTerm);

  const nextItems = patch.itemDesignations
    ? invoice.items.map((item) =>
        patch.itemDesignations && item.id in patch.itemDesignations
          ? { ...item, designation: patch.itemDesignations[item.id] }
          : item
      )
    : invoice.items;

  return {
    ...invoice,
    issueDate: nextIssueDate,
    serviceDate: patch.serviceDate ?? invoice.serviceDate,
    dueTerm: nextDueTerm,
    dueDate: nextDueDate,
    notes: patch.notes !== undefined ? patch.notes : invoice.notes,
    items: nextItems,
  };
}

/**
 * Verrouille la facture (passage de 'draft' à 'issued'). Irréversible.
 */
export function issueInvoice(invoice: Invoice, referenceDate: Date = new Date()): Invoice {
  if (invoice.status !== 'draft') return invoice;
  return {
    ...invoice,
    status: 'issued',
    issuedAt: referenceDate.toISOString(),
  };
}

/**
 * Marque une facture émise (ou brouillon si encaissement immédiat) comme payée.
 */
export function markInvoiceAsPaid(
  invoice: Invoice,
  paymentMethod: InvoicePaymentMethod,
  paidAt: string = todayISO()
): Invoice {
  if (invoice.status === 'draft') {
    throw new Error("Validez et émettez d'abord la facture avant de la marquer comme payée.");
  }
  return {
    ...invoice,
    status: 'paid',
    paymentMethod,
    paidAt,
  };
}

export function getInvoiceTitle(type: InvoiceType): string {
  if (type === 'deposit') return "FACTURE D'ACOMPTE";
  if (type === 'balance') return 'FACTURE DE SOLDE';
  return 'FACTURE';
}

export function getInvoiceShortLabel(type: InvoiceType): string {
  if (type === 'deposit') return 'Acompte';
  if (type === 'balance') return 'Solde';
  return 'Facture';
}

export interface InvoiceKPIs {
  collectedThisMonthTTC: number;
  collectedThisMonthCount: number;
  pendingPaymentTTC: number;
  pendingPaymentCount: number;
  draftCount: number;
  totalInvoicesCount: number;
}

/**
 * Calcule les indicateurs de facturation affichés en haut de la vue Factures dans Chantiers.
 */
export function computeInvoiceKPIs(
  invoices: Invoice[],
  referenceDate: Date = new Date()
): InvoiceKPIs {
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;

  let collectedCents = 0;
  let collectedCount = 0;
  let pendingCents = 0;
  let pendingCount = 0;
  let draftCount = 0;

  invoices.forEach((inv) => {
    if (inv.status === 'draft') {
      draftCount += 1;
      return;
    }

    if (inv.status === 'issued') {
      pendingCents += toCents(inv.netToPayTTC);
      pendingCount += 1;
      return;
    }

    if (inv.status === 'paid') {
      const refDateStr = inv.paidAt || inv.issueDate;
      const match = refDateStr?.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (match) {
        const y = Number(match[1]);
        const m = Number(match[2]);
        if (y === currentYear && m === currentMonth) {
          collectedCents += toCents(inv.netToPayTTC);
          collectedCount += 1;
        }
      }
    }
  });

  return {
    collectedThisMonthTTC: fromCents(collectedCents),
    collectedThisMonthCount: collectedCount,
    pendingPaymentTTC: fromCents(pendingCents),
    pendingPaymentCount: pendingCount,
    draftCount,
    totalInvoicesCount: invoices.length,
  };
}
