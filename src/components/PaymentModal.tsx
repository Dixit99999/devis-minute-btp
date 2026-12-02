import React, { useState, useEffect } from 'react';
import type { Quote, ArtisanProfile } from '../types';
import { formatEuro } from '../utils/calculator';
import {
  X,
  Building2,
  QrCode,
  CheckCircle,
  Copy,
  Check,
  Banknote,
  Send,
  MessageSquare,
  Link2,
  Calendar,
  ExternalLink,
  Settings,
} from 'lucide-react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';

export interface DepositPaymentDetails {
  method: 'virement' | 'cheque' | 'especes' | 'cb_tpe';
  paidAt: string;
}

interface PaymentModalProps {
  quote: Quote;
  artisan: ArtisanProfile;
  onPaymentSuccess: (quoteId: string, details: DepositPaymentDetails) => void;
  onClose: () => void;
  onOpenSettings?: () => void;
}

const METHOD_LABELS: Record<DepositPaymentDetails['method'], string> = {
  virement: 'Virement bancaire',
  cheque: 'Chèque',
  especes: 'Espèces',
  cb_tpe: 'CB sur TPE externe',
};

export const PaymentModal: React.FC<PaymentModalProps> = ({
  quote,
  artisan,
  onPaymentSuccess,
  onClose,
  onOpenSettings,
}) => {
  const [selectedTab, setSelectedTab] = useState<'virement' | 'link' | 'manual'>('virement');
  const [copiedKey, setCopiedKey] = useState<'iban' | 'link' | null>(null);
  const [manualMethod, setManualMethod] = useState<DepositPaymentDetails['method']>('virement');
  const [paidDate, setPaidDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [isPaid, setIsPaid] = useState(quote.status === 'acompte_paye');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<boolean>(false);

  const externalLink = (artisan.externalPaymentLink || '').trim();
  const hasExternalLink = /^https?:\/\//i.test(externalLink);
  const cleanIban = (artisan.ribIban || '').trim();
  const cleanBic = (artisan.ribBic || '').trim();

  // Génération locale réelle du QR Code (aucune API externe, fonctionne même hors-ligne)
  useEffect(() => {
    let cancelled = false;
    if (!hasExternalLink) {
      setQrDataUrl('');
      setQrError(false);
      return;
    }

    QRCode.toDataURL(externalLink, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          setQrError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl('');
          setQrError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [externalLink, hasExternalLink]);

  const formatPhoneForWa = (phone: string) => {
    const digits = (phone || '').replace(/[\s.-]/g, '');
    return digits.startsWith('0') ? '33' + digits.substring(1) : digits;
  };

  const handleCopy = (value: string, key: 'iban' | 'link') => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const buildRibMessage = () =>
    `Bonjour ${quote.client.name || ''},\n\nVoici nos coordonnées bancaires pour le règlement de l'acompte de ${formatEuro(
      quote.depositAmountTTC
    )} TTC (Devis n° ${quote.number} — ${artisan.companyName}) :\n\nIBAN : ${cleanIban}${
      cleanBic ? `\nBIC : ${cleanBic}` : ''
    }\nRéférence à indiquer : Devis ${quote.number}\n\nMerci de votre confiance,\n${artisan.companyName}`;

  const handleSendRibSMS = () => {
    window.open(`sms:${quote.client.phone || ''}?body=${encodeURIComponent(buildRibMessage())}`, '_blank');
  };

  const handleSendRibWhatsApp = () => {
    const waPhone = formatPhoneForWa(quote.client.phone || '');
    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(buildRibMessage())}`
      : `https://wa.me/?text=${encodeURIComponent(buildRibMessage())}`;
    window.open(url, '_blank');
  };

  const buildLinkMessage = () =>
    `Bonjour ${quote.client.name || ''},\n\nVoici le lien pour régler votre acompte de ${formatEuro(
      quote.depositAmountTTC
    )} TTC concernant le devis n° ${quote.number} (${artisan.companyName}) :\n${externalLink}\n\nMerci de votre confiance,\n${artisan.companyName}`;

  const handleSendLinkSMS = () => {
    window.open(`sms:${quote.client.phone || ''}?body=${encodeURIComponent(buildLinkMessage())}`, '_blank');
  };

  const handleSendLinkWhatsApp = () => {
    const waPhone = formatPhoneForWa(quote.client.phone || '');
    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(buildLinkMessage())}`
      : `https://wa.me/?text=${encodeURIComponent(buildLinkMessage())}`;
    window.open(url, '_blank');
  };

  const handleConfirmManualPayment = () => {
    const formattedDate = paidDate
      ? new Date(paidDate + 'T00:00:00').toLocaleDateString('fr-FR')
      : new Date().toLocaleDateString('fr-FR');
    setIsPaid(true);
    confetti({
      particleCount: 100,
      spread: 75,
      origin: { y: 0.55 },
    });
    onPaymentSuccess(quote.id, {
      method: manualMethod,
      paidAt: formattedDate,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Bleu Nuit haute lisibilité (texte blanc garanti en mode clair comme en mode sombre) */}
        <div className="modal-dark-header p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-500 text-slate-950 rounded-xl shadow">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-white text-sm">
                Règlement & Suivi d'Acompte
              </h3>
              <p className="text-[11px] text-slate-300">
                Devis {quote.number} • {quote.client.name || 'Client'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Scrollable */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs custom-scrollbar">
          {/* Bloc Montant de l'acompte */}
          <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-2xl p-4 text-center space-y-1">
            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider block">
              Montant de l'Acompte ({quote.depositPercent}% à la commande)
            </span>
            <div className="text-3xl font-mono font-black text-amber-700 dark:text-amber-400">
              {formatEuro(quote.depositAmountTTC)}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Total du devis : {formatEuro(quote.totalTTC)} TTC • Solde restant :{' '}
              {formatEuro(Math.max(0, quote.totalTTC - quote.depositAmountTTC))} TTC
            </p>
          </div>

          {isPaid ? (
            <div className="p-6 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 rounded-2xl text-center space-y-3 animate-in zoom-in-95">
              <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto shadow">
                <CheckCircle className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-base font-black text-emerald-800 dark:text-emerald-400">
                  Acompte marqué comme encaissé !
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                  Statut commercial enregistré
                  {quote.depositPaidMethod ? ` (${METHOD_LABELS[quote.depositPaidMethod]})` : ''}
                  {quote.depositPaidAt ? ` le ${quote.depositPaidAt}` : ''}.
                </p>
              </div>
              <div className="pt-2 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPaid(false)}
                  className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-bold rounded-xl text-xs transition"
                >
                  Voir les options
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition shadow"
                >
                  Fermer
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* 3 Onglets Réels & Fonctionnels */}
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedTab('virement')}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 transition cursor-pointer ${
                    selectedTab === 'virement'
                      ? 'bg-amber-500 text-slate-950 font-black shadow'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Building2 className="w-4 h-4" />
                  <span>Virement bancaire</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTab('link')}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 transition cursor-pointer ${
                    selectedTab === 'link'
                      ? 'bg-amber-500 text-slate-950 font-black shadow'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  <span>Lien de paiement</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTab('manual')}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 transition cursor-pointer ${
                    selectedTab === 'manual'
                      ? 'bg-amber-500 text-slate-950 font-black shadow'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                  <span>Suivi manuel</span>
                </button>
              </div>

              {/* Onglet 1 : Virement bancaire (RIB / IBAN / BIC réel) */}
              {selectedTab === 'virement' && (
                <div className="bg-slate-50 dark:bg-slate-950/70 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3.5 animate-in fade-in">
                  {cleanIban ? (
                    <>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            Coordonnées bancaires ({artisan.companyName})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(cleanIban, 'iban')}
                            className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                          >
                            {copiedKey === 'iban' ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                IBAN copié
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copier l'IBAN
                              </>
                            )}
                          </button>
                        </div>

                        <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1 font-mono">
                          <p className="text-xs font-black text-slate-900 dark:text-white break-all">
                            IBAN : {cleanIban}
                          </p>
                          {cleanBic && (
                            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              BIC : {cleanBic}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-500 pt-1">
                            Réf. virement conseillée : Devis {quote.number}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleSendRibSMS}
                          className="py-2.5 px-3 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Envoyer le RIB par SMS
                        </button>
                        <button
                          type="button"
                          onClick={handleSendRibWhatsApp}
                          className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Envoyer le RIB par WhatsApp
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="text-center py-4 space-y-2.5">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Aucun IBAN renseigné dans votre Profil artisan.
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Renseignez votre IBAN / BIC dans l'onglet Profil pour l'afficher ici et sur vos devis.
                      </p>
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSettings();
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs transition"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          Compléter mon Profil
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Onglet 2 : Lien de paiement externe de l'artisan + vrai QR Code local */}
              {selectedTab === 'link' && (
                <div className="bg-slate-50 dark:bg-slate-950/70 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3.5 animate-in fade-in">
                  {hasExternalLink ? (
                    <>
                      <div className="text-center space-y-2.5">
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          QR Code généré localement vers votre lien d'encaissement externe :
                        </p>

                        {qrDataUrl && !qrError ? (
                          <div className="p-3 bg-white rounded-2xl inline-block shadow-md border-2 border-amber-400/50">
                            <img
                              src={qrDataUrl}
                              alt="QR Code Lien de paiement artisan"
                              className="w-44 h-44 object-contain"
                            />
                          </div>
                        ) : (
                          <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 text-xs">
                            Impossible de générer le QR Code pour cette URL.
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
                        <Link2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 ml-1" />
                        <input
                          type="text"
                          readOnly
                          value={externalLink}
                          className="bg-transparent text-[11px] text-slate-700 dark:text-slate-300 font-mono flex-1 outline-none truncate"
                        />
                        <button
                          type="button"
                          onClick={() => handleCopy(externalLink, 'link')}
                          className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition shrink-0 cursor-pointer"
                        >
                          {copiedKey === 'link' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedKey === 'link' ? 'Copié' : 'Copier'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleSendLinkSMS}
                          className="py-2.5 px-3 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Envoyer par SMS
                        </button>
                        <button
                          type="button"
                          onClick={handleSendLinkWhatsApp}
                          className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          WhatsApp
                        </button>
                      </div>

                      <div className="text-center">
                        <a
                          href={externalLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 hover:underline"
                        >
                          Ouvrir le lien dans le navigateur <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </>
                  ) : (
                    <div className="text-center py-4 space-y-2.5">
                      <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
                        <Link2 className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Aucun lien d'encaissement externe configuré
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
                        Si vous utilisez <strong>SumUp, Stripe, Paylib ou Wero</strong>, ajoutez votre lien personnel dans votre <strong>Profil artisan</strong> : un QR Code local prêt à scanner s'affichera automatiquement ici.
                      </p>
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSettings();
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs transition shadow"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          Ajouter mon lien dans le Profil
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Onglet 3 : Suivi manuel (Virement / Chèque / Espèces / CB sur TPE externe + date) */}
              {selectedTab === 'manual' && (
                <div className="bg-slate-50 dark:bg-slate-950/70 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3.5 animate-in fade-in">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-xs block mb-2">
                      Mode d'encaissement constaté :
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'virement', label: '🏦 Virement' },
                          { id: 'cheque', label: '✍️ Chèque' },
                          { id: 'especes', label: '💶 Espèces' },
                          { id: 'cb_tpe', label: '💳 CB sur TPE externe' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setManualMethod(m.id)}
                          className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            manualMethod === m.id
                              ? 'bg-amber-500 text-slate-950 border-amber-600 font-black shadow-xs'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-800 hover:border-amber-400'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1">
                      <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      Date d'encaissement :
                    </label>
                    <input
                      type="date"
                      value={paidDate}
                      onChange={(e) => setPaidDate(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono outline-none focus:border-amber-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmManualPayment}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl transition shadow flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle className="w-4 h-4" />
                    Marquer l'acompte comme encaissé ({formatEuro(quote.depositAmountTTC)})
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
          <span className="text-[10px] text-slate-500">
            {artisan.companyName} • SIRET {artisan.siret}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
