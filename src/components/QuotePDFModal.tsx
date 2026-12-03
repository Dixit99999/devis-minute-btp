import React, { useRef, useState } from 'react';
import type { Quote, ArtisanProfile, Invoice, InvoiceType } from '../types';
import { formatEuro, groupItemsByRoom, hasAnyRoomAssigned } from '../utils/calculator';
import { getQuoteInvoicingOptions } from '../utils/invoiceManager';
import {
  X,
  Download,
  MessageSquare,
  Send,
  CheckCircle2,
  Shield,
  FileText,
  CreditCard,
  User,
  MapPin,
  Receipt,
  Camera,
  Share2,
  RotateCcw,
} from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { ShareModal } from './ShareModal';

interface QuotePDFModalProps {
  quote: Quote;
  artisan: ArtisanProfile;
  invoices?: Invoice[];
  onClose: () => void;
  onOpenPayment?: () => void;
  onOpenClientSign?: () => void;
  onCreateInvoice?: (quote: Quote, type: InvoiceType) => void;
  onOpenInvoice?: (invoice: Invoice) => void;
  onConvertToInvoice?: (type: 'acompte' | 'solde') => void;
  onCreateCreditNote?: (quote: Quote, reason: string) => void;
}

export const QuotePDFModal: React.FC<QuotePDFModalProps> = ({
  quote,
  artisan,
  invoices = [],
  onClose,
  onOpenPayment,
  onOpenClientSign,
  onCreateInvoice,
  onOpenInvoice,
  onCreateCreditNote,
}) => {
  const printRef = useRef<HTMLDivElement | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [showInvoiceMenu, setShowInvoiceMenu] = useState(false);
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [creditReason, setCreditReason] = useState('Annulation / Rectification de facture suite à accord commercial');

  const invoicingOptions = getQuoteInvoicingOptions(quote, invoices);
  const isQuoteSignedOrPaid =
    quote.status === 'signe' ||
    quote.status === 'acompte_paye' ||
    quote.status === 'facture_acompte' ||
    quote.status === 'facture_solde';

  const docTitle =
    quote.docType === 'avoir'
      ? `AVOIR N° ${quote.creditNoteNumber || quote.number}`
      : quote.docType === 'facture_acompte'
      ? `FACTURE D'ACOMPTE N° ${quote.invoiceNumber || quote.number}`
      : quote.docType === 'facture_solde'
      ? `FACTURE DE SOLDE N° ${quote.invoiceNumber || quote.number}`
      : `DEVIS N° ${quote.number}`;

  // Adresse du chantier résolue
  const siteAddressFull = quote.client.isSiteAddressDifferent && quote.client.siteAddress
    ? `${quote.client.siteAddress}, ${quote.client.siteCity || ''}`
    : quote.client.address
    ? `${quote.client.address}, ${quote.client.postalCode} ${quote.client.city}`
    : 'Même adresse que le client';

  const clientPhotos = (quote.photos || []).filter((p) => p.includeInPdf);
  const hasRooms = hasAnyRoomAssigned(quote.items);
  const roomGroups = hasRooms ? groupItemsByRoom(quote.items) : [];
  const isDevis = !quote.docType || quote.docType === 'devis';
  const legalFormDisplay =
    artisan.legalFormAndCapital?.trim() ||
    (artisan.isAutoEntrepreneur ? 'Entrepreneur Individuel (EI)' : '');
  const wasteNote =
    artisan.wasteManagementNote !== undefined
      ? artisan.wasteManagementNote.trim()
      : 'Évacuation et tri des déchets de chantier en déchetterie agréée inclus selon devis, ou laissés à la charge du client.';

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

      pdf.save(`${(quote.docType || 'Devis').toUpperCase()}_${quote.number}_${(quote.client.name || 'Client').replace(/\s+/g, '_')}.pdf`);
    } catch (err) {
      console.error('Erreur lors de la génération PDF:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(
      `Bonjour ${quote.client.name || ''},\n\nVeuillez trouver votre ${docTitle.toLowerCase()} d'un montant de ${formatEuro(quote.totalTTC)} TTC.\n\nCordialement,\n${artisan.companyName} (${artisan.phone})`
    );
    const phone = quote.client.phone.replace(/[\s.-]/g, '');
    const cleanPhone = phone.startsWith('0') ? '33' + phone.substring(1) : phone;
    window.open(`https://wa.me/${cleanPhone}?text=${text}`, '_blank');
  };

  const handleShareSMS = () => {
    const text = encodeURIComponent(
      `Bonjour ${quote.client.name || ''}, voici votre ${docTitle.toLowerCase()} de ${formatEuro(quote.totalTTC)} TTC de l'entreprise ${artisan.companyName}. Merci de votre confiance.`
    );
    window.open(`sms:${quote.client.phone}?body=${text}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl my-2 sm:my-6 flex flex-col max-h-[94vh] overflow-hidden">
        
        {/* Header Modale Mobile-First */}
        <div className="modal-dark-header p-3 sm:p-4 bg-slate-900 border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-400" />
              <h3 className="font-bold text-white text-sm">
                {docTitle}
              </h3>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Boutons d'Action Rapide */}
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 flex-wrap">
            <button
              onClick={() => setIsShareOpen(true)}
              className="py-2 px-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition shadow glow-amber"
            >
              <Share2 className="w-3.5 h-3.5" />
              Envoyer / Partager
            </button>

            <button
              onClick={handleShareWhatsApp}
              className="py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              WhatsApp
            </button>

            <button
              onClick={handleShareSMS}
              className="py-2 px-3 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
            >
              <Send className="w-3.5 h-3.5" />
              SMS
            </button>

            {onOpenPayment && (
              <button
                onClick={onOpenPayment}
                className="py-2 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition shadow glow-amber"
              >
                <CreditCard className="w-3.5 h-3.5" />
                Acompte
              </button>
            )}

            {/* Bouton Facturer 1-Clic (selon état du devis : Acompte / 100% / Solde / Déjà facturé) */}
            {onCreateInvoice && isDevis && (
              <>
                {invoicingOptions.isFullyInvoiced && invoicingOptions.finalOrBalanceInvoice && onOpenInvoice ? (
                  <button
                    type="button"
                    onClick={() => onOpenInvoice(invoicingOptions.finalOrBalanceInvoice!)}
                    className="py-2 px-3 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
                  >
                    <Receipt className="w-3.5 h-3.5 text-emerald-400" />
                    Voir {invoicingOptions.finalOrBalanceInvoice.invoiceNumber}
                  </button>
                ) : invoicingOptions.canCreateBalance ? (
                  <button
                    type="button"
                    onClick={() => onCreateInvoice(quote, 'balance')}
                    className="py-2 px-3 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition shadow"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Créer facture de solde
                  </button>
                ) : invoicingOptions.canCreateDeposit ? (
                  <button
                    type="button"
                    onClick={() => setShowInvoiceMenu((v) => !v)}
                    className={`py-2 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition ${
                      isQuoteSignedOrPaid
                        ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black shadow'
                        : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Facturer
                  </button>
                ) : invoicingOptions.canCreateFinal ? (
                  <button
                    type="button"
                    onClick={() => onCreateInvoice(quote, 'final')}
                    className={`py-2 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition ${
                      isQuoteSignedOrPaid
                        ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black shadow'
                        : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Facturer (100%)
                  </button>
                ) : null}
              </>
            )}

            {onCreateCreditNote && (quote.status === 'facture_solde' || quote.status === 'facture_acompte') && quote.docType !== 'avoir' && (
              <button
                onClick={() => setShowCreditModal(true)}
                className="py-2 px-3 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
                title="Créer un avoir rectificatif conforme pour annulation ou remise"
              >
                <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
                Émettre Avoir
              </button>
            )}

            <button
              onClick={handleDownloadPDF}
              disabled={isGenerating}
              className="py-2 px-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
            >
              <Download className="w-3.5 h-3.5" />
              {isGenerating ? 'Export...' : 'PDF'}
            </button>
          </div>

          {/* Choix Facture d'acompte vs Facture totale (Cas 1) */}
          {showInvoiceMenu && onCreateInvoice && invoicingOptions.canCreateDeposit && (
            <div className="p-2.5 bg-slate-950/90 border border-emerald-500/40 rounded-xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 text-xs">
              <span className="text-slate-200 font-semibold">
                Choisissez le type de facture à générer depuis le devis {quote.number} :
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowInvoiceMenu(false);
                    onCreateInvoice(quote, 'deposit');
                  }}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg transition"
                >
                  Créer facture d'acompte ({quote.depositPercent}%)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInvoiceMenu(false);
                    onCreateInvoice(quote, 'final');
                  }}
                  className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-lg transition"
                >
                  Facturer la totalité (100%)
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Zone de Contenu Scrollable */}
        <div className="p-3 sm:p-6 overflow-y-auto bg-slate-950/70 custom-scrollbar space-y-4">
          
          {/* APERÇU MOBILE RESPONSIVE */}
          <div className="bg-white text-slate-900 p-4 sm:p-8 rounded-2xl shadow-xl space-y-5 text-xs">
            
            {/* En-tête Devis */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b-2 border-amber-500 pb-4">
              <div>
                <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider block">Artisan Émetteur</span>
                <h2 className="text-base font-black text-slate-900 uppercase">{artisan.companyName}</h2>
                <p className="font-semibold text-slate-700 text-xs">
                  {artisan.trade}
                  {legalFormDisplay ? ` • ${legalFormDisplay}` : ''}
                </p>
                <div className="text-[11px] text-slate-500 mt-1 space-y-0.5">
                  <p>{artisan.artisanName} • Tél : {artisan.phone}{artisan.email ? ` • ${artisan.email}` : ''}</p>
                  <p>{artisan.address}, {artisan.postalCode} {artisan.city}</p>
                  <p className="text-[10px]">
                    SIRET : {artisan.siret}
                    {artisan.rcsOrRma ? ` • ${artisan.rcsOrRma}` : ''}
                    {!artisan.isAutoEntrepreneur && artisan.tvaIntra ? ` • TVA : ${artisan.tvaIntra}` : ''}
                  </p>
                  {artisan.isAutoEntrepreneur && (
                    <p className="text-[10px] font-bold text-slate-700">
                      TVA non applicable, art. 293 B du CGI
                    </p>
                  )}
                </div>
              </div>

              <div className="bg-slate-900 text-white p-3 rounded-xl sm:text-right space-y-1">
                <div className="text-amber-400 font-mono font-black text-sm uppercase">
                  {docTitle}
                </div>
                {isDevis && (
                  <p className="text-[10px] font-bold text-amber-300 uppercase tracking-wide">
                    Devis gratuit
                  </p>
                )}
                <p className="text-[10px] text-slate-300">Date : <strong>{quote.createdAt}</strong></p>
                <p className="text-[10px] text-slate-300">Validité : <strong>{quote.validUntil}</strong></p>
                <div className="pt-1 flex items-center sm:justify-end gap-1 text-[10px] font-bold text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  {quote.status === 'signe' || quote.status === 'acompte_paye' ? 'Validé & Signé' : 'En cours'}
                </div>
              </div>
            </div>

            {/* Cadres Client & Lieu Chantier */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1 flex items-center gap-1">
                  <User className="w-3 h-3 text-slate-500" /> Client (Facturation)
                </span>
                <p className="font-bold text-slate-900 text-xs">{quote.client.name || 'Nom du client'}</p>
                <p className="text-slate-600 mt-0.5">{quote.client.address || 'Adresse'}</p>
                <p className="text-slate-600">{quote.client.postalCode} {quote.client.city}</p>
                <p className="text-slate-500 text-[11px] mt-1 font-mono">{quote.client.phone || '-'}</p>
              </div>

              <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200">
                <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block mb-1 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-amber-600" /> Lieu d'Exécution des Travaux
                </span>
                <p className="font-bold text-slate-900 text-xs">{siteAddressFull}</p>
                {quote.client.siteAccessNotes && (
                  <p className="text-amber-900 text-[10px] mt-1 bg-amber-100/60 p-1.5 rounded">
                    Accès : {quote.client.siteAccessNotes}
                  </p>
                )}
              </div>
            </div>

            {/* Liste des Prestations Chiffrées */}
            <div className="space-y-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Détail des Prestations {quote.docType === 'avoir' ? "faisant l'objet de l'avoir" : `(${quote.items.length})`}
              </span>

              {hasRooms ? (
                // Cas B : Regroupement par Zone / Pièce avec en-tête et sous-total HT (+ section finale discrète si lignes sans zone)
                <div className="space-y-3.5">
                  {roomGroups.map((group) => (
                    <div
                      key={group.roomName}
                      className={`rounded-xl border overflow-hidden ${
                        group.isUncategorized
                          ? 'border-slate-200 bg-slate-50/60'
                          : 'border-amber-200/80 bg-white'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between px-3 py-2 text-xs font-bold uppercase tracking-wider ${
                          group.isUncategorized
                            ? 'bg-slate-100 text-slate-600 border-b border-slate-200'
                            : 'bg-amber-50 text-amber-950 border-b border-amber-200/80'
                        }`}
                      >
                        <span>{group.roomName}</span>
                        <span className="text-[10px] font-semibold normal-case opacity-75">
                          {group.items.length} prestation{group.items.length > 1 ? 's' : ''}
                        </span>
                      </div>

                      <div className="divide-y divide-slate-200/80">
                        {group.items.map((item, idx) => (
                          <div
                            key={item.id || idx}
                            className="p-2.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="flex-1">
                              <p className="font-bold text-slate-900 text-xs">{item.designation}</p>
                              <p className="text-[10px] text-slate-500 mt-0.5">
                                Qté : <strong className="text-slate-700">{item.quantity} {item.unit}</strong> • PU : {formatEuro(item.unitPriceHT)} HT • TVA : <span className="text-amber-700 font-bold">{item.vatRate}%</span>
                              </p>
                            </div>
                            <div className="text-right sm:border-l sm:border-slate-200 sm:pl-3">
                              <span className="font-mono font-black text-slate-900 text-xs">
                                {formatEuro((item.quantity || 0) * (item.unitPriceHT || 0))} HT
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div
                        className={`flex items-center justify-between px-3 py-1.5 text-[11px] font-bold border-t ${
                          group.isUncategorized
                            ? 'bg-slate-100/80 text-slate-700 border-slate-200'
                            : 'bg-amber-50/50 text-amber-900 border-amber-200/70'
                        }`}
                      >
                        <span>Sous-total {group.roomName} (HT)</span>
                        <span className="font-mono font-black">{formatEuro(group.totalHT)} HT</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                // Cas A : Aucune zone renseignée -> liste plate simple, sans titre de zone ni mention "Général"
                <div className="space-y-2">
                  {quote.items.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="flex-1">
                        <p className="font-bold text-slate-900 text-xs">{item.designation}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Qté : <strong className="text-slate-700">{item.quantity} {item.unit}</strong> • PU : {formatEuro(item.unitPriceHT)} HT • TVA : <span className="text-amber-700 font-bold">{item.vatRate}%</span>
                        </p>
                      </div>

                      <div className="text-right sm:border-l sm:border-slate-200 sm:pl-3">
                        <span className="font-mono font-black text-slate-900 text-xs">
                          {formatEuro((item.quantity || 0) * (item.unitPriceHT || 0))} HT
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Annexe Photos de Chantier (si présentes) */}
            {clientPhotos.length > 0 && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-amber-600" />
                  Annexe Photographique du Chantier ({clientPhotos.length} photo(s))
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {clientPhotos.map((photo) => (
                    <div key={photo.id} className="bg-white p-1 rounded-lg border border-slate-200">
                      <img src={photo.dataUrl} alt="Chantier" className="h-20 w-full object-cover rounded" />
                      <p className="text-[9px] text-slate-500 mt-1 text-center font-medium capitalize">
                        {photo.type} • {photo.createdAt}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Récapitulatif TVA & Totaux Financiers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Ventilation TVA */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Ventilation de la TVA
                </span>
                <div className="space-y-1 text-[11px]">
                  {Object.entries(quote.vatBreakdown || {}).map(([rate, vals]) => {
                    if (!vals || vals.baseHT === 0) return null;
                    return (
                      <div key={rate} className="flex justify-between border-b border-slate-100 pb-0.5">
                        <span className="text-slate-600">Taux {rate}% (Base: {formatEuro(vals.baseHT)})</span>
                        <span className="font-mono font-bold text-slate-800">{formatEuro(vals.vatAmount)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Totaux Généraux */}
              <div className="bg-slate-900 text-white p-4 rounded-xl space-y-1.5">
                {quote.discountAmountHT > 0 && (
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Total Brut HT :</span>
                    <span className="font-mono">{formatEuro(quote.totalBrutHT || quote.totalHT)}</span>
                  </div>
                )}
                {quote.discountAmountHT > 0 && (
                  <div className="flex justify-between text-xs text-rose-400 font-semibold">
                    <span>Remise commerciale :</span>
                    <span className="font-mono">-{formatEuro(quote.discountAmountHT)} HT</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Total Net HT :</span>
                  <span className="font-mono font-bold">{formatEuro(quote.totalHT)}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Total TVA :</span>
                  <span className="font-mono font-bold">{formatEuro(quote.totalTVA)}</span>
                </div>
                <div className="pt-2 border-t border-slate-700 flex justify-between items-baseline">
                  <span className="text-xs font-black uppercase text-amber-400">Total TTC :</span>
                  <span className="text-lg font-mono font-black text-amber-400">{formatEuro(quote.totalTTC)}</span>
                </div>
                {quote.docType === 'facture_solde' ? (
                  <>
                    <div className="pt-1.5 border-t border-slate-800 text-[11px] text-emerald-300 flex justify-between">
                      <span>Acompte déjà réglé ({quote.depositPercent}%) :</span>
                      <span className="font-mono font-bold">-{formatEuro(quote.depositAmountTTC)}</span>
                    </div>
                    <div className="pt-2 border-t border-emerald-500/40 flex justify-between items-baseline bg-emerald-950/40 p-2 rounded-lg mt-1">
                      <span className="text-xs font-black uppercase text-emerald-400">Net restant à payer :</span>
                      <span className="text-lg font-mono font-black text-emerald-300">
                        {formatEuro(Math.max(0, quote.totalTTC - (quote.depositAmountTTC || 0)))}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="pt-1.5 border-t border-slate-800 text-[11px] text-amber-200 flex justify-between">
                    <span>Acompte à la commande ({quote.depositPercent}%) :</span>
                    <span className="font-mono font-bold">{formatEuro(quote.depositAmountTTC)}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Modalités de paiement & IBAN (Devis Acompte ou Facture Solde) */}
            {artisan.ribIban && (
              <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 text-[11px] text-slate-700 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-blue-900">
                  <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                  {quote.docType === 'facture_solde'
                    ? 'Règlement du solde par virement bancaire :'
                    : `Règlement de l'acompte (${quote.depositPercent}%) par virement bancaire :`}
                </div>
                <div className="font-mono text-xs font-semibold text-slate-900 break-all">
                  IBAN : {artisan.ribIban} {artisan.ribBic ? `• BIC : ${artisan.ribBic}` : ''}
                </div>
                <p className="text-[10px] text-slate-500">
                  {quote.docType === 'facture_solde'
                    ? `Paiement exigible à réception de facture. Mentionner la réf. ${quote.invoiceNumber || quote.number} dans le libellé du virement.`
                    : `Mentionner la réf. Devis ${quote.number} dans le libellé du virement.`}
                </p>
              </div>
            )}

            {/* Mentions Légales Obligatoires (Décennale, TVA 293 B, Loi AGEC, Médiateur) */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[10px] text-slate-600 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <Shield className="w-3.5 h-3.5 text-amber-600" />
                Mentions Légales & Garantie Décennale BTP :
              </div>
              <p>
                <strong>Assurance Décennale & RCP :</strong> {artisan.decennaleCompany}
                {artisan.decennaleAddress ? ` — ${artisan.decennaleAddress}` : ''} • Police n°{' '}
                <strong>{artisan.decennalePoliceNumber}</strong> • Zone couverte :{' '}
                {artisan.decennaleCoverageArea || 'France métropolitaine'}.
              </p>
              {artisan.isAutoEntrepreneur && (
                <p className="font-semibold text-slate-800">
                  TVA non applicable, art. 293 B du CGI.
                </p>
              )}
              {wasteNote && (
                <p>
                  <strong>Gestion des déchets (Loi AGEC) :</strong> {wasteNote}
                </p>
              )}
              {artisan.consumerMediator?.trim() && (
                <p>
                  <strong>Médiateur de la consommation (clients particuliers) :</strong>{' '}
                  {artisan.consumerMediator.trim()}
                </p>
              )}
            </div>

            {/* Signature Accord Client */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider block mb-1">
                Signature du Client (« Bon pour accord »)
              </span>
              {quote.signatureDataUrl ? (
                <div className="flex flex-col items-center py-2">
                  <img
                    src={quote.signatureDataUrl}
                    alt="Signature Client"
                    className="h-16 max-w-full object-contain"
                  />
                  <span className="text-[9px] text-emerald-700 font-bold mt-1">
                    Signé électroniquement le {quote.signedAt || quote.createdAt}
                  </span>
                </div>
              ) : (
                <div className="py-4 text-center text-slate-400 italic text-[11px] border border-dashed border-slate-300 rounded-lg">
                  En attente de signature client
                </div>
              )}
            </div>
          </div>

          {/* VUE 2 : DOCUMENT A4 DÉDIÉ POUR L'EXPORTATION PDF JS-PDF */}
          <div style={{ position: 'absolute', left: '-9999px', top: 0 }}>
            <div
              ref={printRef}
              className="w-[800px] bg-white text-slate-900 p-12 text-xs font-sans"
              style={{ minHeight: '1120px' }}
            >
              {/* En-tête Document A4 */}
              <div className="flex justify-between items-start border-b-2 border-amber-500 pb-6 mb-6">
                <div>
                  <h1 className="text-xl font-black text-slate-900 tracking-tight uppercase">
                    {artisan.companyName}
                  </h1>
                  <p className="text-amber-600 font-bold text-xs mt-0.5">
                    {artisan.trade}
                    {legalFormDisplay ? ` • ${legalFormDisplay}` : ''}
                  </p>
                  <div className="mt-2 text-slate-600 text-[11px] leading-relaxed">
                    <p>{artisan.artisanName}</p>
                    <p>{artisan.address}, {artisan.postalCode} {artisan.city}</p>
                    <p>Tél : <strong>{artisan.phone}</strong>{artisan.email ? ` | Email : ${artisan.email}` : ''}</p>
                    <p className="text-[10px] text-slate-500 mt-1">
                      SIRET : {artisan.siret}{artisan.rcsOrRma ? ` • ${artisan.rcsOrRma}` : ''}
                    </p>
                    {artisan.isAutoEntrepreneur ? (
                      <p className="text-[10px] font-bold text-slate-700">
                        TVA non applicable, art. 293 B du CGI
                      </p>
                    ) : artisan.tvaIntra ? (
                      <p className="text-[10px] text-slate-500">TVA Intra : {artisan.tvaIntra}</p>
                    ) : null}
                  </div>
                </div>

                <div className="text-right">
                  <div className="inline-block bg-slate-900 text-white px-4 py-1.5 rounded text-sm font-black tracking-wider uppercase">
                    {docTitle}
                  </div>
                  {isDevis && (
                    <p className="mt-1.5 text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                      Devis gratuit
                    </p>
                  )}
                  <div className="mt-2 text-slate-600 text-[11px]">
                    <p>Date d'émission : <strong>{quote.createdAt}</strong></p>
                    <p>Validité de l'offre : <strong>{quote.validUntil}</strong></p>
                  </div>
                </div>
              </div>

              {/* Cadres Client & Chantier */}
              <div className="grid grid-cols-2 gap-6 mb-6">
                <div className="bg-slate-50 p-4 rounded border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Client / Facturation
                  </span>
                  <p className="font-bold text-slate-900 text-sm">{quote.client.name || 'Client'}</p>
                  <p className="text-slate-600 mt-1">{quote.client.address || 'Adresse'}</p>
                  <p className="text-slate-600">{quote.client.postalCode} {quote.client.city}</p>
                  <p className="text-slate-600 mt-1 text-[11px]">Tél : {quote.client.phone || '-'}</p>
                </div>

                <div className="bg-amber-50/60 p-4 rounded border border-amber-200">
                  <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block mb-1">
                    Lieu d'exécution des travaux
                  </span>
                  <p className="font-semibold text-slate-800">{siteAddressFull}</p>
                  {quote.client.siteAccessNotes && (
                    <p className="text-[10px] text-amber-900 mt-1">
                      Accès : {quote.client.siteAccessNotes}
                    </p>
                  )}
                </div>
              </div>

              {/* Tableau Prestations A4 */}
              <div className="mb-6">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white text-[10px] uppercase font-bold tracking-wider">
                      <th className="py-2.5 px-3">Désignation</th>
                      <th className="py-2.5 px-2 text-center">Qté</th>
                      <th className="py-2.5 px-2 text-center">Unité</th>
                      <th className="py-2.5 px-2 text-right">PU HT</th>
                      <th className="py-2.5 px-2 text-center">TVA</th>
                      <th className="py-2.5 px-3 text-right">Total HT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-[11px]">
                    {hasRooms ? (
                      roomGroups.map((group) => (
                        <React.Fragment key={group.roomName}>
                          <tr
                            className={
                              group.isUncategorized
                                ? 'bg-slate-100 font-bold text-[10px] text-slate-600'
                                : 'bg-amber-100/80 font-bold text-[10px] text-amber-950'
                            }
                          >
                            <td colSpan={6} className="py-2 px-3 uppercase tracking-wider">
                              {group.roomName}
                            </td>
                          </tr>
                          {group.items.map((item, idx) => (
                            <tr key={item.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                              <td className="py-2 px-3 pl-5 font-medium text-slate-900">{item.designation}</td>
                              <td className="py-2 px-2 text-center">{item.quantity}</td>
                              <td className="py-2 px-2 text-center text-slate-500">{item.unit}</td>
                              <td className="py-2 px-2 text-right font-mono">{formatEuro(item.unitPriceHT)}</td>
                              <td className="py-2 px-2 text-center font-bold text-amber-700">{item.vatRate}%</td>
                              <td className="py-2 px-3 text-right font-mono font-bold">
                                {formatEuro((item.quantity || 0) * (item.unitPriceHT || 0))}
                              </td>
                            </tr>
                          ))}
                          <tr
                            className={
                              group.isUncategorized
                                ? 'bg-slate-100/70 font-bold text-[10px] text-slate-700'
                                : 'bg-amber-50/70 font-bold text-[10px] text-amber-900'
                            }
                          >
                            <td colSpan={5} className="py-1.5 px-3 text-right">
                              Sous-total {group.roomName} (HT)
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono font-black">
                              {formatEuro(group.totalHT)}
                            </td>
                          </tr>
                        </React.Fragment>
                      ))
                    ) : (
                      quote.items.map((item, index) => (
                        <tr key={item.id || index} className={index % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                          <td className="py-2.5 px-3 font-medium text-slate-900">{item.designation}</td>
                          <td className="py-2.5 px-2 text-center">{item.quantity}</td>
                          <td className="py-2.5 px-2 text-center text-slate-500">{item.unit}</td>
                          <td className="py-2.5 px-2 text-right font-mono">{formatEuro(item.unitPriceHT)}</td>
                          <td className="py-2.5 px-2 text-center font-bold text-amber-700">{item.vatRate}%</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold">
                            {formatEuro((item.quantity || 0) * (item.unitPriceHT || 0))}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Photos Annexe A4 */}
              {clientPhotos.length > 0 && (
                <div className="mb-6 p-4 bg-slate-50 border border-slate-200 rounded">
                  <p className="font-bold text-[10px] uppercase mb-2">Annexe Photographique Chantier</p>
                  <div className="grid grid-cols-3 gap-3">
                    {clientPhotos.map((photo) => (
                      <div key={photo.id} className="text-center">
                        <img src={photo.dataUrl} alt="Photo" className="h-24 w-full object-cover rounded border" />
                        <span className="text-[9px] text-slate-500 mt-1 block capitalize">{photo.type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Totaux & TVA A4 */}
              <div className="grid grid-cols-2 gap-6 mb-6">
                <div className="bg-slate-50 p-3 rounded border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Ventilation TVA
                  </span>
                  <table className="w-full text-[10px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1 text-left">Taux</th>
                        <th className="py-1 text-right">Base HT</th>
                        <th className="py-1 text-right">Montant TVA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(quote.vatBreakdown || {}).map(([rate, vals]) => {
                        if (!vals || vals.baseHT === 0) return null;
                        return (
                          <tr key={rate}>
                            <td className="py-1 font-bold">{rate}%</td>
                            <td className="py-1 text-right font-mono">{formatEuro(vals.baseHT)}</td>
                            <td className="py-1 text-right font-mono font-bold">{formatEuro(vals.vatAmount)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="bg-slate-900 text-white p-4 rounded space-y-1.5 text-xs">
                  {quote.discountAmountHT > 0 && (
                    <div className="flex justify-between text-slate-400">
                      <span>Total Brut HT :</span>
                      <span className="font-mono">{formatEuro(quote.totalBrutHT || quote.totalHT)}</span>
                    </div>
                  )}
                  {quote.discountAmountHT > 0 && (
                    <div className="flex justify-between text-rose-400 font-semibold">
                      <span>Remise commerciale :</span>
                      <span className="font-mono">-{formatEuro(quote.discountAmountHT)} HT</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-300">
                    <span>Total Général HT :</span>
                    <span className="font-mono font-bold">{formatEuro(quote.totalHT)}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Total TVA :</span>
                    <span className="font-mono font-bold">{formatEuro(quote.totalTVA)}</span>
                  </div>
                  {quote.docType === 'avoir' ? (
                    <div className="mt-2 pt-2 border-t border-rose-500/40 flex justify-between items-baseline text-rose-400 font-black">
                      <span className="text-xs uppercase">Net à déduire / rembourser :</span>
                      <span className="text-base font-mono">
                        -{formatEuro(quote.totalTTC)}
                      </span>
                    </div>
                  ) : quote.docType === 'facture_solde' ? (
                    <>
                      <div className="mt-2 pt-2 border-t border-slate-800 text-[11px] text-emerald-300 flex justify-between">
                        <span>Acompte déjà perçu ({quote.depositPercent}%) :</span>
                        <span className="font-mono font-bold">-{formatEuro(quote.depositAmountTTC)}</span>
                      </div>
                      <div className="mt-1.5 pt-1.5 border-t border-emerald-500/40 flex justify-between items-baseline text-emerald-400 font-black">
                        <span className="text-xs uppercase">Net à payer :</span>
                        <span className="text-base font-mono">
                          {formatEuro(Math.max(0, quote.totalTTC - (quote.depositAmountTTC || 0)))}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="mt-2 pt-2 border-t border-slate-800 text-[11px] text-amber-200 flex justify-between">
                      <span>Acompte à la commande ({quote.depositPercent}%) :</span>
                      <span className="font-mono font-bold">{formatEuro(quote.depositAmountTTC)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Modalités & Mentions Légales Facturation / Avoir / Acompte A4 */}
              {quote.docType === 'avoir' ? (
                <div className="p-3 bg-rose-50 rounded border border-rose-200 text-[9px] text-rose-900 mb-3 space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>Facture rectifiée : {quote.originalInvoiceNumber || quote.invoiceNumber || 'Facture initiale'}</span>
                    <span>Motif de l'avoir : {quote.creditNoteReason || 'Avoir commercial'}</span>
                  </div>
                  <p className="text-[8px] text-rose-700 leading-tight">
                    Avoir émis conformément à l'article 289 du Code Général des Impôts (CGI). Montant de TVA venant en déduction de la TVA collectée.
                  </p>
                </div>
              ) : quote.docType === 'facture_solde' ? (
                <div className="p-3 bg-slate-50 rounded border border-slate-200 text-[9px] text-slate-600 mb-3 space-y-1">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>Conditions de règlement : Paiement à réception de facture</span>
                    <span>{artisan.ribIban ? `IBAN : ${artisan.ribIban}${artisan.ribBic ? ` • BIC : ${artisan.ribBic}` : ''}` : ''}</span>
                  </div>
                  <p className="text-[8px] text-slate-500 leading-tight">
                    En cas de retard de paiement, pénalités au taux annuel de 3 fois le taux d'intérêt légal. Indemnité forfaitaire de 40 € pour frais de recouvrement en cas de retard (Code de commerce art. D.441-5). Pas d'escompte pour règlement anticipé.
                  </p>
                </div>
              ) : artisan.ribIban ? (
                <div className="p-2.5 bg-blue-50/70 rounded border border-blue-200 text-[9px] text-slate-700 mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-blue-900">
                    Règlement de l'acompte ({quote.depositPercent}%) par virement (Réf. Devis {quote.number}) :
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    IBAN : {artisan.ribIban}{artisan.ribBic ? ` • BIC : ${artisan.ribBic}` : ''}
                  </span>
                </div>
              ) : null}

              {/* Pied de page légal compact A4 : Décennale, TVA 293 B, Loi AGEC, Médiateur */}
              <div className="p-3 bg-slate-50 rounded border border-slate-200 text-[9px] text-slate-600 mb-5 space-y-1 leading-snug">
                <p>
                  <strong>Assurance Décennale & RCP :</strong> {artisan.decennaleCompany}
                  {artisan.decennaleAddress ? ` — ${artisan.decennaleAddress}` : ''} • Police n°{' '}
                  <strong>{artisan.decennalePoliceNumber}</strong> • Zone géographique :{' '}
                  {artisan.decennaleCoverageArea || 'France métropolitaine'}.
                </p>
                {artisan.isAutoEntrepreneur && (
                  <p className="font-bold text-slate-800">
                    TVA non applicable, art. 293 B du CGI.
                  </p>
                )}
                {wasteNote && (
                  <p>
                    <strong>Gestion des déchets (Loi AGEC) :</strong> {wasteNote}
                  </p>
                )}
                {artisan.consumerMediator?.trim() && (
                  <p>
                    <strong>Médiateur de la consommation (clients particuliers) :</strong>{' '}
                    {artisan.consumerMediator.trim()}
                  </p>
                )}
              </div>

              {/* Signatures A4 */}
              <div className="grid grid-cols-2 gap-6 border-t-2 border-slate-300 pt-4">
                <div>
                  <p className="font-bold text-[10px] uppercase">{artisan.companyName}</p>
                  <p className="text-[10px] text-slate-400 mt-6 italic">Document émis par voie informatique</p>
                </div>

                <div className="bg-slate-50 p-3 rounded border border-slate-200">
                  <p className="font-bold text-[10px] uppercase">Pour le client : Bon pour accord</p>
                  {quote.signatureDataUrl ? (
                    <div className="mt-2 flex flex-col items-center">
                      <img src={quote.signatureDataUrl} alt="Signature" className="h-14 object-contain" />
                      <span className="text-[8px] text-emerald-700 font-bold">
                        Signé électroniquement le {quote.signedAt || quote.createdAt}
                      </span>
                    </div>
                  ) : (
                    <div className="h-14 flex items-center justify-center text-slate-400 text-[10px]">
                      En attente de signature
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Modale d'Envoi 1-Clic WhatsApp / SMS / Email */}
      <ShareModal
        quote={quote}
        artisan={artisan}
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        onOpenClientSign={onOpenClientSign}
      />

      {/* Modale de Confirmation & Motif d'Avoir */}
      {showCreditModal && onCreateCreditNote && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-rose-500/20 text-rose-400 rounded-xl">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">Émettre une Facture d'Avoir</h3>
                <p className="text-xs text-slate-400">Réf. Facture d'origine : {quote.invoiceNumber || quote.number}</p>
              </div>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs text-slate-300 space-y-1">
              <p className="font-bold text-amber-400">Conformité Fiscale (CGI art. 289) :</p>
              <p>L'avoir sera numéroté de façon séquentielle avec imputation de TVA et annulation comptable officielle.</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Motif légal de l'avoir :
              </label>
              <textarea
                value={creditReason}
                onChange={(e) => setCreditReason(e.target.value)}
                rows={3}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                placeholder="Ex: Erreur de facturation, chantier non réalisé, remise commerciale négociée..."
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreditModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  onCreateCreditNote(quote, creditReason);
                  setShowCreditModal(false);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-black shadow transition flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                Confirmer l'Avoir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
