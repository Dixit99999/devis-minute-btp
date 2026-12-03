export type VatRate = 0 | 5.5 | 10 | 20;

export interface QuoteItem {
  id: string;
  designation: string;
  category: 'main_d_oeuvre' | 'fourniture' | 'forfait' | 'deplacement';
  quantity: number;
  unit: 'u' | 'm²' | 'ml' | 'h' | 'forfait' | 'j';
  unitPriceHT: number;
  costPriceHT?: number; // Prix de revient/achat pour calcul de marge discrète
  vatRate: VatRate;
  totalHT: number;
  room?: string; // Pièce / Zone du chantier (ex: Cuisine, Salle de bain, Salon, etc.)
}

export interface ClientInfo {
  name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  postalCode: string;
  isSiteAddressDifferent?: boolean;
  siteAddress?: string;
  sitePostalCode?: string;
  siteCity?: string;
  siteAccessNotes?: string;
}

export interface QuotePhoto {
  id: string;
  dataUrl: string;
  caption: string;
  type: 'avant' | 'apres' | 'constat';
  includeInPdf: boolean;
  createdAt: string;
}

export interface ArtisanProfile {
  companyName: string;
  artisanName: string;
  trade: string;
  legalFormAndCapital?: string; // Ex: SARL au capital de 5 000 € ou Entrepreneur Individuel (EI)
  isAutoEntrepreneur?: boolean; // Franchise en base de TVA (art. 293 B du CGI)
  siret: string;
  rcsOrRma: string;
  tvaIntra: string;
  address: string;
  postalCode: string;
  city: string;
  phone: string;
  email: string;
  decennaleCompany: string;
  decennaleAddress?: string;
  decennalePoliceNumber: string;
  decennaleCoverageArea: string;
  consumerMediator?: string; // Médiateur de la consommation (clients particuliers)
  wasteManagementNote?: string; // Mention gestion des déchets (Loi AGEC)
  ribIban: string;
  ribBic: string;
  externalPaymentLink?: string; // Lien externe SumUp / Stripe / Paylib de l'artisan
  defaultHourlyRate: number; // Taux horaire par défaut
  defaultTravelFee?: number; // Forfait déplacement par défaut
  isOnboarded?: boolean;
  logoUrl?: string;
  // Notifications & Webhooks
  notificationPhone?: string;
  notificationEmail?: string;
  webhookUrl?: string;
  sendSmsOnSign?: boolean;
  sendEmailOnSign?: boolean;
  // Connecteur Plateforme Agréée (PA) Pennylane & Factur-X 2026/2027
  pennylaneIngestionEmail?: string;
  pennylaneApiKey?: string;
  pennylaneConnected?: boolean;
}

export type QuoteStatus = 'brouillon' | 'envoye' | 'signe' | 'acompte_paye' | 'facture_acompte' | 'facture_solde' | 'avoir_emis';

export type DocumentType = 'devis' | 'facture_acompte' | 'facture_solde' | 'avoir';

export interface Quote {
  id: string;
  number: string;
  docType?: DocumentType;
  invoiceNumber?: string;
  creditNoteNumber?: string;
  creditNoteReason?: string;
  originalInvoiceNumber?: string;
  createdAt: string;
  validUntil: string;
  status: QuoteStatus;
  client: ClientInfo;
  items: QuoteItem[];
  photos?: QuotePhoto[];
  // Remise commerciale
  discountType: 'percent' | 'fixed';
  discountValue: number;
  discountAmountHT: number;
  // Acompte
  depositPercent: number; // Ex: 30%
  depositAmountTTC: number;
  // Signature & Paiement
  signToken?: string; // UUID unique non devinable pour le lien public ?sign=<token>
  signatureDataUrl?: string;
  signedAt?: string;
  signerUserAgent?: string;
  paymentLink?: string;
  depositPaidMethod?: 'virement' | 'cheque' | 'especes' | 'cb_tpe';
  depositPaidAt?: string;
  notes?: string;
  // Totaux calculés
  totalBrutHT: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  estimatedMarginHT?: number; // Marge brute estimée
  vatBreakdown: { [key in VatRate]?: { baseHT: number; vatAmount: number } };
}

export interface PresetCatalogItem {
  id: string;
  trade: 'plomberie' | 'electricite' | 'serrurerie' | 'peinture' | 'climatisation' | 'general' | 'menuiserie';
  label: string;
  category: 'main_d_oeuvre' | 'fourniture' | 'forfait' | 'deplacement';
  defaultPriceHT: number;
  defaultUnit: 'u' | 'm²' | 'ml' | 'h' | 'forfait' | 'j';
  defaultVatRate: VatRate;
  costEstimateHT?: number;
}

export type InvoiceType = 'deposit' | 'balance' | 'final';
export type InvoiceStatus = 'draft' | 'issued' | 'paid';
export type InvoicePaymentMethod = 'Virement' | 'Chèque' | 'Espèces' | 'CB';
export type InvoiceDueTerm = 'receipt' | '15d' | '30d';

export interface InvoiceSequenceState {
  year: number;
  lastNumber: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string; // Ex: FAC-2026-001 (chronologique strict)
  quoteId: string;
  quoteNumber: string;
  type: InvoiceType; // 'deposit' | 'balance' | 'final'
  status: InvoiceStatus; // 'draft' | 'issued' | 'paid'
  // Dates (YYYY-MM-DD pour issueDate/serviceDate/paidAt ; 'À réception' ou YYYY-MM-DD pour dueDate)
  issueDate: string;
  serviceDate: string;
  dueTerm: InvoiceDueTerm;
  dueDate: string;
  // Paiement
  paidAt?: string;
  paymentMethod?: InvoicePaymentMethod;
  // Données client & lignes figées depuis le devis
  client: ClientInfo;
  items: QuoteItem[];
  // Remise commerciale héritée du devis
  discountType: 'percent' | 'fixed';
  discountValue: number;
  discountAmountHT: number;
  // Régime de franchise en base de TVA au moment de l'émission
  isAutoEntrepreneur: boolean;
  // Spécifique facture d'acompte
  depositPercent?: number;
  // Spécifique facture de solde (déduction acompte facturé)
  deductedDepositInvoiceId?: string;
  deductedDepositInvoiceNumber?: string;
  deductedDepositInvoiceDate?: string;
  deductedDepositTTC?: number;
  // Totaux exacts arrondis au centime
  totalBrutHT: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number; // Montant TTC de la facture (ou Total TTC du devis pour 'balance')
  netToPayTTC: number; // Net à payer TTC (= totalTTC - deductedDepositTTC pour 'balance', sinon totalTTC)
  vatBreakdown: { [key in VatRate]?: { baseHT: number; vatAmount: number } };
  notes?: string;
  issuedAt?: string;
}
