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
  signatureDataUrl?: string;
  signedAt?: string;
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
