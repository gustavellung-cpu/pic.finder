import {StripePlans} from './stripePlans.ts';
import {buildSearchDocument} from './src/services/picfinderEngine.ts';
import {Entitlements} from './entitlements.ts';
import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import Stripe from 'stripe';
import { rateLimit } from 'express-rate-limit';
import { normalizeOpenAIKey, OpenAIClient, VISION_MODEL, EMBEDDING_MODEL, indexEffort, searchEffort } from './openai.ts';
import {photoEndpoint, photoRoutes, validPhotoInput} from './src/services/photoAI.server.ts';
import {
  blendNormalizedVectors,
  buildAnalyzeCacheKey,
  buildEmbedCacheKey,
  buildSemanticSearchCacheKey,
  buildSmartAlbumsCacheKey,
  classifyOpenAIError,
  computeSimilarityMatrix,
  l2Normalize,
  MemoryCache,
  normalizeConversationHistory,
  rankServerCandidates,
  stripDataUrlPrefix,
  validateAnalyzeInput,
  validateEmbedInput,
  withExponentialBackoff,
  type SearchCandidateDoc,
} from './src/services/apiCore.ts';
import {
  PRO_CURRENCY,
  PRO_PRICE_ORE,
  calculatePayoutBreakdownOre,
  computePaymentReadiness,
  isLikelyValidStripeSecretKey,
  isPlaceholderCredential,
  isSafeStripePublishableKey,
  isValidEmail,
  maskClearingAccount,
  maskEmail,
  maskGooglePayMerchantId,
  maskGooglePaymentsProfileId,
  maskIban,
  mergeRevenueTransactions,
  resolveSafeReturnBaseUrl,
  summarizeRevenueTransactions,
  validateClearingAndAccount,
  validateGooglePayMerchantId,
  validateGooglePaymentsProfileId,
  validateStripePaymentLink,
  validateSwedishIban,
  type PayoutAccountSummary,
  type RevenueTransaction,
  type StripePayoutItem,
} from './src/services/payments.ts';

dotenv.config();
if (!process.env.APP_URL && process.env.RENDER_EXTERNAL_URL) process.env.APP_URL=process.env.RENDER_EXTERNAL_URL;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const isProd = process.env.NODE_ENV === 'production';

// Stripe & Google Pay payment config (private secrets stay strictly in process.env)
const rawStripeSecretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
const stripeSecretKey = isLikelyValidStripeSecretKey(rawStripeSecretKey) ? rawStripeSecretKey : '';
const rawWebhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
const stripeWebhookSecret = rawWebhookSecret && !isPlaceholderCredential(rawWebhookSecret) ? rawWebhookSecret : '';
const rawProPriceId = (process.env.STRIPE_PRO_PRICE_ID || '').trim();
const stripeProPriceId = rawProPriceId && !isPlaceholderCredential(rawProPriceId) ? rawProPriceId : '';
const stripePaymentLinkEnvRaw = (process.env.STRIPE_PAYMENT_LINK_URL || '').trim();
const stripePaymentLinkEnvCheck = validateStripePaymentLink(stripePaymentLinkEnvRaw);
const stripePaymentLinkEnv = stripePaymentLinkEnvCheck.valid ? stripePaymentLinkEnvCheck.normalized || '' : '';
const rawStripePublishableKey = (process.env.STRIPE_PUBLISHABLE_KEY || '').trim();
const stripePublishableKey = isSafeStripePublishableKey(rawStripePublishableKey) ? rawStripePublishableKey : '';
const rawGooglePayMerchantId = (process.env.GOOGLE_PAY_MERCHANT_ID || '').trim();
const googlePayMerchantIdEnv =
  rawGooglePayMerchantId && !isPlaceholderCredential(rawGooglePayMerchantId) ? rawGooglePayMerchantId : '';
const rawGooglePayEmail = (process.env.GOOGLE_PAY_MERCHANT_EMAIL || '').trim();
const googlePayEmailEnv =
  rawGooglePayEmail && !isPlaceholderCredential(rawGooglePayEmail) ? rawGooglePayEmail : '';
const rawGooglePayProfileId = (process.env.GOOGLE_PAY_PAYMENTS_PROFILE_ID || '').trim();
const googlePayPaymentsProfileIdEnv =
  rawGooglePayProfileId &&
  !isPlaceholderCredential(rawGooglePayProfileId) &&
  validateGooglePaymentsProfileId(rawGooglePayProfileId).valid
    ? validateGooglePaymentsProfileId(rawGooglePayProfileId).normalized || ''
    : '';
const googlePayMerchantNameEnv = (process.env.GOOGLE_PAY_MERCHANT_NAME || 'PicFinder Pro').trim();
const googlePayEnv =
  (process.env.GOOGLE_PAY_ENVIRONMENT || '').trim().toUpperCase() === 'PRODUCTION' ? 'PRODUCTION' : 'TEST';
const ownerEnvPasscode = (process.env.OWNER_ADMIN_PASSCODE || '').trim();
const sessionSigningSecret =
  (process.env.SESSION_SIGNING_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const rawStripeClient = stripeSecretKey ? new Stripe(stripeSecretKey) : null;
let stripeRuntimeInvalid = Boolean(rawStripeSecretKey) && !stripeSecretKey;
let stripeAuthChecked = !rawStripeClient;
let stripeVerifyPromise: Promise<void> | null = null;

async function getActiveStripeClient(): Promise<Stripe | null> {
  if (!rawStripeClient || stripeRuntimeInvalid) return null;
  if (!stripeAuthChecked) {
    if (!stripeVerifyPromise) {
      stripeVerifyPromise = rawStripeClient.balance
        .retrieve()
        .then(() => {
          stripeAuthChecked = true;
        })
        .catch((err: any) => {
          stripeAuthChecked = true;
          if (err?.statusCode === 401 || err?.type === 'StripeAuthenticationError') {
            stripeRuntimeInvalid = true;
          }
        });
    }
    await stripeVerifyPromise;
  }
  return stripeRuntimeInvalid ? null : rawStripeClient;
}

function getActiveStripeSync(): Stripe | null {
  return rawStripeClient && !stripeRuntimeInvalid ? rawStripeClient : null;
}

const PAYMENTS_DATA_DIR = path.resolve(process.env.PICFINDER_DATA_DIR || path.join(__dirname,'data'));
const PAYMENTS_STORE_PATH = path.resolve(PAYMENTS_DATA_DIR, 'payments-store.json');

interface PersistedPaymentsStore {
  ownerPayoutProfile?: Omit<
    PayoutAccountSummary,
    'stripeConfigured' | 'webhookConfigured' | 'stripePublishableKey'
  > | null;
  paymentLinkUrl?: string;
  ownerPasscodeHash?: string;
  revenueLedger?: RevenueTransaction[];
}

let ownerPayoutProfile: Omit<
  PayoutAccountSummary,
  'stripeConfigured' | 'webhookConfigured' | 'stripePublishableKey'
> | null = null;
let ownerRawGooglePayMerchantId = '';
let persistedPaymentLinkUrl = '';
let persistedOwnerHash = '';
let revenueLedger: RevenueTransaction[] = [];

function loadPaymentsStore(): void {
  try {
    if (!fs.existsSync(PAYMENTS_STORE_PATH)) return;
    const raw = fs.readFileSync(PAYMENTS_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PersistedPaymentsStore;
    if (parsed.ownerPayoutProfile && typeof parsed.ownerPayoutProfile === 'object') {
      ownerPayoutProfile = parsed.ownerPayoutProfile;
    }
    if (typeof parsed.paymentLinkUrl === 'string' && validateStripePaymentLink(parsed.paymentLinkUrl).valid) {
      persistedPaymentLinkUrl = parsed.paymentLinkUrl;
    }
    if (typeof parsed.ownerPasscodeHash === 'string' && parsed.ownerPasscodeHash.includes(':')) {
      persistedOwnerHash = parsed.ownerPasscodeHash;
    }
    if (Array.isArray(parsed.revenueLedger)) {
      revenueLedger = parsed.revenueLedger.slice(0, 100);
    }
  } catch {
    // Ignore malformed store file on boot
  }
}

function savePaymentsStore(): void {
  try {
    fs.mkdirSync(PAYMENTS_DATA_DIR, { recursive: true });
    const payload: PersistedPaymentsStore = {
      ownerPayoutProfile,
      paymentLinkUrl: persistedPaymentLinkUrl || undefined,
      ownerPasscodeHash: persistedOwnerHash || undefined,
      revenueLedger: revenueLedger.slice(0, 100),
    };
    fs.writeFileSync(PAYMENTS_STORE_PATH, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

loadPaymentsStore();

function hashOwnerPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyOwnerPasscodeValue(passcode: string): boolean {
  if (!passcode) return false;
  if (ownerEnvPasscode) {
    const a = crypto.createHash('sha256').update(passcode).digest();
    const b = crypto.createHash('sha256').update(ownerEnvPasscode).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (!persistedOwnerHash || !persistedOwnerHash.includes(':')) return false;
  const [salt, expectedHex] = persistedOwnerHash.split(':');
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(passcode, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function isOwnerLockActive(): boolean {
  return Boolean(ownerEnvPasscode || persistedOwnerHash);
}

function signOwnerBearerToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'owner',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSigningSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function isOwnerRequestAuthorized(req: express.Request): boolean {
  if (!isOwnerLockActive()) return false;
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', sessionSigningSecret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed?.role === 'owner' && typeof parsed?.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function getEffectivePaymentLinkUrl(): string {
  return stripePaymentLinkEnv || persistedPaymentLinkUrl || '';
}

function getCurrentDestinationLabel(): string {
  if (ownerPayoutProfile?.payoutMode === 'bank') {
    const accountHint = ownerPayoutProfile.maskedIban || ownerPayoutProfile.maskedClearingAccount;
    return ownerPayoutProfile.bankName
      ? `${ownerPayoutProfile.bankName}${accountHint ? ` (${accountHint})` : ''}`
      : 'Bankkonto (IBAN)';
  }
  const maskedGoogleEmail =
    ownerPayoutProfile?.googlePayEmail ||
    (isValidEmail(googlePayEmailEnv) ? maskEmail(googlePayEmailEnv) : '');
  if (maskedGoogleEmail) {
    return `Google Wallet / Pay (${maskedGoogleEmail})`;
  }
  const maskedProfileId =
    ownerPayoutProfile?.maskedPaymentsProfileId ||
    (googlePayPaymentsProfileIdEnv ? maskGooglePaymentsProfileId(googlePayPaymentsProfileIdEnv) : '');
  if (maskedProfileId) {
    return `Google Wallet / Pay (${maskedProfileId})`;
  }
  return 'Google Wallet / Pay (Stripe Checkout)';
}

function recordRevenueTransaction(params: {
  id: string;
  amountOre?: number;
  paymentMethod: 'google_pay' | 'card' | 'apple_pay';
  buyerEmail?: string;
  mode: 'live' | 'preview';
}): RevenueTransaction {
  const existing = revenueLedger.find((tx) => tx.id === params.id);
  if (existing) return existing;

  const breakdown = calculatePayoutBreakdownOre(params.amountOre ?? PRO_PRICE_ORE);
  const buyerLabel =
    params.buyerEmail && isValidEmail(params.buyerEmail) ? maskEmail(params.buyerEmail) : 'Anonym köpare';

  const tx: RevenueTransaction = {
    id: params.id,
    amountSek: breakdown.grossSek,
    feeSek: breakdown.feeSek,
    netSek: breakdown.netSek,
    currency: 'SEK',
    paymentMethod: params.paymentMethod,
    buyerLabel,
    destinationLabel: getCurrentDestinationLabel(),
    mode: params.mode,
    statusLabel: params.mode === 'live' ? 'Bekräftad (Live)' : 'Förhandsvisning (test)',
    createdAt: new Date().toISOString(),
  };

  revenueLedger.unshift(tx);
  if (revenueLedger.length > 100) {
    revenueLedger.length = 100;
  }
  savePaymentsStore();
  return tx;
}

// Read-only key is never used for charging a customer or modifying Stripe.
const readKey=process.env.STRIPE_READ_KEY?.trim()||'';
const reader=(isProd ? /^rk_live_/ : /^rk_test_/).test(readKey)
  ? new Stripe(readKey,{timeout:6500,maxNetworkRetries:1}) : null;
const linkId=process.env.STRIPE_PRO_PAYMENT_LINK_ID?.trim()||'';
const plans=new StripePlans(reader,{
  key:process.env.SESSION_SIGNING_SECRET?.trim()||'',production:isProd,
  link:linkId,price:stripeProPriceId,url:stripePaymentLinkEnv
});
const canUseAI=()=>modelAccess[VISION_MODEL]==='available' && modelAccess[EMBEDDING_MODEL]==='available';
// The production receiver can be deployed and tested before enabling purchases.
const checkoutEnabled=!isProd || process.env.PRO_CHECKOUT_ENABLED==='true';
const canOpenLink=async()=>Boolean(checkoutEnabled && stripeWebhookSecret && canUseAI() && await plans.ready());

if (process.env.RENDER === 'true') app.set('trust proxy', 1);
const proDir=process.env.PICFINDER_DATA_DIR || PAYMENTS_DATA_DIR;
fs.mkdirSync(proDir,{recursive:true,mode:0o700});
const pro = new Entitlements(path.join(proDir,'access.sqlite'),isProd,sessionSigningSecret,
  googlePayEnv==='PRODUCTION' && /^(sk|rk)_live_/.test(stripeSecretKey));
app.get('/api/access',rateLimit({windowMs:60000,limit:120}),pro.identity,plans.restore,pro.status);
app.use('/api/payments/create-checkout-session',rateLimit({windowMs:60000,limit:8}));
app.use(['/api/payments/google-pay-charge','/api/payments/create-checkout-session'],pro.identity);
app.use('/api/payments',pro.observe);

// Stripe Webhook MUST receive raw Buffer BEFORE express.json() parses body
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  if (!stripeWebhookSecret) {
    return res.status(503).json({
      code: 'WEBHOOK_NOT_CONFIGURED',
      message: 'Webhooken är inte konfigurerad.',
    });
  }
  const sig = req.headers['stripe-signature'];
  if (typeof sig !== 'string' || !sig) {
    return res.status(400).json({ code: 'MISSING_SIGNATURE', message: 'Saknar stripe-signature header.' });
  }
  try {
    const event = Stripe.webhooks.constructEvent(req.body as Buffer, sig, stripeWebhookSecret);
    if(event.livemode!==isProd)return res.status(400).json({code:'WRONG_MODE'});
    plans.notify(event);
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.id && session.mode==='subscription' && session.payment_status==='paid' && session.currency===PRO_CURRENCY && session.amount_total===PRO_PRICE_ORE && (!linkId || session.payment_link===linkId)) {
        const customerEmail = session.customer_details?.email || session.customer_email || undefined;
        recordRevenueTransaction({
          id: session.id,
          amountOre: session.amount_total ?? PRO_PRICE_ORE,
          paymentMethod: 'card',
          buyerEmail: customerEmail,
          mode: 'live',
        });
      }
    } else if (event.type === 'invoice.paid') {
      const invoice = event.data.object as Stripe.Invoice;
      if (invoice.id && invoice.billing_reason==='subscription_cycle' && invoice.currency===PRO_CURRENCY && invoice.amount_paid===PRO_PRICE_ORE) {
        recordRevenueTransaction({
          id: invoice.id,
          amountOre: invoice.amount_paid ?? PRO_PRICE_ORE,
          paymentMethod: 'card',
          buyerEmail: invoice.customer_email || undefined,
          mode: 'live',
        });
      }
    }
    return res.json({ received: true });
  } catch (err: any) {
    if(err?.type==='StripeSignatureVerificationError' || err instanceof SyntaxError)
      return res.status(400).json({code:'INVALID_SIGNATURE'});
    return res.status(503).json({code:'WEBHOOK_RETRY'});
  }
});

// Support large payloads for base64 image data

const apiKey = normalizeOpenAIKey(process.env.OPENAI_API_KEY);
const ai = apiKey ? new OpenAIClient(apiKey) : null;
// Probe model availability once per start, without sending user data or generating tokens.
const modelAccess:Record<string,string>={};
let openaiAuth:'missing'|'checking'|'rejected'|'invalid_format'|'accepted'|'unavailable'=apiKey?'checking':'missing';
async function checkModels(){
  if(!apiKey) return;
  await Promise.all([VISION_MODEL,EMBEDDING_MODEL].map(async model=>{
    try{
      const response=await fetch('https://api.openai.com/v1/models/'+encodeURIComponent(model),{
        headers:{Authorization:'Bearer '+apiKey},signal:AbortSignal.timeout(10000),redirect:'error'
      });
      modelAccess[model]=response.ok ? 'available' : 'http_'+response.status;
      await response.body?.cancel();
    }catch{modelAccess[model]='unreachable'}
  }));
  openaiAuth=canUseAI()?'accepted':Object.values(modelAccess).includes('http_401')?
    (/^sk-[a-zA-Z0-9_-]{20,}$/.test(apiKey)?'rejected':'invalid_format'):'unavailable';
}
void checkModels();
const access = process.env.AI_ACCESS_CODE?.trim();
if (isProd && !/^https:\/\/[^/?#]+$/.test(process.env.APP_URL || '')) throw new Error('APP_URL måste vara ett HTTPS-ursprung utan avslutande snedstreck');
if (isProd && (ownerEnvPasscode.length < 16 || !access || access.length < 24 || access === ownerEnvPasscode)) {
  throw new Error('Ange separata OWNER_ADMIN_PASSCODE (minst 16 tecken) och AI_ACCESS_CODE (minst 24).');
}
app.use('/api/payments/owner', rateLimit({windowMs:60000,limit:12,skipSuccessfulRequests:true}));
const androidOrigin='https://appassets.androidplatform.net';
app.use('/v1', (req,res,next)=>{
  res.setHeader('Cache-Control','no-store');
  // WebViewAssetLoader is shared by many apps. Origin is never an identity.
  // Permit the Android client only on the exact photo protocol, without cookies.
  if(req.get('origin')===androidOrigin && photoRoutes.includes(req.path)){
    res.vary('Origin');
    res.set('Access-Control-Allow-Origin',androidOrigin);
    if(req.method==='OPTIONS'){
      if(req.get('Access-Control-Request-Method')!=='POST') return res.sendStatus(403);
      res.set('Access-Control-Allow-Methods','POST');
      res.set('Access-Control-Allow-Headers','Content-Type, Authorization');
      res.set('Access-Control-Max-Age','600');
      return res.status(204).end();
    }
  }
  next();
},rateLimit({windowMs:60000,limit:180}), (req,res,next)=>{
  if (req.method==='GET') return next();
  const origin=req.get('origin');
  const photo=photoRoutes.includes(req.path);
  if (origin && !(photo && origin===androidOrigin) && origin !== (isProd ? process.env.APP_URL : 'http://'+req.get('host')))
    return res.status(403).json({message:'Okänt ursprung'});
  if (!isProd && !['localhost','127.0.0.1'].includes(req.hostname))
    return res.sendStatus(403);
  if (!req.is('application/json')) return res.sendStatus(415);
  const digest=(v:string)=>crypto.createHash('sha256').update(v).digest();
  const validCode=!access || crypto.timingSafeEqual(digest(req.get('Authorization')||''),digest('Bearer '+access));
  if(photo && (req.method!=='POST' || !access || !validCode))
    return res.status(401).json({code:'ACCESS_REQUIRED'});
  pro.identity(req,res,()=>void plans.restore(req,res,()=>{
    if(!validCode && !res.locals.stripePro && !pro.active(res.locals.holder))
      return res.status(401).json({message:'Kontrollera åtkomstkoden för AI.'});
    if(Object.values(modelAccess).includes('http_401'))
      return res.status(503).json({code:'API_KEY_INVALID',message:'OpenAI kunde inte autentisera servern.'});
    next();
  }));
},express.json({limit:'12mb'}), (req,res,next)=>{
  if(req.method==='POST' && req.path.toLowerCase().startsWith('/photos/') && !validPhotoInput(req.path,req.body))
    return res.status(400).json({code:'BAD_INPUT'});
  if(req.method!=='POST' || !ai) return next();
  pro.guard(req,res,next);
});
app.post(photoRoutes.map(route=>'/v1'+route),photoEndpoint(ai,sessionSigningSecret));
app.use(express.json({limit:'50mb'}));
app.use(express.urlencoded({extended:true,limit:'50mb'}));

// In-memory runtime metrics & expanded LRU caches for high-capacity photo libraries
const analyzeCache = new MemoryCache<any>(500, 2 * 60 * 60 * 1000);
const embedCache = new MemoryCache<{ vectors: number[][]; labels: string[] }>(1500, 2 * 60 * 60 * 1000);
const smartAlbumsCache = new MemoryCache<{ collections: any[] }>(200, 2 * 60 * 60 * 1000);
const searchSemanticCache = new MemoryCache<{
  intent: string;
  expandedTerms: string[];
  requiredColors: string[];
  requiredMediaTypes: string[];
  excludedTerms: string[];
  ocrFocused: boolean;
  queryVector: number[] | null;
}>(500, 60 * 60 * 1000);

const serverStats = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  endpointHits: {} as Record<string, number>,
  totalLatencyMs: 0,
};

function recordMetric(endpoint: string, latencyMs: number) {
  serverStats.totalRequests += 1;
  serverStats.totalLatencyMs += latencyMs;
  serverStats.endpointHits[endpoint] = (serverStats.endpointHits[endpoint] || 0) + 1;
}

function requireOpenAIClient(res: express.Response): OpenAIClient | null {
  if (!ai) {
    res.status(503).json({
      code: 'MISSING_API_KEY',
      message: 'OPENAI_API_KEY är inte konfigurerad. Kontrollera nyckeln i Settings > Secrets.',
    });
    return null;
  }
  return ai;
}

async function resolveImageData(
  imageBase64OrUrl: string,
  fallbackMimeType = 'image/jpeg'
): Promise<{ base64: string; mimeType: string }> {
  const trimmed = (imageBase64OrUrl || '').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const url = new URL(trimmed);
      if (url.origin !== 'https://images.unsplash.com' || url.username || url.password)
        throw new Error('Endast lokala bilder och Unsplash stöds');
      const resp = await fetch(url, { redirect:'error', signal: controller.signal });
      if (!resp.ok) {
        throw new Error(`Kunde inte hämta bild-URL (HTTP ${resp.status})`);
      }
      const contentType = resp.headers.get('content-type') || fallbackMimeType;
      if (!contentType.startsWith('image/')) {
        throw new Error('URL:en pekar inte på en giltig bildfil');
      }
      const arrayBuf = await resp.arrayBuffer();
      if (arrayBuf.byteLength > 15 * 1024 * 1024) {
        throw new Error('Bilden är större än maxgränsen på 15 MB');
      }
      return {
        base64: Buffer.from(arrayBuf).toString('base64'),
        mimeType: contentType.split(';')[0],
      };
    } finally {
      clearTimeout(timer);
    }
  }

  const parsed = stripDataUrlPrefix(trimmed);
  return {
    base64: parsed.base64,
    mimeType: parsed.detectedMimeType || fallbackMimeType,
  };
}

function buildAnalyzeSystemInstruction(language: 'sv' | 'en'): string {
  if (language === 'en') {
    return `You are a forensic, zero-hallucination computer vision analyzer for a photo library.
STRICT RULES:
1. Report ONLY objects, colors, materials, settings, and text that are explicitly and unambiguously visible in the pixels.
2. NEVER guess specific cities, venues, brands, or weather unless text/landmarks/visual cues clearly prove them.
3. Verify exact colors carefully (for example black vs. red, silver vs. white) and foreground vs. background placement.
4. For visibleText (OCR), transcribe readable text verbatim; if no legible text exists, return an empty string "".
5. If any detail is blurry or uncertain, list it under confidence.uncertainDetails and lower confidence.overall accordingly.`;
  }
  return `Du är en strikt faktabaserad, hallucineringsfri datorseendemotor för ett fotobibliotek.
STRIKTA REGLER:
1. Beskriv ENDAST objekt, färger, material, miljöer och text som tydligt och otvetydigt syns i bildens pixlar.
2. Gissa ALDRIG specifika städer, platser, varumärken eller bakgrundsmiljöer (t.ex. "strand", "Stockholm", "sommar") om det inte direkt bevisas av bilden.
3. Kontrollera exakta färger noggrant (t.ex. svart vs. röd, silver vs. vit, gul blomma vs. boll) samt vad som är i förgrund respektive bakgrund.
4. För visibleText (OCR): läs av synlig text exakt tecken för tecken. Om ingen läsbar text finns, returnera en tom sträng "".
5. Om någon detalj är suddig eller osäker, ange den i confidence.uncertainDetails och sänk confidence.overall därefter.`;
}

function buildAnalyzePrompt(language: 'sv' | 'en', includeAesthetics: boolean): string {
  const baseSv = `Analysera denna bild steg för steg med hög visuell precision för semantisk fotosökning på svenska.
Returnera JSON med:
- suggestedTitle: En kort, exakt svensk titel (3–6 ord) baserad enbart på vad bilden faktiskt föreställer.
- primarySubject: Det huvudsakliga motivet i fokus (t.ex. "svart sportbil på väg", "golden retriever med gul blomma i munnen").
- description: Saklig och detaljerad beskrivning av motiv, färger, förgrund, bakgrund, material och belysning.
- mediaType: En av "foto", "skärmdump", "dokument", "kvitto", "teckning".
- dominantColors: Array av 2–5 exakta dominerande färger på svenska.
- objects: Array av tydligt synliga objekt med "name", "count" (antal), "attributes" (färg, form, material) och "locationInFrame" ("förgrund" | "mitten" | "bakgrund").
- relations: Array av faktiska rumsliga relationer mellan de synliga objekten.
- scene: Array av objektiva miljöord som syns i bilden (t.ex. "inomhus", "utomhus", "trädgård", "väg", "kontor").
- activities: Array av pågående handlingar som faktiskt syns (tom array om statiskt motiv).
- visibleText: Exakt läsbar text i bilden, eller "" om ingen text finns.
- tags: 8–12 träffsäkra svenska sökord och synonymer som direkt motsvarar motivet.
- confidence: { "overall": tal 0.0–1.0, "ocrLegible": boolean, "uncertainDetails": [strängar] }.`;

  const baseEn = `Analyze this image step-by-step with high visual precision for photo search.
Return JSON with:
- suggestedTitle: Short accurate title (3–6 words).
- primarySubject: Main focal subject.
- description: Factual description of subject, colors, foreground, background, and lighting.
- mediaType: "foto", "skärmdump", "dokument", "kvitto", or "teckning".
- dominantColors: 2–5 exact visible colors.
- objects: Detected visible objects with "name", "count", "attributes", and "locationInFrame".
- relations: Spatial/action relations directly visible.
- scene: Objective setting keywords directly visible.
- activities: Visible ongoing actions (empty array if static).
- visibleText: Exact verbatim visible text, or "" if none.
- tags: 8–12 accurate search keywords matching visible content.
- confidence: { "overall": 0.0–1.0, "ocrLegible": boolean, "uncertainDetails": [] }.`;

  const extra = includeAesthetics
    ? language === 'sv'
      ? `\nInkludera även "aesthetics": { "lighting": ljusförhållanden, "mood": stämning, "dominantColors": [färgnamn], "aestheticScore": heltal 1-10, "suggestedAlbum": lämpligt albumnamn ("Husdjur", "Natur", "Dokument", "Resor", "Fika" eller "Övrigt") }.`
      : `\nAlso include "aesthetics": { "lighting", "mood", "dominantColors": [], "aestheticScore": 1-10, "suggestedAlbum" }.`
    : '';

  return (language === 'en' ? baseEn : baseSv) + extra;
}

async function analyzeSingleImage(
  client: OpenAIClient,
  params: {
    base64: string;
    mimeType: string;
    detailLevel: 'fast' | 'deep';
    language: 'sv' | 'en';
    includeAesthetics: boolean;
  }
) {

  const properties: Record<string, any> = {
    suggestedTitle: { type: 'string' },
    primarySubject: { type: 'string' },
    description: { type: 'string' },
    mediaType: { type: 'string' },
    dominantColors: {
      type: 'array',
      items: { type: 'string' },
    },
    objects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          count: { type: 'integer' },
          attributes: {
            type: 'array',
            items: { type: 'string' },
          },
          locationInFrame: { type: 'string' },
        },
        required: ['name'],
      },
    },
    relations: {
      type: 'array',
      items: { type: 'string' },
    },
    scene: {
      type: 'array',
      items: { type: 'string' },
    },
    activities: {
      type: 'array',
      items: { type: 'string' },
    },
    visibleText: { type: 'string' },
    tags: {
      type: 'array',
      items: { type: 'string' },
    },
    confidence: {
      type: 'object',
      properties: {
        overall: { type: 'number' },
        ocrLegible: { type: 'boolean' },
        uncertainDetails: { type: 'array', items: { type: 'string' } },
      },
      required: ['overall', 'ocrLegible'],
    },
  };

  if (params.includeAesthetics) {
    properties.aesthetics = {
      type: 'object',
      properties: {
        lighting: { type: 'string' },
        mood: { type: 'string' },
        dominantColors: { type: 'array', items: { type: 'string' } },
        aestheticScore: { type: 'integer' },
        suggestedAlbum: { type: 'string' },
      },
      required: ['lighting', 'mood', 'dominantColors', 'aestheticScore', 'suggestedAlbum'],
    };
  }

  const response = await withExponentialBackoff(() =>
    client.respond({
      model: VISION_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                data: params.base64,
                mimeType: params.mimeType || 'image/jpeg',
              },
            },
            {
              text: buildAnalyzePrompt(params.language, params.includeAesthetics),
            },
          ],
        },
      ],
      config: {
        systemInstruction: buildAnalyzeSystemInstruction(params.language),
        effort: indexEffort,
        responseSchema: {
          type: 'object',
          properties,
          required: [
            'suggestedTitle',
            'primarySubject',
            'description',
            'mediaType',
            'dominantColors',
            'objects',
            'relations',
            'scene',
            'tags',
            'confidence',
          ],
        },
      },
    })
  );

  const rawText = (response.text || '{}').trim();
  const analysis = JSON.parse(rawText);
  const cleanedText = typeof analysis.visibleText === 'string' && analysis.visibleText.trim()
    ? analysis.visibleText.trim()
    : null;

  return {
    suggestedTitle: analysis.suggestedTitle || undefined,
    primarySubject: analysis.primarySubject || undefined,
    description: analysis.description || 'Bild utan beskrivning',
    mediaType: analysis.mediaType || 'foto',
    dominantColors: Array.isArray(analysis.dominantColors) ? analysis.dominantColors : [],
    objects: Array.isArray(analysis.objects) ? analysis.objects : [],
    relations: Array.isArray(analysis.relations) ? analysis.relations : [],
    scene: Array.isArray(analysis.scene) ? analysis.scene : [],
    activities: Array.isArray(analysis.activities) ? analysis.activities : [],
    visibleText: cleanedText,
    tags: Array.isArray(analysis.tags) ? analysis.tags : ['bild'],
    confidence: analysis.confidence || { overall: 0.9, ocrLegible: Boolean(cleanedText), uncertainDetails: [] },
    ...(params.includeAesthetics && analysis.aesthetics ? { aesthetics: analysis.aesthetics } : {}),
  };
}

// Health & metrics endpoint
app.get('/v1/health', (_req, res) => {
  const avgLatencyMs =
    serverStats.totalRequests > 0
      ? Math.round(serverStats.totalLatencyMs / serverStats.totalRequests)
      : 0;

  res.json({
    status: 'ok',
    modelAccess,
    openaiAuth,
    requiresAccess: Boolean(access),
    hasApiKey: Boolean(apiKey),
    serverTime: new Date().toISOString(),
    models: {
      vision: VISION_MODEL,
      embedding: EMBEDDING_MODEL,
    },
    metrics: {
      startedAt: serverStats.startedAt,
      totalRequests: serverStats.totalRequests,
      avgLatencyMs,
      endpointHits: serverStats.endpointHits,
      cache: {
        analyzeEntries: analyzeCache.size,
        analyzeHits: analyzeCache.hits,
        embedEntries: embedCache.size,
        embedHits: embedCache.hits,
        smartAlbumsEntries: smartAlbumsCache.size,
        smartAlbumsHits: smartAlbumsCache.hits,
      },
    },
    endpoints: [
      '/v1/health',
      '/v1/capabilities',
      ...photoRoutes.map(route=>'/v1'+route),
      '/v1/analyze',
      '/v1/analyze/batch',
      '/v1/embed',
      '/v1/search/semantic',
      '/v1/ask-library',
      '/v1/ask-library/stream',
      '/v1/duplicates/compare',
      '/v1/insights/smart-albums',
    ],
  });
});

// Capabilities & schema directory endpoint
app.get('/v1/capabilities', (_req, res) => {
  res.json({
    apiVersion: '3.0.0',
    models: {
      visionAndReasoning: VISION_MODEL,
      multimodalEmbedding: EMBEDDING_MODEL,
    },
    features: {
      indexEffort, searchEffort,
      multimodalEmbeddings: true,
      embeddingDimensions: [768, 1536, 3072],
      similarityMatrix: true,
      aiQueryExpansion: true,
      aiPrecisionRerank: true,
      sseStreamingRag: true,
      multiTurnAskRag: true,
      duplicateQualityPicker: true,
      smartAlbumClustering: true,
      serverLruCache: true,
      batchAnalyzeLimit: 24,
      batchEmbedLimit: 100,
      maxAskContextAssets: 500,
      maxSmartAlbumAssets: 400,
      maxSearchResults: 500,
      batchConcurrency: 5,
      exponentialBackoffRetries: 3,
    },
    endpoints: [
      {
        method: 'POST',
        path: '/v1/analyze',
        description: 'Strukturerad bildanalys med valfri djupanalys (ThinkingLevel), estetik och LRU-cache.',
      },
      {
        method: 'POST',
        path: '/v1/analyze/batch',
        description: 'Parallell cache-medveten batch-analys för upp till 24 bilder samtidigt (5 arbetare).',
      },
      {
        method: 'POST',
        path: '/v1/embed',
        description: 'Parallell multimodal och batch-vektorisering (upp till 100 texter + bild, upp till 3072D).',
      },
      {
        method: 'POST',
        path: '/v1/search/semantic',
        description: 'Hybrid semantisk sökning (upp till 500 träffar) med AI-frågeexpansion och valfri AI-rerankning.',
      },
      {
        method: 'POST',
        path: '/v1/ask-library/stream',
        description: 'Strömmande flerstegs-RAG (SSE) över upp till 500 kontextbilder med källcitat och följdfrågor.',
      },
      {
        method: 'POST',
        path: '/v1/duplicates/compare',
        description: 'AI-jämförelse av seriebilder/dubletter som rekommenderar vilken bild som bör behållas.',
      },
      {
        method: 'POST',
        path: '/v1/insights/smart-albums',
        description: 'Automatisk AI-kurering av 4–6 temabaserade smarta album från upp till 400 bilder.',
      },
    ],
  });
});

app.get('/api/server-info', (req, res) => {
  const protocol = req.protocol;
  const host = req.get('host') || `localhost:${PORT}`;
  const baseUrl = process.env.APP_URL || `${protocol}://${host}`;
  res.json({
    baseUrl,
    hasApiKey: Boolean(apiKey),
    apiBaseURL: `${baseUrl}`,
    requiresAccess: Boolean(access),
  });
});

// POST /v1/analyze (upgraded with ThinkingLevel, language, aesthetics, URL resolution & retry)
app.post('/v1/analyze', async (req, res) => {
  const start = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  try {
    const client = requireOpenAIClient(res);
    if (!client) return;

    const { imageBase64, mimeType: reqMime, detailLevel, language, includeAesthetics } = req.body || {};

    let resolvedBase64 = '';
    let resolvedMime = typeof reqMime === 'string' && reqMime ? reqMime : 'image/jpeg';

    if (typeof imageBase64 === 'string' && /^https?:\/\//i.test(imageBase64.trim())) {
      const fetched = await resolveImageData(imageBase64, resolvedMime);
      resolvedBase64 = fetched.base64;
      resolvedMime = fetched.mimeType;
    } else {
      const validated = validateAnalyzeInput(req.body);
      if (!validated.valid) {
        return res.status(400).json({ code: 'BAD_INPUT', message: validated.error });
      }
      resolvedBase64 = validated.cleanBase64;
      resolvedMime = validated.mimeType;
    }

    const level = detailLevel === 'fast' ? 'fast' : 'deep';
    const lang = language === 'en' ? 'en' : 'sv';
    const withAesthetics = Boolean(includeAesthetics);
    const skipCache = Boolean(req.body?.skipCache);

    const cacheKey = buildAnalyzeCacheKey({
      base64: resolvedBase64,
      detailLevel: level,
      language: lang,
      includeAesthetics: withAesthetics,
    });

    const cached = !skipCache ? analyzeCache.get(cacheKey) : undefined;
    if (cached) {
      const latencyMs = Date.now() - start;
      recordMetric('/v1/analyze', latencyMs);
      return res.json({
        model: VISION_MODEL,
        analysis: cached,
        proof: pro.proof(buildSearchDocument(cached)),
        meta: {
          requestId,
          latencyMs,
          detailLevel: level,
          effort: indexEffort,
          language: lang,
          includeAesthetics: withAesthetics,
          cached: true,
        },
      });
    }

    const analysis = await analyzeSingleImage(client, {
      base64: resolvedBase64,
      mimeType: resolvedMime,
      detailLevel: level,
      language: lang,
      includeAesthetics: withAesthetics,
    });

    analyzeCache.set(cacheKey, analysis);

    const latencyMs = Date.now() - start;
    recordMetric('/v1/analyze', latencyMs);

    return res.json({
      model: VISION_MODEL,
      analysis,
      proof: pro.proof(buildSearchDocument(analysis)),
      meta: {
        requestId,
        latencyMs,
        detailLevel: level,
        effort: indexEffort,
        language: lang,
        includeAesthetics: withAesthetics,
        cached: false,
      },
    });
  } catch (err: any) {
    const classified = classifyOpenAIError(err);
    return res.status(classified.status).json({
      code: classified.code,
      message: classified.message,
      requestId,
    });
  }
});

// POST /v1/analyze/batch (up to 24 images with bounded concurrency & LRU cache)
app.post('/v1/analyze/batch', async (req, res) => {
  const start = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  try {
    const client = requireOpenAIClient(res);
    if (!client) return;

    const { items, detailLevel = 'fast', language = 'sv', includeAesthetics = false, skipCache = false } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ code: 'BAD_INPUT', message: 'items måste vara en icke-tom array' });
    }
    if (items.length > 24) {
      return res.status(400).json({ code: 'BAD_INPUT', message: 'Max 24 bilder per batch-anrop stöds' });
    }

    const level = detailLevel === 'deep' ? 'deep' : 'fast';
    const lang = language === 'en' ? 'en' : 'sv';
    const withAesthetics = Boolean(includeAesthetics);

    const results: Array<{ id: string; ok: boolean; cached?: boolean; analysis?: any; error?: string }> = new Array(items.length);
    const concurrency = 5;
    let cursor = 0;

    async function worker() {
      while (cursor < items.length) {
        const index = cursor++;
        const item = items[index];
        const id = String(item?.id || `item-${index}`);
        try {
          const resolved = await resolveImageData(String(item?.imageBase64 || ''), item?.mimeType || 'image/jpeg');
          if (!resolved.base64 || resolved.base64.length < 8) {
            throw new Error('Ogiltig eller tom bilddata');
          }
          const cacheKey = buildAnalyzeCacheKey({
            base64: resolved.base64,
            detailLevel: level,
            language: lang,
            includeAesthetics: withAesthetics,
          });
          const cachedAnalysis = !skipCache ? analyzeCache.get(cacheKey) : undefined;
          if (cachedAnalysis) {
            results[index] = { id, ok: true, cached: true, analysis: cachedAnalysis };
            continue;
          }
          const analysis = await analyzeSingleImage(client!, {
            base64: resolved.base64,
            mimeType: resolved.mimeType,
            detailLevel: level,
            language: lang,
            includeAesthetics: withAesthetics,
          });
          analyzeCache.set(cacheKey, analysis);
          results[index] = { id, ok: true, cached: false, analysis };
        } catch (itemErr: any) {
          results[index] = {
            id,
            ok: false,
            error: classifyOpenAIError(itemErr).message,
          };
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));

    const latencyMs = Date.now() - start;
    recordMetric('/v1/analyze/batch', latencyMs);

    const succeeded = results.filter((r) => r.ok).length;
    const cacheHits = results.filter((r) => r.cached).length;
    return res.json({
      model: VISION_MODEL,
      summary: {
        total: items.length,
        succeeded,
        failed: items.length - succeeded,
        cacheHits,
        latencyMs,
        requestId,
      },
      results,
    });
  } catch (err: any) {
    const classified = classifyOpenAIError(err);
    return res.status(classified.status).json({
      code: classified.code,
      message: classified.message,
      requestId,
    });
  }
});

// POST /v1/embed (Batch text + optional multimodal image embeddings + similarity matrix)
app.post('/v1/embed', async (req, res) => {
  const start = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  try {
    const client = requireOpenAIClient(res);
    if (!client) return;

    const rawBody = { ...req.body };
    if (typeof rawBody.imageBase64 === 'string' && /^https?:\/\//i.test(rawBody.imageBase64.trim())) {
      const fetched = await resolveImageData(rawBody.imageBase64, rawBody.imageMimeType || 'image/jpeg');
      rawBody.imageBase64 = `data:${fetched.mimeType};base64,${fetched.base64}`;
      rawBody.imageMimeType = fetched.mimeType;
    }

    const validated = validateEmbedInput(rawBody);
    if (!validated.valid) {
      return res.status(400).json({ code: 'BAD_INPUT', message: validated.error });
    }

    const vectors: number[][] = [];
    const labels: string[] = [];
    const combineMultimodal = Boolean(rawBody.combineMultimodal);
    const skipCache = Boolean(rawBody.skipCache);

    const embedKey = buildEmbedCacheKey({
      texts: validated.texts,
      taskType: validated.taskType,
      outputDimensionality: validated.outputDimensionality,
      combineMultimodal,
      imageBase64: validated.imageBase64,
    });

    const cachedEmbed = !skipCache ? embedCache.get(embedKey) : undefined;
    if (cachedEmbed) {
      const latencyMs = Date.now() - start;
      recordMetric('/v1/embed', latencyMs);
      const cachedPayload: Record<string, any> = {
        model: EMBEDDING_MODEL,
        vectors: cachedEmbed.vectors,
        meta: {
          requestId,
          latencyMs,
          count: cachedEmbed.vectors.length,
          dimensions: cachedEmbed.vectors[0]?.length || validated.outputDimensionality,
          taskType: validated.taskType,
          normalized: true,
          labels: cachedEmbed.labels,
          cached: true,
        },
      };
      if (validated.includeSimilarityMatrix && cachedEmbed.vectors.length >= 2) {
        cachedPayload.similarityMatrix = computeSimilarityMatrix(cachedEmbed.vectors);
      }
      return res.json(cachedPayload);
    }

    if (combineMultimodal && validated.imageBase64 && validated.texts.length > 0) {
      const jointText = validated.texts.join('\n');
      let jointValues: number[] | undefined;
      let usedLabel = '[Text + Bild Multimodal]';

      try {
        const jointRes = await withExponentialBackoff(() =>
          client.embed({
            model: EMBEDDING_MODEL,
            contents: [
              jointText,
              {
                inlineData: {
                  data: validated.imageBase64!,
                  mimeType: validated.imageMimeType || 'image/jpeg',
                },
              },
            ],
            config: {
              taskType: validated.taskType,
              outputDimensionality: validated.outputDimensionality,
            },
          })
        );
        jointValues = jointRes.embeddings?.[0]?.values;
      } catch {
        // Fallback cleanly server-side to text embedding if image payload is rejected (e.g. tiny PNG/GIF)
        const textRes = await withExponentialBackoff(() =>
          client.embed({
            model: EMBEDDING_MODEL,
            contents: jointText,
            config: {
              taskType: validated.taskType,
              outputDimensionality: validated.outputDimensionality,
            },
          })
        );
        jointValues = textRes.embeddings?.[0]?.values;
        usedLabel = '[Text Fallback]';
      }

      if (!jointValues || jointValues.length === 0) {
        throw new Error('OpenAI returnerade en tom multimodal embedding');
      }
      vectors.push(l2Normalize(jointValues));
      labels.push(usedLabel);
    } else {
      const textVectors: number[][] = new Array(validated.texts.length);
      const textLabels: string[] = new Array(validated.texts.length);
      let textCursor = 0;
      const textConcurrency = Math.min(6, Math.max(1, validated.texts.length));

      async function embedTextWorker() {
        while (textCursor < validated.texts.length) {
          const idx = textCursor++;
          const text = validated.texts[idx];
          const embRes = await withExponentialBackoff(() =>
            client!.embed({
              model: EMBEDDING_MODEL,
              contents: text,
              config: {
                taskType: validated.taskType,
                outputDimensionality: validated.outputDimensionality,
              },
            })
          );
          const values = embRes.embeddings?.[0]?.values;
          if (!values || values.length === 0) {
            throw new Error('OpenAI returnerade en tom embedding-vektor');
          }
          textVectors[idx] = l2Normalize(values);
          textLabels[idx] = text.slice(0, 48);
        }
      }

      if (validated.texts.length > 0) {
        await Promise.all(Array.from({ length: textConcurrency }, () => embedTextWorker()));
        vectors.push(...textVectors);
        labels.push(...textLabels);
      }

      if (validated.imageBase64) {
        const imgEmbRes = await withExponentialBackoff(() =>
          client.embed({
            model: EMBEDDING_MODEL,
            contents: [
              {
                inlineData: {
                  data: validated.imageBase64!,
                  mimeType: validated.imageMimeType || 'image/jpeg',
                },
              },
            ],
            config: {
              taskType: validated.taskType,
              outputDimensionality: validated.outputDimensionality,
            },
          })
        );
        const imgValues = imgEmbRes.embeddings?.[0]?.values;
        if (!imgValues || imgValues.length === 0) {
          throw new Error('OpenAI returnerade en tom bildembedding');
        }
        vectors.push(l2Normalize(imgValues));
        labels.push('[Bildembedding]');
      }
    }

    embedCache.set(embedKey, { vectors, labels });

    const latencyMs = Date.now() - start;
    recordMetric('/v1/embed', latencyMs);

    const payload: Record<string, any> = {
      model: EMBEDDING_MODEL,
      vectors,
      meta: {
        requestId,
        latencyMs,
        count: vectors.length,
        dimensions: vectors[0]?.length || validated.outputDimensionality,
        taskType: validated.taskType,
        normalized: true,
        labels,
        cached: false,
      },
    };

    if (validated.includeSimilarityMatrix && vectors.length >= 2) {
      payload.similarityMatrix = computeSimilarityMatrix(vectors);
    }

    return res.json(payload);
  } catch (err: any) {
    const classified = classifyOpenAIError(err);
    return res.status(classified.status).json({
      code: classified.code,
      message: classified.message,
      requestId,
    });
  }
});

// POST /v1/search/semantic (AI query intent & expansion + dual blended vector embedding + hybrid ranking)
app.post('/v1/search/semantic', async (req, res) => {
  const start = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  try {
    const client = requireOpenAIClient(res);
    if (!client) return;

    const {
      query,
      candidates = [],
      expandQuery = true,
      topK = 10,
      returnQueryVector = false,
      outputDimensionality: reqDim,
    } = req.body || {};

    if (typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ code: 'BAD_INPUT', message: 'query måste vara en icke-tom sträng' });
    }
    const candidateList: SearchCandidateDoc[] = Array.isArray(candidates) ? candidates : [];
    if (candidateList.length === 0 && !returnQueryVector) {
      return res.status(400).json({ code: 'BAD_INPUT', message: 'candidates måste innehålla minst ett bilddokument' });
    }

    const candidateDim = candidateList.find((c) => Array.isArray(c.vector) && c.vector.length > 0)?.vector?.length;
    const requestedDim = Number(reqDim);
    const targetDim: 768 | 1536 | 3072 =
      candidateDim === 1536 || requestedDim === 1536
        ? 1536
        : candidateDim === 3072 || requestedDim === 3072
        ? 3072
        : 768;

    const cleanQuery = query.trim();
    const hasCandidateVectors = candidateList.some((c) => Array.isArray(c.vector) && c.vector.length > 0);
    const needsVector = Boolean(returnQueryVector || hasCandidateVectors);

    const cacheKey = buildSemanticSearchCacheKey({
      query: cleanQuery,
      expandQuery: Boolean(expandQuery),
      outputDimensionality: needsVector ? targetDim : 0,
    });
    const cached = searchSemanticCache.get(cacheKey);

    let expandedTerms: string[] = cached?.expandedTerms || [];
    let detectedIntent = cached?.intent || '';
    let requiredColors: string[] = cached?.requiredColors || [];
    let requiredMediaTypes: string[] = cached?.requiredMediaTypes || [];
    let excludedTerms: string[] = cached?.excludedTerms || [];
    let ocrFocused = Boolean(cached?.ocrFocused);
    let queryVector: number[] | null = cached?.queryVector || null;

    if (!cached) {
      const expansionPromise = expandQuery
        ? withExponentialBackoff(() =>
            client.respond({
              model: VISION_MODEL,
              contents: `Du är en exakt sökmotor för ett svenskt fotobibliotek. Användaren söker: "${cleanQuery}".
Analysera sökfrågan och returnera JSON med:
- intent: En kort, tydlig svensk mening om vad användaren vill hitta.
- expandedTerms: 4–6 precisa svenska visuella synonymer, motivord eller OCR-termer (inga allmänna utfyllnadsord som "bild", "foto" eller "fotografi").
- requiredColors: Eventuella färger användaren explicit söker efter på svenska (annars []).
- requiredMediaTypes: Eventuell bildtyp ("foto", "kvitto", "skärmdump", "dokument", "teckning") om användaren frågar efter en specifik typ (annars []).
- excludedTerms: Ord användaren vill utesluta via "utan", "inte", "ej" eller "-" (annars []).
- ocrFocused: true om frågan gäller läsbar text, registreringsskyltar, koder, belopp, kvitton eller skyltar.`,
              config: {
                responseSchema: {
                  type: 'object',
                  properties: {
                    intent: { type: 'string' },
                    expandedTerms: { type: 'array', items: { type: 'string' } },
                    requiredColors: { type: 'array', items: { type: 'string' } },
                    requiredMediaTypes: { type: 'array', items: { type: 'string' } },
                    excludedTerms: { type: 'array', items: { type: 'string' } },
                    ocrFocused: { type: 'boolean' },
                  },
                  required: ['intent', 'expandedTerms', 'requiredColors', 'requiredMediaTypes', 'excludedTerms', 'ocrFocused'],
                },
              },
            })
          ).catch(() => null)
        : Promise.resolve(null);

      const rawEmbedPromise = needsVector
        ? withExponentialBackoff(() =>
            client.embed({
              model: EMBEDDING_MODEL,
              contents: cleanQuery,
              config: {
                taskType: 'RETRIEVAL_QUERY',
                outputDimensionality: targetDim,
              },
            })
          )
        : Promise.resolve(null);

      const [expansionRes, rawEmbRes] = await Promise.all([expansionPromise, rawEmbedPromise]);

      if (expansionRes?.text) {
        try {
          const parsed = JSON.parse(expansionRes.text.trim());
          expandedTerms = Array.isArray(parsed.expandedTerms)
            ? parsed.expandedTerms.filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 1).slice(0, 6)
            : [];
          detectedIntent = typeof parsed.intent === 'string' ? parsed.intent.trim() : '';
          requiredColors = Array.isArray(parsed.requiredColors) ? parsed.requiredColors : [];
          requiredMediaTypes = Array.isArray(parsed.requiredMediaTypes) ? parsed.requiredMediaTypes : [];
          excludedTerms = Array.isArray(parsed.excludedTerms) ? parsed.excludedTerms : [];
          ocrFocused = Boolean(parsed.ocrFocused);
        } catch {
          // Keep clean fallback defaults if JSON parse fails
        }
      }

      const rawVec = rawEmbRes?.embeddings?.[0]?.values || null;
      if (rawVec && expandedTerms.length > 0) {
        const enrichedQuery = [cleanQuery, ...expandedTerms].join(' ');
        try {
          const expEmbRes = await withExponentialBackoff(() =>
            client.embed({
              model: EMBEDDING_MODEL,
              contents: enrichedQuery,
              config: {
                taskType: 'RETRIEVAL_QUERY',
                outputDimensionality: targetDim,
              },
            })
          );
          const expVec = expEmbRes.embeddings?.[0]?.values || null;
          queryVector = expVec ? blendNormalizedVectors(rawVec, expVec, 0.72) : l2Normalize(rawVec);
        } catch {
          queryVector = l2Normalize(rawVec);
        }
      } else if (rawVec) {
        queryVector = l2Normalize(rawVec);
      }

      searchSemanticCache.set(cacheKey, {
        intent: detectedIntent,
        expandedTerms,
        requiredColors,
        requiredMediaTypes,
        excludedTerms,
        ocrFocused,
        queryVector,
      });
    }

    const shouldRerank = Boolean(req.body?.rerank);
    let results =
      candidateList.length > 0
        ? rankServerCandidates(
            cleanQuery,
            expandedTerms,
            queryVector,
            candidateList,
            Math.min(Math.max(Number(topK) || 10, 1), 500),
            {
              excludedTerms,
              requiredColors,
              requiredMediaTypes,
              ocrFocused,
            }
          )
        : [];

    let rerankedUsed = false;
    if (shouldRerank && results.length >= 2) {
      try {
        const topSlice = results.slice(0, 20);
        const docMap = new Map(candidateList.map((c) => [c.id, c]));
        const rerankInput = topSlice
          .map((r) => {
            const c = docMap.get(r.id);
            return `[ID: ${r.id}] Titel: "${r.title}" | OCR: ${(c?.ocrText || '').slice(0, 180)} | Beskrivning: ${(c?.searchDocument || '').slice(0, 260)}`;
          })
          .join('\n');

        const rerankRes = await withExponentialBackoff(() =>
          client.respond({
            model: VISION_MODEL,
            contents: `Användaren söker: "${cleanQuery}" (Tolkning: ${detectedIntent || cleanQuery}).
Rangordna dessa toppkandidater från mest relevant först till minst relevant sist. Uteslut ingenting, returnera exakta ID:n i orderedIds.

Kandidater:
${rerankInput}`,
            config: {
              responseSchema: {
                type: 'object',
                properties: {
                  orderedIds: { type: 'array', items: { type: 'string' } },
                  topReason: { type: 'string' },
                },
                required: ['orderedIds'],
              },
            },
          })
        );
        const parsedRerank = JSON.parse((rerankRes.text || '{}').trim());
        const orderedIds: string[] = Array.isArray(parsedRerank?.orderedIds) ? parsedRerank.orderedIds : [];
        if (orderedIds.length > 0) {
          const topById = new Map(topSlice.map((r) => [r.id, r]));
          const reorderedTop: typeof results = [];
          const seen = new Set<string>();
          for (const id of orderedIds) {
            const item = topById.get(id);
            if (item && !seen.has(id)) {
              reorderedTop.push(item);
              seen.add(id);
            }
          }
          for (const item of topSlice) {
            if (!seen.has(item.id)) reorderedTop.push(item);
          }
          results = [...reorderedTop, ...results.slice(20)];
          rerankedUsed = true;
        }
      } catch {
        // Keep fast hybrid ranking if rerank call fails
      }
    }

    const latencyMs = Date.now() - start;
    recordMetric('/v1/search/semantic', latencyMs);

    return res.json({
      query: cleanQuery,
      intent: detectedIntent,
      expandedTerms,
      requiredColors,
      requiredMediaTypes,
      excludedTerms,
      ocrFocused,
      ...(returnQueryVector && queryVector ? { queryVector } : {}),
      results,
      meta: {
        requestId,
        latencyMs,
        models: { reasoning: VISION_MODEL, embedding: EMBEDDING_MODEL },
        usedVectors: Boolean(queryVector),
        reranked: rerankedUsed,
        cached: Boolean(cached),
      },
    });
  } catch (err: any) {
    const classified = classifyOpenAIError(err);
    return res.status(classified.status).json({
      code: classified.code,
      message: classified.message,
      requestId,
    });
  }
});

// POST /v1/ask-library (Structured Multi-Turn RAG Q&A over up to 500 photo assets)
app.post('/v1/ask-library', async (req, res) => {
  const start = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  try {
    const client = requireOpenAIClient(res);
    if (!client) return;

    const { question, contextAssets, history } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ code: 'BAD_INPUT', message: 'question måste vara en icke-tom sträng' });
    }
    if (!Array.isArray(contextAssets) || contextAssets.length === 0) {
      return res.status(400).json({ code: 'BAD_INPUT', message: 'contextAssets saknas' });
    }

    const turns = normalizeConversationHistory(history, 8);
    const historyBlock =
      turns.length > 0
        ? `\nTidigare konversation:\n${turns
            .map((t) => `${t.role === 'user' ? 'Användare' : 'Fråga PicFinder'}: ${t.text}`)
            .join('\n')}\n`
        : '';

    const catalogText = contextAssets
      .slice(0, 500)
      .map(
        (a: any) =>
          `[ID: ${a.id}] Titel: ${a.title} | Datum: ${a.creationDate || '-'} | Person/Husdjur: ${a.personOrPet || '-'} | Album: ${a.albumCategory || '-'} | Beskrivning: ${a.description || '-'} | OCR: ${a.ocrText || '-'}`
      )
      .join('\n');

    const response = await withExponentialBackoff(() =>
      client.respond({
        model: VISION_MODEL,
        contents: `Här är användarens bildbibliotek (${Math.min(contextAssets.length, 500)} bilder):\n${catalogText}${historyBlock}\nFråga från användaren: "${question.trim()}"\nSvara kortfattat och hjälpsamt på svenska baserat ENDAST på bilderna ovan. Ange exakta bild-ID:n i citations.`,
        config: {
          responseSchema: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              citations: { type: 'array', items: { type: 'string' } },
              followUpQuestions: { type: 'array', items: { type: 'string' } },
            },
            required: ['answer', 'citations', 'followUpQuestions'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text || '{}').trim());
    const latencyMs = Date.now() - start;
    recordMetric('/v1/ask-library', latencyMs);

    return res.json({
      model: VISION_MODEL,
      answer: parsed.answer || '',
      citations: Array.isArray(parsed.citations) ? parsed.citations : [],
      followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions : [],
      meta: { requestId, latencyMs, contextCount: Math.min(contextAssets.length, 500) },
    });
  } catch (err: any) {
    const classified = classifyOpenAIError(err);
    return res.status(classified.status).json({
      code: classified.code,
      message: classified.message,
      requestId,
    });
  }
});

// POST /v1/ask-library/stream (Multi-turn SSE Streaming RAG Q&A over up to 500 photo assets + followUps)
app.post('/v1/ask-library/stream', async (req, res) => {
  const start = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  const client = requireOpenAIClient(res);
  if (!client) return;

  const { question, contextAssets, history } = req.body || {};
  if (typeof question !== 'string' || !question.trim()) {
    return res.status(400).json({ code: 'BAD_INPUT', message: 'question måste vara en icke-tom sträng' });
  }
  if (!Array.isArray(contextAssets) || contextAssets.length === 0) {
    return res.status(400).json({ code: 'BAD_INPUT', message: 'contextAssets saknas' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const slicedContext = contextAssets.slice(0, 500);
    const turns = normalizeConversationHistory(history, 8);
    const historyBlock =
      turns.length > 0
        ? `\nTidigare konversation (ta hänsyn till följdfrågor och pronomen):\n${turns
            .map((t) => `${t.role === 'user' ? 'Användare' : 'Fråga PicFinder'}: ${t.text}`)
            .join('\n')}\n`
        : '';

    const catalogText = slicedContext
      .map(
        (a: any) =>
          `[ID: ${a.id}] Titel: "${a.title}" | Datum: ${a.creationDate || '-'} | Person/Husdjur: ${a.personOrPet || '-'} | Album: ${a.albumCategory || '-'} | Beskrivning: ${a.description || '-'} | OCR: ${a.ocrText || '-'}`
      )
      .join('\n');

    const stream = await withExponentialBackoff(
      async () =>
        client.stream({
          model: VISION_MODEL,
          contents: `Du är **Fråga PicFinder** — en exakt och hjälpsam AI-assistent för användarens bildbibliotek.
Svara koncist och sakligt på svenska baserat ENDAST på bilderna nedan.
Regler:
1. Referera alltid till exakta bildtitlar med citattecken (t.ex. **"Svart Porsche 911"**) så att användaren direkt ser vilka foton som stödjer svaret.
2. Om frågan gäller OCR-text, registreringsskyltar, kvittobelopp, koder eller datum, ange de exakta siffrorna och textsträngarna ordagrant med \`kodstil\`.
3. Om informationen saknas i biblioteket, säg det rakt ut utan att gissa.
4. Om det finns tidigare konversation, fortsätt naturligt utifrån den.

Bibliotek (${slicedContext.length} bilder):
${catalogText}
${historyBlock}
Fråga: ${question.trim()}`,
          config: {
          },
        }),
      3,
      1000
    );

    let fullText = '';
    for await (const chunk of stream) {
      const text = chunk.text || '';
      if (text) {
        fullText += text;
        sendEvent({ type: 'chunk', text });
      }
    }

    // Match cited assets mentioned in the answer (by exact title, ID, or significant words)
    const lowerAnswer = fullText.toLowerCase();
    const citations = slicedContext
      .filter((a: any) => {
        const titleLower = String(a.title || '').toLowerCase();
        const titleWords = titleLower
          .split(/\s+/)
          .filter((w) => w.length > 3);
        return (
          lowerAnswer.includes(String(a.id || '').toLowerCase()) ||
          (titleLower && lowerAnswer.includes(titleLower)) ||
          titleWords.filter((w) => lowerAnswer.includes(w)).length >= Math.min(2, titleWords.length)
        );
      })
      .slice(0, 8)
      .map((a: any) => ({ id: a.id, title: a.title }));

    sendEvent({ type: 'citations', citations });

    // Generate 2-3 clickable Swedish follow-up suggestions tailored to the answer & cited photos
    try {
      const followUpRes = await client.respond({
        model: VISION_MODEL,
        contents: `Baserat på frågan "${question.trim()}" och svaret:\n"${fullText.slice(0, 700)}"\nFöreslå 3 korta, naturliga följdfrågor på svenska som användaren kan ställa om sitt bildbibliotek (max 8 ord per fråga).`,
        config: {
          responseSchema: {
            type: 'object',
            properties: {
              followUps: { type: 'array', items: { type: 'string' } },
            },
            required: ['followUps'],
          },
        },
      });
      const parsedFollow = JSON.parse((followUpRes.text || '{}').trim());
      const followUps = Array.isArray(parsedFollow?.followUps)
        ? parsedFollow.followUps.filter((q: unknown): q is string => typeof q === 'string' && q.trim().length > 3).slice(0, 3)
        : [];
      if (followUps.length > 0) {
        sendEvent({ type: 'followUps', followUps });
      }
    } catch {
      // Non-fatal if follow-up suggestions fail
    }

    const latencyMs = Date.now() - start;
    recordMetric('/v1/ask-library/stream', latencyMs);

    sendEvent({ type: 'done', latencyMs, model: VISION_MODEL, requestId, contextCount: slicedContext.length });
    res.end();
  } catch (err: any) {
    const classified = classifyOpenAIError(err);
    sendEvent({ type: 'error', code: classified.code, message: classified.message, requestId });
    res.end();
  }
});

// POST /v1/duplicates/compare (AI visual quality comparison for burst/duplicate photos)
app.post('/v1/duplicates/compare', async (req, res) => {
  const start = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  try {
    const client = requireOpenAIClient(res);
    if (!client) return;

    const { images } = req.body || {};
    if (!Array.isArray(images) || images.length < 2 || images.length > 4) {
      return res.status(400).json({
        code: 'BAD_INPUT',
        message: 'Skicka 2 till 4 bilder i images-arrayen för jämförelse',
      });
    }

    const parts: any[] = [];
    const metaList: Array<{ id: string; title: string }> = [];

    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      const id = String(img?.id || `img-${i}`);
      const title = String(img?.title || `Bild ${i + 1}`);
      const resolved = await resolveImageData(String(img?.imageBase64 || ''), img?.mimeType || 'image/jpeg');
      if (!resolved.base64 || resolved.base64.length < 8) {
        return res.status(400).json({ code: 'BAD_INPUT', message: `Ogiltig bilddata för ${id}` });
      }
      metaList.push({ id, title });
      parts.push({ text: `Kandidat ${i + 1} (id="${id}", titel="${title}"):` });
      parts.push({
        inlineData: {
          data: resolved.base64,
          mimeType: resolved.mimeType,
        },
      });
    }

    parts.push({
      text: `Jämför dessa seriebilder/dubletter noggrant utifrån skärpa, fokus, komposition, belysning och uttryck.
Välj exakt vilket id som är den bästa bilden att behålla (bestAssetId), förklara varför på svenska, och betygsätt varje bild (1-10) för skärpa och komposition.`,
    });

    const response = await withExponentialBackoff(() =>
      client.respond({
        model: VISION_MODEL,
        contents: [{ role: 'user', parts }],
        config: {
          responseSchema: {
            type: 'object',
            properties: {
              bestAssetId: { type: 'string' },
              similarityPercent: { type: 'integer' },
              reason: { type: 'string' },
              comparisons: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    sharpnessScore: { type: 'integer' },
                    compositionScore: { type: 'integer' },
                    note: { type: 'string' },
                  },
                  required: ['id', 'sharpnessScore', 'compositionScore', 'note'],
                },
              },
            },
            required: ['bestAssetId', 'similarityPercent', 'reason', 'comparisons'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text || '{}').trim());
    const validIds = new Set(metaList.map((m) => m.id));
    const bestAssetId = validIds.has(parsed.bestAssetId) ? parsed.bestAssetId : metaList[0].id;

    const latencyMs = Date.now() - start;
    recordMetric('/v1/duplicates/compare', latencyMs);

    return res.json({
      model: VISION_MODEL,
      bestAssetId,
      similarityPercent: parsed.similarityPercent ?? 95,
      reason: parsed.reason || 'Rekommenderas baserat på skärpa och komposition.',
      comparisons: Array.isArray(parsed.comparisons) ? parsed.comparisons : [],
      meta: { requestId, latencyMs },
    });
  } catch (err: any) {
    const classified = classifyOpenAIError(err);
    return res.status(classified.status).json({
      code: classified.code,
      message: classified.message,
      requestId,
    });
  }
});

// POST /v1/insights/smart-albums (AI-curated themed collections from library metadata)
app.post('/v1/insights/smart-albums', async (req, res) => {
  const start = Date.now();
  const requestId = crypto.randomUUID().slice(0, 8);

  try {
    const client = requireOpenAIClient(res);
    if (!client) return;

    const { assets, skipCache } = req.body || {};
    if (!Array.isArray(assets) || assets.length === 0) {
      return res.status(400).json({ code: 'BAD_INPUT', message: 'assets måste innehålla minst en bild' });
    }

    const slicedAssets = assets.slice(0, 400);
    const catalogText = slicedAssets
      .map(
        (a: any) =>
          `[ID: ${a.id}] Titel: "${a.title}" | Album: ${a.albumCategory || '-'} | Färger: ${(a.colors || []).join(', ') || '-'} | Taggar: ${(a.tags || []).join(', ') || '-'} | Beskrivning: ${a.description || '-'}`
      )
      .join('\n');

    const cacheKey = buildSmartAlbumsCacheKey(catalogText);
    const cached = !skipCache ? smartAlbumsCache.get(cacheKey) : undefined;
    if (cached) {
      const latencyMs = Date.now() - start;
      recordMetric('/v1/insights/smart-albums', latencyMs);
      return res.json({
        model: VISION_MODEL,
        collections: cached.collections,
        meta: { requestId, latencyMs, count: cached.collections.length, sampled: slicedAssets.length, cached: true },
      });
    }

    const response = await withExponentialBackoff(
      () =>
        client.respond({
          model: VISION_MODEL,
          contents: `Analysera användarens bildbibliotek (${slicedAssets.length} bilder) nedan och skapa 4 till 6 kreativa, träffsäkra smarta bildsamlingar ("Minnen / Smarta Album") på svenska. Varje samling ska bara innehålla exakta bild-ID:n som faktiskt passar temat.\n\nBibliotek:\n${catalogText}`,
          config: {
            responseSchema: {
              type: 'object',
              properties: {
                collections: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      subtitle: { type: 'string' },
                      themeSummary: { type: 'string' },
                      assetIds: { type: 'array', items: { type: 'string' } },
                    },
                    required: ['title', 'subtitle', 'themeSummary', 'assetIds'],
                  },
                },
              },
              required: ['collections'],
            },
          },
        }),
      3,
      1000
    );

    const validIds = new Set(assets.map((a: any) => String(a.id)));
    const parsed = JSON.parse((response.text || '{}').trim());
    const collections = Array.isArray(parsed.collections)
      ? parsed.collections
          .map((c: any) => ({
            title: String(c.title || 'Smart samling'),
            subtitle: String(c.subtitle || ''),
            themeSummary: String(c.themeSummary || ''),
            assetIds: Array.isArray(c.assetIds)
              ? c.assetIds.map((id: any) => String(id)).filter((id: string) => validIds.has(id))
              : [],
          }))
          .filter((c: any) => c.assetIds.length > 0)
      : [];

    if (collections.length > 0) {
      smartAlbumsCache.set(cacheKey, { collections });
    }

    const latencyMs = Date.now() - start;
    recordMetric('/v1/insights/smart-albums', latencyMs);

    return res.json({
      model: VISION_MODEL,
      collections,
      meta: { requestId, latencyMs, count: collections.length, cached: false },
    });
  } catch (err: any) {
    const classified = classifyOpenAIError(err);
    return res.status(classified.status).json({
      code: classified.code,
      message: classified.message,
      requestId,
    });
  }
});

// ============================================================================
// Stripe Payments & Swedish Bank Account Payout Endpoints
// ============================================================================

function verifySameOriginPost(req: express.Request, res: express.Response): boolean {
  const host = req.get('host');
  const origin = req.headers.origin;
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        res.status(403).json({ code: 'FORBIDDEN_ORIGIN', message: 'Otillåten avsändare.' });
        return false;
      }
    } catch {
      res.status(403).json({ code: 'FORBIDDEN_ORIGIN', message: 'Ogiltig Origin-header.' });
      return false;
    }
  }
  return true;
}

// Owner Panel Lock Endpoints (protects payout configuration & revenue when sharing app publicly)
app.get('/api/payments/owner/status', (req, res) => {
  return res.json({
    lockEnabled: isOwnerLockActive(),
    unlocked: isOwnerRequestAuthorized(req),
    source: ownerEnvPasscode ? 'env' : persistedOwnerHash ? 'claimed' : 'none',
  });
});

app.post('/api/payments/owner/claim', (req, res) => {
  if (!verifySameOriginPost(req, res)) return;
  if (isOwnerLockActive()) {
    return res.status(409).json({
      code: 'ALREADY_CLAIMED',
      message: 'Ägarlåset är redan aktiverat. Logga in med ditt befintliga lösenord.',
    });
  }
  const rawPasscode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (rawPasscode.length < 4 || rawPasscode.length > 128) {
    return res.status(400).json({
      code: 'INVALID_PASSCODE',
      message: 'Välj ett lösenord/PIN på minst 4 tecken för att låsa ägarpanelen.',
    });
  }
  persistedOwnerHash = hashOwnerPasscode(rawPasscode);
  savePaymentsStore();
  return res.json({
    ok: true,
    lockEnabled: true,
    unlocked: true,
    source: 'claimed',
    ownerToken: signOwnerBearerToken(),
  });
});

app.post('/api/payments/owner/login', (req, res) => {
  if (!verifySameOriginPost(req, res)) return;
  if (!isOwnerLockActive()) return res.sendStatus(403);
  const rawPasscode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!verifyOwnerPasscodeValue(rawPasscode)) {
    return res.status(401).json({
      code: 'INVALID_PASSCODE',
      message: 'Felaktigt ägarlösenord.',
    });
  }
  return res.json({
    ok: true,
    lockEnabled: true,
    unlocked: true,
    ownerToken: signOwnerBearerToken(),
  });
});

// GET /api/payments/payout-status (returns public checkout readiness, and owner masked payout details when unlocked)
app.get('/api/payments/payout-status', async (req, res) => {
  const activeStripe = await getActiveStripeClient();
  const isOwner = isOwnerRequestAuthorized(req);
  const lockEnabled = isOwnerLockActive();
  const ownerPasscodeSource: 'env' | 'claimed' | 'none' = ownerEnvPasscode
    ? 'env'
    : persistedOwnerHash
    ? 'claimed'
    : 'none';

  const effectiveMerchantId = googlePayMerchantIdEnv || ownerRawGooglePayMerchantId;
  const effectiveEmail =
    ownerPayoutProfile?.googlePayEmail ||
    (isValidEmail(googlePayEmailEnv) ? maskEmail(googlePayEmailEnv) : undefined);
  const effectiveMaskedProfileId =
    ownerPayoutProfile?.maskedPaymentsProfileId ||
    (googlePayPaymentsProfileIdEnv ? maskGooglePaymentsProfileId(googlePayPaymentsProfileIdEnv) : undefined);
  const effectivePaymentLinkUrl = getEffectivePaymentLinkUrl();

  const googlePayConfigured = Boolean(
    effectiveMerchantId ||
      effectiveEmail ||
      effectiveMaskedProfileId ||
      ownerPayoutProfile?.maskedGooglePayMerchantId ||
      ownerPayoutProfile?.payoutMode === 'google_pay'
  );
  const recipientConfigured = Boolean(
    effectiveEmail ||
      effectiveMaskedProfileId ||
      effectiveMerchantId ||
      ownerPayoutProfile?.maskedIban ||
      ownerPayoutProfile?.maskedClearingAccount ||
      effectivePaymentLinkUrl
  );
  const readiness = computePaymentReadiness({
    stripeConfigured: Boolean(activeStripe),
    paymentLinkUrl: effectivePaymentLinkUrl || undefined,
    recipientConfigured,
  });

  res.set('Cache-Control','private, no-store');
  const stripeRecoveryReady=await plans.ready();
  const checkoutReady=Boolean(checkoutEnabled && stripeWebhookSecret && canUseAI() &&
    (linkId ? stripeRecoveryReady : activeStripe && process.env.RENDER!=='true'));
  const publicSummary: PayoutAccountSummary = {
    checkoutReady, stripeRecoveryReady,
    payoutMode: ownerPayoutProfile?.payoutMode || 'google_pay',
    stripeConfigured: Boolean(activeStripe),
    webhookConfigured: Boolean(stripeWebhookSecret),
    stripeKeyInvalid: stripeRuntimeInvalid || undefined,
    canReceiveRealMoney: checkoutReady,
    readinessMode: checkoutReady?readiness.readinessMode:'preview',
    ownerLockEnabled: lockEnabled,
    ownerPasscodeSource,
    googlePayConfigured,
    googlePayEnvironment: googlePayEnv,
    googlePayMerchantId: effectiveMerchantId && stripePublishableKey ? effectiveMerchantId : undefined,
    merchantDisplayName: ownerPayoutProfile?.merchantDisplayName || googlePayMerchantNameEnv,
    stripePublishableKey: stripePublishableKey || undefined,
    currency: 'SEK',
    source:
      ownerPayoutProfile?.source ||
      (googlePayMerchantIdEnv || isValidEmail(googlePayEmailEnv) || googlePayPaymentsProfileIdEnv
        ? 'google_pay_merchant'
        : 'unconfigured'),
  };

  if (!isOwner) {
    return res.json(publicSummary);
  }

  const base: PayoutAccountSummary = {
    ...publicSummary,
    ...(ownerPayoutProfile || {}),
    ownerLockEnabled: lockEnabled,
    ownerPasscodeSource,
    canReceiveRealMoney: readiness.canReceiveRealMoney,
    readinessMode: readiness.readinessMode,
    paymentLinkUrl: effectivePaymentLinkUrl || undefined,
    stripeKeyInvalid: stripeRuntimeInvalid || undefined,
    maskedGooglePayMerchantId:
      ownerPayoutProfile?.maskedGooglePayMerchantId ||
      (googlePayMerchantIdEnv ? maskGooglePayMerchantId(googlePayMerchantIdEnv) : undefined),
    maskedPaymentsProfileId: effectiveMaskedProfileId,
    googlePayEmail: effectiveEmail,
  };

  if (!activeStripe) {
    return res.json(base);
  }

  try {
    const [account, balance] = await Promise.all([
      activeStripe.accounts.retrieve(null).catch(() => null),
      activeStripe.balance.retrieve().catch(() => null),
    ]);

    const sekAvailable = balance?.available?.find((b) => b.currency.toLowerCase() === 'sek');
    const sekPending = balance?.pending?.find((b) => b.currency.toLowerCase() === 'sek');

    const externalBank = (account as any)?.external_accounts?.data?.find(
      (ext: any) => ext.object === 'bank_account'
    );

    const scheduleInterval = (account as any)?.settings?.payouts?.schedule?.interval;
    const scheduleSv =
      scheduleInterval === 'daily'
        ? 'Dagliga automatiska utbetalningar'
        : scheduleInterval === 'weekly'
        ? 'Veckovisa utbetalningar'
        : scheduleInterval === 'monthly'
        ? 'Månatliga utbetalningar'
        : 'Automatisk utbetalning via Google Wallet / Pay & Stripe';

    return res.json({
      ...base,
      stripeConfigured: true,
      webhookConfigured: Boolean(stripeWebhookSecret),
      stripeChargesEnabled: Boolean(account?.charges_enabled),
      stripePayoutsEnabled: Boolean(account?.payouts_enabled),
      liveConnected: Boolean(account?.payouts_enabled || externalBank || googlePayConfigured),
      bankName: externalBank?.bank_name || base.bankName,
      maskedIban: externalBank?.last4
        ? `SE•• •••• •••• •••• •••• ${externalBank.last4}`
        : base.maskedIban,
      payoutSchedule: scheduleSv,
      availableSek: sekAvailable ? Math.round(sekAvailable.amount / 100) : undefined,
      pendingSek: sekPending ? Math.round(sekPending.amount / 100) : undefined,
      source:
        ownerPayoutProfile?.payoutMode === 'google_pay' ||
        googlePayMerchantIdEnv ||
        isValidEmail(googlePayEmailEnv) ||
        googlePayPaymentsProfileIdEnv
          ? 'google_pay_merchant'
          : externalBank
          ? 'stripe_live'
          : base.source,
    } satisfies PayoutAccountSummary);
  } catch {
    return res.json(base);
  }
});

// GET /api/payments/revenue (returns buyer revenue summary, syncing live Stripe sessions/balance/payouts when available)
app.get('/api/payments/revenue', async (req, res) => {
  if (!isOwnerRequestAuthorized(req)) {
    return res.status(401).json({
      code: 'OWNER_AUTH_REQUIRED',
      message: 'Lås upp ägarpanelen för att se köparintäkter.',
    });
  }

  const activeStripe = await getActiveStripeClient();
  let mergedTransactions = [...revenueLedger];
  let availableSek: number | undefined;
  let pendingSek: number | undefined;
  let payouts: StripePayoutItem[] | undefined;

  if (activeStripe) {
    try {
      const [sessionsRes, balanceRes, payoutsRes] = await Promise.all([
        activeStripe.checkout.sessions.list({ limit: 25, status: 'complete' }).catch(() => null),
        activeStripe.balance.retrieve().catch(() => null),
        activeStripe.payouts.list({ limit: 6 }).catch(() => null),
      ]);

      const sekAvailable = balanceRes?.available?.find((b) => b.currency.toLowerCase() === 'sek');
      const sekPending = balanceRes?.pending?.find((b) => b.currency.toLowerCase() === 'sek');
      if (sekAvailable) availableSek = Number((sekAvailable.amount / 100).toFixed(2));
      if (sekPending) pendingSek = Number((sekPending.amount / 100).toFixed(2));

      if (payoutsRes?.data) {
        payouts = payoutsRes.data.map((p) => ({
          id: p.id,
          amountSek: Number((p.amount / 100).toFixed(2)),
          status: p.status,
          arrivalDate: new Date((p.arrival_date || p.created) * 1000).toISOString(),
        }));
      }

      if (sessionsRes?.data) {
        const liveFromStripe: RevenueTransaction[] = sessionsRes.data
          .filter((s) => s.payment_status === 'paid')
          .map((s) => {
            const breakdown = calculatePayoutBreakdownOre(s.amount_total ?? PRO_PRICE_ORE);
            const buyerEmail = s.customer_details?.email || s.customer_email || undefined;
            return {
              id: s.id,
              amountSek: breakdown.grossSek,
              feeSek: breakdown.feeSek,
              netSek: breakdown.netSek,
              currency: 'SEK',
              paymentMethod: 'card',
              buyerLabel: buyerEmail && isValidEmail(buyerEmail) ? maskEmail(buyerEmail) : 'Bekräftad köpare',
              destinationLabel: getCurrentDestinationLabel(),
              mode: 'live',
              statusLabel: 'Bekräftad (Live)',
              createdAt: new Date((s.created || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
            };
          });
        mergedTransactions = mergeRevenueTransactions(liveFromStripe, revenueLedger);
      }
    } catch {
      // Keep local ledger if Stripe list fails
    }
  }

  const summary = {
    ...summarizeRevenueTransactions(mergedTransactions, getCurrentDestinationLabel()),
    availableSek,
    pendingSek,
    payouts,
  };

  return res.json({
    summary,
    transactions: mergedTransactions,
    stripeConfigured: Boolean(activeStripe),
  });
});

// POST /api/payments/payment-link (saves/clears a validated Stripe Payment Link URL for zero-code live payments)
app.post('/api/payments/payment-link', (req, res) => {
  if (!verifySameOriginPost(req, res)) return;
  if (!isOwnerRequestAuthorized(req)) {
    return res.status(401).json({
      code: 'OWNER_AUTH_REQUIRED',
      message: 'Lås upp ägarpanelen för att ändra betallänk.',
    });
  }

  const rawUrl = typeof req.body?.paymentLinkUrl === 'string' ? req.body.paymentLinkUrl.trim() : '';
  if (!rawUrl) {
    persistedPaymentLinkUrl = '';
    savePaymentsStore();
    return res.json({ ok: true, paymentLinkUrl: stripePaymentLinkEnv || undefined });
  }

  const check = validateStripePaymentLink(rawUrl);
  if (!check.valid || !check.normalized) {
    return res.status(400).json({ code: 'INVALID_PAYMENT_LINK', message: check.error });
  }

  persistedPaymentLinkUrl = check.normalized;
  savePaymentsStore();
  return res.json({ ok: true, paymentLinkUrl: check.normalized });
});

// POST /api/payments/payout-config (connects Google Wallet/Pay merchant account OR Swedish bank IBAN, storing masked display fields)
app.post('/api/payments/payout-config', (req, res) => {
  if (!verifySameOriginPost(req, res)) return;
  if (!isOwnerRequestAuthorized(req)) {
    return res.status(401).json({
      code: 'OWNER_AUTH_REQUIRED',
      message: 'Lås upp ägarpanelen för att ändra mottagarkonto.',
    });
  }

  const body = req.body || {};
  const requestedMode = body.payoutMode === 'bank' ? 'bank' : 'google_pay';

  if (requestedMode === 'google_pay') {
    const rawEmail = typeof body.googlePayEmail === 'string' ? body.googlePayEmail.trim() : '';
    const rawMerchantId = typeof body.googlePayMerchantId === 'string' ? body.googlePayMerchantId.trim() : '';
    const rawPaymentsProfileId = typeof body.paymentsProfileId === 'string' ? body.paymentsProfileId.trim() : '';
    const rawMerchantName =
      typeof body.merchantDisplayName === 'string' ? body.merchantDisplayName.trim().slice(0, 80) : '';

    if (!isValidEmail(rawEmail)) {
      return res.status(400).json({
        code: 'INVALID_EMAIL',
        message: 'Ange en giltig Google-kontoadress (t.ex. namn@gmail.com).',
      });
    }

    let normalizedMerchantId = '';
    if (rawMerchantId) {
      const merchantCheck = validateGooglePayMerchantId(rawMerchantId);
      if (!merchantCheck.valid || !merchantCheck.normalized) {
        return res.status(400).json({
          code: 'INVALID_MERCHANT_ID',
          message: merchantCheck.error,
        });
      }
      normalizedMerchantId = merchantCheck.normalized;
    }

    let normalizedProfileId = '';
    if (rawPaymentsProfileId) {
      const profileCheck = validateGooglePaymentsProfileId(rawPaymentsProfileId);
      if (!profileCheck.valid || !profileCheck.normalized) {
        return res.status(400).json({
          code: 'INVALID_PAYMENTS_PROFILE_ID',
          message: profileCheck.error,
        });
      }
      normalizedProfileId = profileCheck.normalized;
    }

    const activeStripe = getActiveStripeSync();
    const merchantName = rawMerchantName.length >= 2 ? rawMerchantName : 'PicFinder Pro';
    ownerRawGooglePayMerchantId = normalizedMerchantId;

    ownerPayoutProfile = {
      payoutMode: 'google_pay',
      googlePayConfigured: true,
      googlePayEnvironment: googlePayEnv,
      maskedGooglePayMerchantId: normalizedMerchantId
        ? maskGooglePayMerchantId(normalizedMerchantId)
        : 'Via Stripe Checkout',
      maskedPaymentsProfileId: normalizedProfileId
        ? maskGooglePaymentsProfileId(normalizedProfileId)
        : undefined,
      googlePayEmail: maskEmail(rawEmail),
      merchantDisplayName: merchantName,
      currency: 'SEK',
      payoutSchedule: 'Google Wallet / Pay (69 kr/mån) → Automatisk utbetalning',
      liveConnected: Boolean(activeStripe),
      source: 'google_pay_merchant',
      lastUpdatedAt: new Date().toISOString(),
    };
    savePaymentsStore();

    const effectivePaymentLinkUrl = getEffectivePaymentLinkUrl();
    const readiness = computePaymentReadiness({
      stripeConfigured: Boolean(activeStripe),
      paymentLinkUrl: effectivePaymentLinkUrl || undefined,
      recipientConfigured: true,
    });

    return res.json({
      ok: true,
      payout: {
        stripeConfigured: Boolean(activeStripe),
        webhookConfigured: Boolean(stripeWebhookSecret),
        stripeKeyInvalid: stripeRuntimeInvalid || undefined,
        canReceiveRealMoney: readiness.canReceiveRealMoney,
        readinessMode: readiness.readinessMode,
        paymentLinkUrl: effectivePaymentLinkUrl || undefined,
        ownerLockEnabled: isOwnerLockActive(),
        ownerPasscodeSource: ownerEnvPasscode ? 'env' : persistedOwnerHash ? 'claimed' : 'none',
        stripePublishableKey: stripePublishableKey || undefined,
        googlePayMerchantId:
          stripePublishableKey && ownerRawGooglePayMerchantId ? ownerRawGooglePayMerchantId : undefined,
        ...ownerPayoutProfile,
      } satisfies PayoutAccountSummary,
    });
  }

  // Fallback Swedish bank account configuration
  const { accountHolderName, bankName, iban, clearingNumber, accountNumber } = body;
  const holder = typeof accountHolderName === 'string' ? accountHolderName.trim().slice(0, 80) : '';
  const bank = typeof bankName === 'string' ? bankName.trim().slice(0, 60) : '';

  if (holder.length < 2) {
    return res.status(400).json({ code: 'BAD_INPUT', message: 'Ange kontoinnehavarens namn.' });
  }
  if (bank.length < 2) {
    return res.status(400).json({ code: 'BAD_INPUT', message: 'Ange bankens namn (t.ex. Swedbank, SEB, Nordea).' });
  }

  let maskedIbanValue: string | undefined;
  let maskedClearingValue: string | undefined;

  if (typeof iban === 'string' && iban.trim()) {
    const check = validateSwedishIban(iban);
    if (!check.valid || !check.normalized) {
      return res.status(400).json({ code: 'INVALID_IBAN', message: check.error });
    }
    maskedIbanValue = maskIban(check.normalized);
  }

  if (typeof clearingNumber === 'string' && clearingNumber.trim()) {
    const check = validateClearingAndAccount(clearingNumber, String(accountNumber || ''));
    if (!check.valid || !check.clearing || !check.account) {
      return res.status(400).json({ code: 'INVALID_ACCOUNT', message: check.error });
    }
    maskedClearingValue = maskClearingAccount(check.clearing, check.account);
  }

  if (!maskedIbanValue && !maskedClearingValue) {
    return res.status(400).json({
      code: 'BAD_INPUT',
      message: 'Ange antingen ett giltigt svenskt IBAN-nummer eller clearing- och kontonummer.',
    });
  }

  const activeStripe = getActiveStripeSync();
  ownerPayoutProfile = {
    payoutMode: 'bank',
    googlePayConfigured: Boolean(googlePayMerchantIdEnv || ownerRawGooglePayMerchantId),
    googlePayEnvironment: googlePayEnv,
    accountHolderName: holder,
    bankName: bank,
    maskedIban: maskedIbanValue,
    maskedClearingAccount: maskedClearingValue,
    currency: 'SEK',
    payoutSchedule: 'Automatisk utbetalning (69 kr/mån minus kortavgift)',
    liveConnected: Boolean(activeStripe),
    source: 'owner_config',
    lastUpdatedAt: new Date().toISOString(),
  };
  savePaymentsStore();

  const effectivePaymentLinkUrl = getEffectivePaymentLinkUrl();
  const readiness = computePaymentReadiness({
    stripeConfigured: Boolean(activeStripe),
    paymentLinkUrl: effectivePaymentLinkUrl || undefined,
    recipientConfigured: true,
  });

  return res.json({
    ok: true,
    payout: {
      stripeConfigured: Boolean(activeStripe),
      webhookConfigured: Boolean(stripeWebhookSecret),
      stripeKeyInvalid: stripeRuntimeInvalid || undefined,
      canReceiveRealMoney: readiness.canReceiveRealMoney,
      readinessMode: readiness.readinessMode,
      paymentLinkUrl: effectivePaymentLinkUrl || undefined,
      ownerLockEnabled: isOwnerLockActive(),
      ownerPasscodeSource: ownerEnvPasscode ? 'env' : persistedOwnerHash ? 'claimed' : 'none',
      stripePublishableKey: stripePublishableKey || undefined,
      ...ownerPayoutProfile,
    } satisfies PayoutAccountSummary,
  });
});

// POST /api/payments/google-pay-charge (processes an encrypted Google Pay token server-side via Stripe)
app.post('/api/payments/google-pay-charge', async (req, res) => {
  if (!verifySameOriginPost(req, res)) return;

  const { token, email } = req.body || {};
  const cleanEmail = typeof email === 'string' ? email.trim() : '';
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    return res.status(400).json({ code: 'INVALID_EMAIL', message: 'Ange en giltig e-postadress för kvitto.' });
  }

  const activeStripe = await getActiveStripeClient();
  if (!activeStripe) {
    return res.status(503).json({
      code: 'STRIPE_NOT_CONFIGURED',
      message: 'Giltig STRIPE_SECRET_KEY saknas i Settings → Secrets för att debitera Google Pay-token.',
    });
  }

  let stripeTokenId = '';
  try {
    if (typeof token === 'string') {
      const parsed = JSON.parse(token);
      stripeTokenId = typeof parsed?.id === 'string' ? parsed.id.trim() : '';
    }
  } catch {
    stripeTokenId = '';
  }

  if (!/^tok_[A-Za-z0-9_]+$/.test(stripeTokenId)) {
    return res.status(400).json({
      code: 'INVALID_GOOGLE_PAY_TOKEN',
      message: 'Ogiltig Google Pay-betaltoken.',
    });
  }

  try {
    const pm = await activeStripe.paymentMethods.create({
      type: 'card',
      card: { token: stripeTokenId },
    });

    const intent = await activeStripe.paymentIntents.create({
      amount: PRO_PRICE_ORE,
      currency: PRO_CURRENCY,
      confirm: true,
      description: 'PicFinder Pro (69 kr/mån via Google Pay)',
      receipt_email: cleanEmail || undefined,
      payment_method: pm.id,
      metadata: {
        destination: 'google_wallet_pay',
        merchant_name: ownerPayoutProfile?.merchantDisplayName || googlePayMerchantNameEnv,
        google_wallet_email_masked:
          ownerPayoutProfile?.googlePayEmail ||
          (isValidEmail(googlePayEmailEnv) ? maskEmail(googlePayEmailEnv) : 'stripe_default'),
      },
      automatic_payment_methods: {
        enabled: true,
        allow_redirects: 'never',
      },
    });

    if (intent.status !== 'succeeded') {
      return res.status(402).json({
        verified: false,
        message: 'Google Pay-betalningen kunde inte slutföras.',
      });
    }

    const tx = recordRevenueTransaction({
      id: intent.id,
      amountOre: intent.amount || PRO_PRICE_ORE,
      paymentMethod: 'google_pay',
      buyerEmail: cleanEmail || undefined,
      mode: 'live',
    });

    return res.json({
      verified: true,
      paymentIntentId: intent.id,
      amountSek: 69,
      transaction: tx,
    });
  } catch (err: any) {
    return res.status(502).json({
      verified: false,
      message: err?.message || 'Fel vid Google Pay-debitering via Stripe.',
    });
  }
});

// POST /api/payments/create-checkout-session (creates 69 kr/mån SEK recurring Stripe Checkout OR routes to Stripe Payment Link)
app.post('/api/payments/create-checkout-session', plans.restore, async (req, res) => {
  if (!verifySameOriginPost(req, res)) return;

  const { email, paymentMethod } = req.body || {};
  const cleanEmail = typeof email === 'string' ? email.trim() : '';
  const selectedMethod: 'google_pay' | 'card' = paymentMethod === 'card' ? 'card' : 'google_pay';
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    return res.status(400).json({ code: 'INVALID_EMAIL', message: 'Ange en giltig e-postadress för kvitto.' });
  }

  if(!checkoutEnabled)return res.status(503).json({code:'CHECKOUT_UNAVAILABLE'});
  if(res.locals.retryPayment)return res.status(503).json({code:'VERIFY_LATER'});
  if(res.locals.stripePro || pro.active(res.locals.holder))return res.status(409).json({code:'ALREADY_PRO'});
  if(linkId){
    if(!await canOpenLink())return res.status(503).json({code:'CHECKOUT_UNAVAILABLE'});
    return res.json({mode:'linked',checkoutUrl:plans.begin(res)});
  }
  if(process.env.RENDER==='true'||!canUseAI())return res.status(503).json({code:'CHECKOUT_UNAVAILABLE'});
  const activeStripe = await getActiveStripeClient();
  if (!activeStripe || !stripeWebhookSecret || (isProd && !/^(sk|rk)_live_/.test(stripeSecretKey))) {
    return res.status(503).json({code:'CHECKOUT_UNAVAILABLE',message:'Kassan är tillfälligt stängd.'});
  }

  try {
    const baseUrl = resolveSafeReturnBaseUrl(process.env.APP_URL, req.get('host'), req.protocol);
    const routingMetadata = {
      destination: ownerPayoutProfile?.payoutMode === 'bank' ? 'bank_iban' : 'google_wallet_pay',
      merchant_name: ownerPayoutProfile?.merchantDisplayName || googlePayMerchantNameEnv,
      google_wallet_email_masked:
        ownerPayoutProfile?.googlePayEmail ||
        (isValidEmail(googlePayEmailEnv) ? maskEmail(googlePayEmailEnv) : 'stripe_default'),
      google_pay_merchant_id_masked:
        ownerPayoutProfile?.maskedGooglePayMerchantId ||
        (googlePayMerchantIdEnv ? maskGooglePayMerchantId(googlePayMerchantIdEnv) : 'via_stripe_checkout'),
      payments_profile_id_masked:
        ownerPayoutProfile?.maskedPaymentsProfileId ||
        (googlePayPaymentsProfileIdEnv ? maskGooglePaymentsProfileId(googlePayPaymentsProfileIdEnv) : 'not_set'),
    };

    if(stripeProPriceId){
      const price=await activeStripe.prices.retrieve(stripeProPriceId);
      if(!price.active || price.currency!==PRO_CURRENCY || price.unit_amount!==PRO_PRICE_ORE ||
        price.recurring?.interval!=='month' || price.recurring.interval_count!==1 ||
        price.recurring.usage_type!=='licensed')
        return res.status(503).json({code:'PRO_PRICE_MISMATCH'});
    }
    const session = await activeStripe.checkout.sessions.create({
      mode: 'subscription',
      locale: 'sv',
      customer_email: cleanEmail || undefined,
      metadata: routingMetadata,
      subscription_data: {
        metadata: routingMetadata,
      },
      line_items: [
        stripeProPriceId
          ? { price: stripeProPriceId, quantity: 1 }
          : {
              price_data: {
                currency: PRO_CURRENCY,
                product_data: {
                  name: 'PicFinder Pro',
                  description: 'Oändligt med AI-bildsökningar och Fråga AI i hela ditt bibliotek.',
                },
                unit_amount: PRO_PRICE_ORE,
                recurring: { interval: 'month' },
              },
              quantity: 1,
            },
      ],
      success_url: `${baseUrl}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/?checkout=cancelled`,
    });

    return res.json({
      mode: 'live',
      configured: true,
      sessionId: session.id,
      checkoutUrl: session.url,
    });
  } catch (err: any) {
    if (err?.statusCode === 401 || err?.type === 'StripeAuthenticationError') {
      stripeRuntimeInvalid = true;
    }
    return res.status(502).json({
      code: 'STRIPE_ERROR',
      message: err?.message || 'Kunde inte starta Google Pay / Stripe-betalningen.',
    });
  }
});

// GET /api/payments/verify-session (verifies completed Stripe Checkout session server-side)
app.get('/api/payments/verify-session',pro.identity,(req,res)=>{
  const id=req.query.session_id;
  if(typeof id!=='string'||!/^cs_[A-Za-z0-9_]{1,250}$/.test(id))return res.status(400).json({verified:false});
  const verified=pro.confirmed(id,res.locals.holder);
  return res.json({verified,message:verified?undefined:'Betalningen är ännu inte bekräftad. Betala inte igen.'});
});

app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
  const tooLarge=(err as {status?:number}).status===413;
  res.status(tooLarge?413:400).json({message:tooLarge?'För stor begäran':'Felaktig begäran'});
});

// Configure Vite or Static Serve
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use('/data', (_req,res)=>res.sendStatus(404));
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, isProd ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`PicFinder server running at http://127.0.0.1:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
