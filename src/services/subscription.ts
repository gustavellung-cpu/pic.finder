export const FREE_SEARCH_LIMIT = 2;
export const PRO_PLAN_PRICE_SEK = 69;
export const SUBSCRIPTION_STORAGE_KEY = 'picfinder_subscription_v1';

export type PaymentMethod = 'google_pay' | 'card' | 'apple_pay';

export interface SubscriptionState {
  searchesUsed: number;
  quotaDate: string;
  isPro: boolean;
  proActivatedAt?: string;
  paymentMethod?: PaymentMethod;
  email?: string;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createInitialSubscriptionState(now: Date = new Date()): SubscriptionState {
  return {
    searchesUsed: 0,
    quotaDate: getLocalDateKey(now),
    isPro: false,
  };
}

export function normalizeDailyQuota(
  state: SubscriptionState,
  now: Date = new Date()
): SubscriptionState {
  const todayKey = getLocalDateKey(now);
  if (state.quotaDate === todayKey) {
    return state;
  }
  return {
    ...state,
    searchesUsed: 0,
    quotaDate: todayKey,
  };
}

export function simulateDailyRollover(
  state: SubscriptionState,
  now: Date = new Date()
): SubscriptionState {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const exhaustedYesterday: SubscriptionState = {
    ...state,
    isPro: false,
    searchesUsed: FREE_SEARCH_LIMIT,
    quotaDate: getLocalDateKey(yesterday),
  };
  return normalizeDailyQuota(exhaustedYesterday, now);
}

export function isBlankSearchQuery(query: string): boolean {
  return query.trim().length === 0;
}

export function getRemainingFreeSearches(
  state: SubscriptionState,
  now: Date = new Date()
): number {
  if (state.isPro) return Infinity;
  const normalized = normalizeDailyQuota(state, now);
  const used = Math.max(0, Math.floor(normalized.searchesUsed || 0));
  return Math.max(0, FREE_SEARCH_LIMIT - used);
}

export function canPerformSearch(
  state: SubscriptionState,
  query = 'sokning',
  now: Date = new Date()
): boolean {
  if (isBlankSearchQuery(query)) return true;
  if (state.isPro) return true;
  return getRemainingFreeSearches(state, now) > 0;
}

export function consumeSearchQuota(
  state: SubscriptionState,
  query: string,
  now: Date = new Date()
): { allowed: boolean; nextState: SubscriptionState } {
  const normalized = normalizeDailyQuota(state, now);
  if (isBlankSearchQuery(query)) {
    return { allowed: true, nextState: normalized };
  }
  if (normalized.isPro) {
    return { allowed: true, nextState: normalized };
  }
  if (getRemainingFreeSearches(normalized, now) <= 0) {
    return { allowed: false, nextState: normalized };
  }
  return {
    allowed: true,
    nextState: {
      ...normalized,
      searchesUsed: Math.max(0, Math.floor(normalized.searchesUsed || 0)) + 1,
      quotaDate: getLocalDateKey(now),
    },
  };
}

export function activateProPlan(
  state: SubscriptionState,
  options?: { email?: string; paymentMethod?: PaymentMethod; nowIso?: string }
): SubscriptionState {
  return {
    ...state,
    isPro: true,
    proActivatedAt: options?.nowIso || new Date().toISOString(),
    paymentMethod: options?.paymentMethod || state.paymentMethod || 'google_pay',
    email: options?.email?.trim() || state.email,
  };
}

export function resetSubscriptionState(now: Date = new Date()): SubscriptionState {
  return createInitialSubscriptionState(now);
}

export function loadSubscriptionState(now: Date = new Date()): SubscriptionState {
  try {
    if (typeof localStorage === 'undefined') {
      return createInitialSubscriptionState(now);
    }
    const raw = localStorage.getItem(SUBSCRIPTION_STORAGE_KEY);
    if (!raw) return createInitialSubscriptionState(now);
    const parsed = JSON.parse(raw) as Partial<SubscriptionState>;
    const searchesUsed =
      typeof parsed.searchesUsed === 'number' && Number.isFinite(parsed.searchesUsed) && parsed.searchesUsed >= 0
        ? Math.floor(parsed.searchesUsed)
        : 0;
    const todayKey = getLocalDateKey(now);
    const quotaDate =
      typeof parsed.quotaDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.quotaDate)
        ? parsed.quotaDate
        : todayKey;

    const loaded: SubscriptionState = {
      searchesUsed,
      quotaDate,
      isPro: Boolean(parsed.isPro),
      proActivatedAt: typeof parsed.proActivatedAt === 'string' ? parsed.proActivatedAt : undefined,
      paymentMethod:
        parsed.paymentMethod === 'google_pay' ||
        parsed.paymentMethod === 'card' ||
        parsed.paymentMethod === 'apple_pay'
          ? parsed.paymentMethod
          : undefined,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
    };

    return normalizeDailyQuota(loaded, now);
  } catch {
    return createInitialSubscriptionState(now);
  }
}

export function saveSubscriptionState(state: SubscriptionState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SUBSCRIPTION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted browsing contexts
  }
}
