import {
  CategoryId,
  CurrencyCode,
  CustomCategory,
  Group,
  Member,
  UserProfile,
} from '../types';

export interface CurrencyMeta {
  code: CurrencyCode;
  nameFa: string;
  symbol: string;
  defaultRateToIRT: number;
  isCustom?: boolean;
}

const CUSTOM_CURRENCIES_STORAGE_KEY = 'hamhesab_custom_currencies_v1';

export const BUILT_IN_CURRENCIES: Record<string, CurrencyMeta> = {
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

export const CURRENCIES: Record<string, CurrencyMeta> = {
  ...BUILT_IN_CURRENCIES,
};

const currencyListeners = new Set<() => void>();

function loadCustomCurrenciesFromStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(CUSTOM_CURRENCIES_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as CurrencyMeta[];
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (item && typeof item.code === 'string' && item.code.trim()) {
        const cleanCode = item.code.trim().toUpperCase();
        if (!BUILT_IN_CURRENCIES[cleanCode]) {
          CURRENCIES[cleanCode] = {
            code: cleanCode,
            nameFa: item.nameFa?.trim() || cleanCode,
            symbol: item.symbol?.trim() || item.nameFa?.trim() || cleanCode,
            defaultRateToIRT: Number(item.defaultRateToIRT) || 1,
            isCustom: true,
          };
        }
      }
    }
  } catch {
    // ignore storage parse errors
  }
}

loadCustomCurrenciesFromStorage();

function saveCustomCurrenciesToStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const customList = Object.values(CURRENCIES).filter((c) => c.isCustom);
    localStorage.setItem(CUSTOM_CURRENCIES_STORAGE_KEY, JSON.stringify(customList));
  } catch {
    // ignore storage errors
  }
}

export function subscribeCurrencies(listener: () => void): () => void {
  currencyListeners.add(listener);
  return () => {
    currencyListeners.delete(listener);
  };
}

function notifyCurrencyListeners(): void {
  currencyListeners.forEach((fn) => fn());
}

export function getCurrencyMeta(code: CurrencyCode): CurrencyMeta {
  const clean = (code || 'IRT').trim().toUpperCase();
  if (CURRENCIES[clean]) {
    return CURRENCIES[clean];
  }
  return {
    code: clean,
    nameFa: clean,
    symbol: clean,
    defaultRateToIRT: 1,
    isCustom: true,
  };
}

export function getAllCurrencies(extraCodes: string[] = []): CurrencyMeta[] {
  loadCustomCurrenciesFromStorage();
  const list = [...Object.values(CURRENCIES)];
  const seen = new Set(list.map((c) => c.code));
  for (const rawCode of extraCodes) {
    if (!rawCode) continue;
    const clean = rawCode.trim().toUpperCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      const fallback: CurrencyMeta = {
        code: clean,
        nameFa: clean,
        symbol: clean,
        defaultRateToIRT: 1,
        isCustom: true,
      };
      CURRENCIES[clean] = fallback;
      list.push(fallback);
    }
  }
  return list;
}

export function addCustomCurrency(
  rawCode: string,
  rawNameFa?: string
): { ok: boolean; currency?: CurrencyMeta; error?: string } {
  const code = toEnglishDigits(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  if (code.length < 2 || code.length > 5) {
    return {
      ok: false,
      error: 'کد ارز باید بین ۲ تا ۵ حرف انگلیسی باشد (مثلاً CAD، GEL، IQD).',
    };
  }

  const trimmedName = (rawNameFa || '').trim();
  const existing = CURRENCIES[code];
  if (existing && !existing.isCustom) {
    return {
      ok: true,
      currency: existing,
    };
  }

  const meta: CurrencyMeta = {
    code,
    nameFa: trimmedName || existing?.nameFa || code,
    symbol: trimmedName || existing?.symbol || code,
    defaultRateToIRT: existing?.defaultRateToIRT || 1,
    isCustom: true,
  };

  CURRENCIES[code] = meta;
  saveCustomCurrenciesToStorage();
  notifyCurrencyListeners();

  return {
    ok: true,
    currency: meta,
  };
}

export interface CategoryMeta {
  id: CategoryId;
  nameFa: string;
  colorHex: string;
  iconName: string;
}

export const CATEGORIES: Record<string, CategoryMeta> = {
  food: { id: 'food', nameFa: 'خوراک و رستوران', colorHex: '#0d9488', iconName: '🍽️' },
  housing: { id: 'housing', nameFa: 'مسکن و اقامت', colorHex: '#2563eb', iconName: '🏠' },
  transport: { id: 'transport', nameFa: 'حمل‌ونقل و سوخت', colorHex: '#d97706', iconName: '🚕' },
  shopping: { id: 'shopping', nameFa: 'خرید و روزمره', colorHex: '#7c3aed', iconName: '🛍️' },
  entertainment: { id: 'entertainment', nameFa: 'تفریح و گردش', colorHex: '#db2770', iconName: '🎡' },
  bills: { id: 'bills', nameFa: 'قبوض و اشتراک', colorHex: '#0284c7', iconName: '⚡' },
  other: { id: 'other', nameFa: 'متفرقه', colorHex: '#64748b', iconName: '📦' },
};

export const CATEGORY_COLOR_OPTIONS: { hex: string; label: string }[] = [
  { hex: '#0d9488', label: 'فیروزه‌ای' },
  { hex: '#2563eb', label: 'آبی' },
  { hex: '#d97706', label: 'کهربایی' },
  { hex: '#7c3aed', label: 'بنفش' },
  { hex: '#db2770', label: 'سرخابی' },
  { hex: '#0284c7', label: 'آسمانی' },
  { hex: '#059669', label: 'زمردی' },
  { hex: '#e11d48', label: 'یاقوتی' },
  { hex: '#ea580c', label: 'نارنجی' },
  { hex: '#64748b', label: 'خاکستری' },
];

export const CATEGORY_ICON_OPTIONS: { icon: string; label: string }[] = [
  { icon: '🍽️', label: 'خوراک' },
  { icon: '🏠', label: 'مسکن' },
  { icon: '🚕', label: 'حمل‌ونقل' },
  { icon: '🛍️', label: 'خرید' },
  { icon: '🎡', label: 'تفریح' },
  { icon: '⚡', label: 'قبوض' },
  { icon: '☕', label: 'کافه' },
  { icon: '💊', label: 'درمان و دارو' },
  { icon: '🎁', label: 'هدیه' },
  { icon: '✈️', label: 'پرواز و بلیط' },
  { icon: '📚', label: 'آموزش' },
  { icon: '📦', label: 'متفرقه' },
];

export function getDefaultGroupCategories(groupId: string): CustomCategory[] {
  const now = new Date().toISOString();
  return Object.values(CATEGORIES).map((c) => ({
    id: c.id,
    groupId,
    nameFa: c.nameFa,
    colorHex: c.colorHex,
    iconName: c.iconName,
    isDefault: true,
    createdAt: now,
  }));
}

/**
 * Returns the complete list of categories for a group (default categories merged with
 * any customized/edited default categories plus user-added custom categories).
 */
export function getGroupCategories(group?: Group | null): CustomCategory[] {
  const groupId = group?.id || 'default';
  const defaults = getDefaultGroupCategories(groupId);
  const customList = group?.customCategories || [];

  if (customList.length === 0) {
    return defaults;
  }

  const byId = new Map<string, CustomCategory>();
  for (const def of defaults) {
    byId.set(def.id, def);
  }
  for (const custom of customList) {
    const existing = byId.get(custom.id);
    byId.set(custom.id, {
      id: custom.id,
      groupId: custom.groupId || groupId,
      nameFa: custom.nameFa,
      colorHex: custom.colorHex || existing?.colorHex || '#0d9488',
      iconName: custom.iconName || existing?.iconName || '📦',
      isDefault: existing ? true : Boolean(custom.isDefault),
      createdAt: custom.createdAt || existing?.createdAt || new Date().toISOString(),
    });
  }

  return Array.from(byId.values());
}

/**
 * Resolves category metadata (Persian name, color, icon) for any category ID or name
 * within a group. Propagates edits immediately across all views, charts, and exports.
 */
export function getCategoryMeta(
  categoryId: string,
  group?: Group | null
): CustomCategory {
  const all = getGroupCategories(group);
  const foundById = all.find((c) => c.id === categoryId);
  if (foundById) return foundById;

  const foundByName = all.find((c) => c.nameFa === categoryId);
  if (foundByName) return foundByName;

  const fallbackDefault = CATEGORIES[categoryId];
  if (fallbackDefault) {
    return {
      id: fallbackDefault.id,
      groupId: group?.id || 'default',
      nameFa: fallbackDefault.nameFa,
      colorHex: fallbackDefault.colorHex,
      iconName: fallbackDefault.iconName,
      isDefault: true,
    };
  }

  return {
    id: categoryId || 'other',
    groupId: group?.id || 'default',
    nameFa: categoryId && categoryId !== 'other' ? categoryId : 'متفرقه',
    colorHex: '#64748b',
    iconName: '📦',
  };
}

export const AVATAR_COLORS: { id: string; hex: string; label: string }[] = [
  { id: 'teal', hex: '#0d9488', label: 'فیروزه‌ای' },
  { id: 'blue', hex: '#2563eb', label: 'آبی' },
  { id: 'amber', hex: '#d97706', label: 'کهربایی' },
  { id: 'purple', hex: '#7c3aed', label: 'بنفش' },
  { id: 'rose', hex: '#e11d48', label: 'سرخابی' },
  { id: 'emerald', hex: '#059669', label: 'زمردی' },
];

export const PERSIAN_MONTH_NAMES: { num: string; name: string }[] = [
  { num: '01', name: 'فروردین' },
  { num: '02', name: 'اردیبهشت' },
  { num: '03', name: 'خرداد' },
  { num: '04', name: 'تیر' },
  { num: '05', name: 'مرداد' },
  { num: '06', name: 'شهریور' },
  { num: '07', name: 'مهر' },
  { num: '08', name: 'آبان' },
  { num: '09', name: 'آذر' },
  { num: '10', name: 'دی' },
  { num: '11', name: 'بهمن' },
  { num: '12', name: 'اسفند' },
];

export const PERSIAN_YEARS: { year: string; label: string }[] = [
  { year: '1405', label: 'سال ۱۴۰۵' },
  { year: '1404', label: 'سال ۱۴۰۴' },
  { year: '1403', label: 'سال ۱۴۰۳' },
];

export function toPersianDigits(input: string | number): string {
  const str = String(input);
  const map: Record<string, string> = {
    '0': '۰',
    '1': '۱',
    '2': '۲',
    '3': '۳',
    '4': '۴',
    '5': '۵',
    '6': '۶',
    '7': '۷',
    '8': '۸',
    '9': '۹',
  };
  return str.replace(/[0-9]/g, (d) => map[d] || d);
}

export function toEnglishDigits(input: string): string {
  const map: Record<string, string> = {
    '۰': '0',
    '۱': '1',
    '۲': '2',
    '۳': '3',
    '۴': '4',
    '۵': '5',
    '۶': '6',
    '۷': '7',
    '۸': '8',
    '۹': '9',
  };
  return input.replace(/[۰-۹]/g, (d) => map[d] || d);
}

/**
 * Generates Persian month options for selectors (covering 1405 and 1404).
 */
export const PERSIAN_MONTHS: { key: string; label: string }[] = [
  ...PERSIAN_MONTH_NAMES.slice()
    .reverse()
    .map((m) => ({
      key: `1405-${m.num}`,
      label: `${m.name} ۱۴۰۵`,
    })),
  ...PERSIAN_MONTH_NAMES.slice()
    .reverse()
    .map((m) => ({
      key: `1404-${m.num}`,
      label: `${m.name} ۱۴۰۴`,
    })),
];

export function getPersianMonthLabel(monthKey: string): string {
  if (!monthKey || monthKey === 'all') return 'همه ماه‌ها';
  const found = PERSIAN_MONTHS.find((m) => m.key === monthKey);
  if (found) return found.label;
  const [y, m] = monthKey.split('-');
  const mObj = PERSIAN_MONTH_NAMES.find((item) => item.num === m);
  if (y && mObj) {
    return `${mObj.name} ${toPersianDigits(y)}`;
  }
  return monthKey;
}

/**
 * Converts a Gregorian YYYY-MM-DD or ISO date string to a Persian month key (e.g., "1405-09").
 */
export function dateToPersianMonthKey(isoOrDate: string): string {
  try {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    if (isNaN(d.getTime())) return '1405-09';
    const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(d);
    const yearPart = parts.find((p) => p.type === 'year')?.value || '۱۴۰۵';
    const monthPart = parts.find((p) => p.type === 'month')?.value || '۰۹';
    const enYear = toEnglishDigits(yearPart);
    const enMonth = toEnglishDigits(monthPart).padStart(2, '0');
    return `${enYear}-${enMonth}`;
  } catch {
    return '1405-09';
  }
}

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
  const meta = getCurrencyMeta(currency);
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
  const fromMeta = CURRENCIES[fromCurrency];
  const baseMeta = CURRENCIES[baseCurrency];
  if (!fromMeta || !baseMeta || fromMeta.isCustom || baseMeta.isCustom) {
    return 1;
  }
  const fromToIRT = fromMeta.defaultRateToIRT || 1;
  const baseToIRT = baseMeta.defaultRateToIRT || 1;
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
      year: 'numeric',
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
