import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_SEARCH_LIMIT,
  PRO_PLAN_PRICE_SEK,
  activateProPlan,
  canPerformSearch,
  consumeSearchQuota,
  createInitialSubscriptionState,
  getLocalDateKey,
  getRemainingFreeSearches,
  normalizeDailyQuota,
  resetSubscriptionState,
  simulateDailyRollover,
} from './subscription.ts';

test('defaults to 2 free searches per day and 69 kr/mån Pro price', () => {
  assert.equal(FREE_SEARCH_LIMIT, 2);
  assert.equal(PRO_PLAN_PRICE_SEK, 69);

  const day1 = new Date(2026, 11, 3, 10, 0, 0);
  const initial = createInitialSubscriptionState(day1);
  assert.equal(initial.isPro, false);
  assert.equal(initial.searchesUsed, 0);
  assert.equal(initial.quotaDate, getLocalDateKey(day1));
  assert.equal(getRemainingFreeSearches(initial, day1), 2);
  assert.equal(canPerformSearch(initial, 'hund', day1), true);
});

test('allows 2 searches per day, blocks the 3rd, and resets cleanly the next day', () => {
  const day1 = new Date(2026, 11, 3, 14, 0, 0);
  const day2 = new Date(2026, 11, 4, 8, 30, 0);
  let state = createInitialSubscriptionState(day1);

  const first = consumeSearchQuota(state, 'golden retriever', day1);
  assert.equal(first.allowed, true);
  state = first.nextState;
  assert.equal(state.searchesUsed, 1);
  assert.equal(getRemainingFreeSearches(state, day1), 1);
  assert.equal(canPerformSearch(state, 'katt', day1), true);

  const second = consumeSearchQuota(state, 'svart porsche', day1);
  assert.equal(second.allowed, true);
  state = second.nextState;
  assert.equal(state.searchesUsed, 2);
  assert.equal(getRemainingFreeSearches(state, day1), 0);
  assert.equal(canPerformSearch(state, 'berg', day1), false);

  const third = consumeSearchQuota(state, 'berg', day1);
  assert.equal(third.allowed, false);
  assert.equal(third.nextState.searchesUsed, 2);

  // Next calendar day automatically resets to 2 remaining searches
  assert.equal(getRemainingFreeSearches(state, day2), 2);
  assert.equal(canPerformSearch(state, 'berg', day2), true);
  const nextDaySearch = consumeSearchQuota(state, 'berg', day2);
  assert.equal(nextDaySearch.allowed, true);
  assert.equal(nextDaySearch.nextState.searchesUsed, 1);
  assert.equal(nextDaySearch.nextState.quotaDate, getLocalDateKey(day2));
});

test('blank or whitespace queries never consume daily free search quota', () => {
  const day1 = new Date(2026, 11, 3, 12, 0, 0);
  const initial = createInitialSubscriptionState(day1);
  const emptyResult = consumeSearchQuota(initial, '   ', day1);
  assert.equal(emptyResult.allowed, true);
  assert.equal(emptyResult.nextState.searchesUsed, 0);

  // Even when today's quota is exhausted, clearing search remains allowed
  const exhausted = { ...initial, searchesUsed: 2 };
  assert.equal(canPerformSearch(exhausted, '', day1), true);
  const clearResult = consumeSearchQuota(exhausted, '', day1);
  assert.equal(clearResult.allowed, true);
  assert.equal(clearResult.nextState.searchesUsed, 2);
});

test('activating PicFinder Pro unlocks unlimited searches and resets cleanly', () => {
  const day1 = new Date(2026, 11, 3, 12, 0, 0);
  const exhausted = {
    searchesUsed: 2,
    quotaDate: getLocalDateKey(day1),
    isPro: false,
  };
  assert.equal(canPerformSearch(exhausted, 'kaffe', day1), false);

  const pro = activateProPlan(exhausted, {
    email: 'anvandare@example.se',
    paymentMethod: 'google_pay',
    nowIso: '2026-11-27T10:00:00.000Z',
  });

  assert.equal(pro.isPro, true);
  assert.equal(pro.paymentMethod, 'google_pay');
  assert.equal(pro.email, 'anvandare@example.se');
  assert.equal(getRemainingFreeSearches(pro, day1), Infinity);
  assert.equal(canPerformSearch(pro, 'vad som helst', day1), true);

  const defaultMethodPro = activateProPlan(exhausted, { email: 'default@example.se' });
  assert.equal(defaultMethodPro.paymentMethod, 'google_pay');

  // Multiple consecutive searches succeed without incrementing block
  for (let i = 0; i < 10; i++) {
    const res = consumeSearchQuota(pro, `sökning ${i}`, day1);
    assert.equal(res.allowed, true);
  }

  const reset = resetSubscriptionState(day1);
  assert.equal(reset.isPro, false);
  assert.equal(reset.searchesUsed, 0);
  assert.equal(getRemainingFreeSearches(reset, day1), 2);
});

test('normalizeDailyQuota preserves Pro across day boundaries and simulateDailyRollover resets free quota', () => {
  const day1 = new Date(2026, 11, 3, 23, 55, 0);
  const day2 = new Date(2026, 11, 4, 0, 5, 0);
  const pro = activateProPlan(createInitialSubscriptionState(day1));
  const rolledPro = normalizeDailyQuota(pro, day2);
  assert.equal(rolledPro.isPro, true);
  assert.equal(rolledPro.quotaDate, getLocalDateKey(day2));

  const simulated = simulateDailyRollover({ ...pro, searchesUsed: 2 }, day2);
  assert.equal(simulated.isPro, false);
  assert.equal(simulated.searchesUsed, 0);
  assert.equal(simulated.quotaDate, getLocalDateKey(day2));
  assert.equal(getRemainingFreeSearches(simulated, day2), 2);
});
