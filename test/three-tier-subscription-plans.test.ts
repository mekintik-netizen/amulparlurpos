/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Tests for the 3-Tier Coexisting Subscription & Plan Management System:
 * - trial (₹0, 30 days)
 * - monthly (₹2,500 setup + ₹500 first month = ₹3,000; renewal ₹500/month, +30 Days Top-Up)
 * - lifetime (₹10,000 base, optional ₹2,000 special discount -> ₹8,000 net, never expires)
 */

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  PLAN_PRICING,
  SUBSCRIPTION_PLANS,
  DEFAULT_SUBSCRIPTION_SETTINGS_CONFIG,
  Shop
} from '../src/types/index.ts';
import {
  applyShopPlanTopUp,
  computePlanPricing,
  getShopPlanTier,
  isLifetimePlan,
  isNewShop,
  isShopSubscriptionActive
} from '../src/storage/subscription.ts';
import {
  getUpiQrCodeUrl,
  getWhatsAppPaymentLink
} from '../src/storage/subscriptionSettings.ts';

function makeBaseShop(overrides: Partial<Shop> = {}): Shop {
  const start = '2026-10-01T00:00:00.000Z';
  const expiry = '2026-10-31T00:00:00.000Z';
  return {
    id: 'shop-tier-01',
    shopCode: 'AP-2026-1101',
    name: 'Shreenathji Parlour',
    ownerName: 'Mahesh Patel',
    phone: '9876543210',
    email: 'mahesh@example.com',
    address: 'Station Road',
    city: 'Anand',
    state: 'Gujarat',
    pincode: '388001',
    approvalStatus: 'APPROVED',
    subscriptionPlanId: 'TRIAL',
    subscriptionStatus: 'ACTIVE',
    planType: 'trial',
    planStartDate: start,
    subscriptionStartDate: start,
    planEndDate: expiry,
    subscriptionExpiryDate: expiry,
    isFirstMonth: true,
    createdAt: start,
    updatedAt: start,
    ...overrides
  };
}

describe('Three-Tier Subscription & Plan Management', () => {
  it('defines accurate base pricing constants for trial, monthly, and lifetime plans', () => {
    expect(PLAN_PRICING.TRIAL_PRICE).toBe(0);
    expect(PLAN_PRICING.TRIAL_DAYS).toBe(30);
    expect(PLAN_PRICING.MONTHLY_SETUP_FEE).toBe(2500);
    expect(PLAN_PRICING.MONTHLY_FEE).toBe(500);
    expect(PLAN_PRICING.MONTHLY_FIRST_MONTH_TOTAL).toBe(3000);
    expect(PLAN_PRICING.LIFETIME_BASE_PRICE).toBe(10000);
    expect(PLAN_PRICING.LIFETIME_DEFAULT_SPECIAL_DISCOUNT).toBe(2000);
    expect(PLAN_PRICING.LIFETIME_DISCOUNTED_PRICE).toBe(8000);

    expect(SUBSCRIPTION_PLANS.TRIAL.price).toBe(0);
    expect(SUBSCRIPTION_PLANS.BASIC.price).toBe(500);
    expect(SUBSCRIPTION_PLANS.LIFETIME.price).toBe(10000);
    expect(SUBSCRIPTION_PLANS.LIFETIME.durationDays).toBe(0);
  });

  it('computes basePrice, clamped discountAmount, and finalAmount accurately', () => {
    expect(computePlanPricing({ planType: 'trial' })).toEqual({
      basePrice: 0,
      discountAmount: 0,
      finalAmount: 0
    });
    expect(computePlanPricing({ planType: 'monthly', isFirstMonthMonthly: true })).toEqual({
      basePrice: 3000,
      discountAmount: 0,
      finalAmount: 3000
    });
    expect(computePlanPricing({ planType: 'monthly', isFirstMonthMonthly: false, discountAmount: 100 })).toEqual({
      basePrice: 500,
      discountAmount: 100,
      finalAmount: 400
    });
    expect(computePlanPricing({ planType: 'lifetime', discountAmount: 2000 })).toEqual({
      basePrice: 10000,
      discountAmount: 2000,
      finalAmount: 8000
    });
    // Discount cannot exceed base price
    expect(computePlanPricing({ planType: 'lifetime', discountAmount: 15000 })).toEqual({
      basePrice: 10000,
      discountAmount: 10000,
      finalAmount: 0
    });
  });

  it('activates Lifetime plan with ₹2,000 special discount (₹8,000 net), appends topUpHistory, and disables expiry lock', () => {
    const shop = makeBaseShop();
    const upgraded = applyShopPlanTopUp(shop, {
      planType: 'lifetime',
      discountAmount: 2000,
      discountNote: 'Special Offer',
      adminUsername: 'master_admin',
      nowIso: '2026-10-15T10:00:00.000Z'
    });

    expect(upgraded.planType).toBe('lifetime');
    expect(upgraded.subscriptionPlanId).toBe('LIFETIME');
    expect(upgraded.isLifetime).toBe(true);
    expect(upgraded.basePrice).toBe(10000);
    expect(upgraded.discountAmount).toBe(2000);
    expect(upgraded.finalAmount).toBe(8000);
    expect(upgraded.discountNote).toBe('Special Offer');
    expect(upgraded.planEndDate).toBeUndefined();
    expect(upgraded.subscriptionExpiryDate).toBeUndefined();
    expect(upgraded.topUpHistory).toHaveLength(1);
    expect(upgraded.topUpHistory?.[0]).toMatchObject({
      planType: 'lifetime',
      amount: 8000,
      discount: 2000,
      basePrice: 10000,
      note: 'Lifetime Upgrade — Special Offer'
    });

    expect(isLifetimePlan(upgraded)).toBe(true);
    expect(getShopPlanTier(upgraded)).toBe('lifetime');
    expect(isNewShop(upgraded)).toBe(false);

    const status = isShopSubscriptionActive(upgraded);
    expect(status.isActive).toBe(true);
    expect(status.isExpired).toBe(false);
    expect(status.isLifetime).toBe(true);
    expect(status.formattedExpiryDate).toBe('Lifetime (Never Expires)');
  });

  it('applies +30 Days Monthly Top-Up for both first month (₹3,000) and renewal (₹500)', () => {
    const trialShop = makeBaseShop({
      planStartDate: '2026-10-01T00:00:00.000Z',
      planEndDate: '2026-10-31T00:00:00.000Z',
      subscriptionExpiryDate: '2026-10-31T00:00:00.000Z'
    });

    const firstMonth = applyShopPlanTopUp(trialShop, {
      planType: 'monthly',
      isFirstMonthMonthly: true,
      extendMonthlyByDays: 30,
      nowIso: '2026-10-20T00:00:00.000Z'
    });

    expect(firstMonth.planType).toBe('monthly');
    expect(firstMonth.basePrice).toBe(3000);
    expect(firstMonth.finalAmount).toBe(3000);
    expect(firstMonth.planEndDate).toBe('2026-11-30T00:00:00.000Z');
    expect(firstMonth.topUpHistory).toHaveLength(1);
    expect(firstMonth.topUpHistory?.[0].amount).toBe(3000);

    const renewed = applyShopPlanTopUp(firstMonth, {
      planType: 'monthly',
      isFirstMonthMonthly: false,
      extendMonthlyByDays: 30,
      discountNote: 'Regular Monthly Renewal',
      nowIso: '2026-11-25T00:00:00.000Z'
    });

    expect(renewed.basePrice).toBe(500);
    expect(renewed.finalAmount).toBe(500);
    expect(renewed.planEndDate).toBe('2026-12-30T00:00:00.000Z');
    expect(renewed.topUpHistory).toHaveLength(2);
    expect(renewed.topUpHistory?.[1].amount).toBe(500);
  });

  it('strictly preserves start date and expiry date when switching between trial and monthly without topping up', () => {
    const start = '2026-10-01T00:00:00.000Z';
    const expiry = '2026-10-31T00:00:00.000Z';
    const trialShop = makeBaseShop({
      planStartDate: start,
      subscriptionStartDate: start,
      planEndDate: expiry,
      subscriptionExpiryDate: expiry
    });

    const switchedToMonthly = applyShopPlanTopUp(trialShop, {
      planType: 'monthly',
      recordTopUp: false,
      nowIso: '2026-10-12T00:00:00.000Z'
    });

    expect(switchedToMonthly.planType).toBe('monthly');
    expect(switchedToMonthly.planStartDate).toBe(start);
    expect(switchedToMonthly.planEndDate).toBe(expiry);
    expect(switchedToMonthly.subscriptionExpiryDate).toBe(expiry);
    expect(switchedToMonthly.topUpHistory || []).toHaveLength(0);

    const switchedBackToTrial = applyShopPlanTopUp(switchedToMonthly, {
      planType: 'trial',
      recordTopUp: false,
      nowIso: '2026-10-13T00:00:00.000Z'
    });

    expect(switchedBackToTrial.planType).toBe('trial');
    expect(switchedBackToTrial.planStartDate).toBe(start);
    expect(switchedBackToTrial.planEndDate).toBe(expiry);
  });

  it('generates Lifetime-specific UPI QR code and WhatsApp payment confirmation links', () => {
    const shop = makeBaseShop();
    const config = {
      ...DEFAULT_SUBSCRIPTION_SETTINGS_CONFIG,
      upiQrImageUrl: ''
    };

    const qrUrl = getUpiQrCodeUrl(config, 8000, shop, false, true);
    const decodedQrUrl = decodeURIComponent(decodeURIComponent(qrUrl));
    expect(decodedQrUrl).toContain('am=8000.00');
    expect(decodedQrUrl).toContain('Lifetime Plan');

    const waUrl = getWhatsAppPaymentLink(config, shop, 8000, false, true);
    expect(decodeURIComponent(waUrl)).toContain('₹8,000');
    expect(decodeURIComponent(waUrl)).toContain('Lifetime');
  });

  it('keeps .no-print on plan banners/overlays/badges and exposes all Admin & Shop UI controls', () => {
    const root = process.cwd();
    const adminSource = fs.readFileSync(
      path.join(root, 'src/components/admin/AdminPortal.tsx'),
      'utf8'
    );
    const profileSource = fs.readFileSync(
      path.join(root, 'src/components/profile/ShopProfileManagement.tsx'),
      'utf8'
    );
    const overlaySource = fs.readFileSync(
      path.join(root, 'src/components/common/SubscriptionExpiredLockOverlay.tsx'),
      'utf8'
    );
    const bannerSource = fs.readFileSync(
      path.join(root, 'src/components/common/SubscriptionRenewalReminderBanner.tsx'),
      'utf8'
    );

    expect(adminSource).toContain('Apply ₹2,000 Special Discount (Final: ₹8,000)');
    expect(adminSource).toContain('+30 Days Monthly Top-Up');
    expect(adminSource).toContain('Save / Apply Top-Up');
    expect(adminSource).toContain('Recent Top-Up History');
    expect(adminSource).toContain('Lifetime Active');

    expect(profileSource).toContain('Lifetime Plan Active');
    expect(profileSource).toContain('no-print');

    expect(overlaySource).toContain('no-print');
    expect(overlaySource).toContain('Monthly Plan');
    expect(overlaySource).toContain('Lifetime Top-Up');

    expect(bannerSource).toContain('no-print');
    expect(bannerSource).toContain('isLifetimePlan');
  });
});
