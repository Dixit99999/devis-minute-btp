import React, { useRef, useState } from 'react';
import type {
  ArtisanProfile,
  Invoice,
  InvoiceDueTerm,
  InvoicePaymentMethod,
} from '../types';
import {
  formatEuro,
  groupItemsByRoom,
  hasAnyRoomAssigned,
} from '../utils/calculator';
import {
  INVOICE_LEGAL_LATE_PAYMENT_CLAUSE,
  formatDateFR,
  getInvoiceTitle,
  todayISO,
} from '../utils/invoiceManager';
import {
  X,
  Download,
  MessageSquare,
  Send,
  Mail,
  CheckCircle2,
  Shield,
  CreditCard,
  User,
  MapPin,
  Receipt,
  Lock,
  Edit3,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

interface InvoicePDFModalProps {
  invoice: Invoice;
  artisan: ArtisanProfile;
  onClose: () => void;
  onUpdateDraft: (
    invoiceId: string,
    patch: {
      issueDate?: string;
      serviceDate?: string;
      dueTerm?: InvoiceDueTerm;
      notes?: string;
      itemDesignations?: Record<string, string>;
    }
  ) => void;
  onIssueInvoice: (invoiceId: string) => void;
  onMarkPaid: (
    invoiceId: string,
    paymentMethod: InvoicePaymentMethod,
    paidAt: string
  ) => void;
}

const PAYMENT_METHODS: InvoicePaymentMethod[] = ['Virement', 'Chèque', 'Espèces', 'CB'];

export const InvoicePDFModal: React.FC<InvoicePDFModalProps> = ({
  invoice,
  artisan,
  onClose,
  onUpdateDraft,
  onIssueInvoice,
  onMarkPaid,
}) => {
  const printRef = useRef<HTMLDivElement | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showPayPicker, setShowPayPicker] = useState(false);
  const [selectedPayMethod, setSelectedPayMethod] = useState<InvoicePaymentMethod>('Virement');
  const [selectedPaidAt, setSelectedPaidAt] = useState<string>(todayISO());
  const [showIssueConfirm, setShowIssueConfirm] = useState(false);

  const isDraft = invoice.status === 'draft';
  const isIssued = invoice.status === 'issued';
  const isPaid = invoice.status === 'paid';
  const isDeposit = invoice.type === 'deposit';
  const isBalance = invoice.type === 'balance';
  const isAutoEntrepreneur = invoice.isAutoEntrepreneur;

  const docTitle = getInvoiceTitle(invoice.type);
  const fullHeaderTitle = `${docTitle} N° ${invoice.invoiceNumber}`;

  const siteAddressFull =
    invoice.client.isSiteAddressDifferent && invoice.client.siteAddress
      ? `${invoice.client.siteAddress}, ${invoice.client.sitePostalCode || ''} ${invoice.client.siteCity || ''}`.trim()
      : invoice.client.address
      ? `${invoice.client.address}, ${invoice.client.postalCode} ${invoice.client.city}`.trim()
      : '';

  const hasRooms = !isDeposit && hasAnyRoomAssigned(invoice.items);
  const roomGroups = hasRooms ? groupItemsByRoom(invoice.items) : [];

  const legalFormDisplay =
    artisan.legalFormAndCapital?.trim() ||
    (isAutoEntrepreneur ? 'Entrepreneur Individuel (EI)' : '');

  const dueDateDisplay =
    invoice.dueDate === 'À réception' ? 'À réception' : formatDateFR(invoice.dueDate);

  const handleDownloadPDF = async () => {
    if (!printRef.current) return;
    setIsGenerating(true);

    try {
      const element = printRef.current;
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const imgWidth = 210;
      const pageHeight = 297;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const safeClient = (invoice.client.name || 'Client').replace(/\s+/g, '_');
      pdf.save(`FACTURE_${invoice.invoiceNumber}_${safeClient}.pdf`);
    } catch (err) {
      console.error('Erreur lors de la génération PDF Facture:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  const buildShareMessage = () => {
    const amountLabel = isBalance
      ? `Net à payer : ${formatEuro(invoice.netToPayTTC)} TTC (après déduction de l'acompte de ${formatEuro(invoice.deductedDepositTTC || 0)})`
      : `Montant : ${formatEuro(invoice.netToPayTTC)} ${isAutoEntrepreneur ? '(TVA non applicable, art. 293 B du CGI)' : 'TTC'}`;

    const ribLine = artisan.ribIban
      ? `\nCoordonnées bancaires pour virement :\nIBAN : ${artisan.ribIban}${artisan.ribBic ? ` • BIC : ${artisan.ribBic}` : ''}\nRéf. à indiquer : ${invoice.invoiceNumber}`
      : '';

    return `Bonjour ${invoice.client.name || ''},\n\nVeuillez trouver votre ${docTitle.toLowerCase()} n° ${invoice.invoiceNumber} (Réf. Devis ${invoice.quoteNumber}).\n${amountLabel}\nÉchéance : ${dueDateDisplay}${ribLine}\n\nCordialement,\n${artisan.companyName}${artisan.phone ? ` (${artisan.phone})` : ''}`;
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(buildShareMessage());
    const phone = (invoice.client.phone || '').replace(/[\s.-]/g, '');
    const cleanPhone = phone.startsWith('0') ? '33' + phone.substring(1) : phone;
    window.open(
      cleanPhone ? `https://wa.me/${cleanPhone}?text=${text}` : `https://wa.me/?text=${text}`,
      '_blank'
    );
  };

  const handleShareSMS = () => {
    const text = encodeURIComponent(buildShareMessage());
    window.open(`sms:${invoice.client.phone || ''}?body=${text}`, '_blank');
  };

  const handleShareGmail = () => {
    const to = encodeURIComponent((invoice.client.email || '').trim());
    const su = encodeURIComponent(
      `${docTitle} n° ${invoice.invoiceNumber} — ${artisan.companyName}`
    );
    const body = encodeURIComponent(buildShareMessage());
    window.open(
      `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}&body=${body}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleShareEmail = () => {
    const subject = encodeURIComponent(
      `${docTitle} n° ${invoice.invoiceNumber} — ${artisan.companyName}`
    );
    const body = encodeURIComponent(buildShareMessage());
    window.open(
      `mailto:${(invoice.client.email || '').trim()}?subject=${subject}&body=${body}`,
      '_blank'
    );
  };

  const handleConfirmPaid = () => {
    onMarkPaid(invoice.id, selectedPayMethod, selectedPaidAt);
    setShowPayPicker(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl my-2 sm:my-6 flex flex-col max-h-[94vh] overflow-hidden">
        {/* Header Modale (Contraste protégé en mode clair via .modal-dark-header) */}
        <div className="modal-dark-header p-3 sm:p-4 bg-slate-900 border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
              <h3 className="font-black text-white text-sm truncate">
                {fullHeaderTitle}
              </h3>

              {isDraft && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                  <Edit3 className="w-3 h-3" /> Brouillon modifiable
                </span>
              )}
              {isIssued && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/40 flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Émise • Verrouillée
                </span>
              )}
              {isPaid && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Payée ({invoice.paymentMethod})
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Barre d'actions rapides */}
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 flex-wrap">
            {isDraft && (
              <button
                type="button"
                onClick={() => setShowIssueConfirm(true)}
                className="col-span-2 sm:col-span-1 py-2 px-3.5 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition shadow"
              >
                <Lock className="w-3.5 h-3.5" />
                Valider et émettre la facture
              </button>
            )}

            {isIssued && (
              <button
                type="button"
                onClick={() => setShowPayPicker((v) => !v)}
                className="col-span-2 sm:col-span-1 py-2 px-3.5 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition shadow"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Marquer comme payée
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={isGenerating}
              className="py-2 px-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
            >
              <Download className="w-3.5 h-3.5" />
              {isGenerating ? 'Export...' : 'PDF A4'}
            </button>

            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              WhatsApp
            </button>

            <button
              type="button"
              onClick={handleShareSMS}
              className="py-2 px-3 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
            >
              <Send className="w-3.5 h-3.5" />
              SMS
            </button>

            <button
              type="button"
              onClick={handleShareGmail}
              className="py-2 px-3 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
              title="Envoyer via Gmail dans un nouvel onglet"
            >
              <Mail className="w-3.5 h-3.5" />
              Gmail
            </button>

            <button
              type="button"
              onClick={handleShareEmail}
              className="py-2 px-3 bg-slate-700 hover:bg-slate-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
              title="Ouvrir votre messagerie par défaut (Apple Mail, Outlook, mobile)"
            >
              <Mail className="w-3.5 h-3.5" />
              Autre Mail
            </button>
          </div>

          {/* Confirmation de verrouillage (Passage Draft -> Issued) */}
          {isDraft && showIssueConfirm && (
            <div className="p-3 bg-amber-500/15 border border-amber-500/40 rounded-xl text-xs text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p>
                  <strong>Verrouillage définitif :</strong> une fois émise, la facture{' '}
                  <span className="font-mono font-bold">{invoice.invoiceNumber}</span> sera en
                  lecture seule (montants, lignes et numéro non modifiables) et ne pourra pas être
                  supprimée.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowIssueConfirm(false)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onIssueInvoice(invoice.id);
                    setShowIssueConfirm(false);
                  }}
                  className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-black"
                >
                  Confirmer l'émission
                </button>
              </div>
            </div>
          )}

          {/* Sélecteur rapide "Marquer comme payée" (quand Issued) */}
          {isIssued && showPayPicker && (
            <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-200">
                  Enregistrer le règlement de {formatEuro(invoice.netToPayTTC)} :
                </span>
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-emerald-300" />
                  <input
                    type="date"
                    value={selectedPaidAt}
                    onChange={(e) => setSelectedPaidAt(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {PAYMENT_METHODS.map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setSelectedPayMethod(method)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        selectedPayMethod === method
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleConfirmPaid}
                  className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-black shadow"
                >
                  Confirmer le paiement
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Zone Scrollable */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-slate-950/60 space-y-4">
          {/* Panneau d'édition rapide (uniquement en Brouillon) */}
          {isDraft && (
            <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-amber-400 font-bold">
                <Edit3 className="w-4 h-4" />
                <span>Ajustements rapides avant émission (mode brouillon)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Date d'émission
                  </label>
                  <input
                    type="date"
                    value={invoice.issueDate}
                    onChange={(e) =>
                      onUpdateDraft(invoice.id, { issueDate: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:border-amber-400 outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Date de prestation / fin des travaux
                  </label>
                  <input
                    type="date"
                    value={invoice.serviceDate}
                    onChange={(e) =>
                      onUpdateDraft(invoice.id, { serviceDate: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:border-amber-400 outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Échéance de règlement
                  </label>
                  <select
                    value={invoice.dueTerm}
                    onChange={(e) =>
                      onUpdateDraft(invoice.id, {
                        dueTerm: e.target.value as InvoiceDueTerm,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:border-amber-400 outline-none"
                  >
                    <option value="receipt">À réception</option>
                    <option value="15d">À 15 jours ({formatDateFR(invoice.dueTerm === '15d' ? invoice.dueDate : '') || '+15j'})</option>
                    <option value="30d">À 30 jours ({formatDateFR(invoice.dueTerm === '30d' ? invoice.dueDate : '') || '+30j'})</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-300 block">
                  Libellés des lignes (éditables en brouillon) :
                </label>
                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                  {invoice.items.map((item) => (
                    <input
                      key={item.id}
                      type="text"
                      value={item.designation}
                      onChange={(e) =>
                        onUpdateDraft(invoice.id, {
                          itemDesignations: { [item.id]: e.target.value },
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-amber-400 outline-none"
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* APERÇU ÉCRAN RESPONSIVE */}
          <div className="bg-white text-slate-900 rounded-2xl shadow-xl overflow-hidden border border-slate-200 max-w-2xl mx-auto">
            {/* Bandeau Entreprise & Titre Facture */}
            <div className="p-4 sm:p-6 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-4 border-emerald-500">
              <div className="space-y-1">
                {artisan.logoUrl && (
                  <img
                    src={artisan.logoUrl}
                    alt="Logo"
                    className="h-10 sm:h-12 w-auto object-contain rounded bg-white p-1 mb-2"
                  />
                )}
                <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
                  {artisan.companyName}
                </h1>
                <p className="text-xs font-bold text-amber-400">{artisan.trade}</p>
                {legalFormDisplay && (
                  <p className="text-[11px] text-slate-200 font-semibold">{legalFormDisplay}</p>
                )}
                <p className="text-[11px] text-slate-300">
                  {artisan.address}, {artisan.postalCode} {artisan.city}
                </p>
                <p className="text-[11px] text-slate-300">
                  Tél : {artisan.phone}
                  {artisan.email ? ` • ${artisan.email}` : ''}
                </p>
                <p className="text-[10px] text-slate-400 font-mono">
                  SIRET : {artisan.siret}
                  {artisan.rcsOrRma ? ` • ${artisan.rcsOrRma}` : ''}
                  {!isAutoEntrepreneur && artisan.tvaIntra ? ` • TVA : ${artisan.tvaIntra}` : ''}
                </p>
              </div>

              <div className="sm:text-right bg-slate-800/80 p-3 rounded-xl border border-slate-700 shrink-0 space-y-1">
                <div className="text-sm sm:text-base font-black text-emerald-400 tracking-wide">
                  {docTitle}
                </div>
                <div className="font-mono text-xs sm:text-sm font-bold text-white">
                  N° {invoice.invoiceNumber}
                </div>
                <div className="text-[11px] font-semibold text-amber-300">
                  Réf. Devis : {invoice.quoteNumber}
                </div>
                <div className="text-[10px] text-slate-300 pt-1 border-t border-slate-700/80 space-y-0.5">
                  <div>Émise le : {formatDateFR(invoice.issueDate)}</div>
                  <div>Prestation / Travaux : {formatDateFR(invoice.serviceDate)}</div>
                  <div>Échéance : {dueDateDisplay}</div>
                </div>
              </div>
            </div>

            {/* Tampon FACTURE ACQUITTÉE (si payée) */}
            {isPaid && (
              <div className="mx-4 sm:mx-6 mt-4 p-2.5 bg-emerald-50 border-2 border-emerald-500/60 rounded-xl flex items-center justify-center gap-2 text-emerald-800 text-xs font-black tracking-wide uppercase">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  FACTURE ACQUITTÉE le {formatDateFR(invoice.paidAt || invoice.issueDate)} (
                  {invoice.paymentMethod || 'Virement'})
                </span>
              </div>
            )}

            <div className="p-4 sm:p-6 space-y-5">
              {/* Bloc Client & Chantier */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <User className="w-3 h-3 text-emerald-600" />
                    Client facturé
                  </div>
                  <p className="font-bold text-slate-900 text-sm">
                    {invoice.client.name || 'Client Particulier'}
                  </p>
                  {invoice.client.address && (
                    <p className="text-slate-600">
                      {invoice.client.address}, {invoice.client.postalCode} {invoice.client.city}
                    </p>
                  )}
                  {invoice.client.phone && (
                    <p className="text-slate-600">Tél : {invoice.client.phone}</p>
                  )}
                  {invoice.client.email && (
                    <p className="text-slate-600">Email : {invoice.client.email}</p>
                  )}
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <MapPin className="w-3 h-3 text-emerald-600" />
                    Lieu d'exécution des travaux
                  </div>
                  <p className="font-semibold text-slate-800">
                    {siteAddressFull || 'Même adresse que le client'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Date de réalisation : <strong>{formatDateFR(invoice.serviceDate)}</strong>
                  </p>
                </div>
              </div>

              {/* Détail des Prestations (Zones v12 identiques pour Solde/Finale, lignes claires pour Acompte) */}
              <div className="space-y-2">
                <h4 className="text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  {isDeposit ? "Détail de l'acompte" : 'Détail des Prestations'}
                </h4>

                <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                  {hasRooms ? (
                    <div className="divide-y divide-slate-200">
                      {roomGroups.map((group) => (
                        <div key={group.roomName} className="bg-white">
                          <div
                            className={`px-3 py-1.5 flex items-center justify-between border-b border-slate-200 ${
                              group.isUncategorized ? 'bg-slate-100/80' : 'bg-amber-50/70'
                            }`}
                          >
                            <span
                              className={`text-[11px] font-black uppercase tracking-wide ${
                                group.isUncategorized ? 'text-slate-600' : 'text-amber-800'
                              }`}
                            >
                              {group.roomName}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-slate-700">
                              Sous-total HT : {formatEuro(group.totalHT)}
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {group.items.map((item) => (
                              <div
                                key={item.id}
                                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                              >
                                <div className="flex-1 min-w-0">
                                  <p className="font-semibold text-slate-900">{item.designation}</p>
                                  <p className="text-[10px] text-slate-500 mt-0.5">
                                    {item.quantity} {item.unit} × {formatEuro(item.unitPriceHT)} HT
                                    {!isAutoEntrepreneur && ` • TVA ${item.vatRate}%`}
                                  </p>
                                </div>
                                <div className="font-mono font-bold text-slate-900 text-right shrink-0">
                                  {formatEuro((item.quantity || 0) * (item.unitPriceHT || 0))} HT
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {invoice.items.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-slate-900">{item.designation}</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              {item.quantity} {item.unit} × {formatEuro(item.unitPriceHT)} HT
                              {!isAutoEntrepreneur && ` • TVA ${item.vatRate}%`}
                            </p>
                          </div>
                          <div className="font-mono font-bold text-slate-900 text-right shrink-0">
                            {formatEuro((item.quantity || 0) * (item.unitPriceHT || 0))} HT
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Ventilation TVA & Totaux */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                    {isAutoEntrepreneur ? 'Régime de TVA' : 'Ventilation TVA'}
                  </span>
                  {isAutoEntrepreneur ? (
                    <p className="text-xs font-bold text-slate-700">
                      TVA non applicable, art. 293 B du CGI.
                    </p>
                  ) : (
                    <div className="space-y-1 text-xs">
                      {Object.entries(invoice.vatBreakdown || {}).map(([rate, vals]) => {
                        if (!vals || vals.baseHT <= 0) return null;
                        return (
                          <div key={rate} className="flex justify-between text-slate-700">
                            <span>TVA {rate}% (Base {formatEuro(vals.baseHT)})</span>
                            <span className="font-mono font-semibold">
                              {formatEuro(vals.vatAmount)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Encadré Totaux */}
                <div className="p-4 bg-slate-900 text-white rounded-xl space-y-1.5 shadow-md">
                  {invoice.discountAmountHT > 0 && (
                    <>
                      <div className="flex justify-between text-xs text-slate-400">
                        <span>Total Brut HT :</span>
                        <span className="font-mono">{formatEuro(invoice.totalBrutHT)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-rose-400 font-semibold">
                        <span>
                          Remise commerciale (
                          {invoice.discountType === 'percent'
                            ? `-${invoice.discountValue}%`
                            : `-${formatEuro(invoice.discountValue)}`}
                          ) :
                        </span>
                        <span className="font-mono">-{formatEuro(invoice.discountAmountHT)} HT</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>{isAutoEntrepreneur ? 'Total HT :' : 'Total Net HT :'}</span>
                    <span className="font-mono font-bold">{formatEuro(invoice.totalHT)}</span>
                  </div>
                  {!isAutoEntrepreneur && (
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>Total TVA :</span>
                      <span className="font-mono font-bold">{formatEuro(invoice.totalTVA)}</span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-slate-700 flex justify-between items-baseline">
                    <span className="text-xs font-bold uppercase text-slate-200">
                      {isBalance ? 'Total Devis TTC :' : isAutoEntrepreneur ? 'Total Net :' : 'Total TTC :'}
                    </span>
                    <span className="text-base font-mono font-black text-white">
                      {formatEuro(invoice.totalTTC)}
                    </span>
                  </div>

                  {/* Déduction acompte déjà facturé (Facture de Solde) */}
                  {isBalance && (invoice.deductedDepositTTC || 0) > 0 && (
                    <div className="pt-2 border-t border-slate-700 space-y-2">
                      <div className="text-[11px] text-amber-200 flex justify-between gap-2">
                        <span>
                          Déduction acompte déjà facturé (Facture{' '}
                          {invoice.deductedDepositInvoiceNumber} du{' '}
                          {formatDateFR(invoice.deductedDepositInvoiceDate)}) :
                        </span>
                        <span className="font-mono font-bold shrink-0">
                          - {formatEuro(invoice.deductedDepositTTC || 0)} TTC
                        </span>
                      </div>
                      <div className="p-2.5 bg-emerald-500/20 border border-emerald-400/50 rounded-lg flex justify-between items-baseline">
                        <span className="text-xs font-black uppercase text-emerald-300">
                          NET À PAYER TTC :
                        </span>
                        <span className="text-lg font-mono font-black text-emerald-300">
                          {formatEuro(invoice.netToPayTTC)}
                        </span>
                      </div>
                    </div>
                  )}

                  {!isBalance && (
                    <div className="pt-2 border-t border-emerald-500/40 flex justify-between items-baseline">
                      <span className="text-xs font-black uppercase text-emerald-400">
                        NET À PAYER {isAutoEntrepreneur ? '' : 'TTC '} :
                      </span>
                      <span className="text-lg font-mono font-black text-emerald-400">
                        {formatEuro(invoice.netToPayTTC)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Bloc Règlement & Coordonnées Bancaires */}
              <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 text-[11px] text-slate-700 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-blue-900">
                  <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                  Modalités de règlement (Échéance : {dueDateDisplay})
                </div>
                {artisan.ribIban ? (
                  <>
                    <div className="font-mono text-xs font-semibold text-slate-900 break-all">
                      IBAN : {artisan.ribIban}
                      {artisan.ribBic ? ` • BIC : ${artisan.ribBic}` : ''}
                    </div>
                    <p className="text-[10px] text-slate-600">
                      Règlement par virement bancaire en indiquant la référence{' '}
                      <strong>{invoice.invoiceNumber}</strong> dans le libellé.
                    </p>
                  </>
                ) : (
                  <p className="text-[10px] text-slate-600">
                    Règlement par virement, chèque ou carte bancaire. Référence :{' '}
                    <strong>{invoice.invoiceNumber}</strong>.
                  </p>
                )}
              </div>

              {/* Mentions Légales Obligatoires de Facturation */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[10px] text-slate-600 space-y-1.5 leading-relaxed">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Shield className="w-3.5 h-3.5 text-emerald-600" />
                  Mentions Légales Obligatoires de Facturation :
                </div>
                <p>
                  <strong>{artisan.companyName}</strong>
                  {legalFormDisplay ? ` — ${legalFormDisplay}` : ''} • SIRET : {artisan.siret}
                  {artisan.rcsOrRma ? ` • ${artisan.rcsOrRma}` : ''}
                  {isAutoEntrepreneur
                    ? ' • TVA non applicable, art. 293 B du CGI'
                    : artisan.tvaIntra
                    ? ` • N° TVA intracommunautaire : ${artisan.tvaIntra}`
                    : ''}
                  .
                </p>
                <p>
                  <strong>Assurance Décennale & RCP :</strong> {artisan.decennaleCompany}
                  {artisan.decennaleAddress ? ` — ${artisan.decennaleAddress}` : ''} • Police n°{' '}
                  <strong>{artisan.decennalePoliceNumber}</strong> • Zone couverte :{' '}
                  {artisan.decennaleCoverageArea || 'France métropolitaine'}.
                </p>
                <p className="font-medium text-slate-700 pt-1 border-t border-slate-200">
                  {INVOICE_LEGAL_LATE_PAYMENT_CLAUSE}
                </p>
              </div>
            </div>
          </div>

          {/* ============================================================== */}
          {/* DOCUMENT A4 OFFICIEL POUR CAPTURE PDF (Hors-écran haute rés.)  */}
          {/* ============================================================== */}
          <div className="fixed -left-[9999px] top-0 pointer-events-none">
            <div
              ref={printRef}
              className="bg-white text-slate-900 p-10 w-[794px] min-h-[1123px] font-sans relative flex flex-col justify-between"
            >
              <div>
                {/* En-tête A4 */}
                <div className="flex justify-between items-start border-b-2 border-slate-900 pb-5 mb-6">
                  <div>
                    {artisan.logoUrl && (
                      <img
                        src={artisan.logoUrl}
                        alt="Logo"
                        className="h-14 w-auto object-contain mb-2"
                      />
                    )}
                    <h1 className="text-2xl font-black uppercase text-slate-900">
                      {artisan.companyName}
                    </h1>
                    <p className="text-xs font-bold text-amber-600">{artisan.trade}</p>
                    {legalFormDisplay && (
                      <p className="text-[11px] font-semibold text-slate-700 mt-0.5">
                        {legalFormDisplay}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-600 mt-1">
                      {artisan.address}, {artisan.postalCode} {artisan.city}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Tél : {artisan.phone} • Email : {artisan.email}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1 font-mono">
                      SIRET : {artisan.siret}
                      {artisan.rcsOrRma ? ` • ${artisan.rcsOrRma}` : ''}
                      {!isAutoEntrepreneur && artisan.tvaIntra
                        ? ` • TVA : ${artisan.tvaIntra}`
                        : ''}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="inline-block bg-slate-900 text-white px-4 py-2.5 rounded">
                      <span className="text-base font-black block tracking-wide text-emerald-400">
                        {docTitle}
                      </span>
                      <span className="font-mono text-sm font-bold block">
                        N° {invoice.invoiceNumber}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-800 mt-2">
                      Réf. Devis : {invoice.quoteNumber}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Date d'émission : <strong>{formatDateFR(invoice.issueDate)}</strong>
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Date de prestation : <strong>{formatDateFR(invoice.serviceDate)}</strong>
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Échéance : <strong>{dueDateDisplay}</strong>
                    </p>
                  </div>
                </div>

                {/* Tampon FACTURE ACQUITTÉE A4 */}
                {isPaid && (
                  <div className="mb-5 py-2 px-4 bg-emerald-50 border-2 border-emerald-600 rounded text-center text-emerald-800 text-xs font-black uppercase tracking-wider">
                    FACTURE ACQUITTÉE le {formatDateFR(invoice.paidAt || invoice.issueDate)} (
                    {invoice.paymentMethod || 'Virement'})
                  </div>
                )}

                {/* Bloc Client & Chantier A4 */}
                <div className="grid grid-cols-2 gap-6 mb-6">
                  <div className="bg-slate-50 p-4 rounded border border-slate-200 text-xs">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                      Client facturé
                    </span>
                    <p className="font-bold text-sm text-slate-900">
                      {invoice.client.name || 'Client Particulier'}
                    </p>
                    {invoice.client.address && (
                      <p className="text-slate-600">
                        {invoice.client.address}, {invoice.client.postalCode} {invoice.client.city}
                      </p>
                    )}
                    {invoice.client.phone && (
                      <p className="text-slate-600">Tél : {invoice.client.phone}</p>
                    )}
                    {invoice.client.email && (
                      <p className="text-slate-600">Email : {invoice.client.email}</p>
                    )}
                  </div>

                  <div className="bg-slate-50 p-4 rounded border border-slate-200 text-xs">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                      Lieu d'exécution des travaux
                    </span>
                    <p className="font-bold text-slate-900">
                      {siteAddressFull || 'Même adresse que le client'}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Référence devis accepté : <strong>{invoice.quoteNumber}</strong>
                    </p>
                  </div>
                </div>

                {/* Tableau Prestations A4 (Groupement zones identique à calculator.ts) */}
                <div className="mb-6">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-white text-[10px] uppercase">
                        <th className="py-2 px-3">Désignation des prestations</th>
                        <th className="py-2 px-2 text-center w-16">Qté</th>
                        <th className="py-2 px-2 text-right w-24">P.U. HT</th>
                        {!isAutoEntrepreneur && (
                          <th className="py-2 px-2 text-center w-14">TVA</th>
                        )}
                        <th className="py-2 px-3 text-right w-24">Total HT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 border border-slate-200">
                      {hasRooms
                        ? roomGroups.map((group) => (
                            <React.Fragment key={group.roomName}>
                              <tr
                                className={
                                  group.isUncategorized
                                    ? 'bg-slate-100 border-t-2 border-slate-300'
                                    : 'bg-amber-50 border-t-2 border-amber-300'
                                }
                              >
                                <td
                                  colSpan={isAutoEntrepreneur ? 3 : 4}
                                  className={`py-2 px-3 font-black text-[11px] uppercase tracking-wide ${
                                    group.isUncategorized ? 'text-slate-700' : 'text-amber-900'
                                  }`}
                                >
                                  {group.roomName}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-[11px] text-slate-800 whitespace-nowrap">
                                  Sous-total : {formatEuro(group.totalHT)} HT
                                </td>
                              </tr>
                              {group.items.map((item) => (
                                <tr key={item.id} className="bg-white">
                                  <td className="py-2 px-3 font-medium text-slate-900">
                                    {item.designation}
                                  </td>
                                  <td className="py-2 px-2 text-center font-mono text-slate-600">
                                    {item.quantity} {item.unit}
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono text-slate-600">
                                    {formatEuro(item.unitPriceHT)}
                                  </td>
                                  {!isAutoEntrepreneur && (
                                    <td className="py-2 px-2 text-center font-mono text-slate-500">
                                      {item.vatRate}%
                                    </td>
                                  )}
                                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                    {formatEuro((item.quantity || 0) * (item.unitPriceHT || 0))}
                                  </td>
                                </tr>
                              ))}
                            </React.Fragment>
                          ))
                        : invoice.items.map((item) => (
                            <tr key={item.id} className="bg-white">
                              <td className="py-2 px-3 font-medium text-slate-900">
                                {item.designation}
                              </td>
                              <td className="py-2 px-2 text-center font-mono text-slate-600">
                                {item.quantity} {item.unit}
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-slate-600">
                                {formatEuro(item.unitPriceHT)}
                              </td>
                              {!isAutoEntrepreneur && (
                                <td className="py-2 px-2 text-center font-mono text-slate-500">
                                  {item.vatRate}%
                                </td>
                              )}
                              <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                {formatEuro((item.quantity || 0) * (item.unitPriceHT || 0))}
                              </td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>

                {/* Totaux & Ventilation TVA A4 */}
                <div className="grid grid-cols-2 gap-6 mb-6">
                  <div className="bg-slate-50 p-3 rounded border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                      {isAutoEntrepreneur ? 'Régime fiscal' : 'Ventilation TVA'}
                    </span>
                    {isAutoEntrepreneur ? (
                      <p className="text-xs font-bold text-slate-800">
                        TVA non applicable, art. 293 B du CGI.
                      </p>
                    ) : (
                      <table className="w-full text-[10px]">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-1 text-left">Taux</th>
                            <th className="py-1 text-right">Base HT</th>
                            <th className="py-1 text-right">Montant TVA</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(invoice.vatBreakdown || {}).map(([rate, vals]) => {
                            if (!vals || vals.baseHT <= 0) return null;
                            return (
                              <tr key={rate}>
                                <td className="py-1 font-bold">{rate}%</td>
                                <td className="py-1 text-right font-mono">
                                  {formatEuro(vals.baseHT)}
                                </td>
                                <td className="py-1 text-right font-mono font-bold">
                                  {formatEuro(vals.vatAmount)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div className="bg-slate-900 text-white p-4 rounded space-y-1.5 text-xs">
                    {invoice.discountAmountHT > 0 && (
                      <>
                        <div className="flex justify-between text-slate-400">
                          <span>Total Brut HT :</span>
                          <span className="font-mono">{formatEuro(invoice.totalBrutHT)}</span>
                        </div>
                        <div className="flex justify-between text-rose-400 font-semibold">
                          <span>Remise commerciale :</span>
                          <span className="font-mono">
                            -{formatEuro(invoice.discountAmountHT)} HT
                          </span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-slate-300">
                      <span>Total Net HT :</span>
                      <span className="font-mono font-bold">{formatEuro(invoice.totalHT)}</span>
                    </div>
                    {!isAutoEntrepreneur && (
                      <div className="flex justify-between text-slate-300">
                        <span>Total TVA :</span>
                        <span className="font-mono font-bold">{formatEuro(invoice.totalTVA)}</span>
                      </div>
                    )}
                    <div className="pt-1.5 border-t border-slate-700 flex justify-between font-bold">
                      <span>{isBalance ? 'Total Devis TTC :' : 'Total TTC :'}</span>
                      <span className="font-mono">{formatEuro(invoice.totalTTC)}</span>
                    </div>

                    {isBalance && (invoice.deductedDepositTTC || 0) > 0 && (
                      <div className="pt-1.5 border-t border-slate-700 text-[10px] text-amber-200 flex justify-between gap-2">
                        <span>
                          Déduction acompte déjà facturé (Facture{' '}
                          {invoice.deductedDepositInvoiceNumber} du{' '}
                          {formatDateFR(invoice.deductedDepositInvoiceDate)}) :
                        </span>
                        <span className="font-mono font-bold whitespace-nowrap">
                          - {formatEuro(invoice.deductedDepositTTC || 0)} TTC
                        </span>
                      </div>
                    )}

                    <div className="mt-2 pt-2 border-t border-emerald-500/50 flex justify-between items-baseline text-emerald-400 font-black">
                      <span className="text-xs uppercase">NET À PAYER TTC :</span>
                      <span className="text-base font-mono">
                        {formatEuro(invoice.netToPayTTC)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bloc Règlement A4 */}
                <div className="p-3.5 bg-blue-50 border border-blue-200 rounded text-[10px] text-slate-700 mb-5">
                  <p className="font-bold text-blue-900 uppercase mb-1">
                    Règlement & Coordonnées Bancaires — Échéance : {dueDateDisplay}
                  </p>
                  {artisan.ribIban ? (
                    <p className="font-mono text-xs font-bold text-slate-900">
                      IBAN : {artisan.ribIban}
                      {artisan.ribBic ? ` • BIC : ${artisan.ribBic}` : ''}
                    </p>
                  ) : null}
                  <p className="mt-0.5 text-slate-600">
                    Merci de rappeler la référence <strong>{invoice.invoiceNumber}</strong> lors de
                    votre règlement.
                  </p>
                </div>
              </div>

              {/* Pied de Page Légal Compact A4 (Sans cadre signature ni Devis gratuit) */}
              <div className="pt-3 border-t border-slate-300 text-[9px] text-slate-500 space-y-1 leading-snug">
                <p>
                  <strong>{artisan.companyName}</strong>
                  {legalFormDisplay ? ` — ${legalFormDisplay}` : ''} • SIRET : {artisan.siret}
                  {artisan.rcsOrRma ? ` • ${artisan.rcsOrRma}` : ''}
                  {isAutoEntrepreneur
                    ? ' • TVA non applicable, art. 293 B du CGI'
                    : artisan.tvaIntra
                    ? ` • TVA Intra : ${artisan.tvaIntra}`
                    : ''}{' '}
                  • Assurance Décennale : {artisan.decennaleCompany}
                  {artisan.decennaleAddress ? ` (${artisan.decennaleAddress})` : ''} — Police n°{' '}
                  {artisan.decennalePoliceNumber} — Zone :{' '}
                  {artisan.decennaleCoverageArea || 'France métropolitaine'}.
                </p>
                <p className="text-slate-600 font-medium">{INVOICE_LEGAL_LATE_PAYMENT_CLAUSE}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
