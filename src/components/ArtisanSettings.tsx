import React, { useState } from 'react';
import type { ArtisanProfile } from '../types';
import { Shield, Building2, Phone, Check, Save, CreditCard, Clock, Euro, Car } from 'lucide-react';

interface ArtisanSettingsProps {
  profile: ArtisanProfile;
  onSave: (updatedProfile: ArtisanProfile) => void;
}

export const ArtisanSettings: React.FC<ArtisanSettingsProps> = ({ profile, onSave }) => {
  const [formData, setFormData] = useState<ArtisanProfile>(profile);
  const [saved, setSaved] = useState(false);

  const handleChange = (field: keyof ArtisanProfile, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const hourlyRatePresets = [45, 50, 55, 60, 65, 70, 75, 85];
  const travelFeePresets = [30, 40, 50, 60, 70, 80];

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20 animate-in fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white">Paramètres & Coordonnées Artisan</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">Ces informations figurent obligatoirement sur vos devis et factures</p>
        </div>
        {saved && (
          <span className="px-3 py-1 bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 rounded-lg text-xs font-bold flex items-center gap-1.5 animate-in fade-in">
            <Check className="w-4 h-4" /> Enregistré !
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section Tarification : Taux horaire & Forfait Déplacement */}
        <div className="glass-card p-5 rounded-2xl space-y-5 border-amber-500/40 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              Tarification & Frais de Main-d'œuvre & Déplacement
            </h3>
            <span className="text-[10px] bg-amber-500/10 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/30 font-bold">
              Référence Dictée & Devis
            </span>
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Définissez vos tarifs de référence. Ils seront appliqués lors de la dictée vocale IA et des boutons d'ajout rapide (<span className="text-amber-700 dark:text-amber-400 font-bold">+1h</span>, <span className="text-amber-700 dark:text-amber-400 font-bold">+Déplacement</span>).
          </p>

          {/* 1. Taux Horaire */}
          <div className="bg-amber-50/70 dark:bg-slate-900/60 p-4 rounded-xl border border-amber-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Euro className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Taux horaire par défaut (€ HT / heure) :
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="20"
                  max="300"
                  step="1"
                  value={formData.defaultHourlyRate || 60}
                  onChange={(e) => handleChange('defaultHourlyRate', Number(e.target.value) || 0)}
                  className="w-28 bg-white dark:bg-slate-900 border-2 border-amber-500 rounded-xl px-3 py-2 text-base font-black text-amber-700 dark:text-amber-400 text-center font-mono focus:border-amber-400 outline-none shadow-sm"
                  required
                />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">€ HT / h</span>
              </div>
            </div>

            {/* Presets rapides de taux horaire */}
            <div className="pt-2 border-t border-amber-200/80 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-700 dark:text-slate-400 font-semibold">Sélection rapide :</span>
              {hourlyRatePresets.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => handleChange('defaultHourlyRate', rate)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                    formData.defaultHourlyRate === rate
                      ? 'bg-amber-500 text-slate-950 shadow-md font-black'
                      : 'bg-white hover:bg-amber-100/60 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700 shadow-xs'
                  }`}
                >
                  {rate} €/h
                </button>
              ))}
            </div>
          </div>

          {/* 2. Forfait Déplacement */}
          <div className="bg-sky-50/70 dark:bg-slate-900/60 p-4 rounded-xl border border-sky-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Car className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Forfait déplacement par défaut (€ HT) :
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="300"
                  step="1"
                  value={formData.defaultTravelFee ?? 50}
                  onChange={(e) => handleChange('defaultTravelFee', Number(e.target.value) || 0)}
                  className="w-28 bg-white dark:bg-slate-900 border-2 border-sky-500 rounded-xl px-3 py-2 text-base font-black text-sky-700 dark:text-sky-400 text-center font-mono focus:border-sky-400 outline-none shadow-sm"
                  required
                />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">€ HT</span>
              </div>
            </div>

            {/* Presets rapides de déplacement */}
            <div className="pt-2 border-t border-sky-200/80 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-700 dark:text-slate-400 font-semibold">Sélection rapide :</span>
              {travelFeePresets.map((fee) => (
                <button
                  key={fee}
                  type="button"
                  onClick={() => handleChange('defaultTravelFee', fee)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                    (formData.defaultTravelFee ?? 50) === fee
                      ? 'bg-sky-500 text-slate-950 shadow-md font-black'
                      : 'bg-white hover:bg-sky-100/60 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700 shadow-xs'
                  }`}
                >
                  {fee} €
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Identité Entreprise */}
        <div className="glass-card p-5 rounded-2xl space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-amber-500" />
            Entreprise & Activité
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Nom commercial / Raison sociale</label>
              <input
                type="text"
                value={formData.companyName}
                onChange={(e) => handleChange('companyName', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Nom & Prénom de l'artisan</label>
              <input
                type="text"
                value={formData.artisanName}
                onChange={(e) => handleChange('artisanName', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Corps d'état / Métier principal</label>
              <input
                type="text"
                value={formData.trade}
                onChange={(e) => handleChange('trade', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
                placeholder="Ex: Plombier Chauffagiste, Électricien"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Numéro SIRET (14 chiffres)</label>
              <input
                type="text"
                value={formData.siret}
                onChange={(e) => handleChange('siret', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Numéro TVA Intracommunautaire</label>
              <input
                type="text"
                value={formData.tvaIntra}
                onChange={(e) => handleChange('tvaIntra', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:border-amber-500 outline-none shadow-xs"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">RCS / Répertoire des Métiers</label>
              <input
                type="text"
                value={formData.rcsOrRma}
                onChange={(e) => handleChange('rcsOrRma', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Forme juridique & Capital social (optionnel)
              </label>
              <input
                type="text"
                value={formData.legalFormAndCapital || ''}
                onChange={(e) => handleChange('legalFormAndCapital', e.target.value)}
                placeholder="Ex: SARL au capital de 5 000 € — ou Entrepreneur Individuel (EI)"
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
              />
            </div>

            <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(formData.isAutoEntrepreneur)}
                  onChange={(e) => handleChange('isAutoEntrepreneur', e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded text-amber-500 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 focus:ring-amber-500"
                />
                <span className="text-xs text-slate-800 dark:text-slate-200 font-medium leading-relaxed">
                  <strong>Auto-entrepreneur / Franchise en base de TVA (art. 293 B du CGI)</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Affiche automatiquement la mention obligatoire « TVA non applicable, art. 293 B du CGI » sur vos devis et PDF.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Contact & Adresse */}
        <div className="glass-card p-5 rounded-2xl space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Phone className="w-4 h-4 text-amber-500" />
            Contact & Siège Social
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Adresse</label>
              <input
                type="text"
                value={formData.address}
                onChange={(e) => handleChange('address', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Code Postal</label>
              <input
                type="text"
                value={formData.postalCode}
                onChange={(e) => handleChange('postalCode', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Ville</label>
              <input
                type="text"
                value={formData.city}
                onChange={(e) => handleChange('city', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Téléphone Mobile</label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => handleChange('phone', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>
          </div>
        </div>

        {/* Assurance Décennale & RCP Obligatoire BTP */}
        <div className="glass-card p-5 rounded-2xl space-y-4 border-amber-500/30">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <Shield className="w-4 h-4 text-amber-500" />
              Garantie Décennale & RCP (Loi Pinel BTP)
            </h3>
            <span className="text-[10px] bg-amber-500/10 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/30 font-bold">
              Mention Légale Obligatoire
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Compagnie d'assurance</label>
              <input
                type="text"
                value={formData.decennaleCompany}
                onChange={(e) => handleChange('decennaleCompany', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
                placeholder="Ex: SMABTP, AXA, MAAF Pro"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Numéro de police de contrat</label>
              <input
                type="text"
                value={formData.decennalePoliceNumber}
                onChange={(e) => handleChange('decennalePoliceNumber', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:border-amber-500 outline-none shadow-xs"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Adresse de l'assureur</label>
              <input
                type="text"
                value={formData.decennaleAddress || ''}
                onChange={(e) => handleChange('decennaleAddress', e.target.value)}
                placeholder="Ex: 8 rue Louis Armand, 75738 Paris Cedex 15"
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Zone géographique couverte</label>
              <input
                type="text"
                value={formData.decennaleCoverageArea || 'France métropolitaine'}
                onChange={(e) => handleChange('decennaleCoverageArea', e.target.value)}
                placeholder="France métropolitaine"
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
              />
            </div>
          </div>

          {/* Médiateur de la consommation & Gestion des déchets (Loi AGEC) */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Médiateur de la consommation — clients particuliers (optionnel)
              </label>
              <input
                type="text"
                value={formData.consumerMediator || ''}
                onChange={(e) => handleChange('consumerMediator', e.target.value)}
                placeholder="Ex: CM2C — 49 rue de Ponthieu, 75008 Paris (www.cm2c.net)"
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Gestion des déchets de chantier (Loi AGEC)
              </label>
              <textarea
                rows={2}
                value={
                  formData.wasteManagementNote ??
                  'Évacuation et tri des déchets de chantier en déchetterie agréée inclus selon devis, ou laissés à la charge du client.'
                }
                onChange={(e) => handleChange('wasteManagementNote', e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 outline-none shadow-xs"
              />
            </div>
          </div>
        </div>

        {/* Coordonnées Bancaires (RIB / IBAN / BIC) & Lien d'encaissement externe */}
        <div className="glass-card p-5 rounded-2xl space-y-4 border-emerald-500/30">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-emerald-500" />
              Coordonnées Bancaires & Encaissement d'Acompte
            </h3>
            <span className="text-[10px] bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30 font-bold">
              Pied de Devis (Acompte)
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Ces coordonnées apparaîtront en pied de vos devis et dans la modale d'acompte pour permettre à vos clients de régler leur acompte par virement bancaire.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">IBAN (Format Français)</label>
              <input
                type="text"
                value={formData.ribIban || ''}
                onChange={(e) => handleChange('ribIban', e.target.value)}
                placeholder="FR76 3000 4000 0100 0123 4567 890"
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:border-emerald-500 outline-none shadow-xs"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Code BIC / SWIFT</label>
              <input
                type="text"
                value={formData.ribBic || ''}
                onChange={(e) => handleChange('ribBic', e.target.value)}
                placeholder="BNPAFRPP"
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:border-emerald-500 outline-none shadow-xs"
              />
            </div>

            <div className="sm:col-span-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Lien d'encaissement externe personnel (optionnel — SumUp, Stripe, Paylib, Wero)
              </label>
              <input
                type="url"
                value={formData.externalPaymentLink || ''}
                onChange={(e) => handleChange('externalPaymentLink', e.target.value)}
                placeholder="https://pay.sumup.com/... ou https://buy.stripe.com/..."
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:border-emerald-500 outline-none shadow-xs"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Si renseigné, un QR Code local pointant vers ce lien sera généré automatiquement dans l'onglet « Lien de paiement » de la modale Acompte.
              </p>
            </div>
          </div>
        </div>

        {/* Bouton de sauvegarde */}
        <div className="flex justify-end">
          <button
            type="submit"
            className="px-6 py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-sm rounded-xl flex items-center gap-2 shadow-lg glow-amber transition"
          >
            <Save className="w-4 h-4" />
            Enregistrer les informations
          </button>
        </div>
      </form>
    </div>
  );
};
