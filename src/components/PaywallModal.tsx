import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Check,
  X,
  Infinity as InfinityIcon,
  ShieldCheck,
  CreditCard,
  RotateCcw,
  Crown,
  Landmark,
  Calendar,
} from 'lucide-react';
import {
  FREE_SEARCH_LIMIT,
  PRO_PLAN_PRICE_SEK,
  PaymentMethod,
  SubscriptionState,
  getRemainingFreeSearches,
} from '../services/subscription';
import type { PayoutAccountSummary } from '../services/payments';

interface Props {
  isOpen: boolean;
  theme: 'light' | 'dark';
  subscription: SubscriptionState;
  payoutStatus?: PayoutAccountSummary | null;
  blockedQuery?: string | null;
  onActivatePro: (options: { email?: string; paymentMethod: PaymentMethod }) => Promise<void> | void;
  onResetQuota?: () => void;
  onSimulateNextDay?: () => void;
  onTestPro?: () => void;
  onClose: () => void;
}

export const PaywallModal: React.FC<Props> = ({
  isOpen,
  theme,
  subscription,
  payoutStatus,
  blockedQuery,
  onActivatePro,
  onResetQuota,
  onSimulateNextDay,
  onTestPro,
  onClose,
}) => {
  const isLight = theme === 'light';
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    subscription.paymentMethod === 'card' ? 'card' : 'google_pay'
  );
  const [email, setEmail] = useState(subscription.email || '');
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setIsProcessing(false);
    setCheckoutError(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const remaining = getRemainingFreeSearches(subscription);
  const limitReached = !subscription.isPro && remaining === 0;

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing) return;
    setIsProcessing(true);
    setCheckoutError(null);
    try {
      await onActivatePro({ email: email.trim() || undefined, paymentMethod });
    } catch (err: any) {
      setCheckoutError(err?.message || 'Kunde inte starta betalningen. Försök igen.');
    } finally {
      setIsProcessing(false);
    }
  };

  const benefits = [
    {
      title: 'Oändligt med AI-sökningar',
      detail: `Slipp gränsen på ${FREE_SEARCH_LIMIT} sökningar per dag — sök fritt med vektor + OCR.`,
    },
    {
      title: 'Obegränsad Fråga AI (SSE RAG)',
      detail: 'Ställ hur många uppföljningsfrågor du vill till dina foton.',
    },
    {
      title: 'Smarta Album & AI-dublettgranskning',
      detail: 'Kurerade samlingar och skärpejämförelse i toppklass.',
    },
    {
      title: 'Ingen bindningstid',
      detail: 'Avsluta prenumerationen när som helst med ett klick.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/65 backdrop-blur-xl animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paywall-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md max-h-[92vh] overflow-y-auto overflow-x-hidden my-auto rounded-[32px] p-5 sm:p-6 relative transition-all ${
          isLight
            ? 'liquid-glass-light text-slate-900'
            : 'liquid-glass-dark text-white'
        }`}
      >
        {/* Subtle Apple Intelligence Ambient Glow */}
        <div className="absolute inset-0 overflow-hidden rounded-[32px] pointer-events-none">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-64 ai-intelligence-gradient opacity-20 rounded-full blur-3xl" />
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Stäng betalningsfönster"
          className={`absolute top-4 right-4 p-2 rounded-full transition-colors z-10 ${
            isLight
              ? 'text-slate-500 hover:text-slate-900 hover:bg-black/5'
              : 'text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex flex-col items-center text-center relative z-10">
          <div className="p-[1.5px] rounded-2xl ai-intelligence-gradient shadow-xl shadow-indigo-500/25 mb-2.5">
            <div className="w-12 h-12 rounded-[14px] bg-slate-950/90 text-white flex items-center justify-center">
              {subscription.isPro ? (
                <Crown className="w-5 h-5 text-amber-300" />
              ) : (
                <InfinityIcon className="w-6 h-6 text-sky-300" />
              )}
            </div>
          </div>

          <h2
            id="paywall-modal-title"
            className={`text-xl sm:text-2xl font-bold tracking-tight text-balance ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            {subscription.isPro ? 'PicFinder Pro är aktivt' : 'Uppgradera till PicFinder Pro'}
          </h2>

          <p
            className={`text-xs mt-1 max-w-xs leading-relaxed ${
              isLight ? 'text-slate-600' : 'text-slate-300'
            }`}
          >
            {subscription.isPro
              ? 'Du har oändligt med AI-sökningar och full tillgång till alla funktioner.'
              : limitReached
              ? `Du har använt dagens ${FREE_SEARCH_LIMIT} gratis sökningar. Kom tillbaka imorgon eller välj Pro för oändligt med sökningar.`
              : `Du har ${remaining} av ${FREE_SEARCH_LIMIT} gratis sökningar kvar idag. Lås upp obegränsad sökning redan nu.`}
          </p>

          {blockedQuery && !subscription.isPro && (
            <div
              className={`mt-2 px-3 py-1 rounded-xl text-[11px] font-medium max-w-full truncate border ${
                isLight
                  ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                  : 'bg-amber-500/15 border-amber-400/25 text-amber-200'
              }`}
            >
              Väntande sökning: ”{blockedQuery}”
            </div>
          )}
        </div>

        {/* Price Showcase */}
        <div
          className={`mt-3.5 rounded-3xl p-3.5 border relative z-10 ${
            isLight
              ? 'bg-white/75 border-white shadow-sm'
              : 'bg-white/[0.06] border-white/15'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className={`text-xs font-semibold ${isLight ? 'text-indigo-600' : 'text-sky-300'}`}>
                Månadsplan · Oändliga sökningar
              </div>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className={`text-3xl font-extrabold tracking-tight tabular-nums ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  {PRO_PLAN_PRICE_SEK} kr
                </span>
                <span className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  / månad
                </span>
              </div>
            </div>
            <div
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-xl tabular-nums ${
                isLight
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
              }`}
            >
              {subscription.isPro ? 'Aktiv plan' : 'Obegränsat'}
            </div>
          </div>

          <ul className="mt-3.5 space-y-2.5">
            {benefits.map((b) => (
              <li key={b.title} className="flex items-start gap-2.5 text-left">
                <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                  <Check className="w-3 h-3 stroke-[3]" />
                </div>
                <div className="min-w-0">
                  <div className={`text-xs font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    {b.title}
                  </div>
                  <div className={`text-[11px] leading-snug ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    {b.detail}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Active Pro Actions OR Checkout Form */}
        {subscription.isPro ? (
          <div className="mt-5 space-y-2.5 relative z-10">
            <div
              className={`p-3 rounded-2xl border text-xs flex items-center justify-between ${
                isLight
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                  : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
              }`}
            >
              <span className="font-medium">
                Betalsätt:{' '}
                {subscription.paymentMethod === 'card'
                  ? 'Betalkort'
                  : 'Google Pay / Play Billing'}{' '}
                · 69 kr/mån
              </span>
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            </div>

            {onResetQuota && (
              <button
                type="button"
                onClick={() => {
                  onResetQuota();
                  onClose();
                }}
                className={`w-full py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                  isLight
                    ? 'bg-white/75 hover:bg-white border-black/10 text-slate-700'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Återställ till gratisplan ({FREE_SEARCH_LIMIT} sökningar/dag)</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold rounded-2xl text-sm shadow-lg"
            >
              Fortsätt söka
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubscribe} className="mt-4 space-y-3 relative z-10">
            {/* Payment Method Selector (Google Pay primary + Card) */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('google_pay')}
                className={`p-2.5 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                  paymentMethod === 'google_pay'
                    ? isLight
                      ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                      : 'bg-white text-slate-950 border-white shadow-md'
                    : isLight
                    ? 'bg-white/60 border-black/10 text-slate-700 hover:bg-white'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Google Pay</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('card')}
                className={`p-2.5 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                  paymentMethod === 'card'
                    ? 'bg-blue-600 text-white border-blue-500 shadow-md'
                    : isLight
                    ? 'bg-white/60 border-black/10 text-slate-700 hover:bg-white'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>Kort · 69 kr/mån</span>
              </button>
            </div>

            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-post för kvitto (valfritt)"
              className={`w-full px-3.5 py-2.5 rounded-2xl border text-xs outline-none transition-colors ${
                isLight
                  ? 'bg-white/80 border-black/10 text-slate-900 placeholder-slate-400 focus:border-blue-500'
                  : 'bg-white/5 border-white/15 text-white placeholder-slate-500 focus:border-sky-400'
              }`}
            />

            {!payoutStatus?.canReceiveRealMoney && (
              <div
                className={`px-3 py-2 rounded-xl border text-[11px] leading-snug ${
                  isLight
                    ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                    : 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                }`}
              >
                <strong>Förhandsvisning (0 kr dras):</strong> Riktiga betalningar aktiveras så fort ägaren kopplar <code className="font-mono">STRIPE_SECRET_KEY</code> eller en Stripe Betallänk under <strong>Verktyg</strong>.
              </div>
            )}

            {checkoutError && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 text-[11px] font-medium">
                {checkoutError}
              </div>
            )}

            <button
              type="submit"
              disabled={isProcessing}
              className="w-full py-3.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-indigo-500 active:scale-[0.98] transition-all text-white font-semibold rounded-2xl text-sm shadow-xl shadow-indigo-600/30 ring-1 ring-white/25 flex items-center justify-center gap-2 disabled:opacity-70"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {isProcessing
                  ? payoutStatus?.canReceiveRealMoney
                    ? paymentMethod === 'google_pay' && payoutStatus?.stripeConfigured
                      ? 'Öppnar Google Pay…'
                      : 'Öppnar Stripe Checkout…'
                    : 'Aktiverar förhandsvisning…'
                  : paymentMethod === 'google_pay'
                  ? `Betala med Google Pay · ${PRO_PLAN_PRICE_SEK} kr/mån`
                  : `Starta PicFinder Pro · ${PRO_PLAN_PRICE_SEK} kr/mån`}
              </span>
            </button>

            <div className="flex items-center justify-between pt-0.5 text-[11px] gap-2">
              <span className={`flex items-center gap-1 truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                <Landmark className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {payoutStatus?.canReceiveRealMoney
                    ? `Säker betalning → ${payoutStatus.merchantDisplayName || 'PicFinder Pro'}`
                    : payoutStatus?.googlePayConfigured
                    ? `Mottagare sparad (${payoutStatus.googlePayEmail || payoutStatus.merchantDisplayName || 'Google Pay'})`
                    : payoutStatus?.bankName
                    ? `Förberedd utbetalning → ${payoutStatus.bankName}`
                    : 'Förhandsvisning (koppla Stripe under Verktyg)'}
                </span>
              </span>
              <button
                type="button"
                onClick={onClose}
                className={`font-semibold hover:underline shrink-0 ${
                  isLight ? 'text-slate-600' : 'text-slate-300'
                }`}
              >
                Inte nu
              </button>
            </div>
            {onTestPro && payoutStatus?.canReceiveRealMoney && (
              <button
                type="button"
                onClick={onTestPro}
                className={`w-full py-2 px-3 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                  isLight
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                    : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Testa Pro gratis (0 kr · testläge utan debitering)</span>
              </button>
            )}
            {(onResetQuota || onSimulateNextDay) && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {onResetQuota && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetQuota();
                      onClose();
                    }}
                    className={`py-2 px-3 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                      isLight
                        ? 'bg-white/75 hover:bg-white border-black/10 text-slate-700'
                        : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                    }`}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Återställ (2/dag)</span>
                  </button>
                )}
                {onSimulateNextDay && (
                  <button
                    type="button"
                    onClick={() => {
                      onSimulateNextDay();
                      onClose();
                    }}
                    className={`py-2 px-3 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                      isLight
                        ? 'bg-white/75 hover:bg-white border-black/10 text-slate-700'
                        : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                    }`}
                  >
                    <Calendar className="w-3 h-3" />
                    <span>Simulera ny dag</span>
                  </button>
                )}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
