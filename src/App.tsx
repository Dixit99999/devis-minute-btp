import { useState, useEffect } from 'react';
import type {
  Quote,
  ArtisanProfile,
  QuoteItem,
  PresetCatalogItem,
  Invoice,
  InvoiceType,
  InvoiceDueTerm,
  InvoicePaymentMethod,
  InvoiceSequenceState,
} from './types';
import { INITIAL_ARTISAN_PROFILE, PRESET_CATALOG } from './data/presets';
import { calculateTotals, generateQuoteNumber, generateCreditNoteNumber } from './utils/calculator';
import {
  createInvoiceFromQuote,
  issueInvoice,
  markInvoiceAsPaid,
  updateDraftInvoice,
} from './utils/invoiceManager';
import { QuickQuoteEditor } from './components/QuickQuoteEditor';
import { QuoteList } from './components/QuoteList';
import { ArtisanSettings } from './components/ArtisanSettings';
import { SignaturePad } from './components/SignaturePad';
import { QuotePDFModal } from './components/QuotePDFModal';
import { InvoicePDFModal } from './components/InvoicePDFModal';
import { PaymentModal, type DepositPaymentDetails } from './components/PaymentModal';
import { OnboardingModal } from './components/OnboardingModal';
import { AuthModal, type AuthModalMode } from './components/AuthModal';
import { SubscriptionModal } from './components/SubscriptionModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { InstallPwaModal } from './components/InstallPwaModal';
import { LandingPage } from './components/LandingPage';
import { LegalModal } from './components/LegalModal';
import { ClientSignView } from './components/ClientSignView';
import { PwaInstallBanner } from './components/PwaInstallBanner';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import {
  ensureSignToken,
  syncQuoteToCloud,
  fetchQuotesFromCloud,
  syncProfileToCloud,
  fetchProfileFromCloud,
  syncCustomCatalogToCloud,
  syncInvoiceToCloud,
  fetchInvoicesFromCloud,
  reserveInvoiceNumberFromCloud,
} from './services/syncService';
import {
  FileText,
  ListFilter,
  Building2,
  Sparkles,
  Smartphone,
  Sun,
  Moon,
  BellRing,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import confetti from 'canvas-confetti';

const STORAGE_KEY_ARTISAN = 'devis_minute_artisan_profile';
const STORAGE_KEY_QUOTES = 'devis_minute_quotes_list';
const STORAGE_KEY_INVOICES = 'devis_minute_invoices_list';
const STORAGE_KEY_INVOICE_COUNTER = 'devis_minute_invoice_counter';
const STORAGE_KEY_CATALOG = 'devis_minute_custom_catalog';
const STORAGE_KEY_USER_EMAIL = 'devis_minute_user_email';
const STORAGE_KEY_TRIAL_START = 'devis_minute_trial_start_date';
const STORAGE_KEY_THEME = 'devis_minute_theme';

export function App() {
  // Thème Sombre / Clair (Haute Visibilité Chantier) - Option 1 : Lumineux par défaut
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_THEME);
    return (saved === 'light' || saved === 'dark') ? saved : 'light';
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_THEME, theme);
    if (theme === 'light') {
      document.documentElement.classList.add('theme-light');
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.remove('theme-light');
      document.documentElement.classList.add('dark');
    }
  }, [theme]);

  // Profil Artisan persistant
  const [artisan, setArtisan] = useState<ArtisanProfile>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_ARTISAN);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { }
    }
    return {
      ...INITIAL_ARTISAN_PROFILE,
      defaultHourlyRate: 60,
      defaultTravelFee: 50,
      isOnboarded: true,
      sendSmsOnSign: true,
      sendEmailOnSign: true,
      notificationPhone: '06 12 34 56 78',
    };
  });

  const [userEmail, setUserEmail] = useState<string | null>(() => {
    return localStorage.getItem(STORAGE_KEY_USER_EMAIL) || null;
  });
  const [userId, setUserId] = useState<string | null>(null);

  // Date de démarrage de l'essai gratuit de 14 jours
  const [trialStartDate, setTrialStartDate] = useState<number | null>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_TRIAL_START);
    return saved ? Number(saved) : null;
  });

  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signup');

  // Catalogue personnalisé (cache local + synchro Supabase)
  const [customCatalog, setCustomCatalog] = useState<PresetCatalogItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CATALOG);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) { }
    return PRESET_CATALOG;
  });

  // Synchronisation complète avec Supabase Auth & Cloud Database
  useEffect(() => {
    const isRecoveryReturn =
      typeof window !== 'undefined' &&
      (new URLSearchParams(window.location.search).get('reset') === '1' ||
        window.location.hash.includes('type=recovery'));

    if (isRecoveryReturn) {
      setAuthModalMode('update_password');
      setShowAuthModal(true);
    }

    const hydrateFromCloud = async (uid: string) => {
      const [profileBundle, cloudQuotes, cloudInvoices] = await Promise.all([
        fetchProfileFromCloud(uid),
        fetchQuotesFromCloud(uid),
        fetchInvoicesFromCloud(uid),
      ]);

      if (profileBundle) {
        if (profileBundle.profile) {
          setArtisan((prev) => ({ ...prev, ...profileBundle.profile }));
        }
        if (profileBundle.customCatalog && profileBundle.customCatalog.length > 0) {
          setCustomCatalog(profileBundle.customCatalog);
          try {
            localStorage.setItem(
              STORAGE_KEY_CATALOG,
              JSON.stringify(profileBundle.customCatalog)
            );
          } catch (e) { }
        }
        if (profileBundle.invoiceCounter) {
          setInvoiceCounter((prev) => {
            const cloudC = profileBundle.invoiceCounter!;
            if (prev.year === cloudC.year) {
              return {
                year: cloudC.year,
                lastNumber: Math.max(prev.lastNumber, cloudC.lastNumber),
              };
            }
            return cloudC;
          });
        }
      }

      if (cloudQuotes && cloudQuotes.length > 0) {
        setQuotes(cloudQuotes);
        setCurrentQuote(cloudQuotes[0]);
      }

      if (cloudInvoices) {
        setInvoices(cloudInvoices);
      }
    };

    if (isSupabaseConfigured && supabase) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          setUserId(session.user.id);
          setUserEmail(session.user.email || null);
          void hydrateFromCloud(session.user.id);
        }
      });

      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setAuthModalMode('update_password');
          setShowAuthModal(true);
        }
        if (session?.user) {
          setUserId(session.user.id);
          setUserEmail(session.user.email || null);
          if (event === 'SIGNED_IN') {
            void hydrateFromCloud(session.user.id);
          }
        } else {
          setUserId(null);
          setUserEmail(null);
        }
      });

      return () => subscription.unsubscribe();
    }
  }, []);

  // Notification Toast Instantanée (Simulation SMS / Email reçu)
  const [activeAlert, setActiveAlert] = useState<{ title: string; message: string; type: 'sms' | 'email' | 'info' } | null>(null);

  // Liste de devis persistante (garantit un signToken UUID sur chaque devis)
  const [quotes, setQuotes] = useState<Quote[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_QUOTES);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((q: Quote) => ({
            ...q,
            signToken: q.id === 'quote-sample-1' ? q.signToken : ensureSignToken(q.signToken),
          }));
        }
      } catch (e) { }
    }

    // Exemple initial (100% cohérent Plombier Chauffagiste)
    const initialItems: QuoteItem[] = [
      {
        id: 'item-1',
        designation: 'Remplacement chauffe-eau électrique 200L vertical blindé',
        category: 'fourniture',
        room: 'Salle de bain',
        quantity: 1,
        unit: 'u',
        unitPriceHT: 680,
        costPriceHT: 350,
        vatRate: 10,
        totalHT: 680,
      },
      {
        id: 'item-2',
        designation: 'Dépose de l\'ancien ballon et raccordements hydrauliques cuivre',
        category: 'main_d_oeuvre',
        room: 'Salle de bain',
        quantity: 1,
        unit: 'forfait',
        unitPriceHT: 280,
        costPriceHT: 60,
        vatRate: 10,
        totalHT: 280,
      },
      {
        id: 'item-3',
        designation: 'Débouchage mécanique haute pression canalisation évier',
        category: 'main_d_oeuvre',
        room: 'Cuisine',
        quantity: 1,
        unit: 'forfait',
        unitPriceHT: 165,
        costPriceHT: 25,
        vatRate: 10,
        totalHT: 165,
      },
      {
        id: 'item-4',
        designation: 'Forfait déplacement et évacuation des gravats / ferraille',
        category: 'deplacement',
        quantity: 1,
        unit: 'forfait',
        unitPriceHT: 85,
        costPriceHT: 20,
        vatRate: 10,
        totalHT: 85,
      },
    ];

    const totals = calculateTotals(initialItems, 30, 'percent', 0);

    const initialQuote: Quote = {
      id: 'quote-sample-1',
      number: 'DEV-2026-001',
      createdAt: new Date().toLocaleDateString('fr-FR'),
      validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('fr-FR'),
      status: 'brouillon',
      docType: 'devis',
      client: {
        name: 'M. Philippe Martin',
        phone: '06 98 76 54 32',
        email: 'p.martin@gmail.com',
        address: '24 Avenue de la République',
        city: 'Paris',
        postalCode: '75011',
      },
      items: initialItems,
      discountType: 'percent',
      discountValue: 0,
      depositPercent: 30,
      ...totals,
    };

    return [initialQuote];
  });

  // Devis actif en cours d'édition
  const [currentQuote, setCurrentQuote] = useState<Quote>(() => quotes[0]);

  // Liste persistante des Factures (FAC-AAAA-NNN) + Compteur chronologique strict
  const [invoices, setInvoices] = useState<Invoice[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_INVOICES);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) { }
    }
    return [];
  });

  const [invoiceCounter, setInvoiceCounter] = useState<InvoiceSequenceState>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_INVOICE_COUNTER);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) { }
    }
    return { year: new Date().getFullYear(), lastNumber: 0 };
  });

  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);

  // Onglet courant : 'landing' par défaut pour les visiteurs, 'editor' pour les connectés
  const [activeView, setActiveView] = useState<'landing' | 'editor' | 'list' | 'settings'>(() =>
    userEmail ? 'editor' : 'landing'
  );

  // Calcul dynamique des jours restants sur l'essai de 14 jours
  const trialDaysRemaining = trialStartDate
    ? Math.max(0, 14 - Math.floor((Date.now() - trialStartDate) / (1000 * 60 * 60 * 24)))
    : 14;

  const handleAuthSuccess = (email: string) => {
    setUserEmail(email);
    localStorage.setItem(STORAGE_KEY_USER_EMAIL, email);
    if (!trialStartDate) {
      const now = Date.now();
      setTrialStartDate(now);
      localStorage.setItem(STORAGE_KEY_TRIAL_START, now.toString());
    }
    setActiveView('editor');
    setShowAuthModal(false);
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
    });
  };

  const handleSignOut = async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    setUserEmail(null);
    setUserId(null);
    localStorage.removeItem(STORAGE_KEY_USER_EMAIL);
    setActiveView('landing');
  };

  // Détection URL signature client à distance (?sign=<TOKEN> ou ?quote=...)
  const [clientSignToken] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('sign') || params.get('quote') || null;
    }
    return null;
  });
  const [isClientSignTesting, setIsClientSignTesting] = useState(false);
  const [remoteSignLoading, setRemoteSignLoading] = useState(false);
  const [remoteSignError, setRemoteSignError] = useState<string | null>(null);
  const [remoteSignData, setRemoteSignData] = useState<{
    quote: Quote;
    artisan: ArtisanProfile;
    isExpired: boolean;
  } | null>(null);

  // Chargement sécurisé du devis public via /api/public-quote (sauf démo quote-sample-1)
  useEffect(() => {
    if (!clientSignToken || clientSignToken === 'quote-sample-1') {
      return;
    }

    let cancelled = false;
    setRemoteSignLoading(true);
    setRemoteSignError(null);

    fetch(`/api/public-quote?token=${encodeURIComponent(clientSignToken)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
      .then(async (resp) => {
        const payload = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(
            (payload && typeof payload.error === 'string' && payload.error) ||
              'Lien de devis invalide ou introuvable.'
          );
        }
        return payload;
      })
      .then((payload) => {
        if (!cancelled) {
          setRemoteSignData({
            quote: payload.quote as Quote,
            artisan: payload.artisan as ArtisanProfile,
            isExpired: Boolean(payload.isExpired),
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRemoteSignError(
            err instanceof Error
              ? err.message
              : 'Impossible de charger le devis. Vérifiez votre connexion.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setRemoteSignLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientSignToken]);

  // Modales
  const [isSignatureOpen, setIsSignatureOpen] = useState(false);
  const [isPDFOpen, setIsPDFOpen] = useState(false);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(!artisan.isOnboarded);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [showSubscriptionModal, setShowSubscriptionModal] = useState<boolean>(false);
  const [showInstallModal, setShowInstallModal] = useState<boolean>(false);
  const [showLegalModal, setShowLegalModal] = useState<boolean>(false);
  const [legalDefaultTab, setLegalDefaultTab] = useState<'mentions' | 'privacy' | 'cgv'>('mentions');

  // Sauvegarde locale Offline-First
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_THEME, theme);
    if (theme === 'light') {
      document.documentElement.classList.add('theme-light');
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.remove('theme-light');
      document.documentElement.classList.add('dark');
    }
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_ARTISAN, JSON.stringify(artisan));
    if (userId) {
      syncProfileToCloud(artisan, userId);
    }
  }, [artisan, userId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_QUOTES, JSON.stringify(quotes));
  }, [quotes]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_INVOICES, JSON.stringify(invoices));
  }, [invoices]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_INVOICE_COUNTER, JSON.stringify(invoiceCounter));
  }, [invoiceCounter]);

  useEffect(() => {
    if (userEmail) {
      localStorage.setItem(STORAGE_KEY_USER_EMAIL, userEmail);
    }
  }, [userEmail]);

  const handleCatalogChange = (newCatalog: PresetCatalogItem[]) => {
    setCustomCatalog(newCatalog);
    try {
      localStorage.setItem(STORAGE_KEY_CATALOG, JSON.stringify(newCatalog));
    } catch (e) { }
    if (userId) {
      void syncCustomCatalogToCloud(newCatalog, userId);
    }
  };

  const handleUpdateCurrentQuote = (updatedQuote: Quote) => {
    const withToken: Quote =
      updatedQuote.id === 'quote-sample-1'
        ? updatedQuote
        : { ...updatedQuote, signToken: ensureSignToken(updatedQuote.signToken) };
    setCurrentQuote(withToken);
    setQuotes((prev) =>
      prev.map((q) => (q.id === withToken.id ? withToken : q))
    );
    if (userId) {
      void syncQuoteToCloud(withToken, userId);
    }
  };

  const handleCreateNewQuote = () => {
    const newNumber = generateQuoteNumber(quotes.length);
    const newQuote: Quote = {
      id: 'quote-' + Date.now(),
      signToken: ensureSignToken(),
      number: newNumber,
      docType: 'devis',
      createdAt: new Date().toLocaleDateString('fr-FR'),
      validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('fr-FR'),
      status: 'brouillon',
      client: {
        name: '',
        phone: '',
        email: '',
        address: '',
        city: '',
        postalCode: '',
      },
      items: [],
      discountType: 'percent',
      discountValue: 0,
      depositPercent: 30,
      ...calculateTotals([], 30, 'percent', 0),
    };

    setQuotes((prev) => [newQuote, ...prev]);
    setCurrentQuote(newQuote);
    if (userId) {
      void syncQuoteToCloud(newQuote, userId);
    }
    setActiveView('editor');
  };

  // Création d'une Facture d'Avoir légale (CGI art. 289)
  const handleCreateCreditNote = (originalQuote: Quote, reason: string) => {
    const countAvoirs = quotes.filter((q) => q.docType === 'avoir').length;
    const creditNum = generateCreditNoteNumber(countAvoirs);
    const invoiceRef = originalQuote.invoiceNumber || originalQuote.number;

    const creditNote: Quote = {
      ...originalQuote,
      id: 'avoir-' + Date.now(),
      docType: 'avoir',
      number: creditNum,
      creditNoteNumber: creditNum,
      originalInvoiceNumber: invoiceRef,
      creditNoteReason: reason || 'Annulation / Rectification de facture suite à accord commercial',
      createdAt: new Date().toLocaleDateString('fr-FR'),
      validUntil: new Date().toLocaleDateString('fr-FR'),
      status: 'avoir_emis',
    };

    setQuotes((prev) => [creditNote, ...prev]);
    setCurrentQuote(creditNote);
    setIsPDFOpen(true);
  };

  const handleSignatureSaved = (signatureDataUrl: string) => {
    const updated: Quote = {
      ...currentQuote,
      signatureDataUrl,
      signedAt: new Date().toLocaleDateString('fr-FR') + ' à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      status: 'signe',
    };
    handleUpdateCurrentQuote(updated);
    setIsSignatureOpen(false);
    setIsPDFOpen(true);

    // Vibration haptique mobile si disponible
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([100, 50, 100]);
    }

    // Notification locale de confirmation
    setActiveAlert({
      type: 'info',
      title: '✅ Signature Client Enregistrée !',
      message: `Le devis ${currentQuote.number} a été signé par ${currentQuote.client.name || 'le client'} (${currentQuote.totalTTC.toFixed(2)} € TTC) et horodaté.`,
    });

    setTimeout(() => {
      setActiveAlert(null);
    }, 6000);
  };

  const handlePaymentSuccess = (quoteId: string, details: DepositPaymentDetails) => {
    setQuotes((prev) =>
      prev.map((q) => {
        if (q.id !== quoteId) return q;
        const updated: Quote = {
          ...q,
          status: 'acompte_paye',
          depositPaidMethod: details.method,
          depositPaidAt: details.paidAt,
        };
        if (userId) {
          syncQuoteToCloud(updated, userId);
        }
        return updated;
      })
    );
    if (currentQuote.id === quoteId) {
      setCurrentQuote((prev) => ({
        ...prev,
        status: 'acompte_paye',
        depositPaidMethod: details.method,
        depositPaidAt: details.paidAt,
      }));
    }
  };

  const handleCreateInvoiceFromQuote = async (quoteToInvoice: Quote, type: InvoiceType) => {
    try {
      // Réservation atomique du numéro FAC-AAAA-NNN côté Supabase si l'utilisateur est connecté
      let reserved: { invoiceNumber: string; nextCounter: InvoiceSequenceState } | null = null;
      if (userId && isSupabaseConfigured) {
        reserved = await reserveInvoiceNumberFromCloud(new Date().getFullYear());
      }

      const { invoice, nextCounter } = createInvoiceFromQuote({
        quote: quoteToInvoice,
        type,
        artisan,
        existingInvoices: invoices,
        counterState: invoiceCounter,
        reservedInvoiceNumber: reserved?.invoiceNumber,
        reservedCounterState: reserved?.nextCounter,
      });

      setInvoices((prev) => [invoice, ...prev]);
      setInvoiceCounter(nextCounter);
      if (userId) {
        void syncInvoiceToCloud(invoice, userId);
      }

      // Met à jour le statut d'avancement du devis tout en le gardant en tant que devis
      const nextQuoteStatus =
        type === 'deposit' ? 'facture_acompte' : 'facture_solde';
      const updatedQuote: Quote = {
        ...quoteToInvoice,
        signToken:
          quoteToInvoice.id === 'quote-sample-1'
            ? quoteToInvoice.signToken
            : ensureSignToken(quoteToInvoice.signToken),
        docType: 'devis',
        status: nextQuoteStatus,
        invoiceNumber: invoice.invoiceNumber,
      };
      setQuotes((prev) => prev.map((q) => (q.id === updatedQuote.id ? updatedQuote : q)));
      if (currentQuote.id === updatedQuote.id) {
        setCurrentQuote(updatedQuote);
      }
      if (userId) {
        void syncQuoteToCloud(updatedQuote, userId);
      }

      setIsPDFOpen(false);
      setActiveInvoiceId(invoice.id);

      confetti({
        particleCount: 70,
        spread: 60,
        origin: { y: 0.6 },
      });

      setActiveAlert({
        type: 'info',
        title: `🧾 Facture ${invoice.invoiceNumber} créée (Brouillon)`,
        message: `Vérifiez les dates puis cliquez sur "Valider et émettre la facture" pour la verrouiller.`,
      });
      setTimeout(() => setActiveAlert(null), 5000);
    } catch (err) {
      setActiveAlert({
        type: 'info',
        title: 'Facturation impossible',
        message: err instanceof Error ? err.message : 'Erreur lors de la création de la facture.',
      });
      setTimeout(() => setActiveAlert(null), 5000);
    }
  };

  const handleUpdateDraftInvoice = (
    invoiceId: string,
    patch: {
      issueDate?: string;
      serviceDate?: string;
      dueTerm?: InvoiceDueTerm;
      notes?: string;
      itemDesignations?: Record<string, string>;
    }
  ) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const updated = updateDraftInvoice(inv, patch);
        if (userId) {
          void syncInvoiceToCloud(updated, userId);
        }
        return updated;
      })
    );
  };

  const handleIssueInvoice = (invoiceId: string) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const issued = issueInvoice(inv);
        if (userId) {
          void syncInvoiceToCloud(issued, userId);
        }
        return issued;
      })
    );
    const target = invoices.find((i) => i.id === invoiceId);
    setActiveAlert({
      type: 'info',
      title: `🔒 Facture ${target?.invoiceNumber || ''} émise et verrouillée`,
      message: 'La facture est désormais définitive et prête à être transmise au client.',
    });
    setTimeout(() => setActiveAlert(null), 5000);
  };

  const handleMarkInvoicePaid = (
    invoiceId: string,
    paymentMethod: InvoicePaymentMethod,
    paidAt: string
  ) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const paid = markInvoiceAsPaid(inv, paymentMethod, paidAt);
        if (userId) {
          void syncInvoiceToCloud(paid, userId);
        }
        return paid;
      })
    );
    const target = invoices.find((i) => i.id === invoiceId);
    if (target) {
      setActiveAlert({
        type: 'info',
        title: `✅ Facture ${target.invoiceNumber} acquittée`,
        message: `Règlement enregistré (${paymentMethod}) — tampon "FACTURE ACQUITTÉE" ajouté au PDF.`,
      });
      setTimeout(() => setActiveAlert(null), 5000);
    }
  };

  const handleConvertToInvoice = (type: 'acompte' | 'solde', targetQuote?: Quote) => {
    const quoteToConvert = targetQuote || currentQuote;
    const hasDepositInvoice = invoices.some(
      (inv) => inv.quoteId === quoteToConvert.id && inv.type === 'deposit'
    );
    const mappedType: InvoiceType =
      type === 'acompte' ? 'deposit' : hasDepositInvoice ? 'balance' : 'final';
    handleCreateInvoiceFromQuote(quoteToConvert, mappedType);
  };

  const handleOnboardingComplete = (completedProfile: ArtisanProfile) => {
    setArtisan(completedProfile);
    setShowOnboarding(false);
  };

  // VUE AUTONOME CLIENT : Signature électronique à distance sécurisée (?sign=<TOKEN>)
  if (clientSignToken || isClientSignTesting) {
    const isRealClientMode = Boolean(clientSignToken);
    const isDemoSampleToken = clientSignToken === 'quote-sample-1';

    // Mode client distant réel via /api/public-quote & /api/sign-quote
    if (isRealClientMode && !isDemoSampleToken) {
      if (remoteSignLoading) {
        return (
          <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
            <div className="glass-card p-6 rounded-3xl border border-slate-800 max-w-sm w-full text-center space-y-3">
              <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
              <h2 className="text-sm font-black text-white">Chargement sécurisé du devis...</h2>
              <p className="text-xs text-slate-400">
                Vérification de votre lien unique en cours.
              </p>
            </div>
          </div>
        );
      }

      if (remoteSignError || !remoteSignData) {
        return (
          <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
            <div className="glass-card p-6 rounded-3xl border border-rose-500/40 max-w-md w-full text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h2 className="text-base font-black text-white">Devis inaccessible</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {remoteSignError || 'Ce lien de devis est invalide, expiré ou introuvable.'}
              </p>
              <p className="text-[11px] text-slate-400">
                Si le problème persiste, demandez à votre artisan de vous renvoyer le lien du devis.
              </p>
            </div>
          </div>
        );
      }

      return (
        <ClientSignView
          quote={remoteSignData.quote}
          artisan={remoteSignData.artisan}
          isClientMode
          isExpired={remoteSignData.isExpired}
          onRemoteSign={async (signatureDataUrl) => {
            const resp = await fetch('/api/sign-quote', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                token: clientSignToken,
                signatureData: signatureDataUrl,
              }),
            });
            const payload = await resp.json().catch(() => ({}));
            if (!resp.ok) {
              throw new Error(
                (payload && typeof payload.error === 'string' && payload.error) ||
                  "Impossible d'enregistrer la signature."
              );
            }
            return { signedAt: String(payload.signedAt || '') };
          }}
          onSignComplete={(signedQuote) => {
            setRemoteSignData((prev) =>
              prev ? { ...prev, quote: signedQuote } : prev
            );
          }}
        />
      );
    }

    // Mode test artisan ou démo locale (token === 'quote-sample-1')
    const signQuote =
      quotes.find(
        (q) =>
          q.id === (clientSignToken || currentQuote.id) ||
          (clientSignToken && q.signToken === clientSignToken)
      ) || currentQuote;

    return (
      <ClientSignView
        quote={signQuote}
        artisan={artisan}
        isClientMode={isRealClientMode}
        onSignComplete={(signedQuote) => {
          handleUpdateCurrentQuote(signedQuote);
          setActiveAlert({
            type: 'info',
            title: '✅ Devis Signé en Ligne !',
            message: `Devis ${signedQuote.number} validé et signé par ${signedQuote.client.name || 'le client'} (${signedQuote.totalTTC.toFixed(2)} € TTC).`,
          });
          setTimeout(() => setActiveAlert(null), 6000);
        }}
        onBackToApp={
          isRealClientMode
            ? undefined
            : () => {
                setIsClientSignTesting(false);
              }
        }
      />
    );
  }

  return (
    <div className={`min-h-screen flex flex-col font-sans transition-colors duration-200 ${theme === 'light' ? 'bg-slate-100 text-slate-900 theme-light' : 'bg-slate-950 text-slate-100'
      }`}>
      {/* Bannière d'installation PWA 1-Clic */}
      <PwaInstallBanner />

      {/* Navigation Top Bar Mobile-Optimized */}
      <header className={`sticky top-0 z-30 backdrop-blur-md border-b transition-colors duration-200 ${theme === 'light' ? 'bg-white/95 border-slate-200 shadow-sm' : 'bg-slate-900/95 border-slate-800'
        }`}>
        <div className="max-w-4xl mx-auto px-2.5 sm:px-4 h-14 flex items-center justify-between w-full">
          {!userEmail ? (
            <div className="flex items-center justify-between w-full gap-2">
              {/* Logo & Marque */}
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-sm shadow glow-amber shrink-0">
                  ⚡
                </div>
                <div className="min-w-0">
                  <span className="font-black text-xs sm:text-sm tracking-tight text-slate-900 dark:text-white block leading-tight truncate">
                    Devis Minute
                  </span>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold hidden sm:block">
                    14 jours d'essai offerts
                  </span>
                </div>
              </div>

              {/* Actions Visiteur compactes (aucun débordement sur smartphone) */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('login');
                    setShowAuthModal(true);
                  }}
                  className="px-2 sm:px-2.5 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Connexion
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('signup');
                    setShowAuthModal(true);
                  }}
                  className="px-2.5 sm:px-3.5 py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs rounded-xl shadow glow-amber transition"
                >
                  Essai 14j
                </button>

                <button
                  type="button"
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  className={`p-1.5 rounded-lg border text-xs font-bold transition flex items-center justify-center ${theme === 'light'
                      ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200 shadow-sm'
                      : 'bg-slate-800 border-slate-700 text-amber-400 hover:bg-slate-700'
                    }`}
                  title={theme === 'dark' ? 'Passer en Mode Lumineux (Clair)' : 'Passer en Mode Sombre'}
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => setShowInstallModal(true)}
                  className="hidden md:flex p-1.5 sm:px-2.5 sm:py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-slate-700 dark:text-slate-300 hover:text-amber-500 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold items-center gap-1 transition"
                  title="Installer l'application sur smartphone"
                >
                  <Smartphone className="w-3.5 h-3.5 text-amber-500" />
                  <span>Installer</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between w-full gap-2">
              {/* Logo compact */}
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-sm shadow glow-amber shrink-0">
                  ⚡
                </div>
                <div className="min-w-0">
                  <span className="font-black text-xs sm:text-sm tracking-tight text-slate-900 dark:text-white block leading-tight truncate">
                    Devis Minute
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 hidden sm:block truncate">
                    {artisan.companyName || 'Artisan Pro'}
                  </span>
                </div>
              </div>

              {/* Navigation Desktop (masquée sur mobile, déportée en bas) */}
              <nav className="hidden md:flex items-center gap-1.5">
                <button
                  onClick={() => setActiveView('landing')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${activeView === 'landing'
                      ? 'bg-amber-500 text-slate-950 shadow glow-amber'
                      : theme === 'light' ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  title="Présentation & Simulateur"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Offre</span>
                </button>

                <button
                  onClick={() => setActiveView('editor')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${activeView === 'editor'
                      ? 'bg-amber-500 text-slate-950 shadow glow-amber'
                      : theme === 'light' ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Devis</span>
                </button>

                <button
                  onClick={() => setActiveView('list')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${activeView === 'list'
                      ? 'bg-amber-500 text-slate-950 shadow glow-amber'
                      : theme === 'light' ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                >
                  <ListFilter className="w-3.5 h-3.5" />
                  <span>Chantiers</span>
                </button>

                <button
                  onClick={() => setActiveView('settings')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${activeView === 'settings'
                      ? 'bg-amber-500 text-slate-950 shadow glow-amber'
                      : theme === 'light' ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  title="Mon Entreprise"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Profil</span>
                </button>
              </nav>

              {/* Actions droites ultra-compactes */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Badge Compte à Rebours Essai */}
                <button
                  type="button"
                  onClick={() => setShowSubscriptionModal(true)}
                  className="px-2 sm:px-2.5 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 rounded-lg text-[11px] sm:text-xs font-black flex items-center gap-1 shadow-sm transition shrink-0"
                  title="Gérer mon forfait"
                >
                  <Sparkles className="w-3 h-3 fill-current text-amber-500" />
                  <span>{trialDaysRemaining > 0 ? `J-${trialDaysRemaining}` : 'Expiré'}</span>
                </button>

                {/* Bouton Toggle Thème */}
                <button
                  type="button"
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  className={`p-1.5 rounded-lg border text-xs font-bold transition flex items-center justify-center gap-1 ${theme === 'light'
                      ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200 shadow-sm'
                      : 'bg-slate-800 border-slate-700 text-amber-400 hover:bg-slate-700'
                    }`}
                  title={theme === 'dark' ? 'Passer en Mode Lumineux (Clair)' : 'Passer en Mode Sombre'}
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span className="hidden lg:inline">{theme === 'dark' ? 'Soleil' : 'Nuit'}</span>
                </button>

                {/* Bouton PWA masqué sur mobile */}
                <button
                  type="button"
                  onClick={() => setShowInstallModal(true)}
                  className="hidden md:flex p-1.5 sm:px-2.5 sm:py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-slate-700 dark:text-slate-300 hover:text-amber-500 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold items-center gap-1 transition"
                  title="Installer l'application sur smartphone"
                >
                  <Smartphone className="w-3.5 h-3.5 text-amber-500" />
                  <span>Installer</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Indicateur de Statut Réseau / Mode Hors-ligne */}
      <OfflineIndicator />

      {/* Toast Notification Alert (SMS / Email en direct) */}
      {activeAlert && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md w-[calc(100%-2rem)] animate-bounce-short bg-slate-900 border-2 border-amber-500 text-white p-4 rounded-2xl shadow-2xl flex items-start gap-3 backdrop-blur-xl">
          <div className="p-2 bg-amber-500 text-slate-950 rounded-xl shrink-0 mt-0.5 animate-pulse">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-black text-sm text-amber-400">{activeAlert.title}</h4>
              <button
                type="button"
                onClick={() => setActiveAlert(null)}
                className="text-slate-400 hover:text-white text-xs font-bold px-1"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-200 mt-1 leading-relaxed">{activeAlert.message}</p>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-28 md:pb-8">
        {!userEmail ? (
          <LandingPage
            onStartFreeTrial={() => {
              setAuthModalMode('signup');
              setShowAuthModal(true);
            }}
            onOpenLegal={(tab) => {
              setLegalDefaultTab(tab);
              setShowLegalModal(true);
            }}
          />
        ) : (
          <>
            {activeView === 'landing' && (
              <LandingPage
                onStartFreeTrial={() => setActiveView('editor')}
                onOpenLegal={(tab) => {
                  setLegalDefaultTab(tab);
                  setShowLegalModal(true);
                }}
              />
            )}

            {activeView === 'editor' && (
              <QuickQuoteEditor
                quote={currentQuote}
                artisan={artisan}
                customCatalog={customCatalog}
                onCatalogChange={handleCatalogChange}
                onUpdateQuote={handleUpdateCurrentQuote}
                onOpenSignature={() => setIsSignatureOpen(true)}
                onOpenPreview={() => setIsPDFOpen(true)}
                onOpenPayment={() => setIsPaymentOpen(true)}
                onOpenClientSign={() => setIsClientSignTesting(true)}
                onConvertToInvoice={(type) => handleConvertToInvoice(type)}
                onOpenSettings={() => setActiveView('settings')}
              />
            )}

            {activeView === 'list' && (
              <QuoteList
                quotes={quotes}
                invoices={invoices}
                artisan={artisan}
                onSelectQuote={(q) => {
                  setCurrentQuote(q);
                  setActiveView('editor');
                }}
                onCreateNewQuote={handleCreateNewQuote}
                onCreateCreditNote={handleCreateCreditNote}
                onOpenPDF={(q) => {
                  setCurrentQuote(q);
                  setIsPDFOpen(true);
                }}
                onOpenPayment={(q) => {
                  setCurrentQuote(q);
                  setIsPaymentOpen(true);
                }}
                onCreateInvoice={handleCreateInvoiceFromQuote}
                onOpenInvoice={(inv) => setActiveInvoiceId(inv.id)}
                onMarkInvoicePaid={handleMarkInvoicePaid}
              />
            )}

            {activeView === 'settings' && (
              <div className="space-y-4">
                {/* Bannière Forfait & Déconnexion */}
                <div className="glass-panel p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 border border-amber-500/30">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-amber-500 rounded-xl text-slate-950">
                      <Sparkles className="w-5 h-5 fill-current" />
                    </div>
                    <div>
                      <h3 className="text-xs sm:text-sm font-black text-white">
                        Connecté : {userEmail}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {trialDaysRemaining > 0
                          ? `Période d'essai active (${trialDaysRemaining} jours restants) • Forfait Pro 59€/m`
                          : 'Essai expiré • Abonnement Pro requis'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 border border-slate-700 rounded-lg text-xs font-bold transition"
                    >
                      Déconnexion
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSubscriptionModal(true)}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-black shadow glow-amber transition"
                    >
                      Mon Forfait
                    </button>
                  </div>
                </div>

                <ArtisanSettings
                  profile={artisan}
                  onSave={(updated) => setArtisan(updated)}
                />

                {/* Pied de page Réglages : Accès rapide Conformité Légale & RGPD */}
                <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-400">
                  <button
                    type="button"
                    onClick={() => {
                      setLegalDefaultTab('mentions');
                      setShowLegalModal(true);
                    }}
                    className="hover:text-amber-400 transition"
                  >
                    Mentions Légales
                  </button>
                  <span className="text-slate-600">•</span>
                  <button
                    type="button"
                    onClick={() => {
                      setLegalDefaultTab('privacy');
                      setShowLegalModal(true);
                    }}
                    className="hover:text-amber-400 transition"
                  >
                    Confidentialité & RGPD
                  </button>
                  <span className="text-slate-600">•</span>
                  <button
                    type="button"
                    onClick={() => {
                      setLegalDefaultTab('cgv');
                      setShowLegalModal(true);
                    }}
                    className="hover:text-amber-400 transition"
                  >
                    Conditions Générales (CGV / CGU)
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Modale Onboarding */}
      {showOnboarding && userEmail && (
        <OnboardingModal
          initialProfile={artisan}
          onComplete={handleOnboardingComplete}
        />
      )}

      {/* Modale Authentification */}
      <AuthModal
        isOpen={showAuthModal}
        initialMode={authModalMode}
        onClose={() => setShowAuthModal(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      {/* Modale Abonnement Stripe */}
      <SubscriptionModal
        isOpen={showSubscriptionModal}
        onClose={() => setShowSubscriptionModal(false)}
        userEmail={userEmail || undefined}
      />

      {/* Modale Signature Tactile */}
      {isSignatureOpen && (
        <SignaturePad
          clientName={currentQuote.client.name}
          totalTTC={currentQuote.totalTTC}
          onSave={handleSignatureSaved}
          onClose={() => setIsSignatureOpen(false)}
        />
      )}

      {/* Modale PDF A4 & Partage / Facturation */}
      {isPDFOpen && (
        <QuotePDFModal
          quote={currentQuote}
          artisan={artisan}
          invoices={invoices}
          onClose={() => setIsPDFOpen(false)}
          onOpenPayment={() => {
            setIsPDFOpen(false);
            setIsPaymentOpen(true);
          }}
          onOpenClientSign={() => {
            setIsPDFOpen(false);
            setIsClientSignTesting(true);
          }}
          onCreateInvoice={handleCreateInvoiceFromQuote}
          onOpenInvoice={(inv) => {
            setIsPDFOpen(false);
            setActiveInvoiceId(inv.id);
          }}
          onConvertToInvoice={handleConvertToInvoice}
          onCreateCreditNote={handleCreateCreditNote}
        />
      )}

      {/* Modale Facture A4 (Brouillon / Émise / Acquittée) */}
      {activeInvoiceId && (() => {
        const activeInv = invoices.find((i) => i.id === activeInvoiceId);
        if (!activeInv) return null;
        return (
          <InvoicePDFModal
            invoice={activeInv}
            artisan={artisan}
            onClose={() => setActiveInvoiceId(null)}
            onUpdateDraft={handleUpdateDraftInvoice}
            onIssueInvoice={handleIssueInvoice}
            onMarkPaid={handleMarkInvoicePaid}
          />
        );
      })()}

      {/* Modale Encaissement Acompte */}
      {isPaymentOpen && (
        <PaymentModal
          quote={currentQuote}
          artisan={artisan}
          onPaymentSuccess={handlePaymentSuccess}
          onClose={() => setIsPaymentOpen(false)}
          onOpenSettings={() => {
            setIsPaymentOpen(false);
            setActiveView('settings');
          }}
        />
      )}

      {/* Modale d'Installation PWA sur Smartphone */}
      <InstallPwaModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
      />

      {/* Modale Juridique & Conformité Réglementaire (LCEN, RGPD, CGV) */}
      <LegalModal
        isOpen={showLegalModal}
        onClose={() => setShowLegalModal(false)}
        defaultTab={legalDefaultTab}
      />

      {/* Bottom Navigation Bar Mobile (Style Application Native iOS / Android) */}
      {userEmail && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200 dark:border-slate-800 px-2 py-1.5 flex items-center justify-around shadow-2xl">
          <button
            type="button"
            onClick={() => setActiveView('editor')}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition ${activeView === 'editor'
                ? 'text-amber-600 dark:text-amber-400 font-black'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-semibold'
              }`}
          >
            <div className={`p-1 rounded-lg ${activeView === 'editor' ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400' : ''}`}>
              <FileText className="w-5 h-5" />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Devis</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('list')}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition ${activeView === 'list'
                ? 'text-amber-600 dark:text-amber-400 font-black'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-semibold'
              }`}
          >
            <div className={`p-1 rounded-lg ${activeView === 'list' ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400' : ''}`}>
              <ListFilter className="w-5 h-5" />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Chantiers</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition ${activeView === 'settings'
                ? 'text-amber-600 dark:text-amber-400 font-black'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-semibold'
              }`}
          >
            <div className={`p-1 rounded-lg ${activeView === 'settings' ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400' : ''}`}>
              <Building2 className="w-5 h-5" />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Profil</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('landing')}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition ${activeView === 'landing'
                ? 'text-amber-600 dark:text-amber-400 font-black'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-semibold'
              }`}
          >
            <div className={`p-1 rounded-lg ${activeView === 'landing' ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400' : ''}`}>
              <Sparkles className="w-5 h-5" />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Offre</span>
          </button>
        </nav>
      )}
    </div>
  );
}

export default App;
