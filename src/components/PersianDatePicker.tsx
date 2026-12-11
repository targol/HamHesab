import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  PERSIAN_MONTH_NAMES,
  formatPersianDate,
  formatPersianNumericDate,
  getJalaliMonthDays,
  isoDateToJalaliParts,
  jalaliPartsToIsoDate,
  jalaliToGregorian,
  toPersianDigits,
} from '../utils/formatters';

interface PersianDatePickerProps {
  value: string;
  onChange: (nextIsoDate: string) => void;
}

const PERSIAN_WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

function getOffsetIsoDate(daysOffset: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const PersianDatePicker: React.FC<PersianDatePickerProps> = ({
  value,
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const selected = useMemo(() => isoDateToJalaliParts(value), [value]);
  const todayIso = useMemo(() => getOffsetIsoDate(0), []);
  const yesterdayIso = useMemo(() => getOffsetIsoDate(-1), []);
  const twoDaysAgoIso = useMemo(() => getOffsetIsoDate(-2), []);
  const todayJalali = useMemo(() => isoDateToJalaliParts(todayIso), [todayIso]);

  const [viewYear, setViewYear] = useState(selected.jy);
  const [viewMonth, setViewMonth] = useState(selected.jm);

  useEffect(() => {
    setViewYear(selected.jy);
    setViewMonth(selected.jm);
  }, [selected.jy, selected.jm]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const years = useMemo(() => {
    const minYear = Math.min(todayJalali.jy - 5, selected.jy - 2);
    const maxYear = Math.max(todayJalali.jy + 2, selected.jy + 2);
    const arr: number[] = [];
    for (let y = maxYear; y >= minYear; y--) {
      arr.push(y);
    }
    return arr;
  }, [todayJalali.jy, selected.jy]);

  const calendarCells = useMemo(() => {
    const daysInMonth = getJalaliMonthDays(viewYear, viewMonth);
    const { gy, gm, gd } = jalaliToGregorian(viewYear, viewMonth, 1);
    const jsWeekday = new Date(gy, gm - 1, gd).getDay(); // 0=Sun..6=Sat
    const startOffset = (jsWeekday + 1) % 7; // 0=Sat(ش) .. 6=Fri(ج)

    const cells: Array<number | null> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(day);
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    onChange(jalaliPartsToIsoDate(viewYear, viewMonth, day));
    setIsOpen(false);
  };

  const handleQuickSelect = (iso: string) => {
    onChange(iso);
    const parts = isoDateToJalaliParts(iso);
    setViewYear(parts.jy);
    setViewMonth(parts.jm);
    setIsOpen(false);
  };

  const relativeLabel =
    value === todayIso
      ? 'امروز'
      : value === yesterdayIso
      ? 'دیروز'
      : value === twoDaysAgoIso
      ? 'پریروز'
      : null;

  return (
    <div ref={containerRef} className="space-y-1.5">
      {/* Compact single-row header with quick recent-day shortcuts */}
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>تاریخ تراکنش</span>
        </label>

        <div className="flex items-center gap-1">
          {[
            { label: 'امروز', iso: todayIso },
            { label: 'دیروز', iso: yesterdayIso },
            { label: 'پریروز', iso: twoDaysAgoIso },
          ].map((item) => {
            const active = value === item.iso;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleQuickSelect(item.iso)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Single compact date trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label="انتخاب تاریخ شمسی از تقویم"
        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 hover:border-teal-500/60 flex items-center justify-between gap-2 text-sm transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
            {formatPersianDate(value)}
          </span>
          <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
            · {formatPersianNumericDate(value)}
          </span>
          {relativeLabel && (
            <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 shrink-0">
              ({relativeLabel})
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-teal-600' : ''
          }`}
        />
      </button>

      {/* Collapsible Persian (Jalali) Calendar Grid */}
      {isOpen && (
        <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 shadow-lg space-y-2.5">
          {/* Month / Year Navigation Header */}
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-9 h-9 rounded-xl hover:bg-stone-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors"
              aria-label="ماه قبل"
              title="ماه قبل"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5 flex-1 justify-center">
              <select
                aria-label="انتخاب ماه شمسی"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="min-h-[34px] px-2 py-1 rounded-lg bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              >
                {PERSIAN_MONTH_NAMES.map((m, idx) => (
                  <option key={m.num} value={idx + 1}>
                    {m.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="انتخاب سال شمسی"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="min-h-[34px] px-2 py-1 rounded-lg bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-bold tabular-nums text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {toPersianDigits(y)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="w-9 h-9 rounded-xl hover:bg-stone-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors"
              aria-label="ماه بعد"
              title="ماه بعد"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers (Saturday -> Friday) */}
          <div className="grid grid-cols-7 gap-1 text-center pt-1">
            {PERSIAN_WEEKDAYS.map((wd, idx) => (
              <div
                key={wd}
                className={`text-[11px] font-bold py-1 ${
                  idx === 6
                    ? 'text-rose-500 dark:text-rose-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarCells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} className="h-9" />;
              }
              const isSelected =
                selected.jy === viewYear &&
                selected.jm === viewMonth &&
                selected.jd === day;
              const isToday =
                todayJalali.jy === viewYear &&
                todayJalali.jm === viewMonth &&
                todayJalali.jd === day;
              const isFriday = idx % 7 === 6;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`h-9 rounded-xl text-xs font-semibold tabular-nums transition-colors flex items-center justify-center cursor-pointer ${
                    isSelected
                      ? 'bg-teal-600 text-white font-extrabold shadow-xs'
                      : isToday
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 ring-1 ring-teal-500/60 font-bold hover:bg-teal-100 dark:hover:bg-teal-900/60'
                      : isFriday
                      ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {toPersianDigits(day)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
