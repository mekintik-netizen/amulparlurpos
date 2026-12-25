/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Subscription Management & Expiry Enforcement Engine
 * 
 * Rules:
 * 1. 1-Month Plan duration: Exactly 30 days from activation date.
 * 2. Active Plan: Shop counter has full permissions to bill, record purchases, add expenses, and manage catalog.
 * 3. Expired Plan: Counter enters strictly READ-ONLY mode.
 *    - No new sales, purchase bills, expenses, or products can be created.
 *    - All previous shop data (historical sales, bills, customer receipts, inventory, ledger) remains 100% preserved.
 * 4. Reactivation: Admin can renew or activate the 30-day plan at any time to immediately restore entry capabilities.
 */

import {
  PreviousPlanState,
  Shop,
  ShopPlanHistoryEntry,
  ShopPlanTier,
  ShopPlanType,
  SubscriptionPlanId,
  TopUpHistoryEntry,
  PLAN_PRICING,
  SUBSCRIPTION_PLANS
} from '../types/index.ts';

export interface SubscriptionCheckResult {
  isActive: boolean;
  isExpired: boolean;
  isPendingApproval: boolean;
  isLifetime?: boolean;
  daysRemaining: number;
  formattedExpiryDate?: string;
  expiryFormatted?: string;
  expiryDateISO?: string;
  message: string;
}

export interface ShopPlanDisplayInfo {
  planId: SubscriptionPlanId;
  planType: ShopPlanType;
  tier: ShopPlanTier;
  isTrial: boolean;
  isLifetime: boolean;
  shortBadge: string;
  fullLabel: string;
  planName: string;
}

/**
 * Determines whether a shop is on the one-time Lifetime Active plan.
 */
export function isLifetimePlan(
  shop:
    | Partial<
        Pick<
          Shop,
          'planType' | 'subscriptionPlanId' | 'isLifetime' | 'isSuspended' | 'subscriptionStatus' | 'status'
        >
      >
    | null
    | undefined
): boolean {
  if (!shop) return false;
  if (shop.isSuspended === true) return false;
  if (String(shop.planType || '').toLowerCase() === 'expired') return false;
  if (String(shop.subscriptionStatus || '').toUpperCase() === 'EXPIRED') return false;
  if (String(shop.status || '').toLowerCase() === 'expired' || String(shop.status || '').toLowerCase() === 'suspended') {
    return false;
  }
  if (shop.isLifetime === true) return true;
  if (String(shop.planType || '').toLowerCase() === 'lifetime') return true;
  if (shop.subscriptionPlanId === 'LIFETIME') return true;
  return false;
}

/**
 * Captures the shop's current plan state so any accidental top-up, renewal,
 * upgrade, or stop action can be cleanly reverted without losing business data.
 */
export function capturePreviousPlanState(shop: Shop, savedAt?: string): PreviousPlanState {
  const rawType = shop.planType || (shop.subscriptionPlanId === 'LIFETIME' ? 'lifetime' : shop.subscriptionPlanId === 'TRIAL' ? 'trial' : 'monthly');
  return {
    planType: rawType,
    subscriptionPlanId: shop.subscriptionPlanId,
    subscriptionStatus: shop.subscriptionStatus,
    status: shop.status,
    planName: shop.planName,
    isTrial: shop.isTrial,
    isLifetime: shop.isLifetime,
    isFirstMonth: shop.isFirstMonth,
    isSuspended: shop.isSuspended ?? false,
    startDate: shop.planStartDate || shop.subscriptionStartDate || null,
    expiryDate: shop.planEndDate || shop.subscriptionExpiryDate || null,
    basePrice: shop.basePrice,
    discountAmount: shop.discountAmount,
    finalAmount: shop.finalAmount,
    discountNote: shop.discountNote,
    savedAt: savedAt || new Date().toISOString()
  };
}

/**
 * Normalizes any legacy or modern shop record into one of the three canonical plan tiers:
 * 'trial' | 'monthly' | 'lifetime'
 */
export function getShopPlanTier(
  shop: Partial<Pick<Shop, 'planType' | 'subscriptionPlanId' | 'isTrial' | 'isLifetime' | 'isSuspended' | 'subscriptionStatus' | 'status'>> | null | undefined
): ShopPlanTier {
  if (!shop) return 'trial';
  if (isLifetimePlan(shop)) return 'lifetime';
  const rawType = String(shop.planType || '').toLowerCase();
  if (rawType === 'monthly' || rawType === 'paid') return 'monthly';
  if (rawType === 'trial' || rawType === 'free_trial') return 'trial';
  if (shop.subscriptionPlanId === 'LIFETIME' && (shop.isSuspended || rawType === 'expired')) return 'monthly';
  if (shop.subscriptionPlanId === 'TRIAL' || shop.isTrial === true) return 'trial';
  return 'monthly';
}

/**
 * Maps a canonical ShopPlanTier to the matching SubscriptionPlanId.
 */
export function mapTierToPlanId(
  tier: ShopPlanTier,
  existingPlanId?: SubscriptionPlanId
): SubscriptionPlanId {
  if (tier === 'lifetime') return 'LIFETIME';
  if (tier === 'trial') return 'TRIAL';
  return existingPlanId === 'PRO' ? 'PRO' : 'BASIC';
}

/**
 * Computes sanitized basePrice, discountAmount, and finalAmount for any plan tier.
 */
export function computePlanPricing(params: {
  planType: ShopPlanTier;
  isFirstMonthMonthly?: boolean;
  discountAmount?: number;
  basePriceOverride?: number;
}): { basePrice: number; discountAmount: number; finalAmount: number } {
  const defaultBase =
    params.planType === 'trial'
      ? PLAN_PRICING.TRIAL_PRICE
      : params.planType === 'lifetime'
      ? PLAN_PRICING.LIFETIME_BASE_PRICE
      : params.isFirstMonthMonthly
      ? PLAN_PRICING.MONTHLY_FIRST_MONTH_TOTAL
      : PLAN_PRICING.MONTHLY_FEE;

  const basePrice = Math.max(
    0,
    Math.round(
      Number.isFinite(params.basePriceOverride)
        ? Number(params.basePriceOverride)
        : defaultBase
    )
  );
  const rawDiscount = Number.isFinite(params.discountAmount) ? Number(params.discountAmount) : 0;
  const discountAmount = Math.max(0, Math.min(basePrice, Math.round(rawDiscount)));
  const finalAmount = Math.max(0, basePrice - discountAmount);

  return { basePrice, discountAmount, finalAmount };
}

/**
 * Returns user-friendly display metadata for a shop's current subscription plan.
 */
export function getShopPlanDisplayInfo(
  shop: Pick<Shop, 'subscriptionPlanId' | 'planType' | 'planName' | 'isTrial' | 'isLifetime'>
): ShopPlanDisplayInfo {
  const tier = getShopPlanTier(shop);

  if (tier === 'lifetime') {
    return {
      planId: 'LIFETIME',
      planType: 'lifetime',
      tier: 'lifetime',
      isTrial: false,
      isLifetime: true,
      shortBadge: 'Lifetime Active',
      fullLabel: 'Lifetime Plan Active (One-Time)',
      planName: SUBSCRIPTION_PLANS.LIFETIME.name
    };
  }

  const planId: SubscriptionPlanId =
    shop.subscriptionPlanId && shop.subscriptionPlanId !== 'LIFETIME'
      ? shop.subscriptionPlanId
      : tier === 'trial'
      ? 'TRIAL'
      : 'BASIC';
  const isTrial = tier === 'trial';
  const planType: ShopPlanType = isTrial ? 'FREE_TRIAL' : 'PAID';
  const planMeta = SUBSCRIPTION_PLANS[planId] || SUBSCRIPTION_PLANS.TRIAL;

  if (isTrial) {
    return {
      planId: 'TRIAL',
      planType,
      tier: 'trial',
      isTrial: true,
      isLifetime: false,
      shortBadge: 'Free Trial',
      fullLabel: 'Free Trial (Trial Plan)',
      planName: planMeta.name
    };
  }

  return {
    planId,
    planType,
    tier: 'monthly',
    isTrial: false,
    isLifetime: false,
    shortBadge: 'Paid Plan',
    fullLabel: `Paid Plan — ${planMeta.name}`,
    planName: planMeta.name
  };
}

/**
 * Applies a plan update or top-up directly onto a Shop object with full Firestore fields:
 * `planType` ('trial' | 'monthly' | 'lifetime'), `basePrice`, `discountAmount`, `finalAmount`,
 * `discountNote`, and appended `topUpHistory`.
 *
 * When switching between `trial` and `monthly` without `extendDays`, strictly preserves
 * existing `planStartDate`, `expiryDate`, and remaining days.
 */
export function applyShopPlanTopUp(
  shop: Shop,
  params: {
    planType: ShopPlanTier;
    isFirstMonthMonthly?: boolean;
    discountAmount?: number;
    discountNote?: string;
    extendMonthlyByDays?: number;
    recordTopUp?: boolean;
    adminUsername?: string;
    nowIso?: string;
  }
): Shop {
  const now = params.nowIso || new Date().toISOString();
  const nowMs = new Date(now).getTime();
  const adminUsername = params.adminUsername || 'admin';
  const targetTier = params.planType;
  const pricing = computePlanPricing({
    planType: targetTier,
    isFirstMonthMonthly: params.isFirstMonthMonthly,
    discountAmount: params.discountAmount
  });
  const discountNote = (params.discountNote || '').trim();
  const shouldRecordTopUp = params.recordTopUp !== false;

  const prevInfo = getShopPlanDisplayInfo(shop);
  const nextPlanId = mapTierToPlanId(targetTier, shop.subscriptionPlanId);
  const nextPlanName =
    targetTier === 'lifetime'
      ? 'Lifetime Top-Up Plan'
      : targetTier === 'trial'
      ? '1 Month Free Trial'
      : 'Monthly Plan';

  let nextStartDate = shop.planStartDate || shop.subscriptionStartDate || now;
  let nextExpiryDate = shop.planEndDate || shop.subscriptionExpiryDate;
  let nextRenewalCount = shop.renewalCount || 0;
  let nextIsFirstMonth = shop.isFirstMonth;
  let nextStatus: Shop['subscriptionStatus'] = shop.subscriptionStatus || 'ACTIVE';
  let nextSimpleStatus: Shop['status'] = shop.status || 'active';

  if (targetTier === 'lifetime') {
    // Lifetime Plan: active forever, no monthly lock or expiry warning
    nextStartDate = shop.planStartDate || shop.subscriptionStartDate || now;
    nextExpiryDate = undefined;
    nextIsFirstMonth = false;
    nextStatus = 'ACTIVE';
    nextSimpleStatus = 'active';
    nextRenewalCount = nextRenewalCount + (shouldRecordTopUp ? 1 : 0);
  } else if (targetTier === 'monthly' && params.extendMonthlyByDays && params.extendMonthlyByDays > 0) {
    // Monthly +30 Days Top-Up
    const currentExpiryMs = nextExpiryDate ? new Date(nextExpiryDate).getTime() : 0;
    const baseMs = currentExpiryMs > nowMs ? currentExpiryMs : nowMs;
    nextExpiryDate = new Date(baseMs + params.extendMonthlyByDays * 24 * 60 * 60 * 1000).toISOString();
    nextStatus = 'ACTIVE';
    nextSimpleStatus = 'active';
    nextIsFirstMonth = false;
    nextRenewalCount = nextRenewalCount + 1;
  } else {
    // Switching between trial and monthly WITHOUT topping up: strictly preserve existing dates & days
    nextStartDate = shop.planStartDate || shop.subscriptionStartDate || now;
    nextExpiryDate = shop.planEndDate || shop.subscriptionExpiryDate;
    nextIsFirstMonth = targetTier === 'trial';
    if (prevInfo.isLifetime && !nextExpiryDate) {
      // Leaving lifetime without an existing expiry -> give standard 30-day window so shop isn't immediately dead
      nextExpiryDate = new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString();
    }
  }

  const defaultNote =
    targetTier === 'lifetime'
      ? discountNote
        ? `Lifetime Upgrade — ${discountNote}`
        : 'Lifetime Top-Up Activated'
      : targetTier === 'monthly'
      ? params.extendMonthlyByDays
        ? params.isFirstMonthMonthly
          ? `First Month Setup + Monthly (+${params.extendMonthlyByDays} Days)`
          : `Monthly Renewal (+${params.extendMonthlyByDays} Days)`
        : 'Plan updated to Monthly (expiry preserved)'
      : 'Plan updated to 1 Month Free Trial (expiry preserved)';

  const topUpEntry: TopUpHistoryEntry | null = shouldRecordTopUp
    ? {
        date: now,
        planType: targetTier,
        amount: pricing.finalAmount,
        discount: pricing.discountAmount,
        basePrice: pricing.basePrice,
        note: discountNote && targetTier !== 'lifetime' ? `${defaultNote} — ${discountNote}` : defaultNote,
        changedBy: adminUsername,
        status: 'active'
      }
    : null;

  const historyEntry: ShopPlanHistoryEntry = {
    previousPlanId: shop.subscriptionPlanId || 'TRIAL',
    newPlanId: nextPlanId,
    previousPlanType: prevInfo.tier,
    newPlanType: targetTier,
    previousPlanLabel: prevInfo.fullLabel,
    newPlanLabel:
      targetTier === 'lifetime'
        ? `Lifetime Plan (₹${pricing.finalAmount.toLocaleString('en-IN')})`
        : nextPlanName,
    note: topUpEntry ? topUpEntry.note : defaultNote,
    changedBy: adminUsername,
    changedAt: now,
    ...(nextStartDate ? { preservedStartDate: nextStartDate } : {}),
    ...(nextExpiryDate ? { preservedExpiryDate: nextExpiryDate } : {})
  };

  const shouldSaveSnapshot = targetTier === 'lifetime' || Boolean(params.extendMonthlyByDays) || shouldRecordTopUp;

  return {
    ...shop,
    approvalStatus: targetTier === 'lifetime' || params.extendMonthlyByDays ? 'APPROVED' : shop.approvalStatus,
    subscriptionPlanId: nextPlanId,
    subscriptionStatus: nextStatus,
    status: nextSimpleStatus,
    planType: targetTier,
    planName: nextPlanName,
    basePrice: pricing.basePrice,
    discountAmount: pricing.discountAmount,
    finalAmount: pricing.finalAmount,
    discountNote,
    isTrial: targetTier === 'trial',
    isLifetime: targetTier === 'lifetime',
    isSuspended: false,
    isFirstMonth: nextIsFirstMonth,
    renewalCount: nextRenewalCount,
    subscriptionStartDate: nextStartDate,
    planStartDate: nextStartDate,
    subscriptionExpiryDate: nextExpiryDate,
    planEndDate: nextExpiryDate,
    previousPlanState: shouldSaveSnapshot ? capturePreviousPlanState(shop, now) : shop.previousPlanState,
    topUpHistory: topUpEntry ? [...(shop.topUpHistory || []), topUpEntry] : [...(shop.topUpHistory || [])],
    planHistory: [...(shop.planHistory || []), historyEntry],
    ownerIdVerified: targetTier === 'lifetime' || params.extendMonthlyByDays ? true : shop.ownerIdVerified,
    verifiedByAdmin: targetTier === 'lifetime' || params.extendMonthlyByDays ? adminUsername : shop.verifiedByAdmin,
    updatedAt: now
  };
}

/**
 * Reverts a shop's most recent top-up / renewal / plan activation using its saved
 * `previousPlanState` snapshot. Marks the latest active entry in `topUpHistory` as
 * `reverted` without touching any shop business data (`products`, `sales`, `purchases`,
 * `khata`, or `expenses`).
 */
export function revertLastShopPlanTopUp(
  shop: Shop,
  adminUsername = 'admin',
  reason = 'Accidental activation / Admin revert',
  nowIso?: string
): Shop {
  const prev = shop.previousPlanState;
  if (!prev) {
    throw new Error('No previous plan snapshot is available to undo for this shop.');
  }

  const now = nowIso || new Date().toISOString();
  const prevTierRaw = String(prev.planType || '').toLowerCase();
  const isPrevLifetime =
    prev.isLifetime === true ||
    prevTierRaw === 'lifetime' ||
    prev.subscriptionPlanId === 'LIFETIME';
  const isPrevExpired = prevTierRaw === 'expired' || prev.isSuspended === true;

  const nextTopUpHistory = [...(shop.topUpHistory || [])];
  let revertedAny = false;
  for (let i = nextTopUpHistory.length - 1; i >= 0; i--) {
    if (nextTopUpHistory[i].status !== 'reverted') {
      nextTopUpHistory[i] = {
        ...nextTopUpHistory[i],
        status: 'reverted',
        revertedAt: now,
        revertedBy: adminUsername,
        revertReason: reason
      };
      revertedAny = true;
      break;
    }
  }

  const restoredStartDate = prev.startDate || shop.planStartDate || shop.subscriptionStartDate;
  const restoredExpiryDate = isPrevLifetime ? undefined : (prev.expiryDate || undefined);
  const restoredStatus: Shop['subscriptionStatus'] =
    prev.subscriptionStatus || (isPrevExpired ? 'EXPIRED' : 'ACTIVE');
  const restoredSimpleStatus: Shop['status'] =
    prev.status || (isPrevExpired ? 'expired' : 'active');
  const restoredPlanId: SubscriptionPlanId =
    prev.subscriptionPlanId ||
    (isPrevLifetime ? 'LIFETIME' : prevTierRaw === 'trial' || prevTierRaw === 'free_trial' ? 'TRIAL' : 'BASIC');

  const currentInfo = getShopPlanDisplayInfo(shop);
  const auditEntry: ShopPlanHistoryEntry = {
    previousPlanId: shop.subscriptionPlanId || 'TRIAL',
    newPlanId: restoredPlanId,
    previousPlanType: shop.planType || currentInfo.tier,
    newPlanType: prev.planType,
    previousPlanLabel: currentInfo.fullLabel,
    newPlanLabel: prev.planName || String(prev.planType),
    note: `Undo Last Renewal / Revert by Admin (${reason})${revertedAny ? ' — topUpHistory entry marked reverted' : ''} — all shop data intact`,
    changedBy: adminUsername,
    changedAt: now,
    ...(restoredStartDate ? { preservedStartDate: restoredStartDate } : {}),
    ...(restoredExpiryDate ? { preservedExpiryDate: restoredExpiryDate } : {})
  };

  return {
    ...shop,
    planType: prev.planType,
    subscriptionPlanId: restoredPlanId,
    subscriptionStatus: restoredStatus,
    status: restoredSimpleStatus,
    planName: prev.planName,
    isTrial: prev.isTrial ?? (prevTierRaw === 'trial' || prevTierRaw === 'free_trial'),
    isLifetime: isPrevLifetime && !isPrevExpired,
    isFirstMonth: prev.isFirstMonth,
    isSuspended: prev.isSuspended ?? false,
    subscriptionStartDate: restoredStartDate,
    planStartDate: restoredStartDate,
    subscriptionExpiryDate: restoredExpiryDate,
    planEndDate: restoredExpiryDate,
    basePrice: prev.basePrice,
    discountAmount: prev.discountAmount,
    finalAmount: prev.finalAmount,
    discountNote: prev.discountNote,
    topUpHistory: nextTopUpHistory,
    planHistory: [...(shop.planHistory || []), auditEntry],
    previousPlanState: null,
    updatedAt: now
  };
}

/**
 * Safely stops / suspends a shop's active plan (`planType: 'expired'`, `isSuspended: true`,
 * expiry set to yesterday) so the shop counter immediately moves to the payment/trial-ended screen
 * via Firestore `onSnapshot` while preserving 100% of business data.
 *
 * Also saves `previousPlanState` beforehand so Admin can undo the stop with one click.
 */
export function stopOrSuspendShopPlan(
  shop: Shop,
  adminUsername = 'admin',
  reason = 'Plan stopped / suspended by Admin',
  nowIso?: string
): Shop {
  const now = nowIso || new Date().toISOString();
  const yesterdayIso = new Date(new Date(now).getTime() - 24 * 60 * 60 * 1000).toISOString();
  const prevSnapshot = capturePreviousPlanState(shop, now);
  const currentInfo = getShopPlanDisplayInfo(shop);

  const auditEntry: ShopPlanHistoryEntry = {
    previousPlanId: shop.subscriptionPlanId || 'TRIAL',
    newPlanId: shop.subscriptionPlanId || 'TRIAL',
    previousPlanType: shop.planType || currentInfo.tier,
    newPlanType: 'expired',
    previousPlanLabel: currentInfo.fullLabel,
    newPlanLabel: 'Expired / Stopped by Admin',
    note: `Plan stopped / suspended (Expired) by Admin (${reason}) — all shop bills, stock & khata intact`,
    changedBy: adminUsername,
    changedAt: now,
    preservedExpiryDate: yesterdayIso
  };

  return {
    ...shop,
    planType: 'expired',
    subscriptionStatus: 'EXPIRED',
    status: 'expired',
    isLifetime: false,
    isTrial: false,
    isSuspended: true,
    planEndDate: yesterdayIso,
    subscriptionExpiryDate: yesterdayIso,
    previousPlanState: prevSnapshot,
    planHistory: [...(shop.planHistory || []), auditEntry],
    updatedAt: now
  };
}

/**
 * Corrects a shop's subscription plan (e.g. Free Trial <-> Paid Plan Basic / Pro)
 * WITHOUT altering, resetting, or recalculating any existing subscription start date,
 * expiry date, trial end date, or remaining days count.
 *
 * Appends an audit trail record into `planHistory` for full Admin accountability.
 */
export function correctShopPlanPreservingExpiry(
  shop: Shop,
  newPlanId: SubscriptionPlanId,
  adminUsername = 'admin',
  nowIso?: string
): Shop {
  const now = nowIso || new Date().toISOString();
  const previousPlanId: SubscriptionPlanId = shop.subscriptionPlanId || 'TRIAL';
  const prevInfo = getShopPlanDisplayInfo(shop);
  const nextInfo = getShopPlanDisplayInfo({ subscriptionPlanId: newPlanId });

  const preservedStartDate = shop.planStartDate || shop.subscriptionStartDate;
  const preservedExpiryDate = shop.planEndDate || shop.subscriptionExpiryDate;

  let auditNote: string;
  if (prevInfo.planType !== nextInfo.planType) {
    const fromText = prevInfo.isLifetime
      ? 'Lifetime'
      : prevInfo.isTrial
      ? 'Free Trial'
      : `Paid (${prevInfo.planName})`;
    const toText = nextInfo.isLifetime
      ? 'Lifetime'
      : nextInfo.isTrial
      ? 'Free Trial'
      : `Paid (${nextInfo.planName})`;
    auditNote = `Plan corrected from ${fromText} to ${toText} by Admin — expiry preserved`;
  } else if (previousPlanId !== newPlanId) {
    auditNote = `Plan tier updated from ${prevInfo.planName} to ${nextInfo.planName} by Admin — expiry preserved`;
  } else {
    auditNote = `Plan confirmed as ${nextInfo.fullLabel} by Admin — expiry preserved`;
  }

  const historyEntry: ShopPlanHistoryEntry = {
    previousPlanId,
    newPlanId,
    previousPlanType: prevInfo.planType,
    newPlanType: nextInfo.planType,
    previousPlanLabel: prevInfo.fullLabel,
    newPlanLabel: nextInfo.fullLabel,
    note: auditNote,
    changedBy: adminUsername || 'admin',
    changedAt: now,
    ...(preservedStartDate ? { preservedStartDate } : {}),
    ...(preservedExpiryDate ? { preservedExpiryDate } : {})
  };

  return {
    ...shop,
    // Update ONLY plan identification, trial flags, and audit trail:
    subscriptionPlanId: newPlanId,
    planType: nextInfo.planType,
    planName: nextInfo.planName,
    isTrial: nextInfo.isTrial,
    isLifetime: nextInfo.isLifetime,
    isFirstMonth: nextInfo.isTrial,
    planHistory: [...(shop.planHistory || []), historyEntry],
    // Strictly preserve all date / countdown fields untouched:
    subscriptionStartDate: shop.subscriptionStartDate,
    subscriptionExpiryDate: shop.subscriptionExpiryDate,
    planStartDate: shop.planStartDate,
    planEndDate: shop.planEndDate,
    trialEndDate: shop.trialEndDate,
    updatedAt: now
  };
}

/**
 * Checks whether a shop's subscription is currently active or expired.
 */
export function isShopSubscriptionActive(shop: Shop | null | undefined): SubscriptionCheckResult {
  if (!shop) {
    return {
      isActive: false,
      isExpired: false,
      isPendingApproval: false,
      daysRemaining: 0,
      message: 'No shop selected.'
    };
  }

  // Check approval status first
  if (shop.approvalStatus === 'PENDING') {
    return {
      isActive: false,
      isExpired: false,
      isPendingApproval: true,
      daysRemaining: 0,
      message: 'Shop approval is pending from ParlourPro Headquarters Admin.'
    };
  }

  if (shop.approvalStatus === 'SUSPENDED' || shop.status === 'suspended') {
    return {
      isActive: false,
      isExpired: false,
      isPendingApproval: false,
      daysRemaining: 0,
      message: 'Shop account is suspended by ParlourPro Headquarters Admin.'
    };
  }

  // Explicit Admin Stop / Expired Plan check (runs BEFORE Lifetime check so even Lifetime can be stopped safely)
  if (shop.isSuspended === true || String(shop.planType || '').toLowerCase() === 'expired') {
    const expiryDate = shop.planEndDate || shop.subscriptionExpiryDate;
    const formattedDate = expiryDate
      ? new Date(expiryDate).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        })
      : 'Stopped by Admin';
    return {
      isActive: false,
      isExpired: true,
      isPendingApproval: false,
      isLifetime: false,
      daysRemaining: 0,
      formattedExpiryDate: formattedDate,
      expiryFormatted: formattedDate,
      expiryDateISO: expiryDate,
      message: 'Plan stopped / expired. Please complete payment or contact Admin to reactivate.'
    };
  }

  // Lifetime Plan: always active with no monthly lock or expiry warning
  if (isLifetimePlan(shop)) {
    return {
      isActive: true,
      isExpired: false,
      isPendingApproval: false,
      isLifetime: true,
      daysRemaining: 99999,
      formattedExpiryDate: 'Lifetime (Never Expires)',
      expiryFormatted: 'Lifetime Active',
      message: 'Lifetime Plan Active — No monthly expiry.'
    };
  }

  const expiryDate = shop.planEndDate || shop.subscriptionExpiryDate;
  const statusUpper = (shop.status || shop.subscriptionStatus || '').toUpperCase();

  // If status is explicitly EXPIRED
  if (statusUpper === 'EXPIRED') {
    const formattedDate = expiryDate
      ? new Date(expiryDate).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        })
      : 'Previous Period';
    return {
      isActive: false,
      isExpired: true,
      isPendingApproval: false,
      daysRemaining: 0,
      formattedExpiryDate: formattedDate,
      expiryFormatted: formattedDate,
      expiryDateISO: expiryDate,
      message: `1-Month Plan expired. Counter is in Read-Only Mode. Please contact Admin to activate.`
    };
  }

  // If no expiry date exists or status is INACTIVE (brand new, unactivated)
  if (!expiryDate || statusUpper === 'INACTIVE') {
    return {
      isActive: false,
      isExpired: false,
      isPendingApproval: false,
      daysRemaining: 0,
      message: '1-Month Subscription Plan is not yet activated. Contact Admin to activate.'
    };
  }

  const now = Date.now();
  const expiryTime = new Date(expiryDate).getTime();
  const diffMs = expiryTime - now;
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));

  const formattedDate = new Date(expiryDate).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  // Expired Check
  if (diffMs <= 0) {
    return {
      isActive: false,
      isExpired: true,
      isPendingApproval: false,
      daysRemaining: 0,
      formattedExpiryDate: formattedDate,
      expiryFormatted: formattedDate,
      expiryDateISO: expiryDate,
      message: `1-Month Plan expired on ${formattedDate}. Counter is in Read-Only Mode. Please contact Admin to activate.`
    };
  }

  // Active
  return {
    isActive: true,
    isExpired: false,
    isPendingApproval: false,
    daysRemaining,
    formattedExpiryDate: formattedDate,
    expiryFormatted: formattedDate,
    expiryDateISO: expiryDate,
    message: `1-Month Plan active (${daysRemaining} day${daysRemaining === 1 ? '' : 's'} remaining until ${formattedDate}).`
  };
}

/**
 * Determines whether a shop is a New Shop (First Month / Onboarding Expiry / Free Trial)
 * or an Existing / Regular Shop (From 2nd Month Onwards).
 */
export function isNewShop(shop: Shop | null | undefined): boolean {
  if (!shop) return false;
  if (isLifetimePlan(shop)) return false;
  if (shop.isFirstMonth === true) return true;
  if (shop.isFirstMonth === false) return false;
  if ((shop.renewalCount ?? 0) > 0) return false;
  if (String(shop.planType || '').toLowerCase() === 'trial') return true;
  if (shop.subscriptionPlanId === 'TRIAL') return true;
  return false;
}

/**
 * Activates or renews a 1-Month (30-day) plan for a shop.
 * Preserves all existing shop properties while advancing the subscription window.
 */
export function activateOneMonthSubscription(shop: Shop, adminUsername = 'admin'): Shop {
  return renewShopSubscription(shop, 30, adminUsername);
}

/**
 * Renews a shop's subscription by extending access by a specified number of days (default 30).
 * If the shop currently has an active unexpired subscription, extends 30 days beyond
 * the current expiry date.
 * If expired or unactivated, activates 30 days from now.
 */
export function renewShopSubscription(shop: Shop, extensionDays = 30, adminUsername = 'admin'): Shop {
  const now = new Date();
  const nowIso = now.toISOString();
  const currentExpiry = shop.planEndDate || shop.subscriptionExpiryDate;
  const currentExpiryTime = currentExpiry ? new Date(currentExpiry).getTime() : 0;

  // If current expiry is in the future, extend from current expiry; otherwise extend from now
  const baseTime = currentExpiryTime > now.getTime() ? currentExpiryTime : now.getTime();
  const newExpiryDate = new Date(baseTime + extensionDays * 24 * 60 * 60 * 1000);
  const newExpiryDateISO = newExpiryDate.toISOString();
  const renewalAmount = isNewShop(shop)
    ? PLAN_PRICING.MONTHLY_FIRST_MONTH_TOTAL
    : PLAN_PRICING.MONTHLY_FEE;

  const topUpEntry: TopUpHistoryEntry = {
    date: nowIso,
    planType: 'monthly',
    amount: renewalAmount,
    discount: 0,
    basePrice: renewalAmount,
    note: isNewShop(shop)
      ? `First Month Setup + Monthly (+${extensionDays} Days)`
      : `Monthly Renewal (+${extensionDays} Days)`,
    changedBy: adminUsername,
    status: 'active'
  };

  return {
    ...shop,
    approvalStatus: 'APPROVED',
    subscriptionStatus: 'ACTIVE',
    status: 'active',
    subscriptionPlanId:
      shop.subscriptionPlanId === 'TRIAL' || shop.subscriptionPlanId === 'LIFETIME'
        ? 'BASIC'
        : shop.subscriptionPlanId || 'BASIC',
    planType: 'PAID',
    basePrice: renewalAmount,
    discountAmount: 0,
    finalAmount: renewalAmount,
    isTrial: false,
    isLifetime: false,
    isSuspended: false,
    subscriptionStartDate: shop.subscriptionStartDate || shop.planStartDate || nowIso,
    subscriptionExpiryDate: newExpiryDateISO,
    planStartDate: shop.planStartDate || shop.subscriptionStartDate || nowIso,
    planEndDate: newExpiryDateISO,
    isFirstMonth: false,
    renewalCount: (shop.renewalCount || 0) + 1,
    previousPlanState: capturePreviousPlanState(shop, nowIso),
    topUpHistory: [...(shop.topUpHistory || []), topUpEntry],
    ownerIdVerified: true,
    ownerVerifiedAt: shop.ownerVerifiedAt || nowIso,
    verifiedByAdmin: adminUsername,
    updatedAt: nowIso
  };
}


