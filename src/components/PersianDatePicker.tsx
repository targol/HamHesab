import React from 'react';
import { Calendar } from 'lucide-react';
import {
  PERSIAN_MONTH_NAMES,
  getJalaliMonthDays,
  isoDateToJalaliParts,
  jalaliPartsToIsoDate,
  toPersianDigits,
} from '../utils/formatters';

interface PersianDatePickerProps {
  value: string;
  onChange: (nextIsoDate: string) => void;
}

export const PersianDatePicker: React.FC<PersianDatePickerProps> = ({ value, onChange }) => {
  const { jy, jm, jd } = isoDateToJalaliParts(value);
  const todayIso = new Date().toISOString().split('T')[0];
  const todayJalali = isoDateToJalaliParts(todayIso);

  const maxDayInMonth = getJalaliMonthDays(jy, jm);
  const safeDay = Math.min(jd, maxDayInMonth);

  const minYear = Math.min(todayJalali.jy - 5, jy - 2);
  const maxYear = Math.max(todayJalali.jy + 2, jy + 2);
  const years: number[] = [];
  for (let y = maxYear; y >= minYear; y--) {
    years.push(y);
  }

  const days: number[] = [];
  for (let d = 1; d <= maxDayInMonth; d++) {
    days.push(d);
  }

  const handlePartChange = (nextJy: number, nextJm: number, nextJd: number) => {
    const clampedDay = Math.min(nextJd, getJalaliMonthDays(nextJy, nextJm));
    onChange(jalaliPartsToIsoDate(nextJy, nextJm, clampedDay));
  };

  const isToday = value === todayIso;

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-xs font-medium text-stone-600 dark:text-stone-400 flex items-center gap-1">
          <Calendar className="w-3.5 h-3.5 text-teal-600" />
          تاریخ تراکنش (شمسی)
        </label>
        {!isToday && (
          <button
            type="button"
            onClick={() => onChange(todayIso)}
            className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
          >
            امروز
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <select
          aria-label="روز شمسی"
          value={safeDay}
          onChange={(e) => handlePartChange(jy, jm, Number(e.target.value))}
          className="w-full px-2.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-100 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
        >
          {days.map((d) => (
            <option key={d} value={d}>
              {toPersianDigits(d)}
            </option>
          ))}
        </select>

        <select
          aria-label="ماه شمسی"
          value={jm}
          onChange={(e) => handlePartChange(jy, Number(e.target.value), safeDay)}
          className="w-full px-2.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-100 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
        >
          {PERSIAN_MONTH_NAMES.map((m, idx) => (
            <option key={m.num} value={idx + 1}>
              {m.name}
            </option>
          ))}
        </select>

        <select
          aria-label="سال شمسی"
          value={jy}
          onChange={(e) => handlePartChange(Number(e.target.value), jm, safeDay)}
          className="w-full px-2.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-100 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {toPersianDigits(y)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
