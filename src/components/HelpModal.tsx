import React, { useEffect, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

export type HelpCategoryId = 'groups' | 'splits' | 'settlements' | 'sync';

interface HelpItem {
  title: string;
  body: string;
}

interface HelpCategory {
  id: HelpCategoryId;
  label: string;
  items: HelpItem[];
}

const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: 'groups',
    label: 'شروع و گروه',
    items: [
      {
        title: 'ساخت گروه و دعوت اعضا',
        body: 'پس از ساخت گروه، کد یا لینک دعوت را برای همسفرها بفرستید تا با یک کلیک وارد گروه شوند و هم‌زمان هزینه‌ها را ببینند.',
      },
      {
        title: 'جایگزینی نام هنگام پیوستن',
        body: 'اگر سازنده گروه قبلاً اسمتان را ثبت کرده، هنگام ورود گزینه انتخاب نام قبلی را بزنید تا هزینه‌های پیشین به حساب شما متصل شود.',
      },
      {
        title: 'افزودن یا حذف عضو در میانه کار',
        body: 'تغییر اعضا و بازتوزیع درصدها فقط روی هزینه‌های جدید اعمال می‌شود و محاسبات تراکنش‌های قبلی بدون تغییر باقی می‌ماند.',
      },
      {
        title: 'قفل کردن (آرشیو) گروه',
        body: 'پس از پایان سفر یا تسویه کامل، می‌توانید گروه را از تنظیمات قفل کنید تا فقط‌خواندنی شود؛ هر زمان خواستید دوباره قابل بازگشایی است.',
      },
    ],
  },
  {
    id: 'splits',
    label: 'ثبت هزینه',
    items: [
      {
        title: 'آیتمی (فاکتور رستوران) و دکمه «همه»',
        body: 'هر قلم فاکتور را به مصرف‌کننده‌هایش وصل کنید. دکمه «همه» میانبر اقلام مشترک مثل سالاد یا نوشیدنی است و فقط همان قلم را بین همه مساوی تقسیم می‌کند.',
      },
      {
        title: 'مالیات، سرویس و تخفیف در حالت آیتمی',
        body: 'در صورت وارد کردن مالیات یا تخفیف (درصدی یا مبلغ ثابت)، مقدار آن دقیقاً به نسبت سهم هر نفر روی مبلغ نهایی او اضافه یا کم می‌شود.',
      },
      {
        title: 'روش‌های مساوی، دقیق، درصدی و سهمی',
        body: 'در حالت مساوی تقسیم یکسان است؛ در حالت دقیق مبلغ هر نفر، در درصدی سهم از ۱۰۰٪ و در سهمی نسبت سهم‌ها (مثلاً ۲ سهم در برابر ۱ سهم) تعیین می‌شود.',
      },
      {
        title: 'چند پرداخت‌کننده و ارز متفاوت',
        body: 'اگر یک خرید را چند نفر با هم پرداخت کرده‌اند می‌توانید مبلغ هر پرداخت‌کننده را جدا وارد کنید. همچنین هزینه‌های ارزی با نرخ دلخواه به ارز پایه گروه تبدیل می‌شوند.',
      },
    ],
  },
  {
    id: 'settlements',
    label: 'تراز و تسویه',
    items: [
      {
        title: 'معنای طلبکار (+) و بدهکار (−)',
        body: 'تراز مثبت یعنی بیشتر از سهم خود پرداخت کرده‌اید و باید پول بگیرید؛ تراز منفی یعنی کمتر از سهم خود پرداخت کرده‌اید و باید واریز کنید.',
      },
      {
        title: 'پیشنهاد تسویه هوشمند',
        body: 'هم‌حساب به‌صورت خودکار بدهی‌ها را ساده می‌کند تا با کمترین تعداد کارت‌به‌کارت، حساب کل گروه به صفر برسد.',
      },
      {
        title: 'ثبت تسویه حساب',
        body: 'وقتی مبلغی بین دو عضو واریز شد، از تب تراز یا دکمه ثبت تسویه آن را ثبت کنید تا مانده حساب هر دو نفر بلافاصله به‌روز شود.',
      },
      {
        title: 'ارسال خلاصه تراز',
        body: 'با گزینه اشتراک‌گذاری در تب تراز، متن مرتب تراز اعضا و لیست واریزی‌ها آماده کپی و ارسال مستقیم در تلگرام یا واتساپ است.',
      },
    ],
  },
  {
    id: 'sync',
    label: 'آفلاین و حساب',
    items: [
      {
        title: 'کارکرد بدون اینترنت',
        body: 'در سفر یا مکان‌های بدون آنتن، آخرین وضعیت گروه‌ها در دسترس است و می‌توانید هزینه و تسویه جدید ثبت کنید.',
      },
      {
        title: 'همگام‌سازی خودکار بدون تکرار',
        body: 'تراکنش‌های آفلاین در صف محلی ذخیره می‌شوند و به‌محض اتصال اینترنت به‌صورت خودکار و بدون ثبت تکراری روی سرور ثبت می‌گردند.',
      },
      {
        title: 'انتقال حساب به گوشی دیگر',
        body: 'از بخش پروفایل می‌توانید برای حسابتان شناسه و رمز عبور بگذارید یا کد اتصال یک‌بارمصرف بسازید تا همه گروه‌هایتان روی دستگاه جدید بازیابی شود.',
      },
      {
        title: 'کد بازیابی اضطراری و فراموشی رمز',
        body: 'هنگام ثبت رمز عبور یک کد بازیابی ۱۲ کاراکتری فقط یک‌بار نمایش داده می‌شود؛ آن را یادداشت کنید تا در صورت فراموشی رمز، خودتان رمز جدید بسازید. اگر کد بازیابی را هم نداشتید، از پشتیبانی رمز موقت می‌گیرید و در اولین ورود رمز جدید می‌گذارید.',
      },
      {
        title: 'تغییر تم و نصب روی گوشی',
        body: 'تغییر حالت روشن و تاریک و راهنمای نصب تمام‌صفحه روی اندروید و آیفون از منوی پروفایل در دسترس است.',
      },
    ],
  },
];

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategory?: HelpCategoryId;
}

export const HelpModal: React.FC<HelpModalProps> = ({
  isOpen,
  onClose,
  initialCategory = 'groups',
}) => {
  const [activeCategory, setActiveCategory] =
    useState<HelpCategoryId>(initialCategory);

  useEffect(() => {
    if (isOpen) {
      setActiveCategory(initialCategory);
    }
  }, [isOpen, initialCategory]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const current =
    HELP_CATEGORIES.find((c) => c.id === activeCategory) || HELP_CATEGORIES[0];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-modal-title"
        className="w-full sm:max-w-lg max-h-[86vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-stone-200 dark:border-slate-800 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Grab Handle (Mobile) */}
        <div className="sm:hidden flex justify-center pt-2.5 shrink-0">
          <span className="w-10 h-1 rounded-full bg-stone-200 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-stone-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="help-modal-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate"
              >
                راهنمای سریع هم‌حساب
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                پاسخ کوتاه و کاربردی به نکات مهم
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="بستن راهنما"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-5 py-3 border-b border-stone-100 dark:border-slate-800 shrink-0">
          <div
            role="tablist"
            aria-label="دسته‌بندی راهنما"
            className="grid grid-cols-4 gap-1 p-1 bg-stone-100 dark:bg-slate-800/80 rounded-xl"
          >
            {HELP_CATEGORIES.map((cat) => {
              const isSelected = cat.id === activeCategory;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`min-h-[36px] px-1.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap truncate cursor-pointer ${
                    isSelected
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Concise Help Items */}
        <div
          role="tabpanel"
          className="flex-1 overflow-y-auto px-5 py-2 divide-y divide-stone-100 dark:divide-slate-800/90"
        >
          {current.items.map((item) => (
            <div key={item.title} className="py-3.5 space-y-1">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {item.title}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                {item.body}
              </p>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-stone-100 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
          >
            بستن راهنما
          </button>
        </div>
      </div>
    </div>
  );
};
