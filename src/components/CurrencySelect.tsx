import React, { useEffect, useState } from 'react';
import { CurrencyCode } from '../types';
import {
  addCustomCurrency,
  getAllCurrencies,
  subscribeCurrencies,
} from '../utils/formatters';

interface CurrencySelectProps {
  value: CurrencyCode;
  onChange: (nextCurrency: CurrencyCode) => void;
  disabled?: boolean;
  selectClassName?: string;
  ariaLabel?: string;
}

const ADD_CUSTOM_OPTION = '__ADD_CUSTOM__';

export const CurrencySelect: React.FC<CurrencySelectProps> = ({
  value,
  onChange,
  disabled = false,
  selectClassName,
  ariaLabel = 'انتخاب ارز',
}) => {
  const [, setVersion] = useState(0);
  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [customCode, setCustomCode] = useState('');
  const [customNameFa, setCustomNameFa] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return subscribeCurrencies(() => {
      setVersion((v) => v + 1);
    });
  }, []);

  const allCurrencies = getAllCurrencies([value]);

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selected = e.target.value;
    if (selected === ADD_CUSTOM_OPTION) {
      setErrorMsg(null);
      setCustomCode('');
      setCustomNameFa('');
      setIsAddingCustom(true);
      return;
    }
    setIsAddingCustom(false);
    onChange(selected as CurrencyCode);
  };

  const handleConfirmCustomCurrency = () => {
    setErrorMsg(null);
    const res = addCustomCurrency(customCode, customNameFa);
    if (!res.ok || !res.currency) {
      setErrorMsg(res.error || 'کد ارز نامعتبر است.');
      return;
    }
    setIsAddingCustom(false);
    setCustomCode('');
    setCustomNameFa('');
    onChange(res.currency.code);
  };

  return (
    <div className="space-y-2 min-w-0">
      <select
        disabled={disabled}
        value={value}
        onChange={handleSelectChange}
        aria-label={ariaLabel}
        className={
          selectClassName ||
          'w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600'
        }
      >
        {allCurrencies.map((c) => (
          <option key={c.code} value={c.code}>
            {c.nameFa === c.code ? c.code : `${c.nameFa} (${c.code})`}
          </option>
        ))}
        <option value={ADD_CUSTOM_OPTION}>+ افزودن ارز جدید</option>
      </select>

      {isAddingCustom && (
        <div className="p-3 rounded-xl bg-teal-50/60 dark:bg-slate-800/90 border border-teal-200 dark:border-slate-700 space-y-2">
          <div className="text-[11px] font-bold text-teal-800 dark:text-teal-300">
            افزودن ارز دلخواه جدید
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              maxLength={5}
              dir="ltr"
              value={customCode}
              onChange={(e) => {
                setCustomCode(
                  e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                );
                if (errorMsg) setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleConfirmCustomCurrency();
                }
              }}
              placeholder="کد ارز (مثلاً CAD، GEL)"
              className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-mono font-bold uppercase text-left text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={customNameFa}
              onChange={(e) => setCustomNameFa(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleConfirmCustomCurrency();
                }
              }}
              placeholder="نام فارسی (اختیاری: لاری، دلار کانادا)"
              className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          {errorMsg && (
            <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIsAddingCustom(false);
                setErrorMsg(null);
              }}
              className="min-h-[32px] px-2.5 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-700"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={handleConfirmCustomCurrency}
              className="min-h-[32px] px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
            >
              ثبت
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
