-- ============================================================================
-- DEVIS MINUTE BTP — MIGRATION SQL COMPLÈTE & IDEMPOTENTE (v16)
-- À coller et exécuter dans le SQL Editor de Supabase
-- - 100 % idempotent (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / DROP POLICY IF EXISTS)
-- - RLS strict sur TOUTES les tables (auth.uid() = id / user_id)
-- - Suppression des anciennes politiques publiques dangereuses sur public.quotes
-- - Table public.invoices + fonction RPC atomique next_invoice_number (FAC-AAAA-NNN)
-- - Token UUID unique sign_token sur public.quotes pour signature distante via API
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLE public.profiles (Profil artisan complet + catalogue + compteur FAC)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL DEFAULT '',
  artisan_name TEXT DEFAULT '',
  trade TEXT NOT NULL DEFAULT 'Plomberie & Chauffage',
  legal_form_and_capital TEXT DEFAULT '',
  is_auto_entrepreneur BOOLEAN NOT NULL DEFAULT false,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  siret TEXT NOT NULL DEFAULT '',
  rcs_or_rma TEXT DEFAULT '',
  tva_number TEXT DEFAULT '',
  decennale_company TEXT DEFAULT '',
  decennale_address TEXT DEFAULT '',
  decennale_police_number TEXT DEFAULT '',
  decennale_coverage_area TEXT DEFAULT 'France métropolitaine',
  consumer_mediator TEXT DEFAULT '',
  waste_management_note TEXT DEFAULT 'Évacuation et tri des déchets de chantier en déchetterie agréée inclus selon devis, ou laissés à la charge du client.',
  rib_iban TEXT DEFAULT '',
  rib_bic TEXT DEFAULT '',
  external_payment_link TEXT DEFAULT '',
  default_hourly_rate NUMERIC(10,2) DEFAULT 60.00,
  default_travel_fee NUMERIC(10,2) DEFAULT 50.00,
  logo_url TEXT DEFAULT '',
  custom_catalog JSONB DEFAULT NULL,
  invoice_counter INTEGER NOT NULL DEFAULT 0,
  invoice_counter_year INTEGER NOT NULL DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER,
  notification_phone TEXT DEFAULT '',
  send_sms_on_sign BOOLEAN DEFAULT true,
  send_email_on_sign BOOLEAN DEFAULT true,
  webhook_url TEXT DEFAULT '',
  is_onboarded BOOLEAN DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Colonnes additionnelles si la table profiles existait déjà
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS artisan_name TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS legal_form_and_capital TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_auto_entrepreneur BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS rcs_or_rma TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS decennale_address TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS decennale_coverage_area TEXT DEFAULT 'France métropolitaine';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS consumer_mediator TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS waste_management_note TEXT DEFAULT 'Évacuation et tri des déchets de chantier en déchetterie agréée inclus selon devis, ou laissés à la charge du client.';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS external_payment_link TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS default_travel_fee NUMERIC(10,2) DEFAULT 50.00;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS logo_url TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS custom_catalog JSONB DEFAULT NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS invoice_counter INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS invoice_counter_year INTEGER NOT NULL DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER;

-- ============================================================================
-- 2. TABLE public.quotes (Devis + adresse chantier + suivi acompte + sign_token)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.quotes (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  doc_type TEXT NOT NULL DEFAULT 'devis',
  invoice_number TEXT,
  credit_note_number TEXT,
  original_invoice_number TEXT,
  credit_note_reason TEXT,
  created_at TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'brouillon',
  client_name TEXT NOT NULL DEFAULT '',
  client_phone TEXT DEFAULT '',
  client_email TEXT DEFAULT '',
  client_address TEXT DEFAULT '',
  client_postal_code TEXT DEFAULT '',
  client_city TEXT DEFAULT '',
  site_address JSONB DEFAULT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  discount_type TEXT DEFAULT 'percent',
  discount_value NUMERIC(10,2) DEFAULT 0,
  deposit_percent NUMERIC(5,2) DEFAULT 30,
  deposit_amount_ttc NUMERIC(10,2) DEFAULT 0,
  deposit_paid_method TEXT DEFAULT NULL,
  deposit_paid_at TEXT DEFAULT NULL,
  total_ht NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_tva NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_ttc NUMERIC(10,2) NOT NULL DEFAULT 0,
  sign_token UUID NOT NULL DEFAULT gen_random_uuid(),
  signature_data_url TEXT DEFAULT NULL,
  signature_data TEXT DEFAULT NULL,
  signed_at TEXT DEFAULT NULL,
  signer_user_agent TEXT DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  photos JSONB DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Colonnes additionnelles si la table quotes existait déjà
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS site_address JSONB DEFAULT NULL;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS deposit_paid_method TEXT DEFAULT NULL;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS deposit_paid_at TEXT DEFAULT NULL;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS discount_type TEXT DEFAULT 'percent';
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS discount_value NUMERIC(10,2) DEFAULT 0;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS sign_token UUID DEFAULT gen_random_uuid();
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS signed_at TEXT DEFAULT NULL;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS signature_data TEXT DEFAULT NULL;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS signer_user_agent TEXT DEFAULT NULL;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT NULL;

-- Backfill des sign_token manquants et contrainte d'unicité
UPDATE public.quotes SET sign_token = gen_random_uuid() WHERE sign_token IS NULL;
ALTER TABLE public.quotes ALTER COLUMN sign_token SET DEFAULT gen_random_uuid();
ALTER TABLE public.quotes ALTER COLUMN sign_token SET NOT NULL;

-- Synchronisation rétrocompatible signature_data <-> signature_data_url
UPDATE public.quotes
SET signature_data = signature_data_url
WHERE signature_data IS NULL AND signature_data_url IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_quotes_sign_token ON public.quotes(sign_token);
CREATE INDEX IF NOT EXISTS idx_quotes_user_id ON public.quotes(user_id);

-- ============================================================================
-- 3. TABLE public.invoices (Factures d'acompte, de solde et finales)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.invoices (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quote_id TEXT NOT NULL,
  quote_number TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('deposit', 'balance', 'final')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'paid')),
  issue_date TEXT NOT NULL,
  service_date TEXT NOT NULL,
  due_term TEXT NOT NULL DEFAULT 'receipt',
  due_date TEXT NOT NULL,
  paid_at TEXT DEFAULT NULL,
  payment_method TEXT DEFAULT NULL,
  client JSONB NOT NULL DEFAULT '{}'::jsonb,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  discount_type TEXT DEFAULT 'percent',
  discount_value NUMERIC(10,2) DEFAULT 0,
  discount_amount_ht NUMERIC(10,2) DEFAULT 0,
  is_auto_entrepreneur BOOLEAN NOT NULL DEFAULT false,
  deposit_percent NUMERIC(5,2) DEFAULT NULL,
  deducted_deposit_invoice_id TEXT DEFAULT NULL,
  deducted_deposit_invoice_number TEXT DEFAULT NULL,
  deducted_deposit_invoice_date TEXT DEFAULT NULL,
  deducted_deposit_ttc NUMERIC(10,2) DEFAULT NULL,
  total_brut_ht NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_ht NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_tva NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_ttc NUMERIC(10,2) NOT NULL DEFAULT 0,
  net_to_pay_ttc NUMERIC(10,2) NOT NULL DEFAULT 0,
  vat_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT DEFAULT NULL,
  issued_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT invoices_user_invoice_number_unique UNIQUE (user_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON public.invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_user_quote_id ON public.invoices(user_id, quote_id);

-- ============================================================================
-- 4. TABLE public.custom_catalog (conservée et sécurisée si déjà présente)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.custom_catalog (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trade TEXT NOT NULL,
  designation TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  unit_price_ht NUMERIC(10,2) NOT NULL,
  default_vat_rate NUMERIC(5,2) NOT NULL DEFAULT 10,
  cost_price_ht NUMERIC(10,2) DEFAULT 0,
  estimated_time_minutes INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_custom_catalog_user_id ON public.custom_catalog(user_id);

-- ============================================================================
-- 5. FONCTION RPC ATOMIQUE : Numérotation chronologique stricte FAC-AAAA-NNN
-- Empêche tout doublon même si l'artisan est connecté sur 2 appareils
-- ============================================================================
CREATE OR REPLACE FUNCTION public.next_invoice_number(p_year INTEGER DEFAULT NULL)
RETURNS TABLE(invoice_number TEXT, counter_year INTEGER, sequence_number INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_year INTEGER := COALESCE(p_year, EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER);
  v_curr_counter INTEGER := 0;
  v_curr_year INTEGER := v_year;
  v_max_existing INTEGER := 0;
  v_next_seq INTEGER := 1;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentification requise pour réserver un numéro de facture.';
  END IF;

  -- Garantit l'existence de la ligne profiles avant le verrou FOR UPDATE
  INSERT INTO public.profiles (id, company_name, invoice_counter, invoice_counter_year)
  VALUES (v_user_id, 'Mon Entreprise BTP', 0, v_year)
  ON CONFLICT (id) DO NOTHING;

  SELECT p.invoice_counter, p.invoice_counter_year
  INTO v_curr_counter, v_curr_year
  FROM public.profiles p
  WHERE p.id = v_user_id
  FOR UPDATE;

  IF v_curr_year IS DISTINCT FROM v_year THEN
    v_curr_counter := 0;
  END IF;

  SELECT COALESCE(
    MAX(
      CASE
        WHEN i.invoice_number ~ ('^FAC-' || v_year::TEXT || '-[0-9]+$')
        THEN SUBSTRING(i.invoice_number FROM ('^FAC-' || v_year::TEXT || '-([0-9]+)$'))::INTEGER
        ELSE 0
      END
    ),
    0
  )
  INTO v_max_existing
  FROM public.invoices i
  WHERE i.user_id = v_user_id;

  v_next_seq := GREATEST(COALESCE(v_curr_counter, 0), v_max_existing) + 1;

  UPDATE public.profiles
  SET
    invoice_counter = v_next_seq,
    invoice_counter_year = v_year,
    updated_at = timezone('utc'::text, now())
  WHERE id = v_user_id;

  invoice_number := 'FAC-' || v_year::TEXT || '-' || LPAD(v_next_seq::TEXT, 3, '0');
  counter_year := v_year;
  sequence_number := v_next_seq;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.next_invoice_number(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_invoice_number(INTEGER) TO authenticated;

-- ============================================================================
-- 6. ROW LEVEL SECURITY (RLS) STRICTE & HERMÉTIQUE SUR TOUTES LES TABLES
-- AUCUN accès public sur public.quotes : la signature distante passe
-- exclusivement par les fonctions serverless Vercel (/api/public-quote & /api/sign-quote)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_catalog ENABLE ROW LEVEL SECURITY;

-- Suppression explicite des anciennes politiques (y compris les anciennes politiques publiques)
DROP POLICY IF EXISTS "Les artisans peuvent voir leur propre profil" ON public.profiles;
DROP POLICY IF EXISTS "Les artisans peuvent modifier leur propre profil" ON public.profiles;
DROP POLICY IF EXISTS "profiles_owner_select" ON public.profiles;
DROP POLICY IF EXISTS "profiles_owner_insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles_owner_update" ON public.profiles;
DROP POLICY IF EXISTS "profiles_owner_delete" ON public.profiles;

DROP POLICY IF EXISTS "Les artisans peuvent gérer leurs propres devis" ON public.quotes;
DROP POLICY IF EXISTS "Lecture publique pour signature client" ON public.quotes;
DROP POLICY IF EXISTS "Mise à jour publique pour signature client" ON public.quotes;
DROP POLICY IF EXISTS "quotes_owner_select" ON public.quotes;
DROP POLICY IF EXISTS "quotes_owner_insert" ON public.quotes;
DROP POLICY IF EXISTS "quotes_owner_update" ON public.quotes;
DROP POLICY IF EXISTS "quotes_owner_delete" ON public.quotes;

DROP POLICY IF EXISTS "invoices_owner_select" ON public.invoices;
DROP POLICY IF EXISTS "invoices_owner_insert" ON public.invoices;
DROP POLICY IF EXISTS "invoices_owner_update" ON public.invoices;
DROP POLICY IF EXISTS "invoices_owner_delete_draft_only" ON public.invoices;

DROP POLICY IF EXISTS "Les artisans peuvent gérer leur catalogue personnalisé" ON public.custom_catalog;
DROP POLICY IF EXISTS "custom_catalog_owner_all" ON public.custom_catalog;

-- PROFILES : accès strict à sa propre ligne uniquement
CREATE POLICY "profiles_owner_select"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "profiles_owner_insert"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_owner_update"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- QUOTES : accès strict à ses propres devis uniquement (zéro accès anonyme/public)
CREATE POLICY "quotes_owner_select"
  ON public.quotes FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "quotes_owner_insert"
  ON public.quotes FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "quotes_owner_update"
  ON public.quotes FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "quotes_owner_delete"
  ON public.quotes FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- INVOICES : accès strict à ses propres factures + interdiction de supprimer une facture émise/payée
CREATE POLICY "invoices_owner_select"
  ON public.invoices FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "invoices_owner_insert"
  ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "invoices_owner_update"
  ON public.invoices FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "invoices_owner_delete_draft_only"
  ON public.invoices FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND status = 'draft');

-- CUSTOM_CATALOG : accès strict à ses propres lignes
CREATE POLICY "custom_catalog_owner_all"
  ON public.custom_catalog FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 7. TRIGGER D'INSCRIPTION : création automatique du profil artisan
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, company_name)
  VALUES (NEW.id, COALESCE(NEW.email, ''), 'Mon Entreprise BTP')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
