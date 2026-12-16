export type BuiltInCurrencyCode =
  | 'IRT'
  | 'IRR'
  | 'USD'
  | 'EUR'
  | 'TRY'
  | 'AED'
  | 'GBP';

export type CurrencyCode = BuiltInCurrencyCode | (string & {});

export type TransactionType = 'expense' | 'transfer';

export type SplitMethod =
  | 'equal'
  | 'exact'
  | 'percentage'
  | 'shares'
  | 'itemized';

export type DefaultCategoryId =
  | 'food'
  | 'housing'
  | 'transport'
  | 'shopping'
  | 'entertainment'
  | 'bills'
  | 'other';

export type CategoryId = string;

export interface CustomCategory {
  id: string;
  groupId: string;
  nameFa: string;
  colorHex: string;
  iconName: string;
  isDefault?: boolean;
  createdAt?: string;
}

export type PermissionMode = 'open' | 'restricted';

export interface UserProfile {
  userId: string;           // Immutable UUID
  displayName: string;      // e.g., 'مسعود'
  tag: string;              // 4-digit discriminator tag (e.g., '4829')
  avatarColor: string;      // Hex color
  mutedGroupIds: string[];  // Per-group mute toggle for notifications
  browserNotificationsEnabled?: boolean;
  createdAt: string;        // Automatic app membership timestamp
  loginIdentifier?: string; // Optional email/phone/username for cross-device login
  mustChangePassword?: boolean; // True when logged in with an admin-issued temporary password
}

export interface Member {
  id: string;                 // Local participantId inside the group
  name: string;               // Display name inside the group
  linkedUserId?: string;      // If claimed/joined by a registered userId
  linkedUserTag?: string;     // Discriminator #tag of the linked user
  avatarColor?: string;
  isAdmin?: boolean;
  isArchived?: boolean;
  defaultPercentage?: number; // Default split percentage (0..100)
  defaultShares?: number;     // Optional share weight
  joinedAt?: string;          // Automatic timestamp when member joined/claimed slot in group
}

export interface KnownContact {
  key: string;
  userId?: string;
  name: string;
  tag?: string;
  avatarColor?: string;
  isLinked: boolean;
}

export interface PayerEntry {
  memberId: string;
  amount: number; // In the transaction's original currency
}

export interface SplitEntry {
  memberId: string;
  amount: number; // Calculated amount in the transaction's original currency
  percentage?: number;
  shares?: number;
}

export interface ReceiptItemEntry {
  id: string;
  title?: string;
  amount: number;
  consumerMemberIds: string[];
}

export interface ItemizedReceiptData {
  items: ReceiptItemEntry[];
  adjustmentType: 'none' | 'tax' | 'discount';
  adjustmentMode: 'percent' | 'amount';
  adjustmentValue: number;
}

export interface Transaction {
  id: string;
  groupId: string;
  type: TransactionType;
  title: string;
  category: CategoryId;
  amount: number; // In original currency
  currency: CurrencyCode;
  exchangeRate: number; // 1 unit of `currency` = `exchangeRate` units of group's `baseCurrency`
  baseAmount: number; // amount * exchangeRate (in group's baseCurrency)
  date: string; // ISO date string or YYYY-MM-DD (Editable transaction date)
  persianMonthKey?: string; // e.g. '1405-09'
  payers: PayerEntry[];
  splitMethod: SplitMethod;
  splits: SplitEntry[];
  itemizedData?: ItemizedReceiptData;
  note?: string;
  createdByMemberId: string;
  createdByUserId?: string;
  createdAt: string; // Automatic registration timestamp
  updatedAt?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedByMemberId?: string;
  recurringTemplateId?: string;
  clientId?: string; // Client-generated UUID for offline sync idempotency
  syncStatus?: 'pending' | 'error'; // Client-only optimistic sync indicator
  syncError?: string; // Client-only error details when logical sync fails
}

export interface OfflineQueueItem {
  clientId: string;
  userId: string;
  groupId: string;
  groupName: string;
  transaction: Transaction;
  log?: ActivityLogItem;
  notifications?: AppNotification[];
  queuedAt: string;
  status: 'pending' | 'error';
  errorMessage?: string;
  httpStatus?: number;
}

export interface RecurringExpenseTemplate {
  id: string;
  groupId: string;
  title: string;
  category: CategoryId;
  amount: number;
  currency: CurrencyCode;
  payerMemberId: string;
  splitMethod: SplitMethod;
  dayOfMonth: number; // 1..30
  lastGeneratedMonthKey?: string; // e.g. '1405-09'
}

export type ActivityActionType =
  | 'create_transaction'
  | 'edit_transaction'
  | 'delete_transaction'
  | 'restore_transaction'
  | 'permanent_delete'
  | 'settle_debt'
  | 'generate_recurring'
  | 'member_join'
  | 'member_leave'
  | 'member_change'
  | 'group_archive'
  | 'settings_change';

export interface ActivityLogItem {
  id: string;
  groupId: string;
  actorMemberId: string;
  actorUserId?: string;
  actorName: string;
  actorTag?: string;
  actionType: ActivityActionType;
  targetTitle: string;
  oldAmountBase?: number;
  newAmountBase?: number;
  currency?: CurrencyCode;
  description: string;
  timestamp: string;
}

export type NotificationEventType =
  | 'expense_added'
  | 'settlement_added'
  | 'transaction_edited'
  | 'transaction_deleted'
  | 'member_joined'
  | 'group_archived';

export interface AppNotification {
  id: string;
  recipientUserId: string; // Targeted to specific linkedUserId
  groupId: string;
  groupName: string;
  transactionId?: string;
  actorUserId: string;
  actorName: string;
  actorTag: string;
  eventType: NotificationEventType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface Group {
  id: string;
  inviteCode: string; // Unique shareable invite code (Always visible)
  name: string;
  description?: string;
  baseCurrency: CurrencyCode;
  permissionMode: PermissionMode;
  members: Member[];
  customCategories?: CustomCategory[]; // Default + custom/edited categories per group
  defaultSplitMethod: SplitMethod;
  creatorUserId: string;
  isArchived?: boolean; // Read-Only archived state
  archivedAt?: string;
  createdAt: string; // Automatic group creation date
  activeMemberId: string; // Local participantId representing the current viewing user in this group
}

export interface MemberBalance {
  memberId: string;
  memberName: string;
  isArchived?: boolean;
  totalPaidBase: number;
  totalShareBase: number;
  netBalanceBase: number;
}

export interface SuggestedSettlement {
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  amountBase: number;
}

export interface AppDatabase {
  users: UserProfile[];
  currentUserId: string;
  hasCompletedOnboarding: boolean;
  groups: Group[];
  transactions: Transaction[];
  recurringTemplates: RecurringExpenseTemplate[];
  activityLogs: ActivityLogItem[];
  notifications: AppNotification[];
  selectedGroupId: string;
  schemaVersion?: number;
}
