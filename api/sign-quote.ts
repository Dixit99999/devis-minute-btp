import type { IncomingMessage, ServerResponse } from 'node:http';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BODY_BYTES = 700_000;
const MAX_SIGNATURE_LENGTH = 600_000;

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed && typeof preParsed === 'object') {
    return preParsed as Record<string, unknown>;
  }
  if (typeof preParsed === 'string') {
    return JSON.parse(preParsed) as Record<string, unknown>;
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('BODY_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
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

function formatParisTimestamp(date: Date): string {
  try {
    const datePart = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Europe/Paris',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
    const timePart = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
    return `${datePart} à ${timePart}`;
  } catch {
    return `${date.toLocaleDateString('fr-FR')} à ${date.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Méthode non autorisée. Utilisez POST.' });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!supabaseUrl || !serviceRoleKey) {
    sendJson(res, 503, { error: 'Service de signature à distance non configuré côté serveur.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const msg = err instanceof Error && err.message === 'BODY_TOO_LARGE'
      ? 'Signature trop volumineuse.'
      : 'Corps JSON invalide.';
    sendJson(res, 400, { error: msg });
    return;
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const signatureData = typeof body.signatureData === 'string' ? body.signatureData.trim() : '';

  if (!token || !UUID_REGEX.test(token)) {
    sendJson(res, 400, { error: 'Jeton de signature invalide.' });
    return;
  }

  if (
    !signatureData ||
    !signatureData.startsWith('data:image/png;base64,') ||
    signatureData.length < 100 ||
    signatureData.length > MAX_SIGNATURE_LENGTH
  ) {
    sendJson(res, 400, { error: 'Image de signature invalide ou vide.' });
    return;
  }

  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  try {
    // 1. Vérifier l'existence, l'état et la validité du devis
    const lookupResp = await fetch(
      `${supabaseUrl}/rest/v1/quotes?sign_token=eq.${encodeURIComponent(token)}&select=id,status,valid_until,signed_at,signature_data,signature_data_url&limit=1`,
      { method: 'GET', headers }
    );

    if (!lookupResp.ok) {
      sendJson(res, 502, { error: 'Erreur de vérification du devis sur le serveur.' });
      return;
    }

    const rows = (await lookupResp.json()) as Array<Record<string, unknown>>;
    const quoteRow = rows[0];

    if (!quoteRow || typeof quoteRow.id !== 'string') {
      sendJson(res, 404, { error: 'Devis introuvable ou lien invalide.' });
      return;
    }

    const alreadySigned = Boolean(
      quoteRow.status === 'signe' ||
        quoteRow.signed_at ||
        quoteRow.signature_data ||
        quoteRow.signature_data_url
    );
    if (alreadySigned) {
      sendJson(res, 409, { error: 'Ce devis a déjà été signé et verrouillé.' });
      return;
    }

    const validUntil = typeof quoteRow.valid_until === 'string' ? quoteRow.valid_until : '';
    const now = new Date();
    if (isQuoteExpired(validUntil, now)) {
      sendJson(res, 410, {
        error: `Ce devis a expiré le ${validUntil}. Contactez l'artisan pour obtenir un devis mis à jour.`,
      });
      return;
    }

    // 2. Enregistrer la signature de façon atomique avec horodatage serveur officiel
    const signedAt = formatParisTimestamp(now);
    const serverTimestampIso = now.toISOString();
    const rawUa = req.headers['user-agent'];
    const signerUserAgent = (Array.isArray(rawUa) ? rawUa[0] : rawUa || '').slice(0, 300);

    const patchResp = await fetch(
      `${supabaseUrl}/rest/v1/quotes?id=eq.${encodeURIComponent(quoteRow.id)}&sign_token=eq.${encodeURIComponent(token)}&signed_at=is.null`,
      {
        method: 'PATCH',
        headers: {
          ...headers,
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          status: 'signe',
          signature_data: signatureData,
          signature_data_url: signatureData,
          signed_at: signedAt,
          signer_user_agent: signerUserAgent,
          updated_at: serverTimestampIso,
        }),
      }
    );

    if (!patchResp.ok) {
      sendJson(res, 502, { error: "Impossible d'enregistrer la signature pour le moment." });
      return;
    }

    const updatedRows = (await patchResp.json()) as Array<Record<string, unknown>>;
    if (!updatedRows.length) {
      sendJson(res, 409, { error: 'Ce devis vient déjà d’être signé.' });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      status: 'signe',
      signedAt,
      serverTimestampIso,
    });
  } catch (err) {
    console.error('[/api/sign-quote] Erreur serveur:', err);
    sendJson(res, 500, { error: 'Erreur interne lors de la signature.' });
  }
}
