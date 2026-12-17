import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, ExternalLink, X } from 'lucide-react';
import { AnimatedList } from '@/components/ui/animated-list';
import type { PortalView } from './Sidebar';
import type { PortalNotification } from '../utils/usePortalNotifications';
import { NotificationKindIcon } from './NotificationBentoSection';

interface NotificationBellMenuProps {
  notifications: PortalNotification[];
  unreadCount: number;
  lastSeenMs: number;
  isAdmin: boolean;
  allowedViews?: PortalView[];
  onMarkAllRead: () => void;
  onNavigate: (view: PortalView) => void;
}

export default function NotificationBellMenu({
  notifications,
  unreadCount,
  lastSeenMs,
  isAdmin,
  allowedViews,
  onMarkAllRead,
  onNavigate,
}: NotificationBellMenuProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'alerts' | 'activity'>('all');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const filtered = useMemo(() => {
    if (filter === 'alerts') {
      return notifications.filter((n) => n.isAlert || n.kind === 'reminder' || n.kind === 'alert');
    }
    if (filter === 'activity') {
      return notifications.filter((n) => !n.isAlert);
    }
    return notifications;
  }, [notifications, filter]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        title="Notifications"
        className={`relative inline-flex items-center justify-center w-10 h-10 rounded-xl border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
          open
            ? 'bg-blue-50 border-blue-300 text-blue-700'
            : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-600 hover:text-slate-900'
        }`}
      >
        <Bell className="w-4.5 h-4.5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[340px] sm:w-[410px] rounded-3xl bg-white border border-slate-200 shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <h4 className="text-sm font-bold text-slate-900">Notifications</h4>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-extrabold">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-4 py-2 border-b border-slate-100 flex items-center gap-1.5">
            {([
              { id: 'all', label: `All (${notifications.length})` },
              {
                id: 'alerts',
                label: `Alerts (${notifications.filter((n) => n.isAlert || n.kind === 'reminder' || n.kind === 'alert').length})`,
              },
              { id: 'activity', label: 'Activity' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="max-h-[380px] overflow-y-auto p-3 custom-scrollbar bg-slate-50/40">
            {filtered.length === 0 ? (
              <div className="py-10 text-center space-y-1.5">
                <Bell className="w-6 h-6 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-500">All caught up</p>
                <p className="text-[11px] text-slate-400">
                  No notifications in this category right now.
                </p>
              </div>
            ) : (
              <AnimatedList immediate reverseOrder={false} className="gap-2">
                {filtered.slice(0, 15).map((item) => {
                  const isUnread = item.timestampMs > lastSeenMs;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNavigate(item.targetView);
                        setOpen(false);
                      }}
                      className={`w-full text-left p-3 rounded-2xl border transition-all flex items-start gap-3 cursor-pointer ${
                        isUnread
                          ? 'bg-white border-blue-200 shadow-xs hover:border-blue-300'
                          : 'bg-white/90 border-slate-200/80 hover:border-slate-300'
                      }`}
                    >
                      <div
                        className="flex size-9 shrink-0 items-center justify-center rounded-xl shadow-2xs mt-0.5"
                        style={{ backgroundColor: item.iconBg }}
                      >
                        <NotificationKindIcon kind={item.kind} className="w-4 h-4 text-white" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {item.name}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                            {item.timeLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
                          {item.description}
                        </p>
                      </div>
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1.5" />
                      )}
                    </button>
                  );
                })}
              </AnimatedList>
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex items-center justify-between gap-2">
            {(!allowedViews || allowedViews.includes('journey')) && (
              <button
                type="button"
                onClick={() => {
                  onNavigate('journey');
                  setOpen(false);
                }}
                className="text-[11px] font-bold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
              >
                Open Journey Map <ExternalLink className="w-3 h-3" />
              </button>
            )}
            {isAdmin && !allowedViews && (
              <button
                type="button"
                onClick={() => {
                  onNavigate('developer');
                  setOpen(false);
                }}
                className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer ml-auto"
              >
                Full Activity Log <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
