import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRO_PRICE_ORE,
  buildGooglePayPaymentDataRequest,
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
  type RevenueTransaction,
} from './payments.ts';

test('PRO_PRICE_ORE equals 6900 öre (69 kr)', () => {
  assert.equal(PRO_PRICE_ORE, 6900);
});

test('validateGooglePaymentsProfileId and revenue calculations work accurately', () => {
  const validProfile = validateGooglePaymentsProfileId('1234-5678-9012');
  assert.equal(validProfile.valid, true);
  assert.equal(validProfile.normalized, '123456789012');
  assert.equal(maskGooglePaymentsProfileId(validProfile.normalized!), '1234-••••-9012');

  assert.equal(validateGooglePaymentsProfileId('1234').valid, false);
  assert.equal(validateGooglePaymentsProfileId('abcd-5678-9012').valid, false);

  const breakdown = calculatePayoutBreakdownOre(6900);
  assert.equal(breakdown.grossSek, 69);
  assert.equal(breakdown.feeOre, 284);
  assert.equal(breakdown.netOre, 6616);
  assert.equal(breakdown.netSek, 66.16);

  const txs: RevenueTransaction[] = [
    {
      id: 'pi_1',
      amountSek: 69,
      feeSek: 2.84,
      netSek: 66.16,
      currency: 'SEK',
      paymentMethod: 'google_pay',
      buyerLabel: 'an••••@exempel.se',
      destinationLabel: 'Google Wallet / Pay (gu••••@gmail.com)',
      mode: 'live',
      statusLabel: 'Bekräftad (Live)',
      createdAt: '2026-11-30T08:00:00.000Z',
    },
    {
      id: 'tx_prev_1',
      amountSek: 69,
      feeSek: 2.84,
      netSek: 66.16,
      currency: 'SEK',
      paymentMethod: 'google_pay',
      buyerLabel: 'te••••@exempel.se',
      destinationLabel: 'Google Wallet / Pay (gu••••@gmail.com)',
      mode: 'preview',
      statusLabel: 'Förhandsvisning (test)',
      createdAt: '2026-11-30T08:05:00.000Z',
    },
  ];
  const summary = summarizeRevenueTransactions(txs, 'Google Wallet / Pay (gu••••@gmail.com)');
  assert.equal(summary.totalGrossSek, 138);
  assert.equal(summary.totalNetSek, 132.32);
  assert.equal(summary.liveGrossSek, 69);
  assert.equal(summary.previewGrossSek, 69);
  assert.equal(summary.buyerCount, 2);
  assert.equal(summary.liveBuyerCount, 1);
});

test('validateGooglePayMerchantId validates real Google Pay Merchant IDs and rejects invalid inputs', () => {
  const validAlpha = validateGooglePayMerchantId('BCR2DN4T7K9M2P1Q');
  assert.equal(validAlpha.valid, true);
  assert.equal(validAlpha.normalized, 'BCR2DN4T7K9M2P1Q');

  const validDigits = validateGooglePayMerchantId('1234-5678-9012-3456');
  assert.equal(validDigits.valid, true);
  assert.equal(validDigits.normalized, '1234567890123456');

  assert.equal(validateGooglePayMerchantId('').valid, false);
  assert.equal(validateGooglePayMerchantId('short').valid, false);
  assert.equal(validateGooglePayMerchantId('BCR2$%^&*()1234').valid, false);

  assert.equal(maskGooglePayMerchantId('BCR2DN4T7K9M2P1Q'), 'BCR2••••2P1Q');
  assert.equal(maskEmail('gustav.ellung@gmail.com'), 'gu••••@gmail.com');
});

test('isSafeStripePublishableKey and isLikelyValidStripeSecretKey reject secret/placeholder keys', () => {
  assert.equal(isSafeStripePublishableKey('pk_test_51ABC123xyz9876543210'), true);
  assert.equal(isSafeStripePublishableKey('pk_live_51ABC123xyz9876543210'), true);
  assert.equal(isSafeStripePublishableKey('pk_test_51Pxxxxxxxxxxxxxxxxxxxxxx'), false);
  assert.equal(isSafeStripePublishableKey('sk_live_51ABC123xyz9876543210'), false);
  assert.equal(isSafeStripePublishableKey('sk_test_51ABC123xyz9876543210'), false);
  assert.equal(isSafeStripePublishableKey(''), false);

  assert.equal(isLikelyValidStripeSecretKey('sk_test_51ABC123xyz9876543210'), true);
  assert.equal(isLikelyValidStripeSecretKey('sk_test_51Pxxxxxxxxxxxxxxxxxxxxxx'), false);
  assert.equal(isLikelyValidStripeSecretKey('pk_test_51ABC123xyz9876543210'), false);
  assert.equal(isPlaceholderCredential('0000-0000-0000'), true);
});

test('buildGooglePayPaymentDataRequest constructs SEK 69.00 Google Pay v2 payload', () => {
  const req = buildGooglePayPaymentDataRequest({
    merchantId: 'BCR2DN4T7K9M2P1Q',
    merchantName: 'PicFinder Pro',
    stripePublishableKey: 'pk_test_51ABC123xyz9876543210',
  });

  assert.equal(req.apiVersion, 2);
  assert.equal(req.merchantInfo.merchantId, 'BCR2DN4T7K9M2P1Q');
  assert.equal(req.merchantInfo.merchantName, 'PicFinder Pro');
  assert.equal(req.transactionInfo.currencyCode, 'SEK');
  assert.equal(req.transactionInfo.countryCode, 'SE');
  assert.equal(req.transactionInfo.totalPrice, '69.00');
  assert.equal(req.allowedPaymentMethods[0].tokenizationSpecification.parameters.gateway, 'stripe');
  assert.equal(
    req.allowedPaymentMethods[0].tokenizationSpecification.parameters['stripe:publishableKey'],
    'pk_test_51ABC123xyz9876543210'
  );
});

test('validateSwedishIban validates real Swedish IBAN checksums and rejects invalid ones', () => {
  const valid = validateSwedishIban('SE45 5000 0000 0583 9825 7466');
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized, 'SE4550000000058398257466');

  const badCheck = validateSwedishIban('SE46 5000 0000 0583 9825 7466');
  assert.equal(badCheck.valid, false);

  assert.equal(validateSwedishIban('NO9386011117947').valid, false);
  assert.equal(validateSwedishIban('SE45123').valid, false);
});

test('validateClearingAndAccount accepts Swedish clearing + account formats and masks safely', () => {
  const res = validateClearingAndAccount('8327-9', '924 123 456-7');
  assert.equal(res.valid, true);
  assert.equal(res.clearing, '83279');
  assert.equal(res.account, '9241234567');

  assert.equal(maskClearingAccount(res.clearing!, res.account!), '83279 ••••4567');
  assert.equal(maskIban('SE45 5000 0000 0583 9825 7466'), 'SE45 •••• •••• •••• •••• 7466');

  assert.equal(validateClearingAndAccount('12', '123456').valid, false);
  assert.equal(validateClearingAndAccount('5000', '12').valid, false);
});

test('isValidEmail and resolveSafeReturnBaseUrl reject unsafe inputs', () => {
  assert.equal(isValidEmail('gustav@example.se'), true);
  assert.equal(isValidEmail('invalid-email'), false);

  assert.equal(
    resolveSafeReturnBaseUrl('https://my-app.run.app/some/path', 'evil.com', 'http'),
    'https://my-app.run.app'
  );
  assert.equal(
    resolveSafeReturnBaseUrl('MY_APP_URL', 'localhost:3000', 'http'),
    'http://localhost:3000'
  );
  assert.equal(
    resolveSafeReturnBaseUrl('javascript:alert(1)', 'localhost:3000', 'https'),
    'https://localhost:3000'
  );
});

test('validateStripePaymentLink accepts official Stripe links and rejects unsafe URLs', () => {
  const valid = validateStripePaymentLink('https://buy.stripe.com/test_a1b2c3d4e5');
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized, 'https://buy.stripe.com/test_a1b2c3d4e5');

  assert.equal(validateStripePaymentLink('https://checkout.stripe.com/c/pay/cs_test_123').valid, true);
  assert.equal(validateStripePaymentLink('http://buy.stripe.com/abc').valid, false);
  assert.equal(validateStripePaymentLink('https://evil.com/pay').valid, false);
  assert.equal(validateStripePaymentLink('javascript:alert(1)').valid, false);
  assert.equal(validateStripePaymentLink('https://buy.stripe.com/').valid, false);
});

test('computePaymentReadiness accurately reflects live Stripe, Payment Link, and preview states', () => {
  const stripeReady = computePaymentReadiness({
    stripeConfigured: true,
    recipientConfigured: true,
  });
  assert.equal(stripeReady.canReceiveRealMoney, true);
  assert.equal(stripeReady.readinessMode, 'stripe_api');

  const linkReady = computePaymentReadiness({
    stripeConfigured: false,
    paymentLinkUrl: 'https://buy.stripe.com/9AQa123456',
    recipientConfigured: true,
  });
  assert.equal(linkReady.canReceiveRealMoney, true);
  assert.equal(linkReady.readinessMode, 'payment_link');

  const previewOnly = computePaymentReadiness({
    stripeConfigured: false,
    recipientConfigured: true,
  });
  assert.equal(previewOnly.canReceiveRealMoney, false);
  assert.equal(previewOnly.readinessMode, 'preview');
});

test('mergeRevenueTransactions deduplicates by ID and sorts newest first', () => {
  const tx1: RevenueTransaction = {
    id: 'cs_1',
    amountSek: 69,
    feeSek: 2.84,
    netSek: 66.16,
    currency: 'SEK',
    paymentMethod: 'card',
    buyerLabel: 'an••••@exempel.se',
    destinationLabel: 'Google Wallet / Pay',
    mode: 'live',
    statusLabel: 'Bekräftad (Live)',
    createdAt: '2026-12-01T10:00:00.000Z',
  };
  const tx2: RevenueTransaction = {
    ...tx1,
    id: 'cs_2',
    createdAt: '2026-12-01T11:00:00.000Z',
  };
  const merged = mergeRevenueTransactions([tx1], [tx1, tx2]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'cs_2');
  assert.equal(merged[1].id, 'cs_1');
});

