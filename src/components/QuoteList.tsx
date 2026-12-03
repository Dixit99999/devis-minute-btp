import React, { useState } from 'react';
import type {
  Quote,
  ArtisanProfile,
  Invoice,
  InvoiceType,
  InvoicePaymentMethod,
} from '../types';
import { formatEuro } from '../utils/calculator';
import { buildPublicSignUrl } from '../utils/appUrl';
import {
  computeInvoiceKPIs,
  formatDateFR,
  getInvoiceShortLabel,
  getInvoiceTitle,
  getQuoteInvoicingOptions,
  todayISO,
} from '../utils/invoiceManager';
import {
  FileText,
  CheckCircle2,
  Clock,
  CreditCard,
  Send,
  Plus,
  TrendingUp,
  Search,
  MessageSquare,
  Sparkles,
  Eye,
  Receipt,
  FileSpreadsheet,
  RotateCcw,
  Mail,
  Flame,
  Lock,
  Edit3,
  Wallet,
} from 'lucide-react';
import { AccountingExportModal } from './AccountingExportModal';

interface QuoteListProps {
  quotes: Quote[];
  invoices: Invoice[];
  artisan: ArtisanProfile;
  onSelectQuote: (quote: Quote) => void;
  onCreateNewQuote: () => void;
  onOpenPDF: (quote: Quote) => void;
  onOpenPayment: (quote: Quote) => void;
  onCreateInvoice: (quote: Quote, type: InvoiceType) => void;
  onOpenInvoice: (invoice: Invoice) => void;
  onMarkInvoicePaid: (
    invoiceId: string,
    paymentMethod: InvoicePaymentMethod,
    paidAt: string
  ) => void;
  onCreateCreditNote?: (quote: Quote, reason: string) => void;
}

const QUICK_PAY_METHODS: InvoicePaymentMethod[] = ['Virement', 'Chèque', 'Espèces', 'CB'];

export const QuoteList: React.FC<QuoteListProps> = ({
  quotes,
  invoices,
  artisan,
  onSelectQuote,
  onCreateNewQuote,
  onOpenPDF,
  onOpenPayment,
  onCreateInvoice,
  onOpenInvoice,
  onMarkInvoicePaid,
  onCreateCreditNote,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [viewFilter, setViewFilter] = useState<'all' | 'quotes' | 'invoices'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'brouillon' | 'signe' | 'acompte_paye' | 'avoir'>('all');
  const [reminderNotification, setReminderNotification] = useState<string | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [creditNoteQuote, setCreditNoteQuote] = useState<Quote | null>(null);
  const [creditNoteReason, setCreditNoteReason] = useState<string>('Annulation / Rectification de chantier');
  const [invoiceMenuQuoteId, setInvoiceMenuQuoteId] = useState<string | null>(null);
  const [quickPayInvoiceId, setQuickPayInvoiceId] = useState<string | null>(null);

  // Statistiques de trésorerie Devis
  const totalSignedAmount = quotes
    .filter(
      (q) =>
        q.status === 'signe' ||
        q.status === 'acompte_paye' ||
        q.status === 'facture_acompte' ||
        q.status === 'facture_solde'
    )
    .reduce((acc, q) => acc + q.totalTTC, 0);

  const depositsCollected = quotes
    .filter(
      (q) =>
        q.status === 'acompte_paye' ||
        q.status === 'facture_acompte' ||
        q.status === 'facture_solde'
    )
    .reduce((acc, q) => acc + q.depositAmountTTC, 0);

  const pendingAmount = quotes
    .filter((q) => q.status === 'brouillon' || q.status === 'envoye')
    .reduce((acc, q) => acc + q.totalTTC, 0);

  const pendingQuotesCount = quotes.filter(
    (q) => q.status === 'brouillon' || q.status === 'envoye'
  ).length;
  const signedQuotesCount = quotes.filter(
    (q) =>
      q.status === 'signe' ||
      q.status === 'acompte_paye' ||
      q.status === 'facture_acompte' ||
      q.status === 'facture_solde'
  ).length;
  const conversionRate =
    quotes.length > 0 ? Math.round((signedQuotesCount / quotes.length) * 100) : 0;

  // Statistiques Factures (Mois en cours & En attente de règlement)
  const invoiceKpis = computeInvoiceKPIs(invoices);

  // Filtrage des devis
  const filteredQuotes = quotes.filter((q) => {
    if (viewFilter === 'invoices') return false;

    if (viewFilter === 'quotes') {
      if (statusFilter === 'brouillon' && q.status !== 'brouillon' && q.status !== 'envoye')
        return false;
      if (statusFilter === 'signe' && q.status !== 'signe') return false;
      if (statusFilter === 'acompte_paye' && q.status !== 'acompte_paye') return false;
      if (statusFilter === 'avoir' && q.docType !== 'avoir') return false;
    }

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchNumber = q.number.toLowerCase().includes(term);
      const matchClient = (q.client.name || '').toLowerCase().includes(term);
      const matchCity = (q.client.city || '').toLowerCase().includes(term);
      const matchPhone = (q.client.phone || '').includes(term);
      return matchNumber || matchClient || matchCity || matchPhone;
    }

    return true;
  });

  // Filtrage des factures
  const filteredInvoices = invoices.filter((inv) => {
    if (viewFilter === 'quotes') return false;

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchNumber = inv.invoiceNumber.toLowerCase().includes(term);
      const matchQuoteRef = inv.quoteNumber.toLowerCase().includes(term);
      const matchClient = (inv.client.name || '').toLowerCase().includes(term);
      const matchCity = (inv.client.city || '').toLowerCase().includes(term);
      return matchNumber || matchQuoteRef || matchClient || matchCity;
    }

    return true;
  });

  const getDaysSinceCreation = (dateStr: string): number => {
    if (!dateStr) return 0;
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const date = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
      const diffTime = Math.abs(Date.now() - date.getTime());
      return Math.floor(diffTime / (1000 * 60 * 60 * 24));
    }
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return 0;
    const diffTime = Math.abs(Date.now() - date.getTime());
    return Math.floor(diffTime / (1000 * 60 * 60 * 24));
  };

  const getQuoteSignUrl = (quote: Quote) =>
    buildPublicSignUrl(quote.signToken || quote.id);

  const handleSendReminderSMS = (quote: Quote, e: React.MouseEvent) => {
    e.stopPropagation();
    const signUrl = getQuoteSignUrl(quote);
    const isSigned = quote.status === 'signe';
    const text = isSigned
      ? encodeURIComponent(
          `Bonjour ${quote.client.name || ''},\nVotre devis n°${quote.number} est bien validé. Pour bloquer votre date de chantier avec ${artisan.companyName}, vous pouvez régler l'acompte de ${formatEuro(quote.depositAmountTTC)}.\nMerci !`
        )
      : encodeURIComponent(
          `Bonjour ${quote.client.name || ''},\nJe reviens vers vous concernant le devis n°${quote.number} (${formatEuro(quote.totalTTC)} TTC) pour vos travaux.\nVous pouvez consulter le devis et le signer directement sur votre smartphone ici : ${signUrl}\n${artisan.companyName} (${artisan.phone})`
        );

    window.open(`sms:${quote.client.phone}?body=${text}`, '_blank');
    setReminderNotification(
      `Relance SMS envoyée à ${quote.client.name || 'Client'}`
    );
    setTimeout(() => setReminderNotification(null), 3500);
  };

  const handleSendReminderWhatsApp = (quote: Quote, e: React.MouseEvent) => {
    e.stopPropagation();
    const signUrl = getQuoteSignUrl(quote);
    const isSigned = quote.status === 'signe';
    const text = isSigned
      ? encodeURIComponent(
          `Bonjour ${quote.client.name || ''},\n\nVotre devis n°${quote.number} est bien signé. Afin de planifier le démarrage du chantier, merci de procéder au règlement de l'acompte de ${formatEuro(quote.depositAmountTTC)}.\n\nCordialement,\n${artisan.companyName} (${artisan.phone})`
        )
      : encodeURIComponent(
          `Bonjour ${quote.client.name || ''},\n\nJe me permets de vous relancer concernant le devis n°${quote.number} d'un montant de ${formatEuro(quote.totalTTC)} TTC pour vos travaux.\n\nVous pouvez le consulter et le signer au doigt sur votre smartphone en 30 secondes via ce lien :\n👉 ${signUrl}\n\nJe reste joignable au ${artisan.phone}.\n\nBien cordialement,\n${artisan.companyName}`
        );

    const phone = quote.client.phone.replace(/[\s.-]/g, '');
    const cleanPhone = phone.startsWith('0') ? '33' + phone.substring(1) : phone;
    window.open(`https://wa.me/${cleanPhone}?text=${text}`, '_blank');
    setReminderNotification(
      `Relance WhatsApp envoyée à ${quote.client.name || 'Client'}`
    );
    setTimeout(() => setReminderNotification(null), 3500);
  };

  const handleSendReminderEmail = (quote: Quote, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!quote.client.email) return;
    const signUrl = getQuoteSignUrl(quote);
    const subject = encodeURIComponent(
      `Relance : Devis n°${quote.number} - ${artisan.companyName}`
    );
    const body = encodeURIComponent(
      `Bonjour ${quote.client.name || ''},\n\nJe reviens vers vous concernant notre proposition pour vos travaux (Devis n°${quote.number} d'un montant de ${formatEuro(quote.totalTTC)} TTC).\n\nPour valider le devis et réserver votre créneau d'intervention, vous pouvez le signer en ligne via le lien ci-dessous :\n${signUrl}\n\nBien cordialement,\n${artisan.artisanName || artisan.companyName}\n${artisan.companyName}\nTél : ${artisan.phone}`
    );
    window.open(`mailto:${quote.client.email}?subject=${subject}&body=${body}`, '_blank');
    setReminderNotification(`Relance Email envoyée à ${quote.client.email}`);
    setTimeout(() => setReminderNotification(null), 3500);
  };

  // Libellé clair du cycle de vie chantier (Devis -> Acompte facturé -> Soldée / Payée)
  const getChantierLifecycleBadge = (quote: Quote) => {
    const opts = getQuoteInvoicingOptions(quote, invoices);

    if (opts.finalOrBalanceInvoice) {
      const inv = opts.finalOrBalanceInvoice;
      if (inv.status === 'paid') {
        return {
          label: 'Soldée / Payée',
          className: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40',
        };
      }
      if (inv.status === 'issued') {
        return {
          label: inv.type === 'balance' ? 'Solde facturé (En attente)' : 'Facturée (En attente)',
          className: 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40',
        };
      }
      return {
        label: inv.type === 'balance' ? 'Solde en brouillon' : 'Facture en brouillon',
        className: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
      };
    }

    if (opts.depositInvoice) {
      const dep = opts.depositInvoice;
      if (dep.status === 'paid') {
        return {
          label: 'Acompte encaissé (Solde à facturer)',
          className: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30',
        };
      }
      return {
        label: dep.status === 'draft' ? 'Acompte en brouillon' : 'Acompte facturé',
        className: 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30',
      };
    }

    if (quote.status === 'acompte_paye') {
      return {
        label: 'Acompte encaissé',
        className: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30',
      };
    }
    if (quote.status === 'signe') {
      return {
        label: 'Devis signé',
        className: 'bg-amber-500/20 text-amber-400 border border-amber-500/30',
      };
    }
    return {
      label: 'En attente signature',
      className: 'bg-sky-500/10 text-sky-400 border border-sky-500/20',
    };
  };

  return (
    <div className="space-y-6 pb-24">
      {/* 1. Récapitulatif discret Factures en haut de la vue Factures (et KPIs généraux en Tous/Devis) */}
      {viewFilter === 'invoices' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="glass-card p-4 rounded-2xl border border-emerald-500/30 flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Total encaissé (mois en cours)
              </span>
              <div className="text-xl sm:text-2xl font-mono font-black text-emerald-400">
                {formatEuro(invoiceKpis.collectedThisMonthTTC)}
              </div>
              <p className="text-[11px] text-slate-400">
                {invoiceKpis.collectedThisMonthCount} facture(s) acquittée(s) ce mois-ci
              </p>
            </div>
            <div className="p-3 bg-emerald-500/15 text-emerald-400 rounded-2xl shrink-0">
              <Wallet className="w-6 h-6" />
            </div>
          </div>

          <div className="glass-card p-4 rounded-2xl border border-amber-500/30 flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                En attente de règlement
              </span>
              <div className="text-xl sm:text-2xl font-mono font-black text-amber-400">
                {formatEuro(invoiceKpis.pendingPaymentTTC)}
              </div>
              <p className="text-[11px] text-slate-400">
                {invoiceKpis.pendingPaymentCount} facture(s) émise(s)
                {invoiceKpis.draftCount > 0 ? ` • ${invoiceKpis.draftCount} brouillon(s)` : ''}
              </p>
            </div>
            <div className="p-3 bg-amber-500/15 text-amber-400 rounded-2xl shrink-0">
              <Clock className="w-6 h-6" />
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-slate-800 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase">CA Signé</span>
              <div className="p-1.5 bg-amber-500/10 rounded-lg text-amber-400">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg sm:text-xl font-mono font-black text-amber-400">
              {formatEuro(totalSignedAmount)}
            </div>
            <p className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
              <TrendingUp className="w-3 h-3" /> {signedQuotesCount} devis validé(s)
            </p>
          </div>

          <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-slate-800 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase">
                Encaissé (mois)
              </span>
              <div className="p-1.5 bg-emerald-500/10 rounded-lg text-emerald-400">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg sm:text-xl font-mono font-black text-emerald-400">
              {formatEuro(
                invoiceKpis.collectedThisMonthTTC > 0
                  ? invoiceKpis.collectedThisMonthTTC
                  : depositsCollected
              )}
            </div>
            <p className="text-[10px] text-slate-400">
              {invoiceKpis.pendingPaymentCount > 0
                ? `${formatEuro(invoiceKpis.pendingPaymentTTC)} en attente`
                : 'Factures & acomptes'}
            </p>
          </div>

          <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-slate-800 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase">En Attente</span>
              <div className="p-1.5 bg-sky-500/10 rounded-lg text-sky-400">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg sm:text-xl font-mono font-black text-sky-400">
              {formatEuro(pendingAmount)}
            </div>
            <p className="text-[10px] text-sky-400 font-semibold">
              {pendingQuotesCount} devis à relancer
            </p>
          </div>

          <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-slate-800 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase">
                Taux Signature
              </span>
              <div className="p-1.5 bg-purple-500/10 rounded-lg text-purple-400">
                <Sparkles className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg sm:text-xl font-mono font-black text-purple-400">
              {conversionRate} %
            </div>
            <p className="text-[10px] text-slate-400">
              {invoices.length} facture(s) émise(s)
            </p>
          </div>
        </div>
      )}

      {/* Notification toast */}
      {reminderNotification && (
        <div className="px-4 py-2.5 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-xs text-emerald-300 font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{reminderNotification}</span>
        </div>
      )}

      {/* 2. Barre d'outils : Recherche, Filtre principal (Tous | Devis | Factures) & Création */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-500" />
            <input
              type="text"
              placeholder="Rechercher par client, ville, n° de devis ou de facture..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 outline-none transition"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsExportModalOpen(true)}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 hover:border-blue-500/50 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow transition shrink-0"
              title="Exporter un récapitulatif CSV pour votre comptable"
            >
              <FileSpreadsheet className="w-4 h-4 text-blue-400" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={onCreateNewQuote}
              className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-lg glow-amber transition shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nouveau Devis</span>
            </button>
          </div>
        </div>

        {/* Filtre principal simple : Tous | Devis | Factures */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-900/90 border border-slate-800 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewFilter('all')}
              className={`px-3.5 py-1.5 rounded-lg transition ${
                viewFilter === 'all'
                  ? 'bg-amber-500 text-slate-950 font-black shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Tous ({quotes.length + invoices.length})
            </button>

            <button
              type="button"
              onClick={() => setViewFilter('quotes')}
              className={`px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                viewFilter === 'quotes'
                  ? 'bg-amber-500 text-slate-950 font-black shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Devis ({quotes.length})
            </button>

            <button
              type="button"
              onClick={() => setViewFilter('invoices')}
              className={`px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                viewFilter === 'invoices'
                  ? 'bg-emerald-500 text-slate-950 font-black shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              Factures ({invoices.length})
            </button>
          </div>

          {/* Sous-filtres rapides uniquement sur l'onglet Devis */}
          {viewFilter === 'quotes' && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] font-semibold">
              {(
                [
                  ['all', 'Tous'],
                  ['brouillon', 'En attente'],
                  ['signe', 'Signés'],
                  ['acompte_paye', 'Acomptes'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`px-2.5 py-1 rounded-lg transition shrink-0 ${
                    statusFilter === id
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 font-bold'
                      : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3. SECTION FACTURES (affichée en vue 'Factures', ou en haut de 'Tous' s'il y a des factures) */}
      {(viewFilter === 'invoices' || (viewFilter === 'all' && filteredInvoices.length > 0)) && (
        <div className="space-y-3">
          {viewFilter === 'all' && (
            <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
              <Receipt className="w-4 h-4" />
              Factures ({filteredInvoices.length})
            </h3>
          )}

          {filteredInvoices.length === 0 ? (
            <div className="p-10 text-center glass-card rounded-2xl border-dashed border-2 border-slate-800 space-y-2">
              <Receipt className="w-10 h-10 text-slate-600 mx-auto" />
              <h3 className="text-sm font-bold text-slate-300">Aucune facture pour le moment</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Transformez n'importe quel devis signé (ou accepté) en facture d'acompte, de solde
                ou directe en 1 clic depuis la liste des devis.
              </p>
              <button
                type="button"
                onClick={() => setViewFilter('quotes')}
                className="mt-2 px-4 py-2 bg-amber-500 text-slate-950 font-black text-xs rounded-xl shadow"
              >
                Voir mes devis à facturer
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredInvoices.map((inv) => {
                const isDraft = inv.status === 'draft';
                const isIssued = inv.status === 'issued';
                const isPaid = inv.status === 'paid';

                return (
                  <div
                    key={inv.id}
                    onClick={() => onOpenInvoice(inv)}
                    className="glass-card p-4 rounded-2xl border border-slate-800 hover:border-emerald-500/50 cursor-pointer transition space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div
                          className={`p-3 rounded-xl shrink-0 ${
                            isPaid
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : isIssued
                              ? 'bg-sky-500/15 text-sky-400'
                              : 'bg-amber-500/15 text-amber-400'
                          }`}
                        >
                          <Receipt className="w-5 h-5" />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-white text-sm">
                              {inv.invoiceNumber}
                            </span>

                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 border border-slate-700">
                              {getInvoiceTitle(inv.type)}
                            </span>

                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                                isPaid
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                                  : isIssued
                                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              }`}
                            >
                              {isPaid ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  Payée ({inv.paymentMethod})
                                </>
                              ) : isIssued ? (
                                <>
                                  <Lock className="w-3 h-3" />
                                  Émise • En attente
                                </>
                              ) : (
                                <>
                                  <Edit3 className="w-3 h-3" />
                                  Brouillon
                                </>
                              )}
                            </span>
                          </div>

                          <p className="text-xs text-slate-200 font-semibold mt-1 truncate">
                            {inv.client.name || 'Client particulier'}
                            <span className="text-slate-400 font-mono text-[11px]">
                              {' '}
                              • Réf. {inv.quoteNumber}
                            </span>
                          </p>

                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Émise le {formatDateFR(inv.issueDate)} • Échéance :{' '}
                            {inv.dueDate === 'À réception'
                              ? 'À réception'
                              : formatDateFR(inv.dueDate)}
                            {isPaid && inv.paidAt ? ` • Réglée le ${formatDateFR(inv.paidAt)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 border-slate-800/80 pt-3 sm:pt-0">
                        <div className="text-left sm:text-right shrink-0">
                          <span className="text-[10px] text-slate-400 block uppercase font-medium">
                            {inv.type === 'balance' ? 'Net à payer TTC' : 'Montant TTC'}
                          </span>
                          <span className="font-mono font-black text-sm sm:text-base text-emerald-400">
                            {formatEuro(inv.netToPayTTC)}
                          </span>
                          {inv.type === 'balance' && (inv.deductedDepositTTC || 0) > 0 && (
                            <span className="text-[10px] text-slate-400 block font-mono">
                              Acompte déduit : -{formatEuro(inv.deductedDepositTTC || 0)}
                            </span>
                          )}
                        </div>

                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(inv)}
                            className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1 transition"
                          >
                            <Eye className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{isDraft ? 'Éditer / Émettre' : 'PDF'}</span>
                          </button>

                          {isIssued && (
                            <button
                              type="button"
                              onClick={() =>
                                setQuickPayInvoiceId((cur) => (cur === inv.id ? null : inv.id))
                              }
                              className="px-2.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1 shadow transition"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Payée</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Choix rapide mode de règlement 1-clic */}
                    {isIssued && quickPayInvoiceId === inv.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-emerald-200 font-semibold">
                          Mode de règlement reçu aujourd'hui ({formatEuro(inv.netToPayTTC)}) :
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {QUICK_PAY_METHODS.map((method) => (
                            <button
                              key={method}
                              type="button"
                              onClick={() => {
                                onMarkInvoicePaid(inv.id, method, todayISO());
                                setQuickPayInvoiceId(null);
                                setReminderNotification(
                                  `Facture ${inv.invoiceNumber} marquée payée (${method})`
                                );
                                setTimeout(() => setReminderNotification(null), 3500);
                              }}
                              className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-lg transition"
                            >
                              {method}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. SECTION DEVIS / CHANTIERS */}
      {viewFilter !== 'invoices' && (
        <div className="space-y-3">
          {viewFilter === 'all' && invoices.length > 0 && (
            <h3 className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5 pt-2">
              <FileText className="w-4 h-4" />
              Devis & Chantiers ({filteredQuotes.length})
            </h3>
          )}

          {filteredQuotes.length === 0 ? (
            <div className="p-12 text-center glass-card rounded-2xl border-dashed border-2 border-slate-800">
              <FileText className="w-12 h-12 text-slate-600 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-300">Aucun devis trouvé</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                {searchTerm
                  ? 'Aucun devis ne correspond à votre recherche.'
                  : 'Créez votre premier devis conforme en moins de 2 minutes sur le chantier !'}
              </p>
              <button
                type="button"
                onClick={onCreateNewQuote}
                className="mt-4 px-4 py-2 bg-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow glow-amber"
              >
                Créer un devis maintenant
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQuotes.map((quote) => {
                const isPending = quote.status === 'brouillon' || quote.status === 'envoye';
                const isSigned = quote.status === 'signe';
                const isDepositPaid = quote.status === 'acompte_paye';
                const invOptions = getQuoteInvoicingOptions(quote, invoices);
                const lifecycleBadge = getChantierLifecycleBadge(quote);
                const isProminentInvoice = isSigned || isDepositPaid || invOptions.canCreateBalance;

                return (
                  <div
                    key={quote.id}
                    onClick={() => onSelectQuote(quote)}
                    className="glass-card p-4 rounded-2xl border border-slate-800 hover:border-amber-500/40 cursor-pointer transition space-y-3 group"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      {/* Info Client & Devis */}
                      <div className="flex items-start gap-3.5 flex-1 min-w-0">
                        <div
                          className={`p-3 rounded-xl shrink-0 ${
                            invOptions.isFullyInvoiced
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : isDepositPaid || invOptions.depositInvoice
                              ? 'bg-indigo-500/15 text-indigo-400'
                              : isSigned
                              ? 'bg-amber-500/10 text-amber-400'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          <FileText className="w-5 h-5" />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-white text-sm">
                              {quote.number}
                            </span>

                            {/* Badge cycle de vie chantier */}
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${lifecycleBadge.className}`}
                            >
                              {lifecycleBadge.label}
                            </span>

                            {/* Badge relance si en attente et pas encore facturé */}
                            {isPending && !invOptions.hasAnyInvoice &&
                              (() => {
                                const days = getDaysSinceCreation(quote.createdAt);
                                if (days >= 7) {
                                  return (
                                    <span className="text-[9px] bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 rounded-full font-bold flex items-center gap-1 animate-pulse">
                                      <Flame className="w-3 h-3 text-rose-400" /> Relance (+{days}j)
                                    </span>
                                  );
                                }
                                if (days >= 2) {
                                  return (
                                    <span className="text-[9px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                                      <Clock className="w-3 h-3 text-amber-400" /> {days}j
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                          </div>

                          <p className="text-xs text-slate-200 font-semibold mt-1 truncate">
                            {quote.client.name || 'Client particulier'}
                            {quote.client.phone && (
                              <span className="text-slate-400 font-mono text-[11px]">
                                {' '}
                                • {quote.client.phone}
                              </span>
                            )}
                          </p>

                          <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                            <span>Émis le {quote.createdAt}</span>
                            <span>•</span>
                            <span>{quote.items.length} prestation(s)</span>
                            {quote.client.city && <span>• {quote.client.city}</span>}
                          </p>

                          {/* Accès direct aux factures liées à ce chantier */}
                          {invOptions.relatedInvoices.length > 0 && (
                            <div
                              className="flex flex-wrap items-center gap-1.5 mt-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {invOptions.relatedInvoices.map((relInv) => (
                                <button
                                  key={relInv.id}
                                  type="button"
                                  onClick={() => onOpenInvoice(relInv)}
                                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold flex items-center gap-1 border transition ${
                                    relInv.status === 'paid'
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                                      : relInv.status === 'issued'
                                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/40 hover:bg-sky-500/25'
                                      : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                                  }`}
                                >
                                  <Receipt className="w-3 h-3" />
                                  <span>
                                    {relInv.invoiceNumber} ({getInvoiceShortLabel(relInv.type)} •{' '}
                                    {relInv.status === 'paid'
                                      ? 'Payée'
                                      : relInv.status === 'issued'
                                      ? 'Émise'
                                      : 'Brouillon'}
                                    )
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Montants & Actions 1-Clic */}
                      <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 border-slate-800/80 pt-3 sm:pt-0">
                        <div className="text-left sm:text-right shrink-0">
                          <span className="text-[10px] text-slate-400 block uppercase font-medium">
                            Total TTC
                          </span>
                          <span className="font-mono font-black text-sm sm:text-base text-amber-400">
                            {formatEuro(quote.totalTTC)}
                          </span>
                          {quote.depositAmountTTC > 0 && (
                            <span className="text-[10px] text-slate-400 block font-mono">
                              Acompte {quote.depositPercent}% : {formatEuro(quote.depositAmountTTC)}
                            </span>
                          )}
                        </div>

                        <div
                          className="flex items-center gap-1.5 flex-wrap justify-end"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {/* Relances rapides si devis en attente ou signé sans facture */}
                          {(isPending || isSigned) && !invOptions.hasAnyInvoice && (
                            <>
                              {quote.client.phone && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => handleSendReminderWhatsApp(quote, e)}
                                    title="Relancer par WhatsApp"
                                    className="p-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 rounded-xl text-xs font-bold flex items-center gap-1 transition"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => handleSendReminderSMS(quote, e)}
                                    title="Relancer par SMS"
                                    className="p-2 bg-sky-600/20 hover:bg-sky-600/30 text-sky-400 border border-sky-500/30 rounded-xl text-xs font-bold flex items-center gap-1 transition"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}

                              {quote.client.email && (
                                <button
                                  type="button"
                                  onClick={(e) => handleSendReminderEmail(quote, e)}
                                  title="Relancer par Email"
                                  className="p-2 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-400 border border-indigo-500/30 rounded-xl text-xs font-bold flex items-center gap-1 transition"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}

                          {/* Aperçu PDF Devis */}
                          <button
                            type="button"
                            onClick={() => onOpenPDF(quote)}
                            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1 transition"
                            title="Voir et télécharger le PDF du devis"
                          >
                            <Eye className="w-3.5 h-3.5 text-amber-400" />
                            <span className="hidden sm:inline">PDF</span>
                          </button>

                          {/* Suivi Acompte */}
                          {quote.depositAmountTTC > 0 && !isDepositPaid && !invOptions.hasAnyInvoice && (
                            <button
                              type="button"
                              onClick={() => onOpenPayment(quote)}
                              className="p-2 bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30 rounded-xl text-xs font-bold flex items-center gap-1 transition"
                              title="RIB, lien de paiement ou suivi manuel d'acompte"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* BOUTON FACTURER 1-CLIC (Cas 1 : Acompte / 100%, Cas 2 : Solde, Déjà facturé : Voir) */}
                          {invOptions.isFullyInvoiced && invOptions.finalOrBalanceInvoice ? (
                            <button
                              type="button"
                              onClick={() => onOpenInvoice(invOptions.finalOrBalanceInvoice!)}
                              className="px-2.5 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 rounded-xl text-xs font-bold flex items-center gap-1 transition"
                              title="Ouvrir la facture liée"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>Voir facture</span>
                            </button>
                          ) : invOptions.canCreateBalance ? (
                            <button
                              type="button"
                              onClick={() => onCreateInvoice(quote, 'balance')}
                              className="px-3 py-2 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1 shadow transition"
                              title="Créer la facture de solde avec déduction de l'acompte facturé"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>Facture de solde</span>
                            </button>
                          ) : invOptions.canCreateDeposit ? (
                            <button
                              type="button"
                              onClick={() =>
                                setInvoiceMenuQuoteId((cur) => (cur === quote.id ? null : quote.id))
                              }
                              className={`px-3 py-2 rounded-xl text-xs flex items-center gap-1 transition ${
                                isProminentInvoice
                                  ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black shadow'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-bold'
                              }`}
                              title="Transformer ce devis en facture (acompte ou totalité)"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>Facturer</span>
                            </button>
                          ) : invOptions.canCreateFinal ? (
                            <button
                              type="button"
                              onClick={() => onCreateInvoice(quote, 'final')}
                              className={`px-3 py-2 rounded-xl text-xs flex items-center gap-1 transition ${
                                isProminentInvoice
                                  ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black shadow'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-bold'
                              }`}
                              title="Facturer 100 % du devis"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>Facturer</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Menu de choix Cas 1 : Facture d'acompte (X%) OU Facturer la totalité (100%) */}
                    {invoiceMenuQuoteId === quote.id && invOptions.canCreateDeposit && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="p-3 bg-slate-950/90 border border-emerald-500/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                      >
                        <span className="text-slate-200 font-semibold">
                          Comment facturer le devis <span className="font-mono">{quote.number}</span> ?
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setInvoiceMenuQuoteId(null);
                              onCreateInvoice(quote, 'deposit');
                            }}
                            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg transition"
                          >
                            Créer facture d'acompte ({quote.depositPercent}%)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setInvoiceMenuQuoteId(null);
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
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modale d'Export Comptable */}
      <AccountingExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        quotes={quotes}
        artisan={artisan}
      />

      {/* Modale Émission d'Avoir (conservée pour compatibilité) */}
      {creditNoteQuote && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Émettre une Facture d'Avoir</h3>
                <p className="text-xs text-slate-400">
                  Sur {creditNoteQuote.invoiceNumber || creditNoteQuote.number} (
                  {formatEuro(creditNoteQuote.totalTTC)})
                </p>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">
                Motif de l'avoir (mention légale obligatoire CGI art. 289) :
              </label>
              <input
                type="text"
                value={creditNoteReason}
                onChange={(e) => setCreditNoteReason(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-rose-400 outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreditNoteQuote(null)}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onCreateCreditNote && creditNoteQuote) {
                    onCreateCreditNote(creditNoteQuote, creditNoteReason);
                    setCreditNoteQuote(null);
                  }
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold"
              >
                Confirmer l'émission
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
