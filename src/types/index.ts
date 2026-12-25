/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Amul Parlour POS & Management System - Complete Domain Types
 * Fully aligned with Kotlin Android Data Models & PostgreSQL Database Schema.
 * Prepared for the 3-Project Architecture:
 * 1. Existing Android App
 * 2. Existing React + TypeScript Website (Local-First IndexedDB)
 * 3. Shared Backend API + PostgreSQL Database
 */

export type ShopApprovalStatus = 'PENDING' | 'APPROVED' | 'SUSPENDED';
export type SubscriptionStatus = 'INACTIVE' | 'ACTIVE' | 'EXPIRED';
export type SubscriptionPlanId = 'TRIAL' | 'BASIC' | 'PRO' | 'LIFETIME';
export type ShopPlanTier = 'trial' | 'monthly' | 'lifetime';
export type ShopPlanType = 'FREE_TRIAL' | 'PAID' | ShopPlanTier | 'expired';

export interface PreviousPlanState {
  planType: ShopPlanType;
  subscriptionPlanId?: SubscriptionPlanId;
  subscriptionStatus?: SubscriptionStatus;
  status?: 'active' | 'expired' | 'suspended';
  planName?: string;
  isTrial?: boolean;
  isLifetime?: boolean;
  isFirstMonth?: boolean;
  isSuspended?: boolean;
  startDate?: string | null;
  expiryDate?: string | null;
  basePrice?: number;
  discountAmount?: number;
  finalAmount?: number;
  discountNote?: string;
  savedAt: string; // ISO string
}

export interface TopUpHistoryEntry {
  date: string; // ISO string
  planType: ShopPlanTier;
  amount: number; // Final amount paid (basePrice - discount)
  discount: number; // Discount applied in INR
  note: string; // e.g. "Monthly Renewal", "First Month Setup + Sub", "Lifetime Upgrade — Special Offer"
  basePrice?: number;
  changedBy?: string;
  status?: 'active' | 'reverted';
  revertedAt?: string;
  revertedBy?: string;
  revertReason?: string;
}

export interface ShopPlanHistoryEntry {
  previousPlanId: SubscriptionPlanId;
  newPlanId: SubscriptionPlanId;
  previousPlanType: ShopPlanType;
  newPlanType: ShopPlanType;
  previousPlanLabel: string;
  newPlanLabel: string;
  note: string;
  changedBy: string;
  changedAt: string; // ISO string
  preservedStartDate?: string;
  preservedExpiryDate?: string;
}

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  name: string;
  price: number; // in INR
  durationDays: number;
  description: string;
  maxProducts: number;
  features: string[];
}

export const PLAN_PRICING = {
  TRIAL_PRICE: 0,
  TRIAL_DAYS: 30,
  MONTHLY_SETUP_FEE: 2500,
  MONTHLY_FEE: 500,
  MONTHLY_FIRST_MONTH_TOTAL: 3000,
  MONTHLY_DAYS: 30,
  LIFETIME_BASE_PRICE: 10000,
  LIFETIME_DEFAULT_SPECIAL_DISCOUNT: 2000,
  LIFETIME_DISCOUNTED_PRICE: 8000
} as const;

export const SUBSCRIPTION_PLANS: Record<SubscriptionPlanId, SubscriptionPlan> = {
  TRIAL: {
    id: 'TRIAL',
    name: 'Trial Plan',
    price: 0,
    durationDays: 30,
    description: '30-day free trial with barcode billing and inventory.',
    maxProducts: 50,
    features: ['Barcode POS Billing', 'Daily Sales Report', 'Cloud Sync & Backup', 'Single Counter', 'Max 50 Products']
  },
  BASIC: {
    id: 'BASIC',
    name: 'Basic Parlour',
    price: 500,
    durationDays: 30,
    description: 'Monthly plan: ₹2,500 setup + ₹500 first month (₹3,000), then ₹500/month.',
    maxProducts: 250,
    features: ['Barcode POS Billing', 'Daily Sales & Stock Reports', 'Thermal 58mm/80mm Printing', 'Purchase & Expense Entry', 'Max 250 Products', 'CSV Export']
  },
  PRO: {
    id: 'PRO',
    name: 'Pro Dairy Enterprise',
    price: 500,
    durationDays: 30,
    description: 'Monthly Enterprise plan with multi-counter sync and deep reports.',
    maxProducts: 1000,
    features: ['Unlimited Products & Bills', 'Automated Daily Backups', 'Multi-Terminal Sync Ready', 'Thermal & A4 Invoicing', 'Supplier Khata & P&L Profit Tracking', 'Deep Audit Trail']
  },
  LIFETIME: {
    id: 'LIFETIME',
    name: 'Lifetime Top-Up Plan',
    price: 10000,
    durationDays: 0, // Never expires
    description: 'One-time ₹10,000 payment (up to ₹2,000 special discount). No monthly expiry.',
    maxProducts: 99999,
    features: ['One-Time Payment — No Monthly Fees', 'Unlimited Products & Bills', 'Lifetime Active Cloud Sync', 'Thermal & A4 White-Label PDFs', 'Supplier Khata, Bank & P&L Tracking', 'Priority Support']
  }
};

export interface Shop {
  id: string; // Internal UUID
  shopCode: string; // e.g. "AP-2026-1001"
  name: string;
  regionalName?: string; // Gujarati shop name, e.g. 'અમૂલ પ્રેફર્ડ આઉટલેટ'
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstNumber?: string;
  fssaiNumber?: string;
  bankName?: string; // e.g. 'State Bank of India (SBI)'
  accountHolderName?: string; // e.g. 'Rajesh Patel'
  accountNumber?: string; // e.g. '384910204928'
  ifscCode?: string; // e.g. 'SBIN0000315'
  upiId?: string; // e.g. 'amulparlour.anand@sbi'
  qrCodeImageUrl?: string; // Base64 data URL or custom image URL for the shop's payment QR
  logoUrl?: string; // Optional custom shop logo uploaded by the shop owner for PDFs & receipts
  approvalStatus: ShopApprovalStatus;
  subscriptionPlanId: SubscriptionPlanId;
  subscriptionStatus: SubscriptionStatus;
  subscriptionStartDate?: string; // ISO string
  subscriptionExpiryDate?: string; // ISO string
  planStartDate?: string; // ISO string
  planEndDate?: string; // ISO string
  planType?: ShopPlanType; // 'trial' | 'monthly' | 'lifetime' (also supports legacy 'FREE_TRIAL' | 'PAID')
  planName?: string; // Friendly display name of assigned plan
  basePrice?: number; // 0, 500, 3000, or 10000
  discountAmount?: number; // Admin discount amount (e.g. 0..2000 or custom)
  finalAmount?: number; // basePrice - discountAmount
  discountNote?: string; // e.g. "Special Offer", "Launch Discount"
  topUpHistory?: TopUpHistoryEntry[]; // Audit log of monthly renewals & lifetime upgrades
  previousPlanState?: PreviousPlanState | null; // Saved snapshot before last top-up/renewal/stop for safe 1-click Undo
  isTrial?: boolean; // Explicit flag indicating Free Trial vs Paid Plan
  isLifetime?: boolean; // Explicit flag indicating Lifetime Active plan
  isSuspended?: boolean; // Explicit flag when Admin stops/pauses the active plan
  trialEndDate?: string; // Preserved trial expiry date if present
  planHistory?: ShopPlanHistoryEntry[]; // Audit log of admin plan corrections
  status?: 'active' | 'expired' | 'suspended';
  cashierUsername?: string;
  cashierPassword?: string;
  passwordHash?: string;
  salt?: string;
  passwordUpdatedAt?: number | string; // Unix timestamp (ms) or ISO string of last password update
  crateBalance?: number; // Net dairy crate balance (IN - OUT) synced atomically in Firestore
  ownerIdVerified?: boolean; // Whether the shop owner's ID has been verified by admin
  ownerVerifiedAt?: string; // ISO string when verification occurred
  verifiedByAdmin?: string; // Admin username who performed verification
  ownerIdentityNumber?: string; // Aadhaar / PAN / Franchise Agreement ID
  isFirstMonth?: boolean; // True for first month / trial / onboarding shops
  renewalCount?: number; // Number of times subscription has been renewed
  aiEnabled?: boolean; // Whether Amul AI Assistant is active for this shop (defaults to true)
  encodedGeminiApiKey?: string; // Optional obfuscated shop-level Gemini API key set in Shop Profile
  maskedGeminiApiKey?: string; // Display-safe masked preview of shop-level key
  createdAt: string;
  updatedAt: string;
}

export type ProductCategory = 
  | 'Milk'
  | 'Butter & Spreads'
  | 'Cheese & Paneer'
  | 'Ice Cream & Frozen'
  | 'Ghee & Dairy Fats'
  | 'Beverages & Buttermilk'
  | 'Chocolates & Sweets'
  | 'Curd & Yogurt'
  | 'Bakery & Snacks'
  | 'Others';

export interface Product {
  id: string;
  shopId: string;
  barcode: string; // EAN-13 or Code-128
  sku: string;
  name: string;
  regionalName?: string;
  category: ProductCategory;
  unit: 'Pouch' | 'Pack' | 'Cup' | 'Cone' | 'Tub' | 'Bottle' | 'Tin' | 'Brick' | 'Kg' | 'Litre' | 'Piece';
  mrp: number;
  costPrice: number;
  sellingPrice: number;
  currentStock: number;
  minStockAlert: number;
  expiryDate?: string; // Optional YYYY-MM-DD for 3-day Expiry Alerts
  imageUrl?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType = 
  | 'IN' // Stock received from distributor / Amul supply
  | 'OUT' // Stock damaged / internal consumption
  | 'PURCHASE' // Automatically added when purchase bill is CONFIRMED
  | 'PURCHASE_CANCEL' // Deducted if a confirmed purchase is cancelled
  | 'SALE' // Deducted automatically upon bill completion
  | 'SALE_RETURN' // Restored upon bill refund / cancellation
  | 'ADJUSTMENT' // Physical inventory count correction
  | 'EXPIRY_DAMAGE'; // Dump / expired milk pouches

export interface StockMovement {
  id: string;
  shopId: string;
  productId: string;
  productName: string;
  barcode: string;
  movementType: StockMovementType;
  quantity: number; // Positive number
  unitPrice: number; // Cost or selling price at time of movement
  reason: string;
  referenceNumber?: string; // e.g., Purchase Invoice # or Sale Bill #
  notes?: string;
  timestamp: string; // ISO-8601 UTC
  createdBy: string;
}

export type PaymentMode = 'CASH' | 'UPI' | 'CARD' | 'CREDIT' | 'BANK_TRANSFER' | 'CHEQUE';
export type SaleBillStatus = 'COMPLETED' | 'CANCELLED' | 'FAILED';

export interface SaleItem {
  productId: string;
  productName: string;
  barcode: string;
  quantity: number;
  unit: string;
  mrp: number;
  unitPrice: number;
  costPrice: number;
  total: number;
}

export interface SaleBill {
  id: string;
  billNumber: string; // e.g. "BILL-20261027-001"
  shopId: string;
  timestamp: string; // ISO-8601 UTC
  items: SaleItem[];
  itemCount: number;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  roundOff: number;
  finalAmount: number;
  paymentMode: PaymentMode;
  customerName?: string;
  customerPhone?: string;
  status: SaleBillStatus;
  cashierName: string;
  notes?: string;
  idempotencyKey: string; // Prevents duplicate billing / stock deduction
  createdAt: string;
}

// ==========================================
// SUPPLIERS & PURCHASES
// ==========================================

export interface Supplier {
  id: string;
  shopId: string;
  name: string;
  companyName: string; // e.g. "GCMMF Anand Depot" or "Kheda Dairy Union"
  phone: string;
  email?: string;
  address?: string;
  gstin?: string;
  currentBalance: number; // Positive = we owe supplier (Payable)
  openingBalance?: number;
  createdAt: string;
  updatedAt: string;
}

export type PurchaseBillStatus = 'CONFIRMED' | 'PENDING' | 'DRAFT' | 'CANCELLED';

export type SmartOrderCycleDays = 7 | 15 | 30;
export type SmartOrderBufferPercent = 0 | 10 | 20;

export interface SmartOrderSuggestion {
  product: Product;
  productId: string;
  productName: string;
  regionalName?: string;
  barcode: string;
  category: ProductCategory;
  unit: Product['unit'];
  currentStock: number;
  minStockAlert: number;
  totalSoldInCycle: number;
  avgDailySales: number;
  suggestedQty: number;
  orderQty: number;
  purchaseRate: number;
  mrp: number;
  estimatedTotal: number;
  isLowStock: boolean;
  selected: boolean;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  barcode: string;
  quantity: number;
  unit: string;
  purchaseRate: number; // Wholesale cost
  mrp: number;
  total: number;
}

export interface PurchaseBill {
  id: string;
  purchaseInvoiceNumber: string; // e.g. "INV-AMUL-9982"
  billNumber?: string; // Gujarati alias (બિલ નંબર)
  shopId: string;
  supplierId: string;
  supplierName: string;
  agencyName?: string; // Gujarati alias (એજન્સીનું નામ)
  purchaseDate: string; // ISO date YYYY-MM-DD
  items: PurchaseItem[];
  itemCount: number;
  subtotal: number;
  taxAmount: number;
  otherCharges: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  status: PurchaseBillStatus;
  paymentMode: PaymentMode;
  paymentReference?: string;
  stockPosted: boolean; // True if added to product inventory
  notes?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPayment {
  id: string;
  shopId: string;
  supplierId: string;
  supplierName: string;
  amount: number;
  paymentDate: string;
  paymentMode: PaymentMode;
  referenceNumber?: string;
  notes?: string;
  createdAt: string;
}

// ==========================================
// EXPENSES & FINANCIAL AUDIT
// ==========================================

export type ExpenseCategory = 
  | 'Rent'
  | 'Electricity & Cold Storage'
  | 'Staff Wages'
  | 'Transport & Delivery'
  | 'Packaging & Ice Bags'
  | 'Maintenance & Repairs'
  | 'Miscellaneous';

export interface Expense {
  id: string;
  shopId: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  amount: number;
  paymentMode: PaymentMode;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

// ==========================================
// REPORTS & SUMMARIES
// ==========================================

export interface DailyStockReportRow {
  productId: string;
  productName: string;
  barcode: string;
  category: ProductCategory;
  unit: string;
  openingStock: number;
  stockIn: number; // Includes purchase delivery + manual Stock In
  salesQty: number; // Deducted by sales
  stockOut: number; // Damaged, leakages, manual Stock Out
  closingStock: number;
  minStockAlert: number;
  isLowStock: boolean;
}

export interface DailySalesReportSummary {
  date: string;
  totalBills: number;
  totalAmount: number;
  totalCostOfGoodsSold: number;
  grossProfit: number; // totalAmount - totalCostOfGoodsSold
  totalItemsSold: number;
  cashAmount: number;
  upiAmount: number;
  cardAmount: number;
  creditAmount: number;
  cancelledBillsCount: number;
  bills: SaleBill[];
  productSummaries: {
    productId: string;
    productName: string;
    barcode: string;
    category: ProductCategory;
    quantitySold: number;
    revenue: number;
    cost: number;
    profit: number;
  }[];
}

export interface DailyFinancialSummary {
  date: string;
  salesRevenue: number;
  costOfGoodsSold: number;
  grossProfit: number;
  purchasesTotal: number;
  expensesTotal: number;
  netOperatingProfit: number; // Gross Profit - Expenses
  cashInHand: number;
  upiInBank: number;
  supplierPayables: number;
}

// ==========================================
// BANKING & PASSBOOK STATEMENT
// ==========================================

export type BankEntryType = 'CREDIT' | 'DEBIT';

export type BankEntryCategory = 
  | 'UPI_SALE'            // Customer UPI payment received at POS counter
  | 'SUPPLIER_PAYMENT'    // Bank/UPI payment to GCMMF or distributor
  | 'CASH_DEPOSIT'        // Cash counter deposit into bank account
  | 'CASH_WITHDRAWAL'     // Cash drawn from bank for cash box / change
  | 'EXPENSE'             // Shop electricity, rent or parlour maintenance paid from bank
  | 'BANK_CHARGES'        // Bank SMS/maintenance/cheque return charges
  | 'INTEREST'            // Savings/FD interest credited by bank
  | 'DRAWINGS'            // Owner personal withdrawal
  | 'OTHER';

export interface BankEntry {
  id: string;
  shopId: string;
  date: string; // ISO-8601 string or YYYY-MM-DD
  type: BankEntryType; // CREDIT (Money in) | DEBIT (Money out)
  category: BankEntryCategory;
  amount: number;
  referenceNumber: string; // Bill #, UTR #, Cheque #, or Cash deposit slip #
  description: string;
  partyName?: string; // Customer, Supplier, EB, Bank, etc.
  paymentMode: 'UPI' | 'NEFT_RTGS' | 'CHEQUE' | 'NET_BANKING' | 'CASH_DEPOSIT' | 'OTHER';
  sourceId?: string; // Links to SaleBill.id, PurchaseBill.id or Expense.id
  createdAt: string;
  updatedAt?: string;
}

export interface BankStatementSummary {
  totalCredits: number;
  totalDebits: number;
  netBalance: number;
  upiSalesTotal: number;
  upiSalesCount: number;
  supplierPaymentsTotal: number;
  cashDepositsTotal: number;
}

// ==========================================
// AUTOMATED BACKUP & INTEGRITY MANIFEST
// ==========================================

export interface BackupManifest {
  version: number;
  exportedAt: string;
  shopId: string;
  appName: string;
  counts: {
    shops: number;
    products: number;
    stockMovements: number;
    sales: number;
    purchases: number;
    suppliers: number;
    supplierPayments: number;
    expenses: number;
    bankEntries?: number;
  };
  checksum: string;
  generator: string;
}

export interface LocalDatabaseExport {
  manifest: BackupManifest;
  shops: Shop[];
  products: Product[];
  stockMovements: StockMovement[];
  sales: SaleBill[];
  purchases: PurchaseBill[];
  suppliers: Supplier[];
  supplierPayments: SupplierPayment[];
  expenses: Expense[];
  bankEntries?: BankEntry[];
  settings?: Record<string, any>;
}

export interface StoredBackupRecord {
  id: string;
  shopId: string;
  backupDate: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
  type: 'AUTO' | 'MANUAL' | 'SAFETY_PRE_RESTORE';
  manifest: BackupManifest;
  data: LocalDatabaseExport;
}

export interface BackupSettings {
  autoBackupEnabled: boolean;
  scheduledTime: string; // "20:00"
  retentionDays: number; // e.g. 14
  lastBackupDate?: string;
  lastBackupTimestamp?: string;
  lastBackupStatus?: 'SUCCESS' | 'FAILED' | 'PENDING';
  lastBackupError?: string;
}

// ==========================================
// SYNC OUTBOX (FOR FUTURE BACKEND LINK)
// ==========================================

export interface SyncOutboxEntry {
  id: string;
  shopId: string;
  entityType: 'SHOP' | 'PRODUCT' | 'SALE' | 'PURCHASE' | 'MOVEMENT' | 'SUPPLIER' | 'EXPENSE' | 'BANK_ENTRY';
  entityId: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  payload: any;
  clientTimestamp: string;
  syncStatus: 'PENDING' | 'SYNCED' | 'FAILED';
  retryCount: number;
  lastError?: string;
}

// ==========================================
// THERMAL RECEIPT & PRINT CUSTOMIZER SETTINGS
// ==========================================

export interface PrintSettingsConfig {
  // Header Customization
  showHeaderLogo: boolean;
  headerTitle: string; // e.g. "AMUL PARLOUR"
  showShopName: boolean;
  customShopName?: string; // If empty, falls back to shop.name
  showAddress: boolean;
  customAddress?: string; // If empty, falls back to shop.address, city
  showPhone: boolean;
  customPhone?: string; // If empty, falls back to shop.phone
  showShopId: boolean;
  showGstFssai: boolean;
  customGst?: string; // If empty, falls back to shop.gstNumber
  customFssai?: string; // If empty, falls back to shop.fssaiNumber

  // Footer Customization
  footerNote1: string; // e.g. "Thank you! Please visit again"
  footerNote2: string; // e.g. "The Taste of India • Pure Milk Products"
  footerNote3?: string; // e.g. "Goods once sold will not be taken back"
  showPaymentMode: boolean;
  showBarcodeSimulation: boolean;

  // Layout Spacing & Compactness
  compactMode: boolean; // Ultra-compact roll format to save thermal paper
  headerSpacing: 'tight' | 'normal' | 'relaxed';
  marginSize: 'compact' | 'normal';
  fontSize: 'xs' | 'sm' | 'normal';
  paperWidth: '58mm' | '80mm';

  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_PRINT_SETTINGS_CONFIG: PrintSettingsConfig = {
  showHeaderLogo: true,
  headerTitle: '',
  showShopName: true,
  customShopName: '',
  showAddress: true,
  customAddress: '',
  showPhone: true,
  customPhone: '',
  showShopId: true,
  showGstFssai: true,
  customGst: '',
  customFssai: '',

  footerNote1: 'Thank you! Please visit again',
  footerNote2: 'We value your business!',
  footerNote3: 'Goods once sold will not be taken back',
  showPaymentMode: true,
  showBarcodeSimulation: true,

  compactMode: true,
  headerSpacing: 'tight',
  marginSize: 'compact',
  fontSize: 'xs',
  paperWidth: '58mm'
};

// ==========================================
// SUBSCRIPTION SETTINGS & EXPIRY POPUP CONFIG
// ==========================================

export interface SubscriptionSettingsConfig {
  monthlyFee: number; // in INR, e.g. 500
  setupFee?: number; // One-time setup charge for new shops, e.g. 2500
  newShopTotalFee?: number; // Total for first month (Setup 2500 + Sub 500 = 3000)
  lifetimeBasePrice?: number; // One-time Lifetime plan base price, e.g. 10000
  lifetimeDiscountAmount?: number; // Optional Admin Special Discount, e.g. 2000 (Net ₹8,000)
  currencySymbol: string; // e.g. "₹"
  headerTitle: string; // e.g. "⚠️ સબ્સ્ક્રિપ્શન સમાપ્ત થઈ ગયું છે (Subscription Expired)"
  messageGujarati: string; // Exact requested Gujarati message for regular renewal
  warningHeaderTitle: string; // e.g. "⚠️ સબ્સ્ક્રિપ્શન રિન્યુઅલ ચેતવણી (Subscription Renewal Due)"
  warningMessageGujarati: string; // Advance warning text for 10-day notice for regular shops
  newShopMessageGujarati?: string; // Exact Gujarati text for New Shop First Month / Onboarding
  newShopWarningMessageGujarati?: string;
  warningDaysThreshold: number; // e.g. 10 days before expiry
  upiId: string; // e.g. "parlourpro.admin@okhdfcbank"
  payeeName: string; // e.g. "ParlourPro HQ Admin"
  upiQrImageUrl?: string; // Optional custom uploaded QR image URL
  adminPhone: string; // e.g. "+919173598234"
  whatsappNumber: string; // e.g. "+919173598234"
  whatsappMessageTemplate: string; // e.g. "નમસ્તે એડમિન, મેં પાર્લરપ્રો POS ({shopName} - {shopCode}) માટે ₹{amount} નું સબ્સ્ક્રિપ્શન રિન્યુઅલ પેમેન્ટ કર્યું છે. કૃપા કરીને સ્ક્રીનશોટ ચકાસીને સબ્સ્ક્રિપ્શન રિન્યુ કરી આપશો."
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_SUBSCRIPTION_SETTINGS_CONFIG: SubscriptionSettingsConfig = {
  monthlyFee: 500,
  setupFee: 2500,
  newShopTotalFee: 3000,
  lifetimeBasePrice: 10000,
  lifetimeDiscountAmount: 0,
  currencySymbol: '₹',
  headerTitle: '⚠️ સબ્સ્ક્રિપ્શન સમાપ્ત થઈ ગયું છે (Subscription Expired)',
  messageGujarati: 'તમારો ૧ મહિનાનો સબ્સ્ક્રિપ્શન સમય પૂરો થઈ ગયો છે. સોફ્ટવેર સતત ચાલુ રાખવા માટે કૃપા કરીને નીચે આપેલા QR Code પર ₹૫૦૦ (₹500) નું પેમેન્ટ કરીને સબ્સ્ક્રિપ્શન રિન્યુ કરાવો.',
  warningHeaderTitle: '⚠️ સબ્સ્ક્રિપ્શન રિન્યુઅલ ચેતવણી (Subscription Renewal Due)',
  warningMessageGujarati: 'તમારો ૧ મહિનાનો સબ્સ્ક્રિપ્શન સમય ટૂંક સમયમાં પૂરો થઈ રહ્યો છે. સોફ્ટવેર અવિરત ચાલુ રાખવા માટે કૃપા કરીને ₹૫૦૦ (₹500) નું પેમેન્ટ કરીને સબ્સ્ક્રિપ્શન રિન્યુ કરાવો.',
  newShopMessageGujarati: '⚠️ તમારું ૧ મહિનાનું ફ્રી ટ્રાયલ પૂરું થયું છે. સેટઅપ ચાર્જ ₹૨૫૦૦ + સબ્સ્ક્રિપ્શન ચાર્જ ₹૫૦૦ મળીને પહેલા મહિને કુલ ₹૩૦૦૦ નું પેમેન્ટ કરવાનું રહેશે. ત્યારપછીના મહિનાથી દર મહિને માત્ર ₹૫૦૦ સબ્સ્ક્રિપ્શન ચાર્જ આવશે.',
  newShopWarningMessageGujarati: '⚠️ તમારું ૧ મહિનાનું ફ્રી ટ્રાયલ પૂરું થયું છે. સેટઅપ ચાર્જ ₹૨૫૦૦ + સબ્સ્ક્રિપ્શન ચાર્જ ₹૫૦૦ મળીને પહેલા મહિને કુલ ₹૩૦૦૦ નું પેમેન્ટ કરવાનું રહેશે. ત્યારપછીના મહિનાથી દર મહિને માત્ર ₹૫૦૦ સબ્સ્ક્રિપ્શન ચાર્જ આવશે.',
  warningDaysThreshold: 10,
  upiId: 'parlourpro.admin@okhdfcbank',
  payeeName: 'ParlourPro HQ Admin',
  upiQrImageUrl: '',
  adminPhone: '+919173598234',
  whatsappNumber: '+919173598234',
  whatsappMessageTemplate: 'નમસ્તે એડમિન, મેં પાર્લરપ્રો POS ({shopName} - {shopCode}) માટે ₹{amount} નું સબ્સ્ક્રિપ્શન રિન્યુઅલ પેમેન્ટ કર્યું છે. કૃપા કરીને સ્ક્રીનશોટ ચકાસીને સબ્સ્ક્રિપ્શન રિન્યુ કરી આપશો.'
};

// ==========================================
// AMUL AI BUSINESS ASSISTANT (AI સહાયક)
// ==========================================

export interface AdminAiConfig {
  encodedApiKey: string;
  maskedKey: string;
  aiGlobalEnabled: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isError?: boolean;
  sourceMode?: 'gemini' | 'local';
}

export interface ShopAiContextSummary {
  generatedAt: string;
  shop: {
    id: string;
    shopCode: string;
    name: string;
    city: string;
    ownerName: string;
  };
  salesMetrics: {
    todayDate: string;
    todayBills: number;
    todayRevenue: number;
    todayCogs: number;
    todayGrossProfit: number;
    todayExpenses: number;
    todayNetProfit: number;
    todayByPaymentMode: {
      cash: number;
      upi: number;
      card: number;
      credit: number;
    };
    last7DaysBills: number;
    last7DaysRevenue: number;
    last7DaysExpenses: number;
    last7DaysEstimatedNetProfit: number;
    last30DaysBills: number;
    last30DaysRevenue: number;
    last30DaysExpenses: number;
    last30DaysEstimatedNetProfit: number;
  };
  topSellingProducts7d: Array<{
    productName: string;
    unit: string;
    qtySold: number;
    revenue: number;
    currentStock: number;
  }>;
  lowStockItems: Array<{
    productName: string;
    unit: string;
    currentStock: number;
    minStockAlert: number;
    costPrice: number;
    sellingPrice: number;
  }>;
  outOfStockCount: number;
  lowStockCount: number;
  deadStockItems30d: Array<{
    productName: string;
    category: string;
    unit: string;
    currentStock: number;
    stockValueAtCost: number;
  }>;
  smartOrder7dRecommendations: Array<{
    productName: string;
    unit: string;
    currentStock: number;
    avgDailySales: number;
    suggestedQty: number;
    purchaseRate: number;
    estimatedCost: number;
  }>;
  pendingCustomerDues: {
    totalPendingAmount: number;
    totalCreditBills: number;
    customers: Array<{
      customerName: string;
      customerPhone?: string;
      dueAmount: number;
      billCount: number;
      lastBillDate: string;
    }>;
  };
  pendingSupplierPayables: {
    totalPendingBillsAmount: number;
    totalSupplierLedgerBalance: number;
    pendingBills: Array<{
      billNumber: string;
      agencyName: string;
      purchaseDate: string;
      totalAmount: number;
      paidAmount: number;
      dueAmount: number;
      status: string;
    }>;
    suppliersWithBalance: Array<{
      supplierName: string;
      companyName: string;
      phone: string;
      payableBalance: number;
    }>;
  };
}

// ==========================================
// MASTER ADMIN GMAIL OTP & EMAILJS CONFIG
// ==========================================

export type AdminOtpPurpose = 'ADMIN_LOGIN_2FA' | 'ADMIN_PASSWORD_RESET';

export interface AdminSecurityConfig {
  adminEmail: string;
  otpExpiryMinutes: number;
  maxAttempts: number;
  requireGmailOtpOnLogin: boolean;
  adminPasswordSalt?: string;
  adminPasswordHash?: string; // Salted SHA-256 hash ONLY — never plain-text password
  securityPinSalt?: string;
  securityPinHash?: string; // Salted SHA-256 hash ONLY — never plain-text 6-digit Security PIN
  masterBackupCodeSalt?: string;
  masterBackupCodeHash?: string; // Backward-compatible salted SHA-256 PIN/Backup hash
  lastResetMonth?: string; // "YYYY-MM" of last Admin password + PIN reset
  lastReminderMonth?: string; // "YYYY-MM" when 1st-of-month Gmail reminder was dispatched
  failedLoginAttempts?: number; // Consecutive failed Admin login/OTP attempts
  lockedUntil?: number; // Unix timestamp (ms) when 30-minute lockout expires
  lastFailedAttemptAt?: number;
  lastSecurityAlertAt?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AdminEmailJsConfig {
  serviceId: string;
  templateId: string;
  publicKey: string;
  adminEmail?: string;
  senderName?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AdminOtpChallengeRecord {
  challengeId: string;
  purpose: AdminOtpPurpose;
  targetEmail: string;
  otpSalt: string;
  otpHash: string; // Salted SHA-256 hash ONLY — never plain-text OTP
  expiresAt: number;
  attemptsUsed: number;
  maxAttempts: number;
  consumed: boolean;
  deliveryChannel: 'emailjs' | 'firebase_email_link' | 'mobile_sms';
  createdAt: string;
}

// ==========================================
// DAIRY CRATE IN / OUT TRACKER & DAY CLOSE
// ==========================================

export type CrateMovementType = 'IN' | 'OUT';

export interface CrateTransaction {
  id: string;
  shopId: string;
  date: string; // YYYY-MM-DD
  type: CrateMovementType; // IN = Crates received from agency, OUT = Empty crates returned
  quantity: number;
  agencyName: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface CrateSummary {
  totalIn: number;
  totalOut: number;
  netBalance: number; // totalIn - totalOut (crates currently held at shop)
  transactions: CrateTransaction[];
}

export interface DayCloseRecord {
  id: string; // YYYY-MM-DD
  shopId: string;
  date: string; // YYYY-MM-DD
  totalBills: number;
  cashSales: number;
  upiSales: number;
  cardSales: number;
  creditSales: number;
  totalSales: number;
  totalExpenses: number;
  openingCash?: number;
  netCashInDrawer: number; // openingCash + cashSales - cashExpenses
  cratesNetBalance: number;
  notes?: string;
  closedBy: string;
  closedAt: string;
}



