import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type {
  ArtisanProfile,
  Invoice,
  InvoiceSequenceState,
  PresetCatalogItem,
  Quote,
  QuoteItem,
} from '../types';
import { calculateTotals } from '../utils/calculator';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Génère ou valide un token UUID v4 sécurisé pour la signature client à distance.
 */
export function ensureSignToken(existing?: string | null): string {
  if (existing && UUID_REGEX.test(existing.trim())) {
    return existing.trim();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC4122 v4 si environnement sans crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ============================================================================
// 1. DEVIS (table public.quotes)
// ============================================================================

export async function syncQuoteToCloud(quote: Quote, userId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;

  try {
    const signToken = ensureSignToken(quote.signToken);
    const siteAddress =
      quote.client.isSiteAddressDifferent ||
      quote.client.siteAddress ||
      quote.client.sitePostalCode ||
      quote.client.siteCity ||
      quote.client.siteAccessNotes
        ? {
            isSiteAddressDifferent: Boolean(quote.client.isSiteAddressDifferent),
            siteAddress: quote.client.siteAddress || '',
            sitePostalCode: quote.client.sitePostalCode || '',
            siteCity: quote.client.siteCity || '',
            siteAccessNotes: quote.client.siteAccessNotes || '',
          }
        : null;

    const payload = {
      id: quote.id,
      user_id: userId,
      number: quote.number,
      doc_type: quote.docType || 'devis',
      invoice_number: quote.invoiceNumber || null,
      credit_note_number: quote.creditNoteNumber || null,
      original_invoice_number: quote.originalInvoiceNumber || null,
      credit_note_reason: quote.creditNoteReason || null,
      created_at: quote.createdAt,
      valid_until: quote.validUntil,
      status: quote.status,
      client_name: quote.client.name || '',
      client_phone: quote.client.phone || '',
      client_email: quote.client.email || '',
      client_address: quote.client.address || '',
      client_postal_code: quote.client.postalCode || '',
      client_city: quote.client.city || '',
      site_address: siteAddress,
      items: quote.items || [],
      discount_type: quote.discountType || 'percent',
      discount_value: quote.discountValue || 0,
      deposit_percent: quote.depositPercent ?? 30,
      deposit_amount_ttc: quote.depositAmountTTC || 0,
      deposit_paid_method: quote.depositPaidMethod || null,
      deposit_paid_at: quote.depositPaidAt || null,
      total_ht: quote.totalHT || 0,
      total_tva: quote.totalTVA || 0,
      total_ttc: quote.totalTTC || 0,
      sign_token: signToken,
      signature_data: quote.signatureDataUrl || null,
      signature_data_url: quote.signatureDataUrl || null,
      signed_at: quote.signedAt || null,
      signer_user_agent: quote.signerUserAgent || null,
      notes: quote.notes || null,
      photos: quote.photos || [],
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('quotes')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      console.warn('[SyncService] Erreur synchro devis Cloud :', error.message);
      return false;
    }

    return true;
  } catch (err) {
    console.warn('[SyncService] Exception devis Cloud :', err);
    return false;
  }
}

export async function fetchQuotesFromCloud(userId: string): Promise<Quote[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;

  try {
    const { data, error } = await supabase
      .from('quotes')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (error || !data) {
      console.warn('[SyncService] Impossible de récupérer les devis Cloud :', error?.message);
      return null;
    }

    return data.map((row: Record<string, any>): Quote => {
      const items: QuoteItem[] = Array.isArray(row.items) ? row.items : [];
      const depositPercent =
        row.deposit_percent !== null && row.deposit_percent !== undefined
          ? Number(row.deposit_percent)
          : 30;
      const discountType: 'percent' | 'fixed' =
        row.discount_type === 'fixed' ? 'fixed' : 'percent';
      const discountValue = Number(row.discount_value) || 0;

      // Recalcul systématique via calculator.ts pour garantir vatBreakdown, discountAmountHT et HT/TVA/TTC exacts
      const recalculated = calculateTotals(
        items,
        depositPercent,
        discountType,
        discountValue
      );

      const siteAddr =
        row.site_address && typeof row.site_address === 'object'
          ? (row.site_address as Record<string, any>)
          : null;

      return {
        id: row.id,
        signToken: row.sign_token ? String(row.sign_token) : ensureSignToken(),
        number: row.number,
        docType: row.doc_type || 'devis',
        invoiceNumber: row.invoice_number || undefined,
        creditNoteNumber: row.credit_note_number || undefined,
        originalInvoiceNumber: row.original_invoice_number || undefined,
        creditNoteReason: row.credit_note_reason || undefined,
        createdAt: row.created_at,
        validUntil: row.valid_until,
        status: row.status,
        client: {
          name: row.client_name || '',
          phone: row.client_phone || '',
          email: row.client_email || '',
          address: row.client_address || '',
          postalCode: row.client_postal_code || '',
          city: row.client_city || '',
          isSiteAddressDifferent: Boolean(siteAddr?.isSiteAddressDifferent),
          siteAddress: siteAddr?.siteAddress || undefined,
          sitePostalCode: siteAddr?.sitePostalCode || undefined,
          siteCity: siteAddr?.siteCity || undefined,
          siteAccessNotes: siteAddr?.siteAccessNotes || undefined,
        },
        items,
        photos: Array.isArray(row.photos) ? row.photos : [],
        discountType,
        discountValue,
        depositPercent,
        depositPaidMethod: row.deposit_paid_method || undefined,
        depositPaidAt: row.deposit_paid_at || undefined,
        signatureDataUrl: row.signature_data || row.signature_data_url || undefined,
        signedAt: row.signed_at || undefined,
        signerUserAgent: row.signer_user_agent || undefined,
        notes: row.notes || undefined,
        ...recalculated,
      };
    });
  } catch (err) {
    console.warn('[SyncService] Exception fetch devis Cloud :', err);
    return null;
  }
}

// ============================================================================
// 2. PROFIL ARTISAN & CATALOGUE PERSONNALISÉ (table public.profiles)
// ============================================================================

export interface CloudProfileBundle {
  profile: Partial<ArtisanProfile>;
  customCatalog?: PresetCatalogItem[] | null;
  invoiceCounter?: InvoiceSequenceState;
}

export async function syncProfileToCloud(
  profile: ArtisanProfile,
  userId: string
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;

  try {
    const payload = {
      id: userId,
      company_name: profile.companyName || '',
      artisan_name: profile.artisanName || '',
      trade: profile.trade || '',
      legal_form_and_capital: profile.legalFormAndCapital || '',
      is_auto_entrepreneur: Boolean(profile.isAutoEntrepreneur),
      phone: profile.phone || '',
      email: profile.email || '',
      address: profile.address || '',
      postal_code: profile.postalCode || '',
      city: profile.city || '',
      siret: profile.siret || '',
      rcs_or_rma: profile.rcsOrRma || '',
      tva_number: profile.tvaIntra || '',
      decennale_company: profile.decennaleCompany || '',
      decennale_address: profile.decennaleAddress || '',
      decennale_police_number: profile.decennalePoliceNumber || '',
      decennale_coverage_area: profile.decennaleCoverageArea || 'France métropolitaine',
      consumer_mediator: profile.consumerMediator || '',
      waste_management_note: profile.wasteManagementNote ?? '',
      rib_iban: profile.ribIban || '',
      rib_bic: profile.ribBic || '',
      external_payment_link: profile.externalPaymentLink || '',
      default_hourly_rate: profile.defaultHourlyRate ?? 60,
      default_travel_fee: profile.defaultTravelFee ?? 50,
      logo_url: profile.logoUrl || '',
      notification_phone: profile.notificationPhone || '',
      send_sms_on_sign: profile.sendSmsOnSign ?? true,
      send_email_on_sign: profile.sendEmailOnSign ?? true,
      webhook_url: profile.webhookUrl || '',
      is_onboarded: profile.isOnboarded ?? true,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('profiles')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      console.warn('[SyncService] Erreur mise à jour profil Cloud :', error.message);
      return false;
    }

    return true;
  } catch (err) {
    console.warn('[SyncService] Exception profil Cloud :', err);
    return false;
  }
}

export async function fetchProfileFromCloud(
  userId: string
): Promise<CloudProfileBundle | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data) return null;

    const profile: Partial<ArtisanProfile> = {
      companyName: data.company_name ?? undefined,
      artisanName: data.artisan_name ?? undefined,
      trade: data.trade ?? undefined,
      legalFormAndCapital: data.legal_form_and_capital ?? undefined,
      isAutoEntrepreneur: Boolean(data.is_auto_entrepreneur),
      phone: data.phone ?? undefined,
      email: data.email ?? undefined,
      address: data.address ?? undefined,
      postalCode: data.postal_code ?? undefined,
      city: data.city ?? undefined,
      siret: data.siret ?? undefined,
      rcsOrRma: data.rcs_or_rma ?? undefined,
      tvaIntra: data.tva_number ?? undefined,
      decennaleCompany: data.decennale_company ?? undefined,
      decennaleAddress: data.decennale_address ?? undefined,
      decennalePoliceNumber: data.decennale_police_number ?? undefined,
      decennaleCoverageArea: data.decennale_coverage_area || 'France métropolitaine',
      consumerMediator: data.consumer_mediator ?? undefined,
      wasteManagementNote:
        data.waste_management_note !== null && data.waste_management_note !== undefined
          ? data.waste_management_note
          : undefined,
      ribIban: data.rib_iban ?? undefined,
      ribBic: data.rib_bic ?? undefined,
      externalPaymentLink: data.external_payment_link ?? undefined,
      defaultHourlyRate: Number(data.default_hourly_rate) || 60,
      defaultTravelFee:
        data.default_travel_fee !== null && data.default_travel_fee !== undefined
          ? Number(data.default_travel_fee)
          : 50,
      logoUrl: data.logo_url || undefined,
      notificationPhone: data.notification_phone ?? undefined,
      sendSmsOnSign: data.send_sms_on_sign,
      sendEmailOnSign: data.send_email_on_sign,
      webhookUrl: data.webhook_url ?? undefined,
      isOnboarded: data.is_onboarded,
    };

    const invoiceCounter: InvoiceSequenceState | undefined =
      typeof data.invoice_counter === 'number'
        ? {
            year: Number(data.invoice_counter_year) || new Date().getFullYear(),
            lastNumber: Number(data.invoice_counter) || 0,
          }
        : undefined;

    const customCatalog = Array.isArray(data.custom_catalog)
      ? (data.custom_catalog as PresetCatalogItem[])
      : null;

    return { profile, customCatalog, invoiceCounter };
  } catch (err) {
    console.warn('[SyncService] Exception fetch profil Cloud :', err);
    return null;
  }
}

export async function syncCustomCatalogToCloud(
  catalog: PresetCatalogItem[],
  userId: string
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;

  try {
    const { error } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          custom_catalog: catalog,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );

    if (error) {
      console.warn('[SyncService] Erreur synchro catalogue Cloud :', error.message);
      return false;
    }

    return true;
  } catch (err) {
    console.warn('[SyncService] Exception catalogue Cloud :', err);
    return false;
  }
}

// ============================================================================
// 3. FACTURES & COMPTEUR ATOMIQUE FAC-AAAA-NNN (table public.invoices + RPC)
// ============================================================================

export async function reserveInvoiceNumberFromCloud(
  year: number = new Date().getFullYear()
): Promise<{ invoiceNumber: string; nextCounter: InvoiceSequenceState } | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  try {
    const { data, error } = await supabase.rpc('next_invoice_number', {
      p_year: year,
    });

    if (error || !data) {
      console.warn('[SyncService] RPC next_invoice_number indisponible :', error?.message);
      return null;
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.invoice_number !== 'string') return null;

    return {
      invoiceNumber: row.invoice_number,
      nextCounter: {
        year: Number(row.counter_year) || year,
        lastNumber: Number(row.sequence_number) || 1,
      },
    };
  } catch (err) {
    console.warn('[SyncService] Exception RPC next_invoice_number :', err);
    return null;
  }
}

export async function syncInvoiceToCloud(
  invoice: Invoice,
  userId: string
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;

  try {
    const payload = {
      id: invoice.id,
      user_id: userId,
      quote_id: invoice.quoteId,
      quote_number: invoice.quoteNumber,
      invoice_number: invoice.invoiceNumber,
      type: invoice.type,
      status: invoice.status,
      issue_date: invoice.issueDate,
      service_date: invoice.serviceDate,
      due_term: invoice.dueTerm,
      due_date: invoice.dueDate,
      paid_at: invoice.paidAt || null,
      payment_method: invoice.paymentMethod || null,
      client: invoice.client || {},
      items: invoice.items || [],
      discount_type: invoice.discountType || 'percent',
      discount_value: invoice.discountValue || 0,
      discount_amount_ht: invoice.discountAmountHT || 0,
      is_auto_entrepreneur: Boolean(invoice.isAutoEntrepreneur),
      deposit_percent: invoice.depositPercent ?? null,
      deducted_deposit_invoice_id: invoice.deductedDepositInvoiceId || null,
      deducted_deposit_invoice_number: invoice.deductedDepositInvoiceNumber || null,
      deducted_deposit_invoice_date: invoice.deductedDepositInvoiceDate || null,
      deducted_deposit_ttc: invoice.deductedDepositTTC ?? null,
      total_brut_ht: invoice.totalBrutHT || 0,
      total_ht: invoice.totalHT || 0,
      total_tva: invoice.totalTVA || 0,
      total_ttc: invoice.totalTTC || 0,
      net_to_pay_ttc: invoice.netToPayTTC || 0,
      vat_breakdown: invoice.vatBreakdown || {},
      notes: invoice.notes || null,
      issued_at: invoice.issuedAt || null,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('invoices')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      console.warn('[SyncService] Erreur synchro facture Cloud :', error.message);
      return false;
    }

    return true;
  } catch (err) {
    console.warn('[SyncService] Exception facture Cloud :', err);
    return false;
  }
}

export async function fetchInvoicesFromCloud(userId: string): Promise<Invoice[] | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;

  try {
    const { data, error } = await supabase
      .from('invoices')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error || !data) {
      console.warn('[SyncService] Impossible de récupérer les factures Cloud :', error?.message);
      return null;
    }

    return data.map((row: Record<string, any>): Invoice => ({
      id: row.id,
      invoiceNumber: row.invoice_number,
      quoteId: row.quote_id,
      quoteNumber: row.quote_number,
      type: row.type,
      status: row.status,
      issueDate: row.issue_date,
      serviceDate: row.service_date,
      dueTerm: row.due_term || 'receipt',
      dueDate: row.due_date,
      paidAt: row.paid_at || undefined,
      paymentMethod: row.payment_method || undefined,
      client: row.client || {
        name: '',
        phone: '',
        email: '',
        address: '',
        city: '',
        postalCode: '',
      },
      items: Array.isArray(row.items) ? row.items : [],
      discountType: row.discount_type === 'fixed' ? 'fixed' : 'percent',
      discountValue: Number(row.discount_value) || 0,
      discountAmountHT: Number(row.discount_amount_ht) || 0,
      isAutoEntrepreneur: Boolean(row.is_auto_entrepreneur),
      depositPercent:
        row.deposit_percent !== null && row.deposit_percent !== undefined
          ? Number(row.deposit_percent)
          : undefined,
      deductedDepositInvoiceId: row.deducted_deposit_invoice_id || undefined,
      deductedDepositInvoiceNumber: row.deducted_deposit_invoice_number || undefined,
      deductedDepositInvoiceDate: row.deducted_deposit_invoice_date || undefined,
      deductedDepositTTC:
        row.deducted_deposit_ttc !== null && row.deducted_deposit_ttc !== undefined
          ? Number(row.deducted_deposit_ttc)
          : undefined,
      totalBrutHT: Number(row.total_brut_ht) || 0,
      totalHT: Number(row.total_ht) || 0,
      totalTVA: Number(row.total_tva) || 0,
      totalTTC: Number(row.total_ttc) || 0,
      netToPayTTC: Number(row.net_to_pay_ttc) || 0,
      vatBreakdown: row.vat_breakdown || {},
      notes: row.notes || undefined,
      issuedAt: row.issued_at || undefined,
    }));
  } catch (err) {
    console.warn('[SyncService] Exception fetch factures Cloud :', err);
    return null;
  }
}
