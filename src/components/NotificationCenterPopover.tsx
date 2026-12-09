import React from 'react';
import {
  Bell,
  BellOff,
  CheckCheck,
  Receipt,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AppNotification, Group, UserProfile } from '../types';
import { formatPersianDateTime, stripDiscriminatorTag } from '../utils/formatters';

interface NotificationCenterPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  currentGroup?: Group;
  notifications: AppNotification[];
  onSelectNotification: (notif: AppNotification) => void;
  onMarkAllRead: () => void;
  onToggleMuteCurrentGroup: (groupId: string) => void;
}

export const NotificationCenterPopover: React.FC<
  NotificationCenterPopoverProps
> = ({
  isOpen,
  onClose,
  currentUser,
  currentGroup,
  notifications,
  onSelectNotification,
  onMarkAllRead,
  onToggleMuteCurrentGroup,
}) => {
  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const isCurrentGroupMuted =
    currentGroup && currentUser.mutedGroupIds?.includes(currentGroup.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end bg-black/30 backdrop-blur-[1px] p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[82vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl overflow-hidden mt-12"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              مرکز اعلان‌های رویداد ({currentUser.displayName})
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-[11px] font-semibold text-teal-700 dark:text-teal-400 flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>خواندن همه</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Per-Group Mute Toggle Bar */}
        {currentGroup && (
          <div className="px-4 py-2.5 bg-stone-50 dark:bg-slate-800/60 border-b border-stone-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300 truncate">
              وضعیت اعلان گروه «{currentGroup.name}»:
            </span>
            <button
              type="button"
              onClick={() => onToggleMuteCurrentGroup(currentGroup.id)}
              className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 shrink-0 transition-colors ${
                isCurrentGroupMuted
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isCurrentGroupMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>بی‌صدا شده (فعال‌سازی مجدد)</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>فعال (بی‌صدا کردن این گروه)</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto divide-y divide-stone-100 dark:divide-slate-800">
          {notifications.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <BellOff className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                هیچ اعلانی برای این حساب ثبت نشده است
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                هرگاه سایر اعضای متصل در گروه‌های مشترک شما هزینه‌ای ثبت یا ویرایش کنند، در اینجا مطلع می‌شوید.
              </p>
            </div>
          ) : (
            notifications.map((notif) => (
              <button
                key={notif.id}
                type="button"
                onClick={() => onSelectNotification(notif)}
                className={`w-full text-right p-4 flex items-start gap-3 transition-colors hover:bg-stone-50 dark:hover:bg-slate-800/50 ${
                  !notif.isRead
                    ? 'bg-teal-50/40 dark:bg-teal-950/20'
                    : 'bg-white dark:bg-slate-900'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    notif.eventType === 'member_joined'
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                      : 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400'
                  }`}
                >
                  {notif.eventType === 'member_joined' ? (
                    <UserPlus className="w-4 h-4" />
                  ) : (
                    <Receipt className="w-4 h-4" />
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {notif.title}
                    </span>
                    {!notif.isRead && (
                      <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 shrink-0">
                        جدید
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {stripDiscriminatorTag(notif.message)}
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                    <span>گروه: {notif.groupName}</span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {formatPersianDateTime(notif.createdAt)}
                    </span>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
