import { CategoryId, CurrencyCode, Member, UserProfile } from '../types';

export interface CurrencyMeta {
  code: CurrencyCode;
  nameFa: string;
  symbol: string;
  defaultRateToIRT: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  IRT: {
    code: 'IRT',
    nameFa: 'تومان ایران',
    symbol: 'تومان',
    defaultRateToIRT: 1,
  },
  IRR: {
    code: 'IRR',
    nameFa: 'ریال ایران',
    symbol: 'ریال',
    defaultRateToIRT: 0.1,
  },
  USD: {
    code: 'USD',
    nameFa: 'دلار آمریکا',
    symbol: 'دلار ($)',
    defaultRateToIRT: 72000,
  },
  EUR: {
    code: 'EUR',
    nameFa: 'یورو اروپا',
    symbol: 'یورو (€)',
    defaultRateToIRT: 78000,
  },
  TRY: {
    code: 'TRY',
    nameFa: 'لیر ترکیه',
    symbol: 'لیر (₺)',
    defaultRateToIRT: 2150,
  },
  AED: {
    code: 'AED',
    nameFa: 'درهم امارات',
    symbol: 'درهم',
    defaultRateToIRT: 19600,
  },
  GBP: {
    code: 'GBP',
    nameFa: 'پوند انگلیس',
    symbol: 'پوند (£)',
    defaultRateToIRT: 92000,
  },
};

export interface CategoryMeta {
  id: CategoryId;
  nameFa: string;
  colorHex: string;
}

export const CATEGORIES: Record<CategoryId, CategoryMeta> = {
  food: { id: 'food', nameFa: 'خوراک و رستوران', colorHex: '#0d9488' },
  housing: { id: 'housing', nameFa: 'مسکن و اقامت', colorHex: '#2563eb' },
  transport: { id: 'transport', nameFa: 'حمل‌ونقل و سوخت', colorHex: '#d97706' },
  shopping: { id: 'shopping', nameFa: 'خرید و روزمره', colorHex: '#7c3aed' },
  entertainment: { id: 'entertainment', nameFa: 'تفریح و گردش', colorHex: '#db2770' },
  bills: { id: 'bills', nameFa: 'قبوض و اشتراک', colorHex: '#0284c7' },
  other: { id: 'other', nameFa: 'متفرقه', colorHex: '#64748b' },
};

export const AVATAR_COLORS: { id: string; hex: string; label: string }[] = [
  { id: 'teal', hex: '#0d9488', label: 'فیروزه‌ای' },
  { id: 'blue', hex: '#2563eb', label: 'آبی' },
  { id: 'amber', hex: '#d97706', label: 'کهربایی' },
  { id: 'purple', hex: '#7c3aed', label: 'بنفش' },
  { id: 'rose', hex: '#e11d48', label: 'سرخابی' },
  { id: 'emerald', hex: '#059669', label: 'زمردی' },
];

export const PERSIAN_MONTHS: { key: string; label: string }[] = [
  { key: '1405-09', label: 'آذر ۱۴۰۵' },
  { key: '1405-08', label: 'آبان ۱۴۰۵' },
  { key: '1405-07', label: 'مهر ۱۴۰۵' },
  { key: '1405-06', label: 'شهریور ۱۴۰۵' },
];

export function formatNumber(value: number, maxFractionDigits = 0): string {
  if (!Number.isFinite(value)) return '0';
  const rounded =
    maxFractionDigits === 0 ? Math.round(value) : Number(value.toFixed(maxFractionDigits));
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  }).format(rounded);
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'IRT'): string {
  const meta = CURRENCIES[currency] || CURRENCIES.IRT;
  const isForeignDecimal = currency !== 'IRT' && currency !== 'IRR' && Math.abs(amount) % 1 !== 0;
  const formatted = formatNumber(Math.abs(amount), isForeignDecimal ? 2 : 0);
  const sign = amount < 0 ? '-' : '';
  return `${sign}${formatted} ${meta.symbol}`;
}

export function getDefaultExchangeRate(
  fromCurrency: CurrencyCode,
  baseCurrency: CurrencyCode
): number {
  if (fromCurrency === baseCurrency) return 1;
  const fromToIRT = CURRENCIES[fromCurrency]?.defaultRateToIRT || 1;
  const baseToIRT = CURRENCIES[baseCurrency]?.defaultRateToIRT || 1;
  const ratio = fromToIRT / baseToIRT;
  return ratio >= 10 ? Math.round(ratio) : Number(ratio.toFixed(4));
}

export function formatPersianDate(isoOrDate: string): string {
  if (!isoOrDate) return '';
  try {
    const date = new Date(isoOrDate);
    if (isNaN(date.getTime())) return isoOrDate;
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return isoOrDate;
  }
}

export function formatPersianDateTime(iso: string): string {
  if (!iso) return '';
  try {
    const date = new Date(iso);
    if (isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return iso;
  }
}

/**
 * Strips any `#1234` discriminator tag from a display string.
 */
export function stripDiscriminatorTag(text: string): string {
  if (!text) return '';
  return text.replace(/\s*#\d{4}\b/g, '').trim();
}

/**
 * Smart Duplicate-Name Disambiguation Helper:
 * Displays ONLY the clean `displayName` everywhere.
 * Automatically appends `#tag` ONLY if two or more participants inside the
 * exact same group share the identical `displayName`.
 */
export function formatMemberDisplayName(
  member: Member | undefined,
  allGroupMembers: Member[]
): string {
  if (!member) return 'عضو';
  const cleanName = stripDiscriminatorTag(member.name);
  const hasDuplicateNameInGroup =
    allGroupMembers.filter((m) => stripDiscriminatorTag(m.name) === cleanName).length > 1;

  if (hasDuplicateNameInGroup && member.linkedUserTag) {
    return `${cleanName} #${member.linkedUserTag}`;
  }
  return cleanName;
}

/**
 * Formats an actor's name in activity logs or notifications:
 * Shows ONLY the clean name unless two participants in the same group share that exact name.
 */
export function formatActorNameInGroup(
  actorName: string,
  actorTag: string | undefined,
  allGroupMembers: Member[] = []
): string {
  const cleanName = stripDiscriminatorTag(actorName || 'کاربر');
  const hasDuplicateNameInGroup =
    allGroupMembers.filter((m) => stripDiscriminatorTag(m.name) === cleanName).length > 1;

  if (hasDuplicateNameInGroup && actorTag) {
    return `${cleanName} #${actorTag}`;
  }
  return cleanName;
}

export function generateDiscriminatorTag(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateInviteCode(prefix = 'HAM'): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix.toUpperCase()}-${num}`;
}

/**
 * Profile Sync Key ("کد بازیابی پروفایل"):
 * Encodes userId, displayName, tag, and avatarColor into a portable sync key
 * so users can restore their exact identity on another phone or browser.
 */
export function encodeProfileSyncKey(user: UserProfile): string {
  const payload = {
    u: user.userId,
    n: user.displayName,
    t: user.tag,
    c: user.avatarColor,
  };
  const json = JSON.stringify(payload);
  const b64 = btoa(encodeURIComponent(json));
  return `HAMHESAB-ID-${b64}`;
}

export function decodeProfileSyncKey(syncKey: string): UserProfile | null {
  try {
    const trimmed = syncKey.trim();
    if (!trimmed.startsWith('HAMHESAB-ID-')) return null;
    const b64 = trimmed.replace('HAMHESAB-ID-', '');
    const json = decodeURIComponent(atob(b64));
    const parsed = JSON.parse(json) as {
      u?: string;
      n?: string;
      t?: string;
      c?: string;
    };
    if (!parsed.u || !parsed.n || !parsed.t) return null;
    return {
      userId: parsed.u,
      displayName: parsed.n,
      tag: parsed.t,
      avatarColor: parsed.c || '#0d9488',
      mutedGroupIds: [],
      browserNotificationsEnabled: false,
      createdAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
