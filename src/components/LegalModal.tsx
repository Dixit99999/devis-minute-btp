import React, { useState, useEffect } from 'react';
import { X, Scale, Shield, FileText, Lock, CheckCircle2, AlertTriangle } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';

interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTab?: 'mentions' | 'privacy' | 'cgv';
}

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  onClose,
  defaultTab = 'mentions',
}) => {
  const [activeTab, setActiveTab] = useState<'mentions' | 'privacy' | 'cgv'>(defaultTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(defaultTab);
    }
  }, [defaultTab, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div className="w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto">
        {/* Header */}
        <div className="modal-dark-header p-4 sm:p-5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-white text-base">Informations Juridiques & Conformité</h3>
              <p className="text-xs text-slate-400">Devis Minute BTP • Conforme LCEN, RGPD (DPA), eIDAS & Code de commerce</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation par Onglets */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-4 pt-2 gap-2 text-xs overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('mentions')}
            className={`pb-3 px-3 font-bold border-b-2 flex items-center gap-1.5 transition whitespace-nowrap ${
              activeTab === 'mentions'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Mentions Légales
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`pb-3 px-3 font-bold border-b-2 flex items-center gap-1.5 transition whitespace-nowrap ${
              activeTab === 'privacy'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Confidentialité & RGPD (DPA)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cgv')}
            className={`pb-3 px-3 font-bold border-b-2 flex items-center gap-1.5 transition whitespace-nowrap ${
              activeTab === 'cgv'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            Conditions Générales (CGV / CGU)
          </button>
        </div>

        {/* Corps Scrollable du Texte */}
        <div className="p-5 sm:p-6 overflow-y-auto custom-scrollbar text-xs text-slate-300 space-y-5 leading-relaxed bg-slate-900">
          {activeTab === 'mentions' && (
            <div className="space-y-4">
              <div className="bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-2xl flex items-center gap-2.5 text-amber-300 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Mentions obligatoires établies conformément à la loi n° 2004-575 du 21 juin 2004 (LCEN).</span>
              </div>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white flex items-center gap-1.5">
                  1. Éditeur de l'Application SaaS
                </h4>
                <p>
                  L'application web et mobile <strong>Devis Minute BTP</strong> (exploitée sous le nom commercial <em>Devis Minute BTP / Graffias</em>) est éditée par :
                </p>
                <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-1 font-mono text-[11px]">
                  <p><strong className="text-slate-200">Éditeur :</strong> Maxence Poussin — Entrepreneur Individuel (EI), exploitant le nom commercial Devis Minute BTP / Graffias</p>
                  <p><strong className="text-slate-200">SIRET :</strong> 87925995000027</p>
                  <p><strong className="text-slate-200">Adresse :</strong> 466 RUE MARC ROBERT, 12000 RODEZ, France</p>
                  <p><strong className="text-slate-200">Régime fiscal :</strong> Franchise en base de TVA — TVA non applicable, art. 293 B du CGI</p>
                  <p><strong className="text-slate-200">Directeur de la publication :</strong> Maxence Poussin</p>
                  <p><strong className="text-slate-200">Contact Email :</strong> <a href="mailto:contact@graffias.fr" className="text-amber-400 font-bold underline">contact@graffias.fr</a></p>
                </div>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">2. Hébergement de l'Application & Stockage des Données</h4>
                <p>L'infrastructure technique d'hébergement et de stockage repose sur :</p>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-2 text-[11px]">
                  <div>
                    <p><strong className="text-slate-200">Hébergeur Applicatif (Frontend & Fonctions Serverless) :</strong> Vercel Inc. (440 N Barranca Ave #4133, Covina, CA 91723, USA — https://vercel.com)</p>
                  </div>
                  <div className="pt-1 border-t border-slate-800">
                    {isSupabaseConfigured ? (
                      <p><strong className="text-slate-200">Stockage des données :</strong> Stockage local hors-ligne dans le navigateur (PWA / localStorage) complété, pour les comptes connectés, par une synchronisation chiffrée via Supabase / AWS Europe (Union Européenne).</p>
                    ) : (
                      <p><strong className="text-slate-200">Stockage des données (PWA Offline-First) :</strong> Les profils artisans, clients et devis sont enregistrés localement dans le navigateur de l'utilisateur (stockage local de l'appareil) afin de garantir un fonctionnement hors-ligne sur chantier sans base de données distante obligatoire.</p>
                    )}
                  </div>
                </div>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">3. Propriété Intellectuelle</h4>
                <p>
                  L'ensemble des marques, graphismes, interfaces, algorithmes de dictée vocale sémantique et éléments logiciels composant l'application Devis Minute BTP sont la propriété exclusive de leur éditeur. L'abonnement ne confère au Client qu'un droit d'usage personnel, non exclusif et non cessible. Toute reproduction, décompilation ou extraction automatisée (scraping) est strictement prohibée.
                </p>
              </section>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-4">
              <div className="bg-emerald-500/10 border border-emerald-500/20 p-3.5 rounded-2xl flex items-center gap-2.5 text-emerald-300">
                <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Politique conforme au RGPD (UE 2016/679), à la loi Informatique et Libertés et incluant l'Accord de Traitement des Données (DPA Art. 28).</span>
              </div>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">1. Rôle des Parties (Responsable de Traitement & Sous-traitant)</h4>
                <p>
                  Conformément à l'article 28 du RGPD :
                </p>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li><strong>L'Artisan (Client) agit en qualité de Responsable de Traitement</strong> pour les données personnelles de ses propres clients finaux (noms, adresses de chantier, coordonnées, signatures).</li>
                  <li><strong>Maxence Poussin / Devis Minute BTP (Éditeur) agit en qualité de Sous-traitant technique</strong> pour les traitements opérés par l'application, et de Responsable de Traitement uniquement pour la gestion du compte et de la facturation de l'abonnement de l'Artisan.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">2. Données Collectées, Finalités & Sous-traitants Ultérieurs</h4>
                <p>Nous traitons uniquement les données strictement nécessaires à la fourniture du service, avec l'appui des sous-traitants techniques suivants :</p>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li>
                    <strong>Stockage local de l'appareil (PWA Offline-First) :</strong> Vos devis, profil entreprise, photos de chantier et signatures sont conservés directement dans le stockage local de votre navigateur ({isSupabaseConfigured ? 'avec synchronisation cloud chiffrée Supabase / AWS Europe pour les comptes authentifiés' : 'aucun stockage permanent de vos devis sur serveur distant'}).
                  </li>
                  <li>
                    <strong>Google LLC / Google Ireland (API Gemini) :</strong> Traitement textuel ponctuel et éphémère de la transcription issue de la dictée vocale afin d'extraire les lignes de prestations structurées. <strong>L'audio brut est transcrit localement par le navigateur et n'est ni envoyé ni stocké sur nos serveurs.</strong>
                  </li>
                  <li>
                    <strong>Vercel Inc. :</strong> Hébergement web/PWA et exécution des fonctions serveur sécurisées (Clauses Contractuelles Types — SCC).
                  </li>
                  <li>
                    <strong>Stripe Payments Europe :</strong> Gestion des abonnements et paiements sécurisés certifiés PCI-DSS Niveau 1. Aucune donnée bancaire complète n'est stockée sur nos serveurs.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">3. Confidentialité, IA & Propriété des Données Métier</h4>
                <p className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 text-slate-200">
                  🔒 <strong>Garantie Anti-Partage & Sécurité IA :</strong> Vos fichiers clients, catalogues et devis vous appartiennent à 100%. Ils ne sont ni vendus, ni loués, ni cédés à des tiers commerciaux. L'analyse IA de dictée vocale ne reçoit que le texte dicté nécessaire à la structuration des lignes du devis en cours.
                </p>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">4. Durées de Conservation, Réversibilité & Notification</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li><strong>Données locales :</strong> Conservées sur votre appareil tant que vous ne les supprimez pas ou ne videz pas les données du navigateur.</li>
                  <li><strong>Réversibilité & Export :</strong> À tout moment, ainsi que dans un délai de <strong>30 jours</strong> suivant une résiliation pour les données éventuellement synchronisées, le Client peut exporter ses documents (PDF A4, CSV).</li>
                  <li><strong>Obligation légale comptable :</strong> Les pièces commerciales et justificatifs de facturation demeurent sous la responsabilité d'archivage légal de 10 ans de l'entreprise (Art. L.123-22 Code de commerce et L.102 B du LPF).</li>
                  <li><strong>Notification de violation :</strong> En cas d'incident de sécurité avéré affectant des données personnelles traitées par nos services, l'Éditeur notifiera le Client dans un délai maximal de 48 heures.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">5. Exercice de vos Droits & CNIL</h4>
                <p>
                  Conformément aux articles 15 à 22 du RGPD, vous disposez d'un droit d'accès, de rectification, d'effacement, de limitation et de portabilité. Contact dédié : <a href="mailto:contact@graffias.fr" className="text-amber-400 font-bold underline">contact@graffias.fr</a> (réponse sous 30 jours). Réclamation possible auprès de la CNIL (<em>www.cnil.fr</em>).
                </p>
              </section>
            </div>
          )}

          {activeTab === 'cgv' && (
            <div className="space-y-4">
              <div className="bg-blue-500/10 border border-blue-500/30 p-3.5 rounded-2xl flex items-center gap-2.5 text-blue-300 font-semibold">
                <Lock className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Conditions Générales de Vente et d'Utilisation (CGV/CGU) — Version en vigueur au 1er décembre 2026.</span>
              </div>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">Article 1. Restriction B2B & Exclusion du Droit de la Consommation</h4>
                <p>
                  Le Service <strong>Devis Minute BTP</strong> (édité par Maxence Poussin — EI, SIRET 87925995000027) s'adresse exclusivement aux professionnels agissant dans le cadre de leur activité artisanale, commerciale, industrielle ou libérale (Artisans, TPE/PME du bâtiment, Auto-entrepreneurs). Le Client reconnaît ne pas avoir la qualité de consommateur ni de non-professionnel au sens du Code de la consommation. En conséquence, le droit de rétractation légal de 14 jours prévu pour les consommateurs ne s'applique pas aux présentes (sans préjudice de la période d'essai gratuite commerciale offerte à l'inscription).
                </p>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">Article 2. Qualification du Logiciel & Exclusion Caisse NF525</h4>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1.5 text-slate-300">
                  <p className="flex items-center gap-1.5 text-amber-400 font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Clause essentielle — Logiciel d'Aide au Chiffrage et au Suivi de Devis :</span>
                  </p>
                  <p>
                    Devis Minute BTP est un outil d'aide au chiffrage, à l'édition de devis/factures PDF et au suivi commercial de chantier. <strong>Il ne constitue ni un logiciel de comptabilité, ni un système de caisse enregistreuse</strong> au sens du 3° bis du I de l'article 286 du Code Général des Impôts (certification NF525).
                  </p>
                  <p>
                    Les mentions « Acompte payé » ou « Réglé » constituent de simples indicateurs visuels de suivi commercial saisis par l'artisan sans valeur d'enregistrement de caisse. Les encaissements effectifs relèvent exclusivement des moyens choisis par l'artisan (virement bancaire sur son RIB, terminal CB externe, chèque, lien de paiement indépendant).
                  </p>
                </div>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">Article 3. Responsabilité du Client & Fonctionnalités de Dictée Vocale / IA</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li><strong>Exactitude métier & fiscale :</strong> Le Client demeure seul et unique responsable de l'exactitude des données saisies : coordonnées, SIRET, forme juridique, assurances décennales obligatoires (Loi Pinel), prix unitaires, mentions AGEC/médiation, ainsi que du choix des taux de TVA applicables (5,5%, 10%, 20% ou franchise en base art. 293 B du CGI).</li>
                  <li><strong>Vérification de la Dictée Vocale & IA :</strong> Les lignes de chiffrage générées par la reconnaissance vocale ou l'assistance IA sont fournies à titre purement indicatif pour accélérer la saisie. <strong>Le Client s'engage à relire et vérifier systématiquement chaque document avant transmission ou signature.</strong> L'Éditeur décline toute responsabilité en cas d'erreur de transcription vocale, de litige commercial ou de redressement fiscal.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">Article 4. Signature Électronique Simple (eIDAS) & Export PDF A4</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li><strong>Signature Électronique Simple (SES) :</strong> Le module de signature tactile sur écran ou à distance constitue une signature électronique de niveau « Simple » au sens du Règlement européen eIDAS et de l'article 1367 du Code civil, intégrant un horodatage et une case d'acceptation explicite non pré-cochée. Il appartient au Client de s'assurer de l'identité et du consentement éclairé de son client final.</li>
                  <li><strong>Export PDF A4 conforme :</strong> Le Logiciel génère des documents PDF A4 structurés intégrant les mentions légales configurées par l'artisan (devis gratuit, garantie décennale, gestion des déchets loi AGEC, conditions de règlement et coordonnées bancaires). L'Éditeur n'agit pas en tant que Plateforme Agréée (ex-PDP) immatriculée par la DGFiP.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">Article 5. Tarifs (Franchise de TVA), Paiement Stripe, Retard & Résiliation</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li>
                    <strong>Formules :</strong> Forfait Mensuel à <strong>59 € / mois (TVA non applicable, art. 293 B du CGI)</strong> ou Forfait Annuel à <strong>564 € / an (soit 47 € / mois — TVA non applicable, art. 293 B du CGI)</strong>, précédés d'une période d'essai gratuit de 14 jours.
                  </li>
                  <li><strong>Reconduction & Résiliation :</strong> Abonnement renouvelable par tacite reconduction, résiliable à tout moment sans préavis ni frais depuis l'espace client Stripe ou par simple email à <a href="mailto:contact@graffias.fr" className="text-amber-400 underline">contact@graffias.fr</a>. La résiliation prend effet à l'échéance de la période en cours (tout mois ou année entamé restant dû).</li>
                  <li><strong>Retard de paiement (Art. L.441-10 Code de commerce) :</strong> Tout rejet ou retard de paiement entraîne de plein droit des pénalités égales à 3 fois le taux d'intérêt légal ainsi qu'une indemnité forfaitaire pour frais de recouvrement de <strong>40 €</strong>, et la suspension de l'accès après préavis de 7 jours.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">Article 6. Niveau de Service (SLA), Fair Use & Plafond de Responsabilité</h4>
                <p>
                  L'Éditeur est tenu à une obligation de moyens (objectif de disponibilité de 99% hors maintenance). Pour garantir la stabilité du service, un usage loyal (Fair Use) est fixé à 500 documents générés par mois.
                </p>
                <p className="bg-slate-900 p-3 rounded-xl border border-slate-800 text-slate-200 font-semibold">
                  ⚖️ <strong>Plafond d'indemnisation :</strong> En toute hypothèse, si la responsabilité de l'Éditeur devait être engagée, le montant total et cumulé des indemnisations toutes causes confondues est expressément plafonné au montant des sommes effectivement payées par le Client au cours des <strong>douze (12) derniers mois</strong> précédant le fait générateur.
                </p>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-black text-white">Article 7. Droit Applicable, Médiation & Juridiction Compétente</h4>
                <p>
                  Les présentes CGV/CGU sont régies par le droit français. En cas de différend, les parties s'engagent à rechercher une solution amiable dans un délai de 30 jours (contact : <a href="mailto:contact@graffias.fr" className="text-amber-400 underline">contact@graffias.fr</a>). À défaut d'accord amiable, compétence expresse et exclusive est attribuée au <strong>Tribunal de Commerce de Rodez</strong>, nonobstant pluralité de défendeurs ou appel en garantie.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer avec Bouton Fermer */}
        <div className="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            Version 2.1 • Mise à jour réglementaire : Décembre 2026
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black shadow transition"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
