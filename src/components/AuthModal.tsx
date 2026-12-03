import React, { useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getPublicAppUrl } from '../utils/appUrl';
import {
  X,
  Mail,
  Lock,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  ArrowLeft,
  KeyRound,
  AlertTriangle,
} from 'lucide-react';

export type AuthModalMode = 'login' | 'signup' | 'forgot' | 'update_password';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (userEmail: string) => void;
  initialMode?: AuthModalMode;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onAuthSuccess,
  initialMode = 'signup',
}) => {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setMessage(null);
      setPassword('');
      setConfirmPassword('');
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const switchMode = (nextMode: AuthModalMode) => {
    setMode(nextMode);
    setMessage(null);
  };

  const formatAuthError = (rawMessage: string): string => {
    const lower = rawMessage.toLowerCase();

    if (lower.includes('email not confirmed')) {
      return "Votre adresse email n'est pas encore confirmée. Vérifiez vos spams ou cliquez sur le lien reçu.";
    }
    if (
      lower.includes('user already registered') ||
      lower.includes('already been registered') ||
      lower.includes('already exists')
    ) {
      return 'Un compte existe déjà avec cette adresse email. Essayez de vous connecter ou réinitialisez votre mot de passe.';
    }
    if (lower.includes('invalid login credentials')) {
      return 'Email ou mot de passe incorrect.';
    }
    if (lower.includes('password should be at least')) {
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    }
    if (lower.includes('rate limit') || lower.includes('too many requests')) {
      return 'Trop de tentatives. Patientez quelques instants avant de réessayer.';
    }
    if (lower.includes('failed to fetch') || lower.includes('network')) {
      return 'Connexion au serveur impossible. Vérifiez votre connexion internet et réessayez.';
    }

    return rawMessage || "Une erreur est survenue lors de l'authentification.";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage(null);

    try {
      // 1. Demande d'envoi d'email de réinitialisation
      if (mode === 'forgot') {
        const cleanEmail = email.trim().toLowerCase();
        if (!cleanEmail) {
          throw new Error('Veuillez saisir votre adresse email professionnelle.');
        }

        if (!isSupabaseConfigured || !supabase) {
          setMessage({
            type: 'error',
            text: "Mode local / démo actif (clés Supabase absentes) : l'envoi d'email de réinitialisation n'est pas disponible.",
          });
          return;
        }

        const redirectTo = `${getPublicAppUrl()}/?reset=1`;
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo,
        });
        if (error) throw error;

        setMessage({
          type: 'success',
          text: 'Email envoyé ! Cliquez sur le lien reçu dans votre boîte mail (vérifiez aussi vos spams) pour choisir un nouveau mot de passe.',
        });
        return;
      }

      // 2. Enregistrement du nouveau mot de passe après clic sur le lien reçu par mail
      if (mode === 'update_password') {
        if (password.length < 6) {
          throw new Error('Le nouveau mot de passe doit contenir au moins 6 caractères.');
        }
        if (password !== confirmPassword) {
          throw new Error('Les deux mots de passe ne correspondent pas.');
        }

        if (!isSupabaseConfigured || !supabase) {
          setMessage({
            type: 'error',
            text: 'Mode local / démo actif : impossible de modifier un mot de passe sans serveur Supabase.',
          });
          return;
        }

        const { data, error } = await supabase.auth.updateUser({ password });
        if (error) throw error;

        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', window.location.pathname);
        }

        setMessage({
          type: 'success',
          text: 'Votre nouveau mot de passe est enregistré ! Connexion en cours...',
        });
        setTimeout(() => {
          onAuthSuccess(data.user?.email || email);
          onClose();
        }, 900);
        return;
      }

      // 3. Mode local / démo transparent (sans Supabase configuré)
      if (!isSupabaseConfigured || !supabase) {
        setMessage({
          type: 'success',
          text: 'Mode local / démo activé : vos données restent uniquement sur cet appareil (aucune synchro Cloud).',
        });
        setTimeout(() => {
          onAuthSuccess(email.trim().toLowerCase());
          onClose();
        }, 900);
        return;
      }

      // 4. Inscription ou Connexion Supabase Auth réelle
      const cleanEmail = email.trim().toLowerCase();

      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: getPublicAppUrl(),
          },
        });
        if (error) throw error;

        // Détection explicite d'un compte déjà existant (Supabase renvoie identities: [])
        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMessage({
            type: 'error',
            text: 'Un compte existe déjà avec cette adresse email. Essayez de vous connecter ou réinitialisez votre mot de passe.',
          });
          return;
        }

        // Si confirmation email activée côté Supabase (pas de session immédiate)
        if (data?.user && !data.session) {
          setMessage({
            type: 'success',
            text: 'Compte créé ! Vérifiez votre boîte mail (et vos spams) puis cliquez sur le lien de confirmation avant de vous connecter.',
          });
          return;
        }

        setMessage({
          type: 'success',
          text: 'Compte créé avec succès ! Vous êtes connecté.',
        });
        setTimeout(() => {
          onAuthSuccess(cleanEmail);
          onClose();
        }, 800);
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;
        setMessage({
          type: 'success',
          text: 'Ravi de vous revoir ! Connexion réussie.',
        });
        setTimeout(() => {
          onAuthSuccess(cleanEmail);
          onClose();
        }, 800);
      }
    } catch (err: unknown) {
      const rawMsg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message || '')
          : '';
      setMessage({
        type: 'error',
        text: formatAuthError(rawMsg),
      });
    } finally {
      setIsLoading(false);
    }
  };

  const headerTitle =
    mode === 'signup'
      ? 'Créer un Compte Artisan'
      : mode === 'forgot'
      ? 'Mot de passe oublié'
      : mode === 'update_password'
      ? 'Nouveau mot de passe'
      : 'Connexion Espace Pro';

  const headerSubtitle = !isSupabaseConfigured
    ? 'Mode local / démo (sans synchro Cloud)'
    : mode === 'forgot'
    ? 'Récupération sécurisée par email'
    : mode === 'update_password'
    ? 'Choisissez votre nouveau mot de passe'
    : 'Synchronisation Cloud sécurisée';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header (Contraste blanc protégé via .modal-dark-header) */}
        <div className="modal-dark-header p-5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl">
              {mode === 'forgot' || mode === 'update_password' ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="font-bold text-white text-sm">{headerTitle}</h3>
              <p className="text-[10px] text-slate-300">{headerSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4">
          {/* Avertissement transparent si l'application tourne en mode local / démo */}
          {!isSupabaseConfigured && (
            <div className="p-3 bg-amber-500/15 border border-amber-500/40 rounded-xl text-xs text-amber-300 flex items-start gap-2 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Mode local / démo :</strong> les clés Supabase ne sont pas configurées sur
                cet environnement. Vos données sont stockées uniquement sur cet appareil (pas de
                synchronisation Cloud).
              </span>
            </div>
          )}

          {mode === 'signup' && isSupabaseConfigured && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>14 jours d'essai gratuit</strong> offerts sans engagement.
              </span>
            </div>
          )}

          {mode === 'forgot' && !message && (
            <p className="text-xs text-slate-300 leading-relaxed">
              Saisissez l'adresse email de votre compte : nous vous envoyons immédiatement un lien
              sécurisé pour réinitialiser votre mot de passe.
            </p>
          )}

          {message && (
            <div
              className={`p-3 rounded-xl text-xs flex items-start gap-2 leading-relaxed ${
                message.type === 'success'
                  ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'
              }`}
            >
              {message.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode !== 'update_password' && (
              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1">
                  Adresse Email Professionnelle
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                  <input
                    type="email"
                    placeholder="contact@artisan-btp.fr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
                    required
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'signup') && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-400">
                    Mot de Passe
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 hover:underline transition"
                    >
                      Mot de passe oublié ?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
                    required
                  />
                </div>
              </div>
            )}

            {mode === 'update_password' && (
              <>
                <div>
                  <label className="text-[11px] font-medium text-slate-400 block mb-1">
                    Nouveau mot de passe (min. 6 caractères)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                    <input
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      minLength={6}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-400 block mb-1">
                    Confirmer le nouveau mot de passe
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                    <input
                      type="password"
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      minLength={6}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
                      required
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs rounded-xl shadow-lg glow-amber transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isLoading
                ? 'Chargement...'
                : mode === 'signup'
                ? !isSupabaseConfigured
                  ? 'Continuer en mode local'
                  : 'Démarrer mon essai 14 jours'
                : mode === 'forgot'
                ? 'Envoyer le lien de réinitialisation'
                : mode === 'update_password'
                ? 'Enregistrer mon nouveau mot de passe'
                : 'Se connecter'}
            </button>
          </form>

          {/* Bascule Mode */}
          <div className="text-center pt-2 border-t border-slate-800 text-xs text-slate-400">
            {mode === 'signup' ? (
              <p>
                Déjà un compte ?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-amber-400 font-bold hover:underline"
                >
                  Se connecter
                </button>
              </p>
            ) : mode === 'login' ? (
              <p>
                Pas encore de compte ?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="text-amber-400 font-bold hover:underline"
                >
                  Créer un compte
                </button>
              </p>
            ) : (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 text-amber-400 font-bold hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Retour à la connexion
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
