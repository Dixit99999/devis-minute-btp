import type { IncomingMessage, ServerResponse } from 'node:http';

type VatRate = 0 | 5.5 | 10 | 20;
type ItemUnit = 'u' | 'm²' | 'ml' | 'h' | 'forfait' | 'j';
type ItemCategory = 'main_d_oeuvre' | 'fourniture' | 'forfait' | 'deplacement';

interface ExistingQuoteItemInput {
  id: string;
  designation: string;
  category?: ItemCategory;
  quantity: number;
  unit: ItemUnit;
  unitPriceHT: number;
  vatRate: VatRate;
  room?: string;
}

export interface ParseVoiceRequestBody {
  transcript: string;
  existingItems?: ExistingQuoteItemInput[];
  defaultHourlyRate?: number;
  defaultTravelFee?: number;
}

export interface ParsedVoiceItem {
  action: 'add' | 'update';
  targetId: string | null;
  designation: string;
  category: ItemCategory;
  quantity: number;
  unit: ItemUnit;
  unitPriceHT: number;
  vatRate: VatRate;
  room: string | null;
}

export interface ParseVoiceResponsePayload {
  source: 'gemini-2.5-flash';
  items: ParsedVoiceItem[];
  discount: { discountType: 'percent' | 'fixed'; value: number } | null;
  depositPercent: number | null;
  client: { name: string | null; address: string | null; phone: string | null } | null;
  summary: string;
}

const VALID_UNITS = new Set<ItemUnit>(['u', 'm²', 'ml', 'h', 'forfait', 'j']);
const VALID_CATEGORIES = new Set<ItemCategory>(['main_d_oeuvre', 'fourniture', 'forfait', 'deplacement']);
const VALID_VAT_RATES = new Set<VatRate>([0, 5.5, 10, 20]);

const TRANSVERSAL_REGEX =
  /\b(?:d[ée]placement|frais\s+de\s+d[ée]placement|forfait\s+d[ée]placement|[ée]vacuation|gravats|ferraille|d[ée]chetterie|benne|nettoyage\s+(?:de\s+)?(?:fin\s+de\s+)?chantier|protection\s+(?:des?\s+)?(?:sols?|chantier)|[ée]chafaudage|fournitures?\s+diverses?|petites?\s+fournitures?|consommables?)\b/i;

const FORBIDDEN_DEFAULT_ROOM_REGEX =
  /^(?:g[ée]n[ée]ral|prestations?\s+g[ée]n[ée]rales?(?:\s*\/\s*divers)?|divers|aucune?|null|none)$/i;

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          action: {
            type: 'STRING',
            enum: ['add', 'update'],
          },
          targetId: {
            type: 'STRING',
            nullable: true,
          },
          designation: {
            type: 'STRING',
          },
          category: {
            type: 'STRING',
            enum: ['main_d_oeuvre', 'fourniture', 'forfait', 'deplacement'],
          },
          quantity: {
            type: 'NUMBER',
          },
          unit: {
            type: 'STRING',
            enum: ['u', 'm²', 'ml', 'h', 'forfait', 'j'],
          },
          unitPriceHT: {
            type: 'NUMBER',
          },
          vatRate: {
            type: 'NUMBER',
            enum: [0, 5.5, 10, 20],
          },
          room: {
            type: 'STRING',
            nullable: true,
          },
        },
        required: [
          'action',
          'targetId',
          'designation',
          'category',
          'quantity',
          'unit',
          'unitPriceHT',
          'vatRate',
          'room',
        ],
      },
    },
    discount: {
      type: 'OBJECT',
      nullable: true,
      properties: {
        discountType: {
          type: 'STRING',
          enum: ['percent', 'fixed'],
        },
        value: {
          type: 'NUMBER',
        },
      },
      required: ['discountType', 'value'],
    },
    depositPercent: {
      type: 'NUMBER',
      nullable: true,
    },
    client: {
      type: 'OBJECT',
      nullable: true,
      properties: {
        name: { type: 'STRING', nullable: true },
        address: { type: 'STRING', nullable: true },
        phone: { type: 'STRING', nullable: true },
      },
    },
    summary: {
      type: 'STRING',
    },
  },
  required: ['items', 'discount', 'depositPercent', 'client', 'summary'],
};

function buildSystemPrompt(defaultHourlyRate: number, defaultTravelFee: number): string {
  return `Tu es un assistant expert en chiffrage et devis BTP en France (plomberie, électricité, peinture, maçonnerie, menuiserie, chauffage, climatisation, serrurerie, couverture).
Ta mission : extraire de manière ultra-fiable une structure JSON stricte à partir d'une dictée vocale d'artisan (souvent rapide, orale ou avec hésitations).

RÈGLES MÉTIER BTP STRICTES :

1. ZONES / PIÈCES (champ "room") :
- Ne renseigne "room" QUE si une pièce/zone est mentionnée explicitement ou évidente sans ambiguïté (ex : "dans la cuisine" -> "Cuisine", "salle de bain" -> "Salle de bain", "WC" -> "WC", "salon" -> "Salon", "chambre" -> "Chambre", "façade extérieure" -> "Façade extérieure", "extérieure/jardin/terrasse" -> "Extérieur").
- Respecte les noms normalisés courants ("Cuisine", "Salle de bain", "WC", "Salon", "Chambre", "Extérieur") OU conserve le nom libre exact dicté si l'artisan précise une pièce spécifique ("Chambre parentale", "Chambre 2", "Buanderie", "Sous-sol", "Garage", "Cave", "Cellier", "Véranda", "Bureau", "Combles", "Toiture", "Façade extérieure").
- Si aucune pièce n'est mentionnée avec certitude : mets STRICTEMENT room: null. Ne mets JAMAIS "Général", "Prestations générales" ni une pièce au hasard.
- Propagation contextuelle : si l'artisan annonce une pièce puis énumère plusieurs travaux à la suite ("Dans la salle de bain, pose d'un receveur et d'un mitigeur"), applique cette pièce ("Salle de bain") aux prestations suivantes jusqu'à mention d'une autre pièce.
- Postes transverses : pour tout ce qui concerne le déplacement, l'évacuation de gravats/ferraille/déchets, la déchetterie/benne, le nettoyage de chantier, la protection des sols/chantier, l'échafaudage, les fournitures diverses / petites fournitures / consommables -> force TOUJOURS room: null, même s'ils sont dictés juste après une pièce.

2. QUANTITÉS, UNITÉS, PRIX UNITAIRE HT ET TVA :
- Choisis l'unité BTP la plus adaptée parmi : "u", "m²", "ml", "h", "forfait", "j". Quantité par défaut = 1.
- Distingue STRICTEMENT prix unitaire et prix total :
  * "4 prises à 60 €" (ou "60 € pièce" / "60 € l'unité") -> quantity: 4, unitPriceHT: 60.
  * "4 prises pour 240 €" (ou "les 4 pour 240 €", "total 240 €") -> quantity: 4, unitPriceHT: 60 (divise automatiquement le total par la quantité, arrondi à 2 décimales).
  * Même règle pour les m², ml et heures : "20 m² de peinture pour 700 €" -> quantity: 20, unit: "m²", unitPriceHT: 35. "3 heures de main d'œuvre à 65 €" -> quantity: 3, unit: "h", unitPriceHT: 65.
- Tarifs par défaut si aucun montant n'est dicté :
  * Main-d'œuvre horaire sans prix précisé : unit: "h", category: "main_d_oeuvre", unitPriceHT: ${defaultHourlyRate}.
  * Déplacement sans prix précisé : unit: "forfait", category: "deplacement", unitPriceHT: ${defaultTravelFee}.
  * Autre prestation sans prix précisé : unitPriceHT: 0 (l'artisan complètera).
- Taux de TVA BTP France autorisés (0, 5.5, 10, 20) :
  * Par défaut : 10 (rénovation logement > 2 ans).
  * 5.5 : rénovation énergétique, isolation, pompe à chaleur (PAC), chaudière éligible, ou si "5,5 %" est dicté.
  * 20 : construction neuve, agrandissement, fourniture seule sans pose, ou si "20 %" est dicté.
  * 0 : si exonération / auto-entrepreneur / TVA 0% explicitement dicté.
- Désignation propre : rédige une désignation professionnelle claire en français avec majuscule initiale, sans répéter le prix ni la préposition "dans la cuisine", tout en gardant le nom des équipements (ex: "Pose d'un WC suspendu", "Remplacement chauffe-eau 200L blindé").

3. CORRECTIONS ORALES ET ANTI-DOUBLONS :
- Si l'artisan se corrige ou se reprend en cours de dictée ("un ballon 150L... euh non un 200L blindé", "finalement mets 3 heures"), ne garde QUE la version finale corrigée.
- Si deux prestations identiques apparaissent dans la MÊME zone (ou toutes deux avec room: null), fusionne-les en une seule ligne en additionnant les quantités.
- Si deux prestations identiques sont dans des zones DIFFÉRENTES (ex: 2 prises dans "Cuisine" et 2 prises dans "Chambre"), garde-les séparées.

4. CONTEXTE EXISTANT (existingItems) :
- Analyse la liste existingItems fournie dans le message utilisateur.
- Ne recrée JAMAIS en double les lignes qui figurent déjà dans existingItems et qui n'ont pas été redictées.
- Si l'artisan demande explicitement de modifier ou remplacer une ligne existante ("remplace le chauffe-eau par un 200L blindé à 750 €", "passe le déplacement à 60 €") : renvoie action: "update" avec targetId égal à l'id de la ligne existante et les valeurs finales complètes.
- Si l'artisan demande d'ajouter de la quantité à une prestation déjà présente dans la MÊME zone ("ajoute 2 prises dans la cuisine" alors qu'il y a déjà 2 prises dans "Cuisine") : renvoie action: "update" avec targetId de la ligne existante et la nouvelle quantité totale (ex: 4).
- Pour tout nouvel ajout pur : renvoie action: "add" et targetId: null.

5. MÉTADONNÉES OPTIONNELLES :
- discount : uniquement si une remise/rabais/réduction est dictée (ex: "remise 5%" -> { discountType: "percent", value: 5 }, "remise 50 euros" -> { discountType: "fixed", value: 50 }), sinon null.
- depositPercent : uniquement si un acompte en % est dicté (ex: "acompte 30%" -> 30), sinon null.
- client : uniquement si le nom, l'adresse ou le téléphone du client sont dictés, sinon null.
- summary : courte phrase de confirmation en français résumant ce qui a été extrait.`;
}

function sanitizeRoom(room: unknown, designation: string, category: ItemCategory): string | null {
  if (category === 'deplacement' || TRANSVERSAL_REGEX.test(designation)) {
    return null;
  }
  if (typeof room !== 'string') return null;
  const trimmed = room.trim();
  if (!trimmed || FORBIDDEN_DEFAULT_ROOM_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function sanitizeVatRate(raw: unknown): VatRate {
  const num = typeof raw === 'number' ? raw : parseFloat(String(raw));
  if (VALID_VAT_RATES.has(num as VatRate)) {
    return num as VatRate;
  }
  return 10;
}

function sanitizeAndDedupeItems(
  rawItems: unknown[],
  existingIds: Set<string>,
  defaultHourlyRate: number,
  defaultTravelFee: number
): ParsedVoiceItem[] {
  const cleaned: ParsedVoiceItem[] = [];

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;

    const rawDesignation = typeof item.designation === 'string' ? item.designation.trim() : '';
    if (!rawDesignation) continue;

    const category: ItemCategory = VALID_CATEGORIES.has(item.category as ItemCategory)
      ? (item.category as ItemCategory)
      : TRANSVERSAL_REGEX.test(rawDesignation) && /d[ée]placement/i.test(rawDesignation)
        ? 'deplacement'
        : 'forfait';

    const unit: ItemUnit = VALID_UNITS.has(item.unit as ItemUnit)
      ? (item.unit as ItemUnit)
      : category === 'main_d_oeuvre'
        ? 'h'
        : 'forfait';

    const rawQty = Number(item.quantity);
    const quantity = Number.isFinite(rawQty) && rawQty > 0 ? Math.round(rawQty * 100) / 100 : 1;

    const rawPrice = Number(item.unitPriceHT);
    let unitPriceHT =
      Number.isFinite(rawPrice) && rawPrice >= 0 ? Math.round(rawPrice * 100) / 100 : 0;
    if (unitPriceHT === 0 && category === 'deplacement') {
      unitPriceHT = defaultTravelFee;
    } else if (unitPriceHT === 0 && category === 'main_d_oeuvre' && unit === 'h') {
      unitPriceHT = defaultHourlyRate;
    }

    const vatRate = sanitizeVatRate(item.vatRate);
    const room = sanitizeRoom(item.room, rawDesignation, category);

    const rawTargetId = typeof item.targetId === 'string' ? item.targetId.trim() : null;
    const isValidUpdate =
      item.action === 'update' && rawTargetId !== null && existingIds.has(rawTargetId);

    const normalizedItem: ParsedVoiceItem = {
      action: isValidUpdate ? 'update' : 'add',
      targetId: isValidUpdate ? rawTargetId : null,
      designation: rawDesignation.charAt(0).toUpperCase() + rawDesignation.slice(1),
      category,
      quantity,
      unit,
      unitPriceHT,
      vatRate,
      room,
    };

    // Fusion anti-doublon dans la même zone (pour les lignes "add")
    if (normalizedItem.action === 'add') {
      const sameIdx = cleaned.findIndex(
        (existing) =>
          existing.action === 'add' &&
          existing.designation.toLowerCase() === normalizedItem.designation.toLowerCase() &&
          (existing.room || '').toLowerCase() === (normalizedItem.room || '').toLowerCase() &&
          existing.unit === normalizedItem.unit &&
          existing.unitPriceHT === normalizedItem.unitPriceHT &&
          existing.vatRate === normalizedItem.vatRate
      );
      if (sameIdx >= 0) {
        cleaned[sameIdx] = {
          ...cleaned[sameIdx],
          quantity: Math.round((cleaned[sameIdx].quantity + normalizedItem.quantity) * 100) / 100,
        };
        continue;
      }
    }

    cleaned.push(normalizedItem);
  }

  return cleaned;
}

export async function parseVoiceWithGemini(
  body: ParseVoiceRequestBody,
  apiKey: string
): Promise<ParseVoiceResponsePayload> {
  const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
  if (!transcript) {
    throw new Error('EMPTY_TRANSCRIPT');
  }

  const defaultHourlyRate =
    typeof body.defaultHourlyRate === 'number' && body.defaultHourlyRate > 0
      ? body.defaultHourlyRate
      : 60;
  const defaultTravelFee =
    typeof body.defaultTravelFee === 'number' && body.defaultTravelFee >= 0
      ? body.defaultTravelFee
      : 50;

  const existingItems = Array.isArray(body.existingItems) ? body.existingItems : [];
  const existingIds = new Set(
    existingItems.map((i) => i?.id).filter((id): id is string => typeof id === 'string')
  );

  const compactExisting = existingItems.map((i) => ({
    id: i.id,
    designation: i.designation,
    quantity: i.quantity,
    unit: i.unit,
    unitPriceHT: i.unitPriceHT,
    vatRate: i.vatRate,
    room: i.room || null,
  }));

  const userMessage = JSON.stringify({
    transcript,
    existingItems: compactExisting,
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: buildSystemPrompt(defaultHourlyRate, defaultTravelFee) }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userMessage }],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: GEMINI_RESPONSE_SCHEMA,
          },
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`GEMINI_HTTP_${response.status}: ${errorText.slice(0, 200)}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJsonText) {
      throw new Error('GEMINI_EMPTY_RESPONSE');
    }

    const parsed = JSON.parse(rawJsonText) as {
      items?: unknown[];
      discount?: { discountType?: string; value?: number } | null;
      depositPercent?: number | null;
      client?: { name?: string | null; address?: string | null; phone?: string | null } | null;
      summary?: string;
    };

    const items = sanitizeAndDedupeItems(
      Array.isArray(parsed.items) ? parsed.items : [],
      existingIds,
      defaultHourlyRate,
      defaultTravelFee
    );

    const discount =
      parsed.discount &&
      (parsed.discount.discountType === 'percent' || parsed.discount.discountType === 'fixed') &&
      typeof parsed.discount.value === 'number' &&
      parsed.discount.value > 0
        ? {
            discountType: parsed.discount.discountType as 'percent' | 'fixed',
            value: parsed.discount.value,
          }
        : null;

    const depositPercent =
      typeof parsed.depositPercent === 'number' &&
      parsed.depositPercent >= 0 &&
      parsed.depositPercent <= 100
        ? Math.round(parsed.depositPercent)
        : null;

    const client =
      parsed.client && (parsed.client.name || parsed.client.address || parsed.client.phone)
        ? {
            name: parsed.client.name?.trim() || null,
            address: parsed.client.address?.trim() || null,
            phone: parsed.client.phone?.trim() || null,
          }
        : null;

    const defaultSummary =
      items.length > 0
        ? `✨ Analyse IA terminée : ${items.length} ligne${items.length > 1 ? 's' : ''} traitée${items.length > 1 ? 's' : ''}.`
        : '✨ Analyse IA terminée.';

    return {
      source: 'gemini-2.5-flash',
      items,
      discount,
      depositPercent,
      client,
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : defaultSummary,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Méthode non autorisée. Utilisez POST.' }));
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.statusCode = 503;
    res.end(JSON.stringify({ error: 'Clé GEMINI_API_KEY absente côté serveur.' }));
    return;
  }

  let body: ParseVoiceRequestBody;
  try {
    const parsedBody = await readJsonBody(req);
    if (!parsedBody || typeof parsedBody !== 'object') {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Corps JSON invalide.' }));
      return;
    }
    body = parsedBody as ParseVoiceRequestBody;
  } catch {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'JSON malformé.' }));
    return;
  }

  if (typeof body.transcript !== 'string' || !body.transcript.trim()) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Le champ "transcript" est requis.' }));
    return;
  }

  try {
    const result = await parseVoiceWithGemini(body, apiKey);
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    res.statusCode = isAbort ? 504 : 502;
    res.end(
      JSON.stringify({
        error: isAbort
          ? 'Délai dépassé lors de l’appel à Gemini (timeout 10s).'
          : 'Erreur lors de l’analyse IA Gemini.',
      })
    );
  }
}
