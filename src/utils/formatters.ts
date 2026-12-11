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
  { id: 'teal', hex: '#0d9488', label: 'سبز فیروزه‌ای' },
  { id: 'blue', hex: '#2563eb', label: 'آبی' },
  { id: 'yellow', hex: '#eab308', label: 'زرد' },
  { id: 'orange', hex: '#ea580c', label: 'نارنجی' },
  { id: 'purple', hex: '#7c3aed', label: 'بنفش' },
  { id: 'rose', hex: '#e11d48', label: 'سرخابی' },
  { id: 'slate', hex: '#334155', label: 'ذغالی' },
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
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
  };
  return String(input || '').replace(/[۰-۹٠-٩]/g, (d) => map[d] || d);
}

/**
 * Normalizes any user-typed numeric string (supporting Persian digits ۰-۹, Arabic digits ٠-٩,
 * commas, thousand separators, and decimal points) into a clean English numeric string.
 */
export function normalizeNumericInput(raw: string): string {
  const en = toEnglishDigits(raw || '')
    .replace(/[,٬،\s_]/g, '')
    .replace(/[/٫]/g, '.');
  // Keep only digits and at most one decimal dot
  const cleaned = en.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export function parseFlexibleNumber(raw: string | number | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const norm = normalizeNumericInput(String(raw));
  const parsed = parseFloat(norm);
  return Number.isFinite(parsed) ? parsed : 0;
}

// ============================================================================
// Accurate Bidirectional Solar Hijri (Jalali / شمسی) ↔ Gregorian Conversion
// ============================================================================

export function gregorianToJalali(
  gy: number,
  gm: number,
  gd: number
): { jy: number; jm: number; jd: number } {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) +
    gd +
    g_d_m[gm - 1];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm =
    days < 186
      ? 1 + Math.floor(days / 31)
      : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { jy, jm, jd };
}

export function jalaliToGregorian(
  jy: number,
  jm: number,
  jd: number
): { gy: number; gm: number; gd: number } {
  const jy1 = jy + 1595;
  let days =
    -355668 +
    365 * jy1 +
    Math.floor(jy1 / 33) * 8 +
    Math.floor(((jy1 % 33) + 3) / 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const sal_a = [
    0,
    31,
    (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  let gm = 0;
  for (gm = 0; gm < 13 && gd > sal_a[gm]; gm++) {
    gd -= sal_a[gm];
  }
  return { gy, gm, gd };
}

export function isJalaliLeapYear(jy: number): boolean {
  const r = (((jy + 1595) % 33) + 33) % 33;
  return [1, 5, 9, 13, 17, 22, 26, 30].includes(r);
}

export function getJalaliMonthDays(jy: number, jm: number): number {
  if (jm >= 1 && jm <= 6) return 31;
  if (jm >= 7 && jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function isoDateToJalaliParts(isoOrDate?: string): {
  jy: number;
  jm: number;
  jd: number;
} {
  try {
    if (isoOrDate && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate.trim())) {
      const [y, m, d] = isoOrDate
        .trim()
        .split('-')
        .map((n) => parseInt(n, 10));
      // If already stored as a Jalali year (e.g. 1400..1450)
      if (y >= 1350 && y <= 1500) {
        return { jy: y, jm: m, jd: d };
      }
      return gregorianToJalali(y, m, d);
    }
    const dt = isoOrDate ? new Date(isoOrDate) : new Date();
    if (!isNaN(dt.getTime())) {
      return gregorianToJalali(
        dt.getFullYear(),
        dt.getMonth() + 1,
        dt.getDate()
      );
    }
  } catch {
    // fallback below
  }
  const now = new Date();
  return gregorianToJalali(
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate()
  );
}

export function jalaliPartsToIsoDate(
  jy: number,
  jm: number,
  jd: number
): string {
  const maxDay = getJalaliMonthDays(jy, jm);
  const safeDay = Math.max(1, Math.min(maxDay, jd));
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, safeDay);
  return `${String(gy).padStart(4, '0')}-${String(gm).padStart(2, '0')}-${String(
    gd
  ).padStart(2, '0')}`;
}

export function formatPersianNumericDate(isoOrDate: string): string {
  if (!isoOrDate) return '';
  const { jy, jm, jd } = isoDateToJalaliParts(isoOrDate);
  return toPersianDigits(
    `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`
  );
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
  const { jy, jm } = isoDateToJalaliParts(isoOrDate);
  return `${jy}-${String(jm).padStart(2, '0')}`;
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
    const { jy, jm, jd } = isoDateToJalaliParts(isoOrDate);
    const monthName =
      PERSIAN_MONTH_NAMES.find((m) => parseInt(m.num, 10) === jm)?.name || '';
    return `${toPersianDigits(jd)} ${monthName} ${toPersianDigits(jy)}`;
  } catch {
    return isoOrDate;
  }
}

export function formatPersianDateTime(iso: string): string {
  if (!iso) return '';
  try {
    const date = new Date(iso);
    const baseDate = formatPersianDate(iso);
    if (isNaN(date.getTime())) return baseDate || iso;
    const hh = toPersianDigits(String(date.getHours()).padStart(2, '0'));
    const mm = toPersianDigits(String(date.getMinutes()).padStart(2, '0'));
    return `${baseDate}، ساعت ${hh}:${mm}`;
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

const INVITE_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateInviteCode(prefix = 'H'): string {
  const now = new Date();
  const { jy, jm, jd } = gregorianToJalali(
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate()
  );
  const yy = String(jy).slice(-2).padStart(2, '0');
  const mm = String(jm).padStart(2, '0');
  const dd = String(jd).padStart(2, '0');
  let rand = '';
  for (let i = 0; i < 3; i++) {
    rand +=
      INVITE_CODE_ALPHABET[
        Math.floor(Math.random() * INVITE_CODE_ALPHABET.length)
      ];
  }
  const cleanPrefix = (prefix || 'H')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3) || 'H';
  return `${cleanPrefix}${yy}${mm}${dd}-${rand}`;
}

/**
 * Smart Invite Code & URL Parser:
 * Accepts any of:
 * - New short date-based codes: "H050920-7K3", "H0509207K3", "HAM-050920-7K3"
 * - Legacy codes: "HAM-2525", "ham2525", "HAM 2525", "HAM-۲۵۲۵"
 * - Full URLs like "https://hamhesab.pages.dev/?invite=H050920-7K3"
 */
export function parseInviteInput(rawInput: string): {
  inviteCode: string;
  embeddedGroupToken?: string;
} {
  const en = toEnglishDigits(rawInput || '').trim();
  if (!en) return { inviteCode: '' };

  let candidate = en;
  let embeddedGroupToken: string | undefined;

  // Check if input is a URL or contains query parameters
  if (en.includes('invite=') || en.startsWith('http://') || en.startsWith('https://')) {
    try {
      const urlObj = en.startsWith('http')
        ? new URL(en)
        : new URL(en.startsWith('?') ? `https://hamhesab.pages.dev/${en}` : `https://hamhesab.pages.dev/?${en}`);
      const inviteParam = urlObj.searchParams.get('invite');
      const gParam = urlObj.searchParams.get('g');
      if (inviteParam) {
        candidate = inviteParam.trim();
      }
      if (gParam) {
        embeddedGroupToken = gParam.trim();
      }
    } catch {
      const inviteMatch = en.match(/[?&]invite=([^&#\s]+)/i);
      if (inviteMatch?.[1]) {
        candidate = decodeURIComponent(inviteMatch[1]);
      }
      const gMatch = en.match(/[?&]g=([^&#\s]+)/i);
      if (gMatch?.[1]) {
        embeddedGroupToken = decodeURIComponent(gMatch[1]);
      }
    }
  }

  const upperCandidate = candidate.toUpperCase();

  // 1. New compact date-based pattern: e.g. H050920-7K3 or HAM-050920-7K3
  const dateCodePattern = upperCandidate.match(
    /([A-Z]{1,4})\s*[-_]?\s*(\d{6})\s*[-_]?\s*([A-Z0-9]{2,5})/
  );
  if (dateCodePattern) {
    return {
      inviteCode: `${dateCodePattern[1]}${dateCodePattern[2]}-${dateCodePattern[3]}`,
      embeddedGroupToken,
    };
  }

  // 2. Legacy pattern: e.g. HAM-2525, TRIP-4829, HOME-1234, or HAM2525
  const legacyPattern = upperCandidate.match(/([A-Z]{2,6})\s*[-_]?\s*(\d{3,6})/);
  if (legacyPattern) {
    return {
      inviteCode: `${legacyPattern[1]}-${legacyPattern[2]}`,
      embeddedGroupToken,
    };
  }

  return {
    inviteCode: upperCandidate.replace(/\s+/g, ''),
    embeddedGroupToken,
  };
}

/**
 * Encodes a compact, portable group metadata token (`g`) for invite links so
 * opening or pasting an invite link works immediately even before D1 sync completes.
 */
export function encodeGroupInviteToken(group: Group): string {
  try {
    const compact = {
      i: group.id,
      c: group.inviteCode,
      n: group.name,
      b: group.baseCurrency,
      u: group.creatorUserId,
      t: group.createdAt,
      m: group.members.slice(0, 12).map((m) => ({
        i: m.id,
        n: m.name,
        u: m.linkedUserId,
        g: m.linkedUserTag,
        c: m.avatarColor,
        a: m.isAdmin ? 1 : 0,
        s: m.defaultShares ?? 1,
      })),
    };
    return btoa(encodeURIComponent(JSON.stringify(compact)));
  } catch {
    return '';
  }
}

export function decodeGroupInviteToken(token?: string): Group | null {
  if (!token) return null;
  try {
    const json = decodeURIComponent(atob(token.trim()));
    const parsed = JSON.parse(json) as {
      i?: string;
      c?: string;
      n?: string;
      b?: string;
      u?: string;
      t?: string;
      m?: Array<{
        i: string;
        n: string;
        u?: string;
        g?: string;
        c?: string;
        a?: number;
        s?: number;
      }>;
    };
    if (!parsed.i || !parsed.c || !parsed.n) return null;
    const nowIso = new Date().toISOString();
    const members: Member[] = Array.isArray(parsed.m)
      ? parsed.m.map((item) => ({
          id: item.i,
          name: item.n,
          linkedUserId: item.u,
          linkedUserTag: item.g,
          avatarColor: item.c || '#0d9488',
          isAdmin: Boolean(item.a),
          defaultPercentage: 0,
          defaultShares: item.s ?? 1,
          joinedAt: parsed.t || nowIso,
        }))
      : [];
    return {
      id: parsed.i,
      inviteCode: parsed.c.toUpperCase(),
      name: parsed.n,
      type: 'trip',
      baseCurrency: parsed.b || 'IRT',
      permissionMode: 'open',
      defaultSplitMethod: 'equal',
      creatorUserId: parsed.u || '',
      isArchived: false,
      createdAt: parsed.t || nowIso,
      activeMemberId: members[0]?.id || '',
      members,
      customCategories: getDefaultGroupCategories(parsed.i),
    };
  } catch {
    return null;
  }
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
