import type { IncomingMessage, ServerResponse } from 'node:http';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RawQuoteItem {
  id?: string;
  designation?: string;
  category?: string;
  quantity?: number;
  unit?: string;
  unitPriceHT?: number;
  vatRate?: number;
  totalHT?: number;
  room?: string;
}

interface RawQuotePhoto {
  id?: string;
  dataUrl?: string;
  caption?: string;
  type?: string;
  includeInPdf?: boolean;
  createdAt?: string;
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function parseFrenchOrIsoDateEndOfDay(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const frMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (frMatch) {
    return new Date(Number(frMatch[3]), Number(frMatch[2]) - 1, Number(frMatch[1]), 23, 59, 59, 999);
  }
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]), 23, 59, 59, 999);
  }
  return null;
}

function isQuoteExpired(validUntil?: string | null, now: Date = new Date()): boolean {
  const expiry = parseFrenchOrIsoDateEndOfDay(validUntil);
  if (!expiry) return false;
  return now.getTime() > expiry.getTime();
}

function recalculatePublicTotals(
  items: RawQuoteItem[],
  depositPercent: number,
  discountType: 'percent' | 'fixed',
  discountValue: number
) {
  let totalBrutHT = 0;
  const rawVat: Record<number, number> = {};

  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    const pu = Number(item.unitPriceHT) || 0;
    const lineHT = qty * pu;
    totalBrutHT += lineHT;
    const rate = typeof item.vatRate === 'number' ? item.vatRate : 10;
    rawVat[rate] = (rawVat[rate] || 0) + lineHT;
  }

  let discountAmountHT = 0;
  if (discountValue > 0 && totalBrutHT > 0) {
    discountAmountHT =
      discountType === 'percent'
        ? totalBrutHT * (discountValue / 100)
        : Math.min(discountValue, totalBrutHT);
  }

  const totalHT = Math.max(0, totalBrutHT - discountAmountHT);
  const ratio = totalBrutHT > 0 ? totalHT / totalBrutHT : 1;

  const vatBreakdown: Record<number, { baseHT: number; vatAmount: number }> = {};
  let totalTVA = 0;

  for (const [rateStr, baseBrut] of Object.entries(rawVat)) {
    const rate = parseFloat(rateStr);
    if (baseBrut > 0) {
      const discountedBase = baseBrut * ratio;
      const vatAmount = discountedBase * (rate / 100);
      vatBreakdown[rate] = {
        baseHT: Math.round(discountedBase * 100) / 100,
        vatAmount: Math.round(vatAmount * 100) / 100,
      };
      totalTVA += vatAmount;
    }
  }

  const totalTTC = totalHT + totalTVA;
  const depositAmountTTC = totalTTC * (depositPercent / 100);

  return {
    totalBrutHT: Math.round(totalBrutHT * 100) / 100,
    discountAmountHT: Math.round(discountAmountHT * 100) / 100,
    totalHT: Math.round(totalHT * 100) / 100,
    totalTVA: Math.round(totalTVA * 100) / 100,
    totalTTC: Math.round(totalTTC * 100) / 100,
    depositAmountTTC: Math.round(depositAmountTTC * 100) / 100,
    vatBreakdown,
  };
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Méthode non autorisée. Utilisez GET.' });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!supabaseUrl || !serviceRoleKey) {
    sendJson(res, 503, { error: 'Service de signature à distance non configuré côté serveur.' });
    return;
  }

  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const token = (reqUrl.searchParams.get('token') || '').trim();

  if (!token || !UUID_REGEX.test(token)) {
    sendJson(res, 400, { error: 'Lien de devis invalide.' });
    return;
  }

  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    Accept: 'application/json',
  };

  try {
    // 1. Récupérer UNIQUEMENT le devis correspondant à ce sign_token unique
    const quoteSelect = [
      'id',
      'user_id',
      'number',
      'doc_type',
      'created_at',
      'valid_until',
      'status',
      'client_name',
      'client_address',
      'client_postal_code',
      'client_city',
      'site_address',
      'items',
      'discount_type',
      'discount_value',
      'deposit_percent',
      'signature_data',
      'signature_data_url',
      'signed_at',
      'photos',
      'notes',
      'sign_token',
    ].join(',');

    const quoteResp = await fetch(
      `${supabaseUrl}/rest/v1/quotes?sign_token=eq.${encodeURIComponent(token)}&select=${quoteSelect}&limit=1`,
      { method: 'GET', headers }
    );

    if (!quoteResp.ok) {
      sendJson(res, 502, { error: 'Impossible de charger le devis depuis le serveur.' });
      return;
    }

    const quoteRows = (await quoteResp.json()) as Array<Record<string, unknown>>;
    const row = quoteRows[0];

    if (!row) {
      sendJson(res, 404, { error: 'Devis introuvable ou lien expiré.' });
      return;
    }

    // 2. Récupérer UNIQUEMENT les informations légales publiques de l'artisan
    const profileSelect = [
      'company_name',
      'artisan_name',
      'trade',
      'legal_form_and_capital',
      'is_auto_entrepreneur',
      'siret',
      'rcs_or_rma',
      'tva_number',
      'address',
      'postal_code',
      'city',
      'phone',
      'email',
      'decennale_company',
      'decennale_address',
      'decennale_police_number',
      'decennale_coverage_area',
      'consumer_mediator',
      'waste_management_note',
      'rib_iban',
      'rib_bic',
      'external_payment_link',
      'logo_url',
    ].join(',');

    let artisanRow: Record<string, unknown> = {};
    if (typeof row.user_id === 'string' && row.user_id) {
      const profResp = await fetch(
        `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(row.user_id)}&select=${profileSelect}&limit=1`,
        { method: 'GET', headers }
      );
      if (profResp.ok) {
        const profRows = (await profResp.json()) as Array<Record<string, unknown>>;
        artisanRow = profRows[0] || {};
      }
    }

    // Nettoyage strict des lignes (ne jamais exposer costPriceHT / marge interne au client)
    const rawItems = Array.isArray(row.items) ? (row.items as RawQuoteItem[]) : [];
    const publicItems = rawItems.map((item, idx) => ({
      id: typeof item.id === 'string' ? item.id : `item-${idx}`,
      designation: typeof item.designation === 'string' ? item.designation : '',
      category: typeof item.category === 'string' ? item.category : 'forfait',
      quantity: Number(item.quantity) || 0,
      unit: typeof item.unit === 'string' ? item.unit : 'u',
      unitPriceHT: Number(item.unitPriceHT) || 0,
      vatRate: typeof item.vatRate === 'number' ? item.vatRate : 10,
      totalHT: Math.round((Number(item.quantity) || 0) * (Number(item.unitPriceHT) || 0) * 100) / 100,
      room: typeof item.room === 'string' && item.room.trim() ? item.room.trim() : undefined,
    }));

    const discountType: 'percent' | 'fixed' = row.discount_type === 'fixed' ? 'fixed' : 'percent';
    const discountValue = Number(row.discount_value) || 0;
    const depositPercent = Number(row.deposit_percent) || 0;
    const totals = recalculatePublicTotals(publicItems, depositPercent, discountType, discountValue);

    const siteAddr =
      row.site_address && typeof row.site_address === 'object'
        ? (row.site_address as Record<string, unknown>)
        : null;

    const rawPhotos = Array.isArray(row.photos) ? (row.photos as RawQuotePhoto[]) : [];
    const publicPhotos = rawPhotos.filter((p) => p && p.includeInPdf !== false);

    const signatureDataUrl =
      (typeof row.signature_data === 'string' && row.signature_data) ||
      (typeof row.signature_data_url === 'string' && row.signature_data_url) ||
      undefined;

    const validUntil = typeof row.valid_until === 'string' ? row.valid_until : '';
    const alreadySigned = Boolean(signatureDataUrl || row.signed_at || row.status === 'signe');
    const expired = !alreadySigned && isQuoteExpired(validUntil);

    sendJson(res, 200, {
      isExpired: expired,
      quote: {
        id: String(row.id || ''),
        signToken: String(row.sign_token || token),
        number: String(row.number || ''),
        docType: 'devis',
        createdAt: String(row.created_at || ''),
        validUntil,
        status: alreadySigned ? 'signe' : String(row.status || 'envoye'),
        client: {
          name: String(row.client_name || ''),
          phone: '',
          email: '',
          address: String(row.client_address || ''),
          postalCode: String(row.client_postal_code || ''),
          city: String(row.client_city || ''),
          isSiteAddressDifferent: Boolean(siteAddr?.isSiteAddressDifferent),
          siteAddress: typeof siteAddr?.siteAddress === 'string' ? siteAddr.siteAddress : '',
          sitePostalCode: typeof siteAddr?.sitePostalCode === 'string' ? siteAddr.sitePostalCode : '',
          siteCity: typeof siteAddr?.siteCity === 'string' ? siteAddr.siteCity : '',
        },
        items: publicItems,
        photos: publicPhotos,
        discountType,
        discountValue,
        depositPercent,
        signatureDataUrl,
        signedAt: typeof row.signed_at === 'string' ? row.signed_at : undefined,
        notes: typeof row.notes === 'string' ? row.notes : undefined,
        ...totals,
      },
      artisan: {
        companyName: String(artisanRow.company_name || 'Entreprise Artisanale'),
        artisanName: String(artisanRow.artisan_name || ''),
        trade: String(artisanRow.trade || ''),
        legalFormAndCapital: String(artisanRow.legal_form_and_capital || ''),
        isAutoEntrepreneur: Boolean(artisanRow.is_auto_entrepreneur),
        siret: String(artisanRow.siret || ''),
        rcsOrRma: String(artisanRow.rcs_or_rma || ''),
        tvaIntra: String(artisanRow.tva_number || ''),
        address: String(artisanRow.address || ''),
        postalCode: String(artisanRow.postal_code || ''),
        city: String(artisanRow.city || ''),
        phone: String(artisanRow.phone || ''),
        email: String(artisanRow.email || ''),
        decennaleCompany: String(artisanRow.decennale_company || ''),
        decennaleAddress: String(artisanRow.decennale_address || ''),
        decennalePoliceNumber: String(artisanRow.decennale_police_number || ''),
        decennaleCoverageArea: String(artisanRow.decennale_coverage_area || 'France métropolitaine'),
        consumerMediator: String(artisanRow.consumer_mediator || ''),
        wasteManagementNote: String(artisanRow.waste_management_note || ''),
        ribIban: String(artisanRow.rib_iban || ''),
        ribBic: String(artisanRow.rib_bic || ''),
        externalPaymentLink: String(artisanRow.external_payment_link || ''),
        logoUrl: String(artisanRow.logo_url || ''),
        defaultHourlyRate: 0,
      },
    });
  } catch (err) {
    console.error('[/api/public-quote] Erreur serveur:', err);
    sendJson(res, 500, { error: 'Erreur interne lors du chargement du devis.' });
  }
}
