export const PRO_PRICE_ORE = 6900; // 69,00 SEK / månad
export const PRO_CURRENCY = 'sek';

export type PayoutDestinationMode = 'google_pay' | 'bank';
export type PaymentReadinessMode = 'stripe_api' | 'payment_link' | 'preview';

export interface PayoutAccountSummary {
  payoutMode: PayoutDestinationMode;
  stripeConfigured: boolean;
  webhookConfigured: boolean;
  checkoutReady?: boolean;
  stripeRecoveryReady?: boolean;
  canReceiveRealMoney?: boolean;
  readinessMode?: PaymentReadinessMode;
  paymentLinkUrl?: string;
  stripeKeyInvalid?: boolean;
  stripeChargesEnabled?: boolean;
  stripePayoutsEnabled?: boolean;
  ownerLockEnabled?: boolean;
  ownerPasscodeSource?: 'env' | 'claimed' | 'none';
  googlePayConfigured: boolean;
  googlePayEnvironment: 'TEST' | 'PRODUCTION';
  googlePayMerchantId?: string;
  maskedGooglePayMerchantId?: string;
  maskedPaymentsProfileId?: string;
  googlePayEmail?: string;
  merchantDisplayName?: string;
  stripePublishableKey?: string;
  accountHolderName?: string;
  bankName?: string;
  maskedIban?: string;
  maskedClearingAccount?: string;
  currency: 'SEK';
  payoutSchedule?: string;
  availableSek?: number;
  pendingSek?: number;
  liveConnected?: boolean;
  source: 'google_pay_merchant' | 'stripe_live' | 'owner_config' | 'unconfigured';
  lastUpdatedAt?: string;
}

export interface RevenueTransaction {
  id: string;
  amountSek: number;
  feeSek: number;
  netSek: number;
  currency: 'SEK';
  paymentMethod: 'google_pay' | 'card' | 'apple_pay';
  buyerLabel: string;
  destinationLabel: string;
  mode: 'live' | 'preview';
  statusLabel: string;
  createdAt: string;
}

export interface StripePayoutItem {
  id: string;
  amountSek: number;
  status: string;
  arrivalDate: string;
}

export interface RevenueSummary {
  totalGrossSek: number;
  totalNetSek: number;
  liveGrossSek: number;
  liveNetSek: number;
  previewGrossSek: number;
  buyerCount: number;
  liveBuyerCount: number;
  currency: 'SEK';
  destinationLabel: string;
  availableSek?: number;
  pendingSek?: number;
  payouts?: StripePayoutItem[];
}

export function normalizeIban(raw: string): string {
  return String(raw || '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

/**
 * Validates a Swedish IBAN (SE + 22 digits = 24 chars) using ISO 13616 Mod-97 checksum.
 */
export function validateSwedishIban(raw: string): { valid: boolean; normalized?: string; error?: string } {
  const normalized = normalizeIban(raw);
  if (!normalized) {
    return { valid: false, error: 'Ange ett svenskt IBAN-nummer (t.ex. SE45 5000 0000 0583 9825 7466).' };
  }
  if (!/^SE\d{22}$/.test(normalized)) {
    return {
      valid: false,
      error: 'Svenskt IBAN måste börja med SE följt av exakt 22 siffror (totalt 24 tecken).',
    };
  }

  // Move first 4 chars to end and convert letters (A=10..Z=35)
  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  let numericStr = '';
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) {
      numericStr += String(code - 55);
    } else {
      numericStr += ch;
    }
  }

  // Iterative modulo 97 to avoid floating point precision issues
  let remainder = 0;
  for (let i = 0; i < numericStr.length; i++) {
    remainder = (remainder * 10 + Number(numericStr[i])) % 97;
  }

  if (remainder !== 1) {
    return { valid: false, error: 'Ogiltig IBAN-kontrollsiffra. Kontrollera att alla siffror stämmer.' };
  }

  return { valid: true, normalized };
}

export function validateClearingAndAccount(
  clearingRaw: string,
  accountRaw: string
): { valid: boolean; clearing?: string; account?: string; error?: string } {
  const clearing = String(clearingRaw || '').replace(/[\s-]/g, '');
  const account = String(accountRaw || '').replace(/[\s-]/g, '');

  if (!/^\d{4,5}$/.test(clearing)) {
    return { valid: false, error: 'Clearingnummer måste bestå av 4 eller 5 siffror.' };
  }
  if (!/^\d{5,12}$/.test(account)) {
    return { valid: false, error: 'Kontonummer måste bestå av 5 till 12 siffror.' };
  }
  return { valid: true, clearing, account };
}

/**
 * Validates a Google Pay & Wallet Console Merchant ID (e.g. BCR2DN4T7K9M2P1Q or 12-20 digit ID).
 */
export function validateGooglePayMerchantId(raw: string): { valid: boolean; normalized?: string; error?: string } {
  const normalized = String(raw || '')
    .trim()
    .replace(/[\s-]/g, '');

  if (!normalized) {
    return {
      valid: false,
      error: 'Ange ditt Google Pay Merchant ID från Google Pay & Wallet Console (t.ex. BCR2DN4T...).',
    };
  }

  if (!/^[A-Za-z0-9]{10,32}$/.test(normalized)) {
    return {
      valid: false,
      error: 'Google Pay Merchant ID ska bestå av 10–32 bokstäver eller siffror utan mellanslag.',
    };
  }

  return { valid: true, normalized };
}

/**
 * Validates a Google Payments Center Profile ID (12 digits, e.g. 1234-5678-9012).
 */
export function validateGooglePaymentsProfileId(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const normalized = String(raw || '')
    .trim()
    .replace(/[\s-]/g, '');

  if (!normalized) {
    return {
      valid: false,
      error: 'Ange ditt Google Payments-profil ID (12 siffror, t.ex. 1234-5678-9012).',
    };
  }

  if (!/^\d{12}$/.test(normalized)) {
    return {
      valid: false,
      error: 'Google Payments-profil ID ska bestå av exakt 12 siffror (t.ex. 1234-5678-9012).',
    };
  }

  return { valid: true, normalized };
}

export function maskGooglePaymentsProfileId(rawId: string): string {
  const clean = String(rawId || '').replace(/[\s-]/g, '');
  if (clean.length < 8) return '••••-••••';
  return `${clean.slice(0, 4)}-••••-${clean.slice(-4)}`;
}

export function maskGooglePayMerchantId(rawId: string): string {
  const clean = String(rawId || '').trim();
  if (clean.length <= 6) return 'GP•••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function maskEmail(email: string): string {
  const trimmed = String(email || '').trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '••••';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}••••@${domain}`;
}

export function maskIban(rawIban: string): string {
  const clean = normalizeIban(rawIban);
  if (clean.length < 8) return 'SE•• ••••';
  return `${clean.slice(0, 4)} •••• •••• •••• •••• ${clean.slice(-4)}`;
}

export function maskClearingAccount(clearing: string, account: string): string {
  const cleanClearing = String(clearing || '').replace(/[\s-]/g, '');
  const cleanAccount = String(account || '').replace(/[\s-]/g, '');
  const tail = cleanAccount.slice(-4).padStart(4, '•');
  return `${cleanClearing} ••••${tail}`;
}

export function isValidEmail(email: string): boolean {
  const trimmed = String(email || '').trim();
  if (!trimmed) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function isPlaceholderCredential(raw?: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  if (/x{5,}/i.test(trimmed)) return true;
  if (/^(0{6,}|0000-0000-0000|1234-5678-9012)$/i.test(trimmed)) return true;
  if (/^(MY_|YOUR_|EXAMPLE_|PLACEHOLDER)/i.test(trimmed)) return true;
  if (/\b(placeholder|example|dummy|changeme)\b/i.test(trimmed)) return true;
  return false;
}

export function isSafeStripePublishableKey(key?: string): boolean {
  const trimmed = String(key || '').trim();
  if (trimmed.length < 24 || isPlaceholderCredential(trimmed)) return false;
  return /^pk_(test|live)_[A-Za-z0-9]+$/.test(trimmed);
}

export function isLikelyValidStripeSecretKey(key?: string): boolean {
  const trimmed = String(key || '').trim();
  if (trimmed.length < 24 || isPlaceholderCredential(trimmed)) return false;
  return /^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(trimmed);
}

/**
 * Validates a hosted Stripe Payment Link URL strictly (only HTTPS buy.stripe.com or checkout.stripe.com).
 */
export function validateStripePaymentLink(raw?: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Klistra in din Stripe Betallänk (https://buy.stripe.com/...).' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Ogiltig URL. Exempel: https://buy.stripe.com/...' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Betallänken måste börja med https://.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'buy.stripe.com' && host !== 'checkout.stripe.com') {
    return {
      valid: false,
      error: 'Endast officiella Stripe-länkar (https://buy.stripe.com/...) tillåts.',
    };
  }
  if (!parsed.pathname || parsed.pathname === '/') {
    return { valid: false, error: 'Betallänken saknar Stripe-länk-ID efter buy.stripe.com/.' };
  }
  return { valid: true, normalized: parsed.toString() };
}

export function computePaymentReadiness(opts: {
  stripeConfigured: boolean;
  paymentLinkUrl?: string;
  recipientConfigured: boolean;
}): {
  canReceiveRealMoney: boolean;
  readinessMode: PaymentReadinessMode;
  statusTextSv: string;
} {
  if (opts.stripeConfigured) {
    return {
      canReceiveRealMoney: true,
      readinessMode: 'stripe_api',
      statusTextSv: 'Redo att ta betalt (69 kr/mån via Stripe & Google Pay)',
    };
  }
  if (opts.paymentLinkUrl && validateStripePaymentLink(opts.paymentLinkUrl).valid) {
    return {
      canReceiveRealMoney: true,
      readinessMode: 'payment_link',
      statusTextSv: 'Redo att ta betalt via din Stripe Betallänk (69 kr/mån)',
    };
  }
  return {
    canReceiveRealMoney: false,
    readinessMode: 'preview',
    statusTextSv: opts.recipientConfigured
      ? 'Mottagare sparad — lägg till STRIPE_SECRET_KEY eller Stripe Betallänk för riktiga pengar'
      : 'Väntar på aktivering — pengar kan inte tas emot ännu',
  };
}

export function mergeRevenueTransactions(
  primary: RevenueTransaction[],
  secondary: RevenueTransaction[],
  maxItems = 100
): RevenueTransaction[] {
  const byId = new Map<string, RevenueTransaction>();
  for (const tx of primary) {
    if (tx?.id) byId.set(tx.id, tx);
  }
  for (const tx of secondary) {
    if (tx?.id && !byId.has(tx.id)) {
      byId.set(tx.id, tx);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, maxItems);
}

export function resolveSafeReturnBaseUrl(
  appUrlEnv?: string,
  hostHeader?: string,
  protocol = 'https'
): string {
  const candidate = (appUrlEnv || '').trim();
  if (candidate && candidate !== 'MY_APP_URL') {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // Fallback to hostHeader below
    }
  }

  const safeHost = String(hostHeader || 'localhost:3000').replace(/[^a-zA-Z0-9.:-]/g, '');
  const safeProto = protocol === 'http' ? 'http' : 'https';
  return `${safeProto}://${safeHost}`;
}

/**
 * Calculates gross, estimated card/Google Pay processing fee (1.5% + 1,80 SEK), and net payout in öre & SEK.
 */
export function calculatePayoutBreakdownOre(grossOre = PRO_PRICE_ORE) {
  const safeGrossOre = Math.max(0, Math.round(grossOre));
  const feeOre = safeGrossOre > 0 ? Math.min(safeGrossOre, Math.round(safeGrossOre * 0.015) + 180) : 0;
  const netOre = safeGrossOre - feeOre;
  return {
    grossOre: safeGrossOre,
    feeOre,
    netOre,
    grossSek: Number((safeGrossOre / 100).toFixed(2)),
    feeSek: Number((feeOre / 100).toFixed(2)),
    netSek: Number((netOre / 100).toFixed(2)),
  };
}

export function summarizeRevenueTransactions(
  transactions: RevenueTransaction[],
  destinationLabel: string
): RevenueSummary {
  let totalGrossOre = 0;
  let totalNetOre = 0;
  let liveGrossOre = 0;
  let liveNetOre = 0;
  let previewGrossOre = 0;
  let liveBuyerCount = 0;

  for (const tx of transactions) {
    const grossOre = Math.round((tx.amountSek || 0) * 100);
    const netOre = Math.round((tx.netSek || 0) * 100);
    totalGrossOre += grossOre;
    totalNetOre += netOre;
    if (tx.mode === 'live') {
      liveGrossOre += grossOre;
      liveNetOre += netOre;
      liveBuyerCount += 1;
    } else {
      previewGrossOre += grossOre;
    }
  }

  return {
    totalGrossSek: Number((totalGrossOre / 100).toFixed(2)),
    totalNetSek: Number((totalNetOre / 100).toFixed(2)),
    liveGrossSek: Number((liveGrossOre / 100).toFixed(2)),
    liveNetSek: Number((liveNetOre / 100).toFixed(2)),
    previewGrossSek: Number((previewGrossOre / 100).toFixed(2)),
    buyerCount: transactions.length,
    liveBuyerCount,
    currency: 'SEK',
    destinationLabel,
  };
}

export interface GooglePayRequestOptions {
  merchantId: string;
  merchantName: string;
  stripePublishableKey: string;
  priceSek?: number;
}

/**
 * Builds a standards-compliant Google Pay Web API v2 PaymentDataRequest for PicFinder Pro in SEK.
 */
export function buildGooglePayPaymentDataRequest(options: GooglePayRequestOptions) {
  const totalPrice = Number.isFinite(options.priceSek)
    ? Number(options.priceSek).toFixed(2)
    : (PRO_PRICE_ORE / 100).toFixed(2);

  return {
    apiVersion: 2,
    apiVersionMinor: 0,
    allowedPaymentMethods: [
      {
        type: 'CARD',
        parameters: {
          allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
          allowedCardNetworks: ['MASTERCARD', 'VISA'],
        },
        tokenizationSpecification: {
          type: 'PAYMENT_GATEWAY',
          parameters: {
            gateway: 'stripe',
            'stripe:version': '2024-06-20',
            'stripe:publishableKey': options.stripePublishableKey,
          },
        },
      },
    ],
    merchantInfo: {
      merchantId: options.merchantId,
      merchantName: options.merchantName || 'PicFinder Pro',
    },
    transactionInfo: {
      totalPriceStatus: 'FINAL',
      totalPriceLabel: 'PicFinder Pro (Månadsprenumeration)',
      totalPrice,
      currencyCode: 'SEK',
      countryCode: 'SE',
    },
  };
}
