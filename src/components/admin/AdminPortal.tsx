/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Admin Portal for Shop Provisioning, Approval & Subscription Management
 * Features:
 * - Direct authentication for registered Admin accounts (bypassing secondary PIN)
 * - Register new shops with auto-generated Shop IDs
 * - Subscription Plan Selection (Trial ₹0, Basic ₹300, Pro ₹500)
 * - Selecting/Confirming a plan directly verifies the Shop Owner's ID and activates the parlour
 * - Quick verification and plan upgrade modal
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Plus, 
  ShieldCheck, 
  Clock, 
  Ban, 
  CheckCircle2, 
  AlertCircle,
  Search, 
  Lock, 
  Check, 
  Store,
  Sparkles,
  BadgeCheck,
  Zap,
  ArrowRight,
  Key,
  Eye,
  EyeOff,
  CheckCircle,
  Calendar,
  RotateCcw,
  RefreshCw,
  X,
  Trash2,
  Upload,
  QrCode,
  LogOut,
  Printer,
  Download,
  Monitor,
  FlaskConical,
  Mail,
  Edit3,
  History,
  Undo2,
  PauseCircle
} from 'lucide-react';
import {
  Shop,
  ShopApprovalStatus,
  ShopPlanTier,
  SubscriptionPlanId,
  SubscriptionStatus,
  PLAN_PRICING,
  SUBSCRIPTION_PLANS
} from '../../types/index.ts';
import { AppRepository } from '../../storage/repositories.ts';
import { AuthSession, canUserCreateShops, isMasterAdminInitialized, registerShopCashierAccount, adminResetShopPassword, clearActiveSession, generateSalt, hashPasswordWithSalt } from '../../storage/auth.ts';
import {
  isShopSubscriptionActive,
  activateOneMonthSubscription,
  renewShopSubscription,
  correctShopPlanPreservingExpiry,
  capturePreviousPlanState,
  revertLastShopPlanTopUp,
  stopOrSuspendShopPlan,
  applyShopPlanTopUp,
  computePlanPricing,
  getShopPlanDisplayInfo,
  getShopPlanTier,
  isNewShop
} from '../../storage/subscription.ts';
import { getAdminAuthConfig, updateAdminAuthConfig, subscribeToAdminAuthConfig, AdminAuthConfig } from '../../storage/firebase.ts';
import { startAdminShopsRealtimeSync, syncShopToCloud } from '../../storage/firestoreSync.ts';
import {
  AiConfigSummary,
  saveAdminAiConfig,
  subscribeToAdminAiConfig
} from '../../storage/aiConfig.ts';
import { convertImageToIco, downloadIcoFile, applyDynamicFavicon } from '../../utils/icoConverter.ts';
import { AdminOneTimeSetup } from './AdminOneTimeSetup.tsx';
import { MonthlyRevenueChart } from './MonthlyRevenueChart.tsx';
import { PrintSettingsTab } from './PrintSettingsTab.tsx';
import { SubscriptionDemoTab } from './SubscriptionDemoTab.tsx';
import { AdminEmailSecurityTab } from './AdminEmailSecurityTab.tsx';
import amulLogo from '../../assets/logo.ts';

interface AdminPortalProps {
  onSelectShop: (shop: Shop) => void;
  activeShopId: string;
  currentUser?: AuthSession | null;
  onShopsUpdated?: () => void;
  onLogout?: () => void;
  onOpenTests?: () => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({ 
  onSelectShop, 
  activeShopId,
  currentUser,
  onShopsUpdated,
  onLogout,
  onOpenTests
}) => {
  const [shops, setShops] = useState<Shop[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Auto-authenticate if logged in with an ADMIN session
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return currentUser?.role === 'ADMIN';
  });
  
  const [adminPin, setAdminPin] = useState('');
  const [adminError, setAdminError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShopApprovalStatus>('ALL');
  const [adminSubTab, setAdminSubTab] = useState<'SHOPS' | 'PRINT_SETTINGS' | 'SUBSCRIPTION_DEMO' | 'REVENUE' | 'QR' | 'SECURITY'>('SHOPS');

  // Modal State for New/Edit Shop
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingShop, setEditingShop] = useState<Shop | null>(null);

  // Quick Plan & Verification Modal
  const [quickVerifyShop, setQuickVerifyShop] = useState<Shop | null>(null);
  const [selectedPlanForQuickVerify, setSelectedPlanForQuickVerify] = useState<SubscriptionPlanId>('TRIAL');

  // Edit Plan / Top-Up Modal (Trial | Monthly | Lifetime with discount & topUpHistory)
  const [editPlanShop, setEditPlanShop] = useState<Shop | null>(null);
  const [selectedCorrectedPlanId, setSelectedCorrectedPlanId] = useState<SubscriptionPlanId>('TRIAL');
  const [selectedPlanTier, setSelectedPlanTier] = useState<ShopPlanTier>('trial');
  const [isMonthlyFirstTime, setIsMonthlyFirstTime] = useState(false);
  const [planDiscountInput, setPlanDiscountInput] = useState<string>('0');
  const [planDiscountNote, setPlanDiscountNote] = useState<string>('');
  const [isSavingEditedPlan, setIsSavingEditedPlan] = useState(false);
  const [editPlanError, setEditPlanError] = useState<string | null>(null);
  const [planRecoveryConfirm, setPlanRecoveryConfirm] = useState<'UNDO' | 'STOP' | null>(null);
  const [isExecutingRecovery, setIsExecutingRecovery] = useState(false);

  // Form State
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('Gujarat');
  const [pincode, setPincode] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [ownerIdentityNumber, setOwnerIdentityNumber] = useState('');
  const [generatedShopCode, setGeneratedShopCode] = useState('');
  const [approvalStatus, setApprovalStatus] = useState<ShopApprovalStatus>('PENDING');
  const [subscriptionPlanId, setSubscriptionPlanId] = useState<SubscriptionPlanId>('TRIAL');
  const [verifyOwnerWithPlan, setVerifyOwnerWithPlan] = useState(true);
  const [shopAuthError, setShopAuthError] = useState<string | null>(null);
  const [isOneTimeSetupOpen, setIsOneTimeSetupOpen] = useState(false);

  // Cashier Account Form State for New Shop
  const [createCashierAccount, setCreateCashierAccount] = useState(true);
  const [cashierUsername, setCashierUsername] = useState('');
  const [cashierPassword, setCashierPassword] = useState('amul123');
  const [showCashierPassword, setShowCashierPassword] = useState(false);
  const [newCredentialsAlert, setNewCredentialsAlert] = useState<{
    shopCode: string;
    shopName: string;
    username: string;
    password: string;
  } | null>(null);
  const [showCredentialPassword, setShowCredentialPassword] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Shop Password Reset by Admin state
  const [resetPasswordShop, setResetPasswordShop] = useState<Shop | null>(null);
  const [newShopPassword, setNewShopPassword] = useState('');
  const [showNewShopPassword, setShowNewShopPassword] = useState(false);
  const [isResettingShopPassword, setIsResettingShopPassword] = useState(false);
  const [resetShopPasswordSuccess, setResetShopPasswordSuccess] = useState<string | null>(null);
  const [resetShopPasswordError, setResetShopPasswordError] = useState<string | null>(null);

  // Dynamic Master Admin Payment QR & Windows Desktop Icon (.ico) state
  const [adminAuthConfig, setAdminAuthConfig] = useState<AdminAuthConfig | null>(null);
  const [paymentQrUrl, setPaymentQrUrl] = useState<string>('');
  const [isSavingQr, setIsSavingQr] = useState(false);
  const [qrToast, setQrToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const brandLogoInputRef = useRef<HTMLInputElement>(null);
  const [isConvertingIco, setIsConvertingIco] = useState(false);
  const [icoToast, setIcoToast] = useState<string | null>(null);

  // Shop Deletion State & Confirmation
  const [shopToDelete, setShopToDelete] = useState<Shop | null>(null);
  const [isDeletingShop, setIsDeletingShop] = useState(false);

  // Master Admin AI Configuration (`adminSettings/aiConfig`)
  const [aiConfigSummary, setAiConfigSummary] = useState<AiConfigSummary>({
    hasApiKey: false,
    maskedKey: '',
    aiGlobalEnabled: true
  });
  const [aiApiKeyInput, setAiApiKeyInput] = useState('');
  const [showAiApiKey, setShowAiApiKey] = useState(false);
  const [isSavingAiConfig, setIsSavingAiConfig] = useState(false);
  const [aiConfigToast, setAiConfigToast] = useState<string | null>(null);

  // Keep admin session synced
  useEffect(() => {
    if (currentUser?.role === 'ADMIN') {
      setIsAdminAuthenticated(true);
    }
  }, [currentUser]);

  // Sync Master Admin Auth Config (including Payment QR) from Firestore in real-time
  useEffect(() => {
    const unsub = subscribeToAdminAuthConfig((cfg) => {
      setAdminAuthConfig(cfg);
      if (cfg?.paymentQrUrl) {
        setPaymentQrUrl(cfg.paymentQrUrl);
      }
    });
    return () => unsub();
  }, []);

  // Sync Master Admin AI Config (`adminSettings/aiConfig`) from Firestore in real-time
  useEffect(() => {
    const unsub = subscribeToAdminAiConfig((summary) => {
      setAiConfigSummary(summary);
    });
    return () => unsub();
  }, []);

  const handleSaveAiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiApiKeyInput.trim()) return;
    try {
      setIsSavingAiConfig(true);
      const updated = await saveAdminAiConfig({
        apiKey: aiApiKeyInput.trim(),
        aiGlobalEnabled: aiConfigSummary.aiGlobalEnabled,
        updatedBy: currentUser?.username || 'Master Admin'
      });
      setAiConfigSummary(updated);
      setAiApiKeyInput('');
      setAiConfigToast('Master Gemini API Key securely obfuscated and synced to Cloud Firestore (adminSettings/aiConfig)!');
      setTimeout(() => setAiConfigToast(null), 5000);
    } catch (err: unknown) {
      alert(`Failed to save AI API key: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsSavingAiConfig(false);
    }
  };

  const handleToggleGlobalAi = async () => {
    try {
      setIsSavingAiConfig(true);
      const updated = await saveAdminAiConfig({
        aiGlobalEnabled: !aiConfigSummary.aiGlobalEnabled,
        updatedBy: currentUser?.username || 'Master Admin'
      });
      setAiConfigSummary(updated);
      setAiConfigToast(
        updated.aiGlobalEnabled
          ? 'ParlourPro AI globally enabled across approved parlours.'
          : 'ParlourPro AI globally paused by Master Admin.'
      );
      setTimeout(() => setAiConfigToast(null), 4000);
    } catch (err: unknown) {
      alert(`Failed to update AI settings: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsSavingAiConfig(false);
    }
  };

  const handleToggleShopAi = async (shop: Shop) => {
    try {
      const nextEnabled = shop.aiEnabled === false;
      const updatedShop: Shop = {
        ...shop,
        aiEnabled: nextEnabled,
        updatedAt: new Date().toISOString()
      };
      await AppRepository.shops.save(updatedShop);
      await loadShops();
      if (onShopsUpdated) onShopsUpdated();
      setToastMessage(
        `${shop.name} (${shop.shopCode}) માટે ParlourPro AI ${nextEnabled ? 'ચાલુ (Active)' : 'બંધ (Suspended)'} કરવામાં આવ્યું.`
      );
      setTimeout(() => setToastMessage(null), 4000);
    } catch (err: unknown) {
      alert(`Failed to toggle shop AI status: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleQrFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid image file (PNG, JPG, WebP).');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      alert('Image size exceeds 2MB limit. Please upload a smaller QR image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = reader.result as string;
      setPaymentQrUrl(base64);
      try {
        setIsSavingQr(true);
        await updateAdminAuthConfig({ paymentQrUrl: base64 });
        setQrToast('Master Payment QR updated and synced to Cloud Firestore!');
        setTimeout(() => setQrToast(null), 4000);
      } catch (err: any) {
        alert(`Failed to save QR code to Firestore: ${err?.message || err}`);
      } finally {
        setIsSavingQr(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleBrandLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid PNG, JPG, or WebP logo image.');
      return;
    }
    try {
      setIsConvertingIco(true);
      const result = await convertImageToIco(file, [32, 64, 256]);
      const updatedAt = new Date().toISOString();
      await updateAdminAuthConfig({
        desktopIconIcoBase64: result.icoDataUrl,
        brandLogoPngBase64: result.brandLogoPngDataUrl,
        desktopIconUpdatedAt: updatedAt
      });
      applyDynamicFavicon(result.icoDataUrl, result.brandLogoPngDataUrl);
      setIcoToast('Converted PNG to multi-size Windows .ico (32×32, 64×64, 256×256) and synced to Cloud Firestore!');
      setTimeout(() => setIcoToast(null), 5000);
    } catch (err: any) {
      alert(`Failed to convert and sync logo: ${err?.message || err}`);
    } finally {
      setIsConvertingIco(false);
      e.target.value = '';
    }
  };

  const handleDownloadDesktopIco = async () => {
    try {
      await downloadIcoFile(adminAuthConfig?.desktopIconIcoBase64, 'parlourpro-pos.ico');
      setIcoToast('Downloaded parlourpro-pos.ico to your computer!');
      setTimeout(() => setIcoToast(null), 3500);
    } catch (err: any) {
      alert(`Failed to download .ico file: ${err?.message || err}`);
    }
  };

  const handleDeleteShopConfirm = async () => {
    if (!shopToDelete) return;
    try {
      setIsDeletingShop(true);
      await AppRepository.shops.delete(shopToDelete.id);
      setToastMessage(`Shop "${shopToDelete.name}" (${shopToDelete.shopCode}) deleted successfully.`);
      setTimeout(() => setToastMessage(null), 4000);
      setShopToDelete(null);
      await loadShops();
      if (onShopsUpdated) onShopsUpdated();
    } catch (err: any) {
      alert(`Failed to delete shop: ${err?.message || err}`);
    } finally {
      setIsDeletingShop(false);
    }
  };

  const handleAdminLogout = () => {
    clearActiveSession();
    setIsAdminAuthenticated(false);
    if (onLogout) {
      onLogout();
    }
  };

  const loadShops = async () => {
    try {
      setLoading(true);
      const list = await AppRepository.shops.getAll();
      setShops(list);
    } catch (err) {
      console.error('Failed to load shops:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadShops();
    const unsubShops = startAdminShopsRealtimeSync((syncedShops) => {
      setShops(syncedShops);
      setLoading(false);
    });
    return () => unsubShops();
  }, [isAdminAuthenticated]);

  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPin === 'admin123' || adminPin === '8888') {
      setIsAdminAuthenticated(true);
      setAdminError('');
    } else {
      setAdminError('Invalid Admin PIN. (In local test mode, use: 8888 or admin123)');
    }
  };

  const generateShopId = () => {
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `AP-${year}-${rand}`;
  };

  const openNewShopModal = async () => {
    const authCheck = await canUserCreateShops(currentUser);
    if (!authCheck.allowed) {
      setShopAuthError(authCheck.reason || 'Only initialized administrators can create shops.');
      return;
    }

    setShopAuthError(null);
    setEditingShop(null);
    setShopName('');
    setOwnerName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setCity('');
    setState('Gujarat');
    setPincode('');
    setGstNumber('');
    setFssaiNumber('');
    setOwnerIdentityNumber('');
    const newCode = generateShopId();
    setGeneratedShopCode(newCode);
    setApprovalStatus('APPROVED'); // Pre-set for quick streamlined setup with verification
    setSubscriptionPlanId('BASIC');
    setVerifyOwnerWithPlan(true);
    setCreateCashierAccount(true);
    setCashierUsername(newCode.toLowerCase().replace(/[^a-z0-9]/g, ''));
    setCashierPassword('amul123');
    setIsModalOpen(true);
  };

  const openEditShopModal = (shop: Shop) => {
    setEditingShop(shop);
    setShopName(shop.name);
    setOwnerName(shop.ownerName);
    setPhone(shop.phone);
    setEmail(shop.email);
    setAddress(shop.address);
    setCity(shop.city);
    setState(shop.state);
    setPincode(shop.pincode);
    setGstNumber(shop.gstNumber || '');
    setFssaiNumber(shop.fssaiNumber || '');
    setOwnerIdentityNumber(shop.ownerIdentityNumber || '');
    setGeneratedShopCode(shop.shopCode);
    setApprovalStatus(shop.approvalStatus);
    setSubscriptionPlanId(shop.subscriptionPlanId);
    setVerifyOwnerWithPlan(shop.ownerIdVerified || false);
    setIsModalOpen(true);
  };

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName || !ownerName || !phone) return;

    if (!editingShop) {
      const authCheck = await canUserCreateShops(currentUser);
      if (!authCheck.allowed) {
        alert(authCheck.reason || 'Only initialized administrators can create shops.');
        return;
      }
    }

    try {
      const now = new Date().toISOString();
      const plan = SUBSCRIPTION_PLANS[subscriptionPlanId];

      let startDate: string | undefined = editingShop?.subscriptionStartDate;
      let expiryDate: string | undefined = editingShop?.subscriptionExpiryDate;
      let isVerified = editingShop?.ownerIdVerified || false;
      let verifiedAt = editingShop?.ownerVerifiedAt;
      let verifiedBy = editingShop?.verifiedByAdmin;
      let finalApproval = approvalStatus;
      let finalSubStatus: SubscriptionStatus = editingShop?.subscriptionStatus || 'ACTIVE';

      // Guarantee 1-Month (30 Days) subscription is immediately active for newly registered shops
      if (!editingShop) {
        isVerified = true;
        verifiedAt = now;
        verifiedBy = currentUser?.username || 'admin';
        finalApproval = 'APPROVED';
        finalSubStatus = 'ACTIVE';
        startDate = now;
        expiryDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      } else if (verifyOwnerWithPlan) {
        isVerified = true;
        verifiedAt = now;
        verifiedBy = currentUser?.username || 'admin';
        finalApproval = 'APPROVED';
        finalSubStatus = 'ACTIVE';
        startDate = startDate || now;
        expiryDate = expiryDate || new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000).toISOString();
      }

      let shopSalt = editingShop?.salt;
      let shopPasswordHash = editingShop?.passwordHash;
      let shopCashierPwd = editingShop?.cashierPassword;
      let shopCashierUser = editingShop?.cashierUsername;

      if (!editingShop) {
        const cleanUser = cashierUsername.trim().toLowerCase() || (generatedShopCode || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const pwd = cashierPassword.trim() || 'amul123';
        shopSalt = generateSalt();
        shopPasswordHash = await hashPasswordWithSalt(pwd, shopSalt);
        shopCashierPwd = pwd;
        shopCashierUser = cleanUser;
      }

      const shopData: Shop = {
        id: editingShop ? editingShop.id : `shop-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        shopCode: generatedShopCode || generateShopId(),
        name: shopName.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        gstNumber: gstNumber.trim() || undefined,
        fssaiNumber: fssaiNumber.trim() || undefined,
        ownerIdentityNumber: ownerIdentityNumber.trim() || undefined,
        approvalStatus: finalApproval,
        subscriptionPlanId,
        subscriptionStatus: finalSubStatus,
        subscriptionStartDate: startDate,
        subscriptionExpiryDate: expiryDate,
        planStartDate: startDate,
        planEndDate: expiryDate,
        status: finalApproval === 'APPROVED' ? 'active' : 'suspended',
        cashierUsername: shopCashierUser,
        cashierPassword: shopCashierPwd,
        salt: shopSalt,
        passwordHash: shopPasswordHash,
        passwordUpdatedAt: editingShop?.passwordUpdatedAt || Date.now(),
        ownerIdVerified: isVerified,
        ownerVerifiedAt: verifiedAt,
        verifiedByAdmin: verifiedBy,
        createdAt: editingShop ? editingShop.createdAt : now,
        updatedAt: now
      };

      await AppRepository.shops.save(shopData);

      // Automatically prefill authentic Amul catalog (65+ items with 0 stock) & default suppliers for new shop
      if (!editingShop) {
        await AppRepository.products.prefillMasterCatalog(shopData.id, false);
      }

      // If registering a new shop and cashier account creation is enabled
      if (!editingShop && createCashierAccount && cashierUsername.trim()) {
        const cleanUser = cashierUsername.trim().toLowerCase();
        const pwd = cashierPassword.trim() || 'amul123';
        try {
          await registerShopCashierAccount({
            username: cleanUser,
            fullName: ownerName.trim() || `Cashier (${shopData.shopCode})`,
            password: pwd,
            shopId: shopData.id,
            shopCode: shopData.shopCode
          });
          setNewCredentialsAlert({
            shopCode: shopData.shopCode,
            shopName: shopData.name,
            username: cleanUser,
            password: pwd
          });
        } catch (authErr: any) {
          console.warn('Could not auto-register cashier account:', authErr);
        }
      }

      await loadShops();
      if (onShopsUpdated) onShopsUpdated();
      setIsModalOpen(false);
    } catch (err: any) {
      alert(`Failed to save shop: ${err.message}`);
    }
  };

  // Direct 1-Click 1-Month Plan Activation / Renewal Action
  const handleActivateOneMonthPlan = async (shop: Shop) => {
    try {
      const updatedShop = activateOneMonthSubscription(shop, currentUser?.username || 'admin');
      await AppRepository.shops.save(updatedShop);
      await loadShops();
      if (onShopsUpdated) onShopsUpdated();
      setToastMessage(`1-Month Plan Activated for ${shop.name} (${shop.shopCode}). Counter is now active for 30 days.`);
      setTimeout(() => setToastMessage(null), 4000);
    } catch (err: any) {
      alert(`Failed to activate 1-month plan: ${err.message}`);
    }
  };

  // Direct 30-Day Subscription Renewal Action
  const handleRenewSubscription = async (shop: Shop) => {
    try {
      const updatedShop = renewShopSubscription(shop, 30, currentUser?.username || 'admin');
      await AppRepository.shops.save(updatedShop);
      await syncShopToCloud(updatedShop);
      await loadShops();
      if (onShopsUpdated) onShopsUpdated();
      const subInfo = isShopSubscriptionActive(updatedShop);
      setToastMessage(`Renewed subscription for ${shop.name} (${shop.shopCode}) by +30 days! Expiry: ${subInfo.formattedExpiryDate || 'Active'}.`);
      setTimeout(() => setToastMessage(null), 4500);
    } catch (err: any) {
      alert(`Failed to renew subscription: ${err.message}`);
    }
  };

  // Quick Plan Verification Action
  const handleQuickVerifyAndSetPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickVerifyShop) return;

    try {
      const now = new Date().toISOString();
      const plan = SUBSCRIPTION_PLANS[selectedPlanForQuickVerify];
      const isLifetime = selectedPlanForQuickVerify === 'LIFETIME';
      const expiryDate = isLifetime
        ? undefined
        : new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000).toISOString();

      const updatedShop: Shop = isLifetime
        ? applyShopPlanTopUp(quickVerifyShop, {
            planType: 'lifetime',
            discountAmount: 0,
            discountNote: 'Lifetime Activation',
            recordTopUp: true,
            adminUsername: currentUser?.username || 'admin',
            nowIso: now
          })
        : {
            ...quickVerifyShop,
            subscriptionPlanId: selectedPlanForQuickVerify,
            planType: selectedPlanForQuickVerify === 'TRIAL' ? 'trial' : 'monthly',
            isTrial: selectedPlanForQuickVerify === 'TRIAL',
            isLifetime: false,
            isSuspended: false,
            subscriptionStatus: 'ACTIVE',
            status: 'active',
            approvalStatus: 'APPROVED',
            ownerIdVerified: true,
            ownerVerifiedAt: now,
            verifiedByAdmin: currentUser?.username || 'admin',
            subscriptionStartDate: now,
            planStartDate: now,
            subscriptionExpiryDate: expiryDate,
            planEndDate: expiryDate,
            previousPlanState: capturePreviousPlanState(quickVerifyShop, now),
            updatedAt: now
          };

      await AppRepository.shops.save(updatedShop);
      await syncShopToCloud(updatedShop);
      await loadShops();
      if (onShopsUpdated) onShopsUpdated();
      setQuickVerifyShop(null);
    } catch (err: any) {
      alert(`Verification failed: ${err.message}`);
    }
  };

  // Edit Plan / Top-Up Action
  // - Switching between Trial <-> Monthly without topping up strictly preserves existing dates & remaining days.
  // - Lifetime Top-Up applies base price ₹10,000 minus discount, removes monthly lock, and appends to topUpHistory.
  const handleSaveEditedPlan = async (e: React.FormEvent, opts?: { extendMonthly30Days?: boolean }) => {
    e.preventDefault();
    if (!editPlanShop) return;

    setEditPlanError(null);
    setIsSavingEditedPlan(true);
    try {
      const parsedDiscount = Math.max(0, Number(planDiscountInput) || 0);
      const adminUsername = currentUser?.username || 'admin';
      let updatedShop: Shop;

      if (selectedPlanTier === 'lifetime') {
        updatedShop = applyShopPlanTopUp(editPlanShop, {
          planType: 'lifetime',
          discountAmount: parsedDiscount,
          discountNote: planDiscountNote.trim() || (parsedDiscount === PLAN_PRICING.LIFETIME_DEFAULT_SPECIAL_DISCOUNT ? 'Special Offer' : ''),
          recordTopUp: true,
          adminUsername
        });
      } else if (opts?.extendMonthly30Days && selectedPlanTier === 'monthly') {
        updatedShop = applyShopPlanTopUp(editPlanShop, {
          planType: 'monthly',
          isFirstMonthMonthly: isMonthlyFirstTime,
          discountAmount: parsedDiscount,
          discountNote: planDiscountNote.trim(),
          extendMonthlyByDays: 30,
          recordTopUp: true,
          adminUsername
        });
      } else {
        // Switching between trial and monthly WITHOUT topping up: strictly preserve start/expiry/remaining days
        const targetPlanId: SubscriptionPlanId =
          selectedPlanTier === 'trial'
            ? 'TRIAL'
            : selectedCorrectedPlanId === 'PRO'
            ? 'PRO'
            : 'BASIC';
        const preserved = correctShopPlanPreservingExpiry(
          editPlanShop,
          targetPlanId,
          adminUsername
        );
        const pricing = computePlanPricing({
          planType: selectedPlanTier,
          isFirstMonthMonthly: selectedPlanTier === 'monthly' ? isMonthlyFirstTime : false,
          discountAmount: parsedDiscount
        });
        updatedShop = {
          ...preserved,
          planType: selectedPlanTier,
          isLifetime: false,
          basePrice: pricing.basePrice,
          discountAmount: pricing.discountAmount,
          finalAmount: pricing.finalAmount,
          discountNote: planDiscountNote.trim()
        };
      }

      await AppRepository.shops.save(updatedShop);
      await syncShopToCloud(updatedShop);
      await loadShops();
      if (onShopsUpdated) onShopsUpdated();

      const nextDisplay = getShopPlanDisplayInfo(updatedShop);
      const subInfo = isShopSubscriptionActive(updatedShop);
      if (selectedPlanTier === 'lifetime') {
        setToastMessage(
          `Lifetime Plan Active for ${updatedShop.name} (${updatedShop.shopCode}) — Final Payable: ₹${(updatedShop.finalAmount ?? PLAN_PRICING.LIFETIME_BASE_PRICE).toLocaleString('en-IN')}${(updatedShop.discountAmount || 0) > 0 ? ` (₹${updatedShop.discountAmount!.toLocaleString('en-IN')} off)` : ''}.`
        );
      } else if (opts?.extendMonthly30Days) {
        setToastMessage(
          `Monthly Top-Up (+30 Days) applied for ${updatedShop.name} (${updatedShop.shopCode}) — Amount: ₹${(updatedShop.finalAmount ?? 500).toLocaleString('en-IN')} · Expiry: ${subInfo.formattedExpiryDate || 'Active'}.`
        );
      } else {
        setToastMessage(
          `Plan updated to ${nextDisplay.fullLabel} for ${updatedShop.name} (${updatedShop.shopCode}) — Expiry Date (${subInfo.formattedExpiryDate || 'Preserved'}) unchanged.`
        );
      }
      setTimeout(() => setToastMessage(null), 5000);
      setPlanRecoveryConfirm(null);
      setEditPlanShop(null);
    } catch (err: any) {
      setEditPlanError(err?.message || 'Failed to save plan update.');
    } finally {
      setIsSavingEditedPlan(false);
    }
  };

  // Safe Recovery Actions: Undo Last Top-Up / Renewal OR Stop / Suspend Plan (Expired)
  // Guarantees ZERO deletion or modification of any shop subcollections (products, sales, purchases, khata, expenses).
  const handleConfirmPlanRecovery = async () => {
    if (!editPlanShop || !planRecoveryConfirm) return;
    setEditPlanError(null);
    setIsExecutingRecovery(true);
    try {
      const adminUsername = currentUser?.username || 'admin';
      const updatedShop =
        planRecoveryConfirm === 'UNDO'
          ? revertLastShopPlanTopUp(
              editPlanShop,
              adminUsername,
              'Accidental activation / Admin revert'
            )
          : stopOrSuspendShopPlan(
              editPlanShop,
              adminUsername,
              'Plan stopped / suspended by Admin'
            );

      await AppRepository.shops.save(updatedShop);
      await syncShopToCloud(updatedShop);
      await loadShops();
      if (onShopsUpdated) onShopsUpdated();

      if (planRecoveryConfirm === 'UNDO') {
        const restoredSub = isShopSubscriptionActive(updatedShop);
        setToastMessage(
          `Reverted last plan update for ${updatedShop.name} (${updatedShop.shopCode}) — restored to ${String(updatedShop.planType || 'previous').toUpperCase()} (${restoredSub.formattedExpiryDate || 'Restored'}). All shop data is 100% intact.`
        );
      } else {
        setToastMessage(
          `Plan stopped (Expired) for ${updatedShop.name} (${updatedShop.shopCode}) — counter moved to payment screen. All shop bills, stock & khata remain 100% intact.`
        );
      }
      setTimeout(() => setToastMessage(null), 6000);
      setPlanRecoveryConfirm(null);
      setEditPlanShop(null);
    } catch (err: any) {
      setEditPlanError(err?.message || 'Failed to execute plan recovery action.');
      setPlanRecoveryConfirm(null);
    } finally {
      setIsExecutingRecovery(false);
    }
  };

  const handleAdminResetShopPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordShop) return;
    setResetShopPasswordError(null);
    setResetShopPasswordSuccess(null);

    if (!newShopPassword || newShopPassword.length < 4) {
      setResetShopPasswordError('New password must be at least 4 characters.');
      return;
    }

    setIsResettingShopPassword(true);
    try {
      const res = await adminResetShopPassword({
        adminSession: currentUser || null,
        shopCode: resetPasswordShop.shopCode,
        newPassword: newShopPassword
      });

      await loadShops();
      if (onShopsUpdated) onShopsUpdated();
      setResetShopPasswordSuccess(`Password for cashier @${res.username} (${resetPasswordShop.shopCode}) was updated successfully!`);
      setTimeout(() => {
        setResetPasswordShop(null);
        setNewShopPassword('');
        setResetShopPasswordSuccess(null);
      }, 2000);
    } catch (err: any) {
      setResetShopPasswordError(err?.message || 'Failed to update shop password.');
    } finally {
      setIsResettingShopPassword(false);
    }
  };

  const filteredShops = shops.filter((s) => {
    const queryLower = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !queryLower ||
      (s.name || '').toLowerCase().includes(queryLower) ||
      (s.ownerName || '').toLowerCase().includes(queryLower) ||
      (s.shopCode || '').toLowerCase().includes(queryLower) ||
      (s.id || '').toLowerCase().includes(queryLower) ||
      (s.phone || '').toLowerCase().includes(queryLower);
    const resolvedStatus = s.approvalStatus || 'APPROVED';
    const matchesStatus = statusFilter === 'ALL' || resolvedStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {!isAdminAuthenticated ? (
        /* Admin Login Screen (For fallback pin access) */
        <div className="bg-white dark:bg-black rounded-2xl shadow-xs border border-slate-200 dark:border-neutral-800 p-8 max-w-md mx-auto text-center">
          <div className="w-12 h-12 bg-neutral-100 dark:bg-neutral-900 text-slate-800 dark:text-neutral-200 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-slate-200 dark:border-neutral-800">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">ParlourPro Admin Verification</h3>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mb-6">
            Enter Admin PIN to manage parlour franchises, approve shops, and configure subscription plans.
          </p>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <input
                type="password"
                placeholder="Enter Admin PIN"
                value={adminPin}
                onChange={(e) => setAdminPin(e.target.value)}
                className="w-full text-center tracking-widest text-lg font-mono px-4 py-3 bg-slate-50 dark:bg-neutral-950 text-slate-900 dark:text-white border border-slate-300 dark:border-neutral-800 rounded-xl focus:ring-2 focus:ring-black dark:focus:ring-white focus:outline-hidden"
              />
              {adminError && <div className="text-xs text-rose-600 dark:text-rose-400 mt-2 font-medium">{adminError}</div>}
            </div>

            <button
              type="submit"
              className="w-full bg-black hover:bg-neutral-900 active:bg-neutral-950 text-white border border-neutral-800 py-3 rounded-xl font-bold text-xs uppercase tracking-wider transition shadow-md cursor-pointer"
            >
              Access Admin Portal
            </button>

            <button
              type="button"
              onClick={() => {
                setAdminPin('8888');
                setIsAdminAuthenticated(true);
              }}
              className="w-full bg-black hover:bg-neutral-900 active:bg-neutral-950 text-neutral-300 hover:text-white py-2.5 px-3 rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center gap-2 border border-neutral-800 shadow-sm"
            >
              <span>1-Click Demo: Unlock Admin Dashboard</span>
            </button>
          </form>
        </div>
      ) : (
        /* Authenticated Admin Dashboard */
        <div className="space-y-6">
          {/* Shop Creation Authorization Error Banner */}
          {shopAuthError && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800 animate-in fade-in">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                <div>
                  <div className="font-bold">Shop Creation Restricted</div>
                  <p className="text-[11px] text-rose-700">{shopAuthError}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsOneTimeSetupOpen(true)}
                  className="bg-[#E31837] hover:bg-[#B30E26] text-white font-bold text-xs px-3 py-1.5 rounded-xl transition cursor-pointer shadow-xs"
                >
                  Run One-Time Admin Setup
                </button>
                <button
                  type="button"
                  onClick={() => setShopAuthError(null)}
                  className="text-slate-400 hover:text-slate-600 text-xs px-2 py-1 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Top Bar with Register Shop Action & Official Brand Artwork */}
          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="bg-white p-1 rounded-full border border-slate-200 shadow-2xs shrink-0 hidden sm:block">
                <img
                  src={amulLogo}
                  alt="ParlourPro POS"
                  className="h-11 w-11 rounded-full object-contain"
                  loading="eager"
                />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Store className="w-5 h-5 text-blue-600" />
                  ParlourPro POS — Shop &amp; Franchise Management
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Smart Billing &amp; Inventory · Register shops, assign plans, and verify owner credentials.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {onOpenTests && (
                <button
                  type="button"
                  onClick={onOpenTests}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                  title="Run Automated System Verification Test Suite (13 Tests)"
                >
                  <FlaskConical className="w-4 h-4" />
                  <span>Verify</span>
                </button>
              )}

              <button
                onClick={openNewShopModal}
                className="bg-[#005A9C] hover:bg-blue-800 text-white px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Register New Shop</span>
              </button>

              <button
                onClick={handleAdminLogout}
                className="bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                title="Logout Master Admin and wipe all active session tokens"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout Admin</span>
              </button>
            </div>
          </div>

          {/* Admin HQ Navigation Sub-Tabs */}
          <div className="bg-white rounded-2xl p-2 shadow-xs border border-slate-200/80 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAdminSubTab('SHOPS')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                adminSubTab === 'SHOPS'
                  ? 'bg-[#005A9C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Store className="w-4 h-4" />
              <span>Shops & Franchises (દુકાન વ્યવસ્થાપન)</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                adminSubTab === 'SHOPS' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
              }`}>
                {shops.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setAdminSubTab('PRINT_SETTINGS')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                adminSubTab === 'PRINT_SETTINGS'
                  ? 'bg-[#005A9C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Printer className="w-4 h-4" />
              <span>Print Settings (પ્રિન્ટ સેટિંગ્સ)</span>
              <span className="text-[10px] font-bold uppercase font-mono px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded">
                Live Sync
              </span>
            </button>

            <button
              type="button"
              onClick={() => setAdminSubTab('SUBSCRIPTION_DEMO')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                adminSubTab === 'SUBSCRIPTION_DEMO'
                  ? 'bg-[#005A9C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>સબ્સ્ક્રિપ્શન ડેમો & સેટિંગ્સ / Subscription Demo & Settings</span>
              <span className="text-[10px] font-bold uppercase font-mono px-1.5 py-0.5 bg-yellow-100 text-yellow-900 rounded">
                ₹500 Preview
              </span>
            </button>

            <button
              type="button"
              onClick={() => setAdminSubTab('REVENUE')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                adminSubTab === 'REVENUE'
                  ? 'bg-[#005A9C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Revenue Analytics (આવક)</span>
            </button>

            <button
              type="button"
              onClick={() => setAdminSubTab('QR')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                adminSubTab === 'QR'
                  ? 'bg-[#005A9C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>QR &amp; Desktop Icon (ક્યુઆર &amp; આઇકોન)</span>
            </button>

            <button
              type="button"
              onClick={() => setAdminSubTab('SECURITY')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                adminSubTab === 'SECURITY'
                  ? 'bg-[#E31837] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Mail className="w-4 h-4" />
              <span>Security &amp; Gmail OTP (સુરક્ષા સેટિંગ્સ)</span>
            </button>
          </div>

          {/* Security & Gmail OTP Configuration Sub-Tab */}
          {adminSubTab === 'SECURITY' && (
            <AdminEmailSecurityTab
              adminUsername={currentUser?.username || 'Master Admin'}
            />
          )}

          {/* Sub-Tab 1: Dedicated Print Settings Tab & Customizer */}
          {adminSubTab === 'PRINT_SETTINGS' && (
            <PrintSettingsTab
              currentShop={shops.find((s) => s.id === activeShopId) || shops[0]}
              adminUsername={currentUser?.username || 'Master Admin'}
            />
          )}

          {/* Sub-Tab 2: Dedicated Subscription Demo & Settings Tab */}
          {adminSubTab === 'SUBSCRIPTION_DEMO' && (
            <SubscriptionDemoTab
              shops={shops}
              adminUsername={currentUser?.username || 'Master Admin'}
            />
          )}

          {/* Sub-Tab 2: Master Admin Dynamic Payment QR & Brand Desktop Icon Manager */}
          {adminSubTab === 'QR' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#005A9C] flex items-center justify-center border border-blue-200 shrink-0">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                        <span>Admin Master Subscription UPI QR Code</span>
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200">
                          Live Cloud Sync
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Upload your UPI / GPay / PhonePe QR code. When any parlour subscription expires, this QR is dynamically shown to the counter cashier with renewal contact info (<strong className="text-slate-800">+919173598234</strong>).
                      </p>
                      {qrToast && (
                        <div className="mt-2 text-xs font-bold text-emerald-700 flex items-center gap-1.5 bg-emerald-50 p-2 rounded-lg border border-emerald-200 animate-in fade-in duration-200">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{qrToast}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {paymentQrUrl ? (
                      <div className="relative group w-16 h-16 rounded-xl border-2 border-dashed border-blue-300 p-1 bg-white overflow-hidden shadow-2xs">
                        <img 
                          src={paymentQrUrl} 
                          alt="Current Master Payment QR" 
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 flex items-center justify-center text-slate-400 bg-slate-50 text-[10px] text-center p-1">
                        No QR Set
                      </div>
                    )}

                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleQrFileUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isSavingQr}
                        className="bg-[#005A9C] hover:bg-blue-800 disabled:bg-slate-400 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isSavingQr ? 'Saving QR...' : (paymentQrUrl ? 'Change QR Image' : 'Upload QR Image')}</span>
                      </button>
                      <div className="text-[10px] text-slate-400 mt-1 font-mono text-center">PNG, JPG &lt; 2MB</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Windows Desktop Icon (.ico) & Cloud Brand Logo Card */}
              <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80">
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 rounded-xl border border-blue-200 bg-blue-50 text-[#005A9C] shadow-2xs shrink-0 flex items-center justify-center">
                      <Monitor className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 flex flex-wrap items-center gap-2">
                        <Monitor className="w-4 h-4 text-[#005A9C]" />
                        <span>Windows Desktop Icon (.ico) &amp; Chrome App Logo</span>
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-[#005A9C] px-2 py-0.5 rounded border border-blue-200">
                          32×32 • 64×64 • 256×256
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 max-w-2xl">
                        Download the multi-size Windows <code className="font-mono bg-slate-100 px-1 rounded">parlourpro-pos.ico</code> file for shopkeeper desktop shortcuts, or upload a new PNG logo to auto-convert it to <code className="font-mono bg-slate-100 px-1 rounded">.ico</code> and persist it in Cloud Firestore across all terminals.
                      </p>
                      {icoToast && (
                        <div className="mt-2 text-xs font-bold text-emerald-700 flex items-center gap-1.5 bg-emerald-50 p-2 rounded-lg border border-emerald-200">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{icoToast}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <input
                      ref={brandLogoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleBrandLogoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={handleDownloadDesktopIco}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Windows Desktop Icon (.ico)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => brandLogoInputRef.current?.click()}
                      disabled={isConvertingIco}
                      className="bg-[#005A9C] hover:bg-blue-800 disabled:bg-slate-400 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isConvertingIco ? 'Converting to .ico...' : 'Upload PNG & Auto-Convert .ico'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sub-Tab 3: Executive Revenue Analytics (Recharts 12-Month Trends) */}
          {adminSubTab === 'REVENUE' && (
            <MonthlyRevenueChart
              shops={shops}
              activeShopId={activeShopId}
            />
          )}

          {/* Sub-Tab 4: Shops & Franchises Table */}
          {adminSubTab === 'SHOPS' && (
            <>
              {/* Master Admin AI Configuration / AI સેટિંગ્સ Card */}
              <div className="bg-white rounded-2xl p-5 border border-blue-200/90 shadow-xs space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#005A9C] flex items-center justify-center border border-blue-200 shrink-0">
                      <Sparkles className="w-5 h-5 text-amber-500" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 flex flex-wrap items-center gap-2">
                        <span>AI Configuration / AI સેટિંગ્સ</span>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                            aiConfigSummary.hasApiKey
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {aiConfigSummary.hasApiKey ? `Key Active (${aiConfigSummary.maskedKey})` : 'No Cloud Key Saved'}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Save or update the Master Gemini API Key securely into Cloud Firestore (<code className="font-mono bg-slate-100 px-1 rounded">adminSettings/aiConfig</code>, obfuscated &amp; never stored in plain source files). Only logged-in shops with <strong>AI Active</strong> enabled can access ParlourPro AI.
                      </p>
                      {aiConfigToast && (
                        <div className="mt-2 text-xs font-bold text-emerald-700 flex items-center gap-1.5 bg-emerald-50 p-2 rounded-lg border border-emerald-200">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{aiConfigToast}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleToggleGlobalAi}
                      disabled={isSavingAiConfig}
                      className={`px-3 py-2 rounded-xl text-xs font-bold transition border cursor-pointer ${
                        aiConfigSummary.aiGlobalEnabled
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                          : 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                      }`}
                    >
                      {aiConfigSummary.aiGlobalEnabled ? 'Global AI: Active' : 'Global AI: Paused'}
                    </button>
                  </div>
                </div>

                <form onSubmit={handleSaveAiKey} className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Key className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type={showAiApiKey ? 'text' : 'password'}
                      value={aiApiKeyInput}
                      onChange={(e) => setAiApiKeyInput(e.target.value)}
                      placeholder={
                        aiConfigSummary.hasApiKey
                          ? `Enter new Master Gemini API Key to replace ${aiConfigSummary.maskedKey}...`
                          : 'Enter Master Gemini API Key (AIza...) to enable ParlourPro AI across shops'
                      }
                      className="w-full pl-9 pr-10 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-[#005A9C] focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAiApiKey((prev) => !prev)}
                      className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      title={showAiApiKey ? 'Hide key' : 'Show key'}
                    >
                      {showAiApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={isSavingAiConfig || !aiApiKeyInput.trim()}
                    className="bg-[#005A9C] hover:bg-blue-800 disabled:bg-slate-400 text-white px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 shadow-xs"
                  >
                    {isSavingAiConfig ? 'Saving...' : 'Save AI Key to Cloud'}
                  </button>
                </form>
              </div>

              {/* Subscription Plans Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(Object.keys(SUBSCRIPTION_PLANS) as SubscriptionPlanId[]).map((key) => {
              const plan = SUBSCRIPTION_PLANS[key];
              return (
                <div key={key} className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-extrabold text-sm text-slate-900">{plan.name}</span>
                      <span className="font-mono font-black text-[#005A9C] text-base">
                        ₹{plan.price} / {plan.durationDays}d
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mb-3">{plan.description}</p>
                    <ul className="text-[11px] text-slate-600 space-y-1.5 mb-4">
                      {plan.features.map((f, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="text-[10px] text-slate-400 border-t border-slate-100 pt-2 font-mono flex items-center justify-between">
                    <span>Capacity: {plan.maxProducts} SKUs</span>
                    <span className="text-blue-600 font-semibold">Verifies Owner ID</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Shops Table */}
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200/80 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex gap-2">
                {(['ALL', 'APPROVED', 'PENDING', 'SUSPENDED'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      statusFilter === st
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search shop name, owner, ID..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-y border-slate-200">
                  <tr>
                    <th className="py-3 px-3">Shop ID & Name</th>
                    <th className="py-3 px-2">Owner & Contact</th>
                    <th className="py-3 px-2 text-center">Owner Verification</th>
                    <th className="py-3 px-2 text-center">Plan</th>
                    <th className="py-3 px-2 text-center">AI Active</th>
                    <th className="py-3 px-3 text-center">Subscription Expiry Date</th>
                    <th className="py-3 px-3 text-right">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredShops.map((shop) => (
                    <tr key={shop.id} className="hover:bg-slate-50 transition">
                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-blue-700">{shop.shopCode || shop.id}</div>
                        <div className="font-bold text-slate-900 mt-0.5">{shop.name || 'ParlourPro Outlet'}</div>
                        <div className="text-[10px] text-slate-400">
                          {[shop.city, shop.state].filter(Boolean).join(', ') || 'Gujarat, India'}
                        </div>
                        {shop.id === activeShopId && (
                          <span className="inline-block bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded-full mt-1">
                            Current Active Counter
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-2">
                        <div className="font-semibold text-slate-800">{shop.ownerName || 'Franchisee Owner'}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{shop.phone || '—'}</div>
                        {shop.ownerIdentityNumber && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            ID: {shop.ownerIdentityNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2 text-center">
                        {shop.ownerIdVerified ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
                              <BadgeCheck className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Verified Owner</span>
                            </span>
                            {shop.verifiedByAdmin && (
                              <span className="text-[9px] text-slate-400 mt-0.5">
                                by {shop.verifiedByAdmin}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>Pending Verification</span>
                            </span>
                            <button
                              onClick={() => {
                                setQuickVerifyShop(shop);
                                setSelectedPlanForQuickVerify(shop.subscriptionPlanId || 'TRIAL');
                              }}
                              className="text-[10px] font-bold text-blue-600 hover:text-blue-800 underline cursor-pointer"
                            >
                              Verify & Set Plan
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2 text-center">
                        {(() => {
                          const planInfo = getShopPlanDisplayInfo(shop);
                          return (
                            <div className="inline-flex flex-col items-center">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  planInfo.isLifetime
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : planInfo.isTrial
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                }`}
                              >
                                {planInfo.shortBadge}
                              </span>
                              <div className="font-bold text-slate-700 text-[11px] mt-0.5">
                                {planInfo.isLifetime
                                  ? `₹${(shop.finalAmount ?? PLAN_PRICING.LIFETIME_BASE_PRICE).toLocaleString('en-IN')}`
                                  : planInfo.isTrial
                                  ? '1 Month Trial'
                                  : 'Monthly'}
                              </div>
                              {planInfo.isLifetime && (shop.discountAmount || 0) > 0 ? (
                                <div className="text-[10px] text-emerald-700 font-semibold">
                                  {shop.discountNote || `₹${shop.discountAmount!.toLocaleString('en-IN')} Off`}
                                </div>
                              ) : (
                                <div className="text-[10px] text-slate-400 capitalize">
                                  {shop.subscriptionStatus?.toLowerCase() || 'active'}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleShopAi(shop)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition border cursor-pointer ${
                            shop.aiEnabled !== false
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                              : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                          }`}
                          title="Toggle ParlourPro AI access for this shop"
                        >
                          <Sparkles
                            className={`w-3 h-3 ${
                              shop.aiEnabled !== false ? 'text-amber-500' : 'text-slate-400'
                            }`}
                          />
                          <span>{shop.aiEnabled !== false ? 'AI Active' : 'Suspended'}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {(() => {
                          const sub = isShopSubscriptionActive(shop);
                          if (sub.isLifetime) {
                            return (
                              <div className="inline-flex flex-col items-center">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-800 text-[11px] font-extrabold">
                                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                  Lifetime Active
                                </span>
                                <span className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                                  No monthly expiry
                                </span>
                              </div>
                            );
                          }
                          if (sub.isActive) {
                            return (
                              <div className="inline-flex flex-col items-center">
                                <div className="font-mono font-bold text-xs text-slate-900 flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                                  <span>{sub.formattedExpiryDate}</span>
                                </div>
                                <span className="text-[10px] text-emerald-700 font-bold mt-0.5">
                                  Active · {sub.daysRemaining}d left
                                </span>
                              </div>
                            );
                          }
                          return (
                            <div className="inline-flex flex-col items-center">
                              <div className="font-mono font-bold text-xs text-rose-700 flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-rose-500" />
                                <span>{sub.formattedExpiryDate || 'Expired'}</span>
                              </div>
                              <span className="text-[10px] text-rose-600 font-bold mt-0.5">
                                Expired (Read-Only)
                              </span>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {/* Dedicated 30-Day Renewal Button (hidden for Lifetime Active shops) */}
                          {getShopPlanTier(shop) !== 'lifetime' && (
                            <button
                              onClick={() => handleRenewSubscription(shop)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 shadow-xs"
                              title="Renew and extend subscription access by 30 days"
                            >
                              <RefreshCw className="w-3 h-3 text-emerald-100" />
                              <span>Renew (+30 Days)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const tier = getShopPlanTier(shop);
                              setEditPlanShop(shop);
                              setSelectedPlanTier(tier);
                              setSelectedCorrectedPlanId(
                                tier === 'lifetime' ? 'LIFETIME' : tier === 'trial' ? 'TRIAL' : (shop.subscriptionPlanId === 'PRO' ? 'PRO' : 'BASIC')
                              );
                              setIsMonthlyFirstTime(tier === 'monthly' && isNewShop(shop));
                              setPlanDiscountInput(String(shop.discountAmount ?? 0));
                              setPlanDiscountNote(shop.discountNote || '');
                              setEditPlanError(null);
                              setPlanRecoveryConfirm(null);
                            }}
                            className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 shadow-2xs"
                            title="Edit subscription plan, apply Lifetime Top-Up or special discount"
                          >
                            <Edit3 className="w-3 h-3 text-indigo-600" />
                            <span>Edit Plan</span>
                          </button>
                          <button
                            onClick={() => {
                              setQuickVerifyShop(shop);
                              setSelectedPlanForQuickVerify(shop.subscriptionPlanId || 'BASIC');
                            }}
                            className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1"
                            title="Assign Plan and Verify Owner"
                          >
                            <Zap className="w-3 h-3 text-amber-600" />
                            <span>Plan</span>
                          </button>
                          <button
                            onClick={() => openEditShopModal(shop)}
                            className="px-2 py-1 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => {
                              setResetPasswordShop(shop);
                              setNewShopPassword('');
                              setResetShopPasswordError(null);
                              setResetShopPasswordSuccess(null);
                            }}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 border border-slate-300 shadow-2xs"
                            title={`Reset password for ${shop.name} cashier`}
                          >
                            <Key className="w-3 h-3 text-slate-600" />
                            <span>Password</span>
                          </button>
                          <button
                            onClick={() => onSelectShop(shop)}
                            className="bg-slate-900 hover:bg-slate-800 text-white px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer"
                          >
                            Switch POS
                          </button>
                          <button
                            onClick={() => setShopToDelete(shop)}
                            className="px-2 py-1 text-rose-600 hover:text-white hover:bg-rose-600 border border-rose-200 hover:border-rose-600 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 shadow-2xs"
                            title={`Delete parlour ${shop.name} (${shop.shopCode})`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
          )}
        </div>
      )}

      {/* Quick Plan & Owner Verification Modal */}
      {quickVerifyShop && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-2.5 mb-2 text-amber-700">
              <Zap className="w-5 h-5 text-amber-600" />
              <h3 className="font-extrabold text-base text-slate-900">
                Set Plan & Verify Owner ID
              </h3>
            </div>
            
            <p className="text-xs text-slate-500 mb-4">
              Select a subscription plan for <strong className="text-slate-800">{quickVerifyShop.name}</strong> ({quickVerifyShop.shopCode}). Confirming verifies franchisee owner <strong className="text-slate-800">{quickVerifyShop.ownerName}</strong> and activates the parlour.
            </p>

            <form onSubmit={handleQuickVerifyAndSetPlan} className="space-y-3">
              <div className="space-y-2">
                {(Object.keys(SUBSCRIPTION_PLANS) as SubscriptionPlanId[]).map((planId) => {
                  const p = SUBSCRIPTION_PLANS[planId];
                  const isSelected = selectedPlanForQuickVerify === planId;
                  return (
                    <div
                      key={planId}
                      onClick={() => setSelectedPlanForQuickVerify(planId)}
                      className={`p-3 rounded-2xl border text-xs cursor-pointer transition-all ${
                        isSelected
                          ? 'border-[#005A9C] bg-blue-50/70 ring-2 ring-[#005A9C]/20 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{p.name}</span>
                        <span className="font-mono font-bold text-blue-700">₹{p.price} / 30 Days</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{p.description}</p>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-900 flex items-start gap-2">
                <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Owner Certification:</strong> Applying this plan verifies owner identity ({quickVerifyShop.ownerName}) and activates 30-day operating status.
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickVerifyShop(null)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-gradient-to-r from-[#005A9C] to-[#003870] hover:brightness-110 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  <BadgeCheck className="w-4 h-4" />
                  <span>Verify Owner & Apply Plan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Plan / Top-Up Modal — Trial, Monthly (+30 Days Top-Up), and Lifetime (₹10,000 w/ Special Discount) */}
      {editPlanShop && (() => {
        const currentPlanInfo = getShopPlanDisplayInfo(editPlanShop);
        const subStatus = isShopSubscriptionActive(editPlanShop);
        const rawStartDate = editPlanShop.planStartDate || editPlanShop.subscriptionStartDate;
        const formattedStartDate = rawStartDate
          ? new Date(rawStartDate).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric'
            })
          : 'Not set';
        const recentHistory = [...(editPlanShop.planHistory || [])].reverse().slice(0, 3);
        const recentTopUps = [...(editPlanShop.topUpHistory || [])].reverse().slice(0, 4);
        const parsedDiscount = Math.max(0, Number(planDiscountInput) || 0);
        const livePricing = computePlanPricing({
          planType: selectedPlanTier,
          isFirstMonthMonthly: selectedPlanTier === 'monthly' ? isMonthlyFirstTime : false,
          discountAmount: parsedDiscount
        });
        const isSpecial2kActive =
          selectedPlanTier === 'lifetime' &&
          livePricing.discountAmount === PLAN_PRICING.LIFETIME_DEFAULT_SPECIAL_DISCOUNT;

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full p-6 my-8 animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
                    <Edit3 className="w-4 h-4 text-indigo-700" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-slate-900">
                      Edit Plan (પ્લાન સુધારો) / Top-Up
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Manage Free Trial, Monthly (+30 Days Top-Up), or Lifetime Plan with discounts
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPlanRecoveryConfirm(null);
                    setEditPlanShop(null);
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                  aria-label="Close Edit Plan modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => handleSaveEditedPlan(e)} className="space-y-4">
                {/* Read-only Shop Identity */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Shop Name &amp; Mobile ID (Read-Only)
                    </div>
                    <div className="font-extrabold text-sm text-slate-900 mt-0.5">
                      {editPlanShop.name}
                    </div>
                    <div className="text-xs text-slate-600 font-mono mt-0.5">
                      Mobile: {editPlanShop.phone || '—'} · ID: {editPlanShop.shopCode}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Current Plan
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 mt-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                        currentPlanInfo.isLifetime
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : currentPlanInfo.isTrial
                          ? 'bg-sky-50 text-sky-800 border-sky-200'
                          : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                      }`}
                    >
                      {currentPlanInfo.fullLabel}
                    </span>
                  </div>
                </div>

                {/* Locked / Preserved Timeline Summary */}
                <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200/80 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-700" />
                      Current Subscription Timeline
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                      {subStatus.isLifetime ? 'Lifetime · Never Expires' : 'Preserved unless Topped Up'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-white/90 rounded-xl p-2.5 border border-amber-200/70">
                      <div className="text-[10px] font-semibold text-slate-500">Start Date</div>
                      <div className="text-xs font-mono font-bold text-slate-900 mt-0.5">
                        {formattedStartDate}
                      </div>
                    </div>
                    <div className="bg-white/90 rounded-xl p-2.5 border border-amber-200/70">
                      <div className="text-[10px] font-semibold text-slate-500">Expiry Date</div>
                      <div className="text-xs font-mono font-bold text-slate-900 mt-0.5">
                        {subStatus.isLifetime ? 'Never Expires' : (subStatus.formattedExpiryDate || 'Not activated')}
                      </div>
                    </div>
                    <div className="bg-white/90 rounded-xl p-2.5 border border-amber-200/70">
                      <div className="text-[10px] font-semibold text-slate-500">Remaining Days</div>
                      <div
                        className={`text-xs font-mono font-extrabold mt-0.5 ${
                          subStatus.isActive ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {subStatus.isLifetime
                          ? 'Lifetime Active'
                          : subStatus.isActive
                          ? `${subStatus.daysRemaining} Days`
                          : '0 Days (Expired)'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Plan Tier Selector (3 Coexisting Options) */}
                <div>
                  <label
                    htmlFor="admin-edit-plan-select"
                    className="block text-xs font-bold text-slate-800 mb-1.5"
                  >
                    Select Plan Tier (3 Coexisting Options)
                  </label>
                  <select
                    id="admin-edit-plan-select"
                    value={selectedPlanTier}
                    onChange={(e) => {
                      const nextTier = e.target.value as ShopPlanTier;
                      setSelectedPlanTier(nextTier);
                      if (nextTier === 'trial') {
                        setSelectedCorrectedPlanId('TRIAL');
                        setPlanDiscountInput('0');
                      } else if (nextTier === 'monthly') {
                        setSelectedCorrectedPlanId(editPlanShop.subscriptionPlanId === 'PRO' ? 'PRO' : 'BASIC');
                        setIsMonthlyFirstTime(isNewShop(editPlanShop));
                        setPlanDiscountInput('0');
                      } else {
                        setSelectedCorrectedPlanId('LIFETIME');
                        setPlanDiscountInput(
                          String(editPlanShop.basePrice === PLAN_PRICING.LIFETIME_BASE_PRICE ? (editPlanShop.discountAmount ?? 0) : 0)
                        );
                      }
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  >
                    <option value="trial">
                      1 Month Free Trial (₹0 — 30 Days)
                    </option>
                    <option value="monthly">
                      Monthly Plan (₹500/month — First month ₹3,000 with ₹2,500 setup)
                    </option>
                    <option value="lifetime">
                      Lifetime Top-Up (₹10,000 One-Time — No Monthly Expiry)
                    </option>
                  </select>
                </div>

                {/* Monthly Plan Specific Controls */}
                {selectedPlanTier === 'monthly' && (
                  <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-indigo-900">
                        Monthly Billing Mode
                      </span>
                      <div className="inline-flex rounded-xl border border-indigo-200 bg-white p-0.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setIsMonthlyFirstTime(false)}
                          className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                            !isMonthlyFirstTime ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          Renewal ₹500
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsMonthlyFirstTime(true)}
                          className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                            isMonthlyFirstTime ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          1st Month ₹3,000
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Custom Discount (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={livePricing.basePrice}
                          value={planDiscountInput}
                          onChange={(e) => setPlanDiscountInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono font-bold text-slate-900"
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Discount / Top-Up Note
                        </label>
                        <input
                          type="text"
                          value={planDiscountNote}
                          onChange={(e) => setPlanDiscountNote(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                          placeholder="e.g. Monthly Renewal"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isSavingEditedPlan}
                      onClick={(e) => handleSaveEditedPlan(e as unknown as React.FormEvent, { extendMonthly30Days: true })}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>+30 Days Monthly Top-Up (₹{livePricing.finalAmount.toLocaleString('en-IN')})</span>
                    </button>
                  </div>
                )}

                {/* Lifetime Top-Up Specific Controls */}
                {selectedPlanTier === 'lifetime' && (
                  <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        Lifetime Top-Up Special Discount
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (isSpecial2kActive) {
                            setPlanDiscountInput('0');
                            setPlanDiscountNote('');
                          } else {
                            setPlanDiscountInput(String(PLAN_PRICING.LIFETIME_DEFAULT_SPECIAL_DISCOUNT));
                            if (!planDiscountNote.trim()) {
                              setPlanDiscountNote('Special Offer');
                            }
                          }
                        }}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                          isSpecial2kActive
                            ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                            : 'bg-white text-emerald-800 border-emerald-400 hover:bg-emerald-100'
                        }`}
                      >
                        {isSpecial2kActive ? '✓ ' : ''}Apply ₹2,000 Special Discount (Final: ₹8,000)
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-emerald-900 mb-1">
                          Custom Discount Amount (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={PLAN_PRICING.LIFETIME_BASE_PRICE}
                          value={planDiscountInput}
                          onChange={(e) => setPlanDiscountInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          placeholder="e.g. 500, 1000, 2000"
                        />
                        <div className="flex items-center gap-1.5 mt-1.5">
                          {[0, 500, 1000, 2000].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setPlanDiscountInput(String(amt))}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer transition ${
                                livePricing.discountAmount === amt
                                  ? 'bg-emerald-600 text-white border-emerald-700'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                              }`}
                            >
                              {amt === 0 ? 'None' : `₹${amt}`}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-emerald-900 mb-1">
                          Discount Note (optional)
                        </label>
                        <input
                          type="text"
                          value={planDiscountNote}
                          onChange={(e) => setPlanDiscountNote(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          placeholder="e.g. Special Offer, Launch Discount"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Live Pricing Summary */}
                <div className="p-3.5 rounded-2xl bg-slate-900 text-white grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold uppercase">Base Price</div>
                    <div className="text-sm font-mono font-extrabold mt-0.5">
                      ₹{livePricing.basePrice.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold uppercase">Discount</div>
                    <div className="text-sm font-mono font-extrabold text-amber-300 mt-0.5">
                      − ₹{livePricing.discountAmount.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold uppercase">Final Payable</div>
                    <div className="text-base font-mono font-black text-emerald-400 mt-0.5">
                      ₹{livePricing.finalAmount.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                {/* Exact Gujarati Confirmation Notice Badge (for Trial/Monthly preservation) */}
                {selectedPlanTier !== 'lifetime' && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="font-semibold leading-relaxed">
                      નોંધ: આ ફેરફારથી ફક્ત પ્લાનનો પ્રકાર બદલાશે — બાકી રહેલા દિવસોની ગણતરી (Expiry Date) માં કોઈ ફેરફાર થશે નહીં.
                    </span>
                  </div>
                )}

                {editPlanError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{editPlanError}</span>
                  </div>
                )}

                {/* Top-Up History Log */}
                {recentTopUps.length > 0 && (
                  <div className="p-3 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-1.5">
                    <div className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-emerald-600" />
                      Recent Top-Up History
                    </div>
                    <div className="space-y-1.5">
                      {recentTopUps.map((entry, idx) => {
                        const isReverted = entry.status === 'reverted';
                        return (
                          <div
                            key={`${entry.date}-${idx}`}
                            className={`text-[11px] flex items-start justify-between gap-2 ${
                              isReverted ? 'text-slate-400' : 'text-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate flex items-center gap-1.5">
                                <span
                                  className={`font-bold uppercase ${
                                    isReverted ? 'text-rose-600 line-through' : 'text-emerald-800'
                                  }`}
                                >
                                  {entry.planType}
                                </span>
                                {isReverted ? (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-extrabold uppercase tracking-wide shrink-0">
                                    reverted
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-extrabold uppercase tracking-wide shrink-0">
                                    active
                                  </span>
                                )}
                                <span className="text-slate-500 truncate">· {entry.note}</span>
                              </div>
                              {isReverted && entry.revertReason && (
                                <div className="text-[10px] text-rose-600/90 mt-0.5">
                                  Reverted: {entry.revertReason}
                                </div>
                              )}
                            </div>
                            <span
                              className={`font-mono font-bold shrink-0 ${
                                isReverted ? 'text-slate-400 line-through' : 'text-slate-900'
                              }`}
                            >
                              ₹{(entry.amount || 0).toLocaleString('en-IN')}
                              {(entry.discount || 0) > 0 && (
                                <span className="text-[10px] text-emerald-700 ml-1">(-₹{entry.discount})</span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Recent Audit Trail if available */}
                {recentHistory.length > 0 && (
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-slate-500" />
                      Recent Plan Correction Audit Log
                    </div>
                    <div className="space-y-1">
                      {recentHistory.map((entry, idx) => (
                        <div key={`${entry.changedAt}-${idx}`} className="text-[11px] text-slate-600 flex flex-col">
                          <span className="font-medium text-slate-800">{entry.note}</span>
                          <span className="text-[10px] text-slate-400">
                            By {entry.changedBy} · {new Date(entry.changedAt).toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Safe Admin Recovery Controls: Undo Last Top-Up / Stop Plan */}
                <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-extrabold text-amber-900 uppercase tracking-wide flex items-center gap-1.5">
                        <Undo2 className="w-3.5 h-3.5 text-amber-700" />
                        <span>Safe Recovery Controls (Zero Data Loss)</span>
                      </div>
                      <p className="text-[11px] text-amber-800/90 mt-0.5 leading-snug">
                        Instantly fix an accidental renewal or pause access without touching any shop bills, stock, or khata records.
                      </p>
                    </div>
                  </div>

                  {editPlanShop.previousPlanState && (
                    <div className="text-[10px] text-slate-700 bg-white/80 border border-amber-200/80 rounded-xl px-2.5 py-1.5 font-mono">
                      Saved Snapshot:{' '}
                      <span className="font-bold uppercase text-slate-900">
                        {String(editPlanShop.previousPlanState.planType)}
                      </span>
                      {' · Expiry: '}
                      <span className="font-semibold">
                        {editPlanShop.previousPlanState.expiryDate
                          ? new Date(editPlanShop.previousPlanState.expiryDate).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric'
                            })
                          : 'None'}
                      </span>
                      {typeof editPlanShop.previousPlanState.finalAmount === 'number' && (
                        <> · ₹{editPlanShop.previousPlanState.finalAmount.toLocaleString('en-IN')}</>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!editPlanShop.previousPlanState || isExecutingRecovery || isSavingEditedPlan}
                      onClick={() => setPlanRecoveryConfirm('UNDO')}
                      className="w-full px-3 py-2 rounded-xl text-[11px] font-extrabold border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
                      title={
                        editPlanShop.previousPlanState
                          ? 'Restore exact previous plan snapshot & mark last top-up as reverted'
                          : 'No previous plan snapshot saved yet'
                      }
                    >
                      <Undo2 className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>Undo Last Renewal / પ્લાન રિવર્ટ કરો</span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        isExecutingRecovery ||
                        isSavingEditedPlan ||
                        (editPlanShop.isSuspended === true && String(editPlanShop.planType || '').toLowerCase() === 'expired')
                      }
                      onClick={() => setPlanRecoveryConfirm('STOP')}
                      className="w-full px-3 py-2 rounded-xl text-[11px] font-extrabold border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
                      title="Immediately pause this shop's plan and move it back to the payment screen"
                    >
                      <PauseCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span>Stop / Suspend Plan (Expired કરો)</span>
                    </button>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPlanRecoveryConfirm(null);
                      setEditPlanShop(null);
                    }}
                    className="px-4 py-2 text-slate-600 hover:text-slate-900 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingEditedPlan || isExecutingRecovery}
                    className="bg-gradient-to-r from-indigo-600 to-blue-700 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isSavingEditedPlan ? 'Saving...' : 'Save / Apply Top-Up'}
                    </span>
                  </button>
                </div>
              </form>
            </div>

            {/* Safety Confirmation Modal for Undo Last Renewal / Stop Plan */}
            {planRecoveryConfirm && (
              <div className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
                <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 animate-in fade-in duration-150">
                  <div className="flex items-start gap-3">
                    <div
                      className={`p-2.5 rounded-2xl shrink-0 ${
                        planRecoveryConfirm === 'UNDO'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {planRecoveryConfirm === 'UNDO' ? (
                        <Undo2 className="w-5 h-5" />
                      ) : (
                        <PauseCircle className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900">
                        {planRecoveryConfirm === 'UNDO'
                          ? 'Undo Last Renewal / પ્લાન રિવર્ટ કરો'
                          : 'Stop / Suspend Plan (Expired કરો)'}
                      </h4>
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                        Are you sure you want to {planRecoveryConfirm === 'UNDO' ? 'revert' : 'stop'} this plan for{' '}
                        <span className="font-extrabold text-slate-900">{editPlanShop.name}</span>? All shop bills, stock, and khata data will remain 100% intact.
                      </p>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {planRecoveryConfirm === 'UNDO'
                        ? 'Restores previousPlanState immediately and marks the accidental topUpHistory entry as reverted.'
                        : 'Moves the shop to the payment / trial-ended screen via real-time sync. Zero subcollection records are modified.'}
                    </span>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isExecutingRecovery}
                      onClick={() => setPlanRecoveryConfirm(null)}
                      className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isExecutingRecovery}
                      onClick={handleConfirmPlanRecovery}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold text-white shadow-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50 ${
                        planRecoveryConfirm === 'UNDO'
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-rose-600 hover:bg-rose-700'
                      }`}
                    >
                      {planRecoveryConfirm === 'UNDO' ? (
                        <Undo2 className="w-3.5 h-3.5" />
                      ) : (
                        <PauseCircle className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isExecutingRecovery
                          ? 'Applying...'
                          : planRecoveryConfirm === 'UNDO'
                          ? 'Confirm Revert'
                          : 'Confirm Stop Plan'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Register / Edit Shop Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full p-6 my-8 animate-in fade-in duration-200">
            <h3 className="font-extrabold text-base text-slate-900 mb-1">
              {editingShop ? `Edit Shop: ${editingShop.shopCode}` : 'Admin: Register New ParlourPro Shop'}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Enter franchisee owner details, select subscription tier, and verify owner identity.
            </p>

            <form onSubmit={handleSaveShop} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Unique Shop ID</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={generatedShopCode}
                      onChange={(e) => setGeneratedShopCode(e.target.value)}
                      required
                      className="w-full px-3 py-2 bg-slate-100 border border-slate-300 rounded-xl font-mono text-xs font-bold text-blue-700 focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setGeneratedShopCode(generateShopId())}
                      className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
                    >
                      Gen
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Shop / Outlet Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ParlourPro Main Outlet"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Franchisee Owner</label>
                  <input
                    type="text"
                    required
                    placeholder="Full name"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Phone Number</label>
                  <input
                    type="text"
                    required
                    placeholder="+91 XXXXX XXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    placeholder="shop@parlourpro.in"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Owner Identity Document / ID #</label>
                  <input
                    type="text"
                    placeholder="Aadhaar / PAN / Franchise Ref #"
                    value={ownerIdentityNumber}
                    onChange={(e) => setOwnerIdentityNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">GST / FSSAI Number (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. 24AAAAA0000A1Z5"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">State</label>
                  <input
                    type="text"
                    placeholder="State"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Pincode</label>
                  <input
                    type="text"
                    placeholder="Pincode"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Shop Counter Login Credentials Setup */}
              {!editingShop && (
                <div className="p-4 bg-slate-100 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Key className="w-4 h-4 text-slate-800 dark:text-neutral-200" />
                      <span className="font-bold text-xs text-slate-900 dark:text-white">
                        Create Shop Counter Login (Cashier ID & Password)
                      </span>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-neutral-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createCashierAccount}
                        onChange={(e) => setCreateCashierAccount(e.target.checked)}
                        className="rounded text-black focus:ring-black cursor-pointer"
                      />
                      <span className="text-[11px] font-bold text-slate-900 dark:text-white">Generate Cashier ID</span>
                    </label>
                  </div>

                  {createCashierAccount && (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-neutral-300 mb-1">
                            Cashier Username / Login ID <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-2 text-xs font-bold text-slate-400">@</span>
                            <input
                              type="text"
                              value={cashierUsername}
                              onChange={(e) => setCashierUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))}
                              placeholder="e.g. anand_pos"
                              className="w-full pl-7 pr-3 py-2 bg-white dark:bg-black text-slate-900 dark:text-white border border-slate-300 dark:border-neutral-800 rounded-xl text-xs font-mono focus:ring-2 focus:ring-black dark:focus:ring-white"
                              required={createCashierAccount}
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-neutral-300 mb-1">
                            Initial Login Password <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type={showCashierPassword ? 'text' : 'password'}
                              value={cashierPassword}
                              onChange={(e) => setCashierPassword(e.target.value)}
                              placeholder="Min 4 characters"
                              className="w-full px-3 py-2 bg-white dark:bg-black text-slate-900 dark:text-white border border-slate-300 dark:border-neutral-800 rounded-xl text-xs pr-8 focus:ring-2 focus:ring-black dark:focus:ring-white"
                              required={createCashierAccount}
                            />
                            <button
                              type="button"
                              onClick={() => setShowCashierPassword(!showCashierPassword)}
                              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:text-neutral-400 dark:hover:text-white cursor-pointer"
                            >
                              {showCashierPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <p className="text-[10px] text-slate-500 dark:text-neutral-400 leading-normal">
                        The shop operator can log in immediately using this ID and password at the Shop Counter.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Subscription Plan Selection & Owner ID Verification */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-900">
                    Select Subscription Plan for Shop
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    Verifies Owner ID
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(SUBSCRIPTION_PLANS) as SubscriptionPlanId[]).map((planKey) => {
                    const p = SUBSCRIPTION_PLANS[planKey];
                    const selected = subscriptionPlanId === planKey;
                    return (
                      <div
                        key={planKey}
                        onClick={() => {
                          setSubscriptionPlanId(planKey);
                          setVerifyOwnerWithPlan(true);
                        }}
                        className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                          selected
                            ? 'border-[#005A9C] bg-blue-50/80 ring-2 ring-[#005A9C]/20 shadow-xs'
                            : 'border-slate-200 bg-white hover:bg-slate-100'
                        }`}
                      >
                        <div className="font-bold text-xs text-slate-800">{p.name}</div>
                        <div className="font-mono font-bold text-blue-700 text-xs mt-0.5">₹{p.price}</div>
                        <div className="text-[9px] text-slate-500 mt-1">{p.maxProducts} SKUs</div>
                      </div>
                    );
                  })}
                </div>

                {/* Owner ID Verification Checkbox */}
                <div className="pt-2 border-t border-slate-200 flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    id="verifyOwnerCheck"
                    checked={verifyOwnerWithPlan}
                    onChange={(e) => setVerifyOwnerWithPlan(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <label htmlFor="verifyOwnerCheck" className="text-xs text-slate-700 cursor-pointer">
                    <span className="font-bold text-slate-900">Verify Shop Owner ID with this plan</span>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Approves the shop, records verification by Admin ({currentUser?.username || 'admin'}), and activates the 30-day subscription.
                    </p>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-black hover:bg-neutral-900 active:bg-neutral-950 text-white border border-neutral-800 px-5 py-2 rounded-xl text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingShop ? 'Save Changes' : 'Register & Verify Shop'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-Time Master Admin Setup Modal */}
      {isOneTimeSetupOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <AdminOneTimeSetup
            onSetupComplete={() => {
              setIsOneTimeSetupOpen(false);
              setShopAuthError(null);
              if (onShopsUpdated) onShopsUpdated();
            }}
            onCancel={() => setIsOneTimeSetupOpen(false)}
          />
        </div>
      )}

      {/* Newly Created Shop Credentials Alert Modal - Blacked-out styling & masked password */}
      {newCredentialsAlert && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-black text-white rounded-3xl shadow-2xl max-w-md w-full p-6 text-center space-y-4 border border-neutral-800 animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 bg-neutral-900 text-white rounded-2xl flex items-center justify-center mx-auto border border-neutral-800 shadow-inner">
              <CheckCircle className="w-8 h-8 text-white" />
            </div>

            <div>
              <h3 className="font-extrabold text-base text-white">
                New Shop & Cashier Account Created
              </h3>
              <p className="text-xs text-neutral-400 mt-1">
                Shop profile for <strong className="text-white">{newCredentialsAlert.shopName}</strong> has been registered and activated with 1-Month Plan.
              </p>
            </div>

            {/* Blacked-out Credentials Card */}
            <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 text-left font-mono text-xs space-y-2.5">
              <div className="flex justify-between items-center border-b border-neutral-850 pb-2">
                <span className="text-neutral-400 font-sans text-[11px]">Shop Code:</span>
                <span className="font-bold text-white bg-black px-2.5 py-1 rounded-lg border border-neutral-800">
                  {newCredentialsAlert.shopCode}
                </span>
              </div>
              <div className="flex justify-between items-center border-b border-neutral-850 pb-2">
                <span className="text-neutral-400 font-sans text-[11px]">Cashier ID:</span>
                <span className="font-bold text-white bg-black px-2.5 py-1 rounded-lg border border-neutral-800">
                  @{newCredentialsAlert.username}
                </span>
              </div>
              <div className="flex justify-between items-center border-b border-neutral-850 pb-2">
                <span className="text-neutral-400 font-sans text-[11px]">Initial Password:</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-white bg-black px-2.5 py-1 rounded-lg border border-neutral-800 tracking-wider">
                    {showCredentialPassword ? newCredentialsAlert.password : '••••••••'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCredentialPassword(!showCredentialPassword)}
                    className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-900 transition cursor-pointer"
                    title={showCredentialPassword ? "Mask password" : "Show password"}
                  >
                    {showCredentialPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-between items-center text-[11px] pt-0.5">
                <span className="text-neutral-400 font-sans">1-Month Plan:</span>
                <span className="font-bold text-white bg-black px-2.5 py-1 rounded-lg border border-neutral-800 font-sans">
                  Active (30 Days)
                </span>
              </div>
            </div>

            <p className="text-[10px] text-neutral-400">
              Share these credentials with the parlour franchisee operator for logging in at the Shop Counter.
            </p>

            <button
              onClick={() => {
                setNewCredentialsAlert(null);
                setShowCredentialPassword(false);
              }}
              className="w-full py-2.5 px-4 bg-white hover:bg-neutral-200 text-black rounded-xl font-bold text-xs transition cursor-pointer shadow-sm"
            >
              Done & Close
            </button>
          </div>
        </div>
      )}

      {/* Admin Reset Shop Password Modal */}
      {resetPasswordShop && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-slate-800 rounded-xl flex items-center justify-center border border-slate-700">
                  <Key className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-white">
                    Reset Shop Password
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {resetPasswordShop.name} ({resetPasswordShop.shopCode})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetPasswordShop(null)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 hover:text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleAdminResetShopPassword} className="p-6 space-y-4">
              {resetShopPasswordSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{resetShopPasswordSuccess}</span>
                </div>
              )}

              {resetShopPasswordError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{resetShopPasswordError}</span>
                </div>
              )}

              <p className="text-xs text-slate-600 leading-relaxed">
                As an authorized Administrator, you can assign a fresh password for this shop's cashier terminal. The new password will take effect immediately.
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  New Password <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showNewShopPassword ? 'text' : 'password'}
                    value={newShopPassword}
                    onChange={(e) => setNewShopPassword(e.target.value)}
                    placeholder="Enter new shop password (min 4 chars)"
                    className="w-full text-xs pl-3.5 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-black"
                    required
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewShopPassword(!showNewShopPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showNewShopPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Recommend at least 6 characters. Give this password to the shop owner.
                </span>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetPasswordShop(null)}
                  className="w-1/3 py-2.5 px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isResettingShopPassword}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isResettingShopPassword ? 'Updating Password...' : 'Save New Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Shop Confirmation Modal */}
      {shopToDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
              <Trash2 className="w-6 h-6" />
            </div>
            
            <h3 className="font-extrabold text-base text-slate-900 mb-1">
              Delete Parlour & Franchise Data?
            </h3>
            
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Are you sure you want to permanently delete <strong className="text-slate-900">{shopToDelete.name}</strong> ({shopToDelete.shopCode})?
              <br /><br />
              <span className="text-rose-700 font-semibold bg-rose-50 p-2 rounded-lg border border-rose-200 block">
                Warning: This removes the shop record from IndexedDB and Cloud Firestore.
              </span>
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShopToDelete(null)}
                disabled={isDeletingShop}
                className="w-1/3 py-2.5 px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteShopConfirm}
                disabled={isDeletingShop}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
              >
                {isDeletingShop ? 'Deleting Shop...' : 'Yes, Delete Parlour'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Notification Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-2.5 text-xs animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
