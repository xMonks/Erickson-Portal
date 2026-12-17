import React from 'react';
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Mail,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { BentoCard, BentoGrid } from '@/components/ui/bento-grid';
import { AnimatedList } from '@/components/ui/animated-list';
import { Marquee } from '@/components/ui/marquee';
import type { PortalView } from './Sidebar';
import type {
  NotificationKind,
  PortalNotification,
  UpcomingMilestonePreview,
} from '../utils/usePortalNotifications';
import { formatYmdReadable } from '../shared/journeySchedule';

export function NotificationKindIcon({
  kind,
  className = 'w-4 h-4 text-white',
}: {
  kind: NotificationKind;
  className?: string;
}) {
  switch (kind) {
    case 'payment':
      return <CreditCard className={className} />;
    case 'email':
      return <Mail className={className} />;
    case 'reminder':
      return <BellRing className={className} />;
    case 'alert':
      return <Bell className={className} />;
    case 'milestone':
      return <CheckCircle2 className={className} />;
    case 'enrollment':
      return <UserPlus className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

export function MagicNotificationItem({
  item,
  onClick,
  unread,
}: {
  item: PortalNotification;
  onClick?: () => void;
  unread?: boolean;
}) {
  return (
    <figure
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        'relative mx-auto min-h-fit w-full max-w-[540px] cursor-pointer overflow-hidden rounded-2xl p-3.5',
        'transition-all duration-200 ease-in-out hover:scale-[101%] border',
        unread
          ? 'border-blue-200 bg-blue-50/40 shadow-xs'
          : 'border-slate-200/75 bg-slate-50/50 hover:bg-white shadow-2xs'
      )}
    >
      <div className="flex flex-row items-center gap-3">
        <div
          className="flex size-9 shrink-0 items-center justify-center rounded-xl shadow-xs"
          style={{ backgroundColor: item.iconBg }}
        >
          <NotificationKindIcon kind={item.kind} className="w-4 h-4 text-white" />
        </div>
        <div className="flex flex-col overflow-hidden min-w-0 flex-1">
          <figcaption className="flex flex-row items-center whitespace-pre text-xs sm:text-sm font-bold text-slate-900">
            <span className="truncate">{item.name}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="text-[11px] font-semibold text-slate-400 shrink-0 font-mono">
              {item.timeLabel}
            </span>
            {unread && (
              <span className="ml-2 w-2 h-2 rounded-full bg-blue-600 shrink-0" />
            )}
          </figcaption>
          <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
            {item.description}
          </p>
        </div>
      </div>
    </figure>
  );
}

interface NotificationBentoSectionProps {
  notifications: PortalNotification[];
  upcomingMilestones: UpcomingMilestonePreview[];
  unreadCount: number;
  lastSeenMs: number;
  onNavigate?: (view: PortalView) => void;
  onMarkAllRead?: () => void;
}

export default function NotificationBentoSection({
  notifications,
  upcomingMilestones,
  unreadCount,
  lastSeenMs,
  onNavigate,
  onMarkAllRead,
}: NotificationBentoSectionProps) {
  const displayItems: PortalNotification[] =
    notifications.length > 0
      ? notifications.slice(0, 8)
      : [
          {
            id: 'fallback-ready',
            kind: 'system',
            name: 'Live notifications active',
            description: 'Payments, enrollments, emails & -2d reminders appear here in real time.',
            timeLabel: 'Now',
            timestampMs: Date.now(),
            iconBg: '#1E86FF',
            targetView: 'journey',
          },
        ];

  const previewCards: UpcomingMilestonePreview[] =
    upcomingMilestones.length > 0
      ? upcomingMilestones.slice(0, 5)
      : [
          {
            id: 'preview-1',
            title: 'Create WhatsApp Cohort Group',
            batchName: 'Cohort Pre-Launch',
            targetYmd: '',
            reminderYmd: null,
            phaseLabel: 'Pre-Engagement',
            description: 'Track cohort launch timelines and automatic email reminders.',
          },
          {
            id: 'preview-2',
            title: 'Send Welcome Email',
            batchName: 'Cohort Pre-Launch',
            targetYmd: '',
            reminderYmd: null,
            phaseLabel: 'Pre-Engagement',
            description: 'Dispatch welcome kit, Zoom link, and 16-session invites.',
          },
          {
            id: 'preview-3',
            title: 'Metaphor Diaries',
            batchName: 'During Training',
            targetYmd: '',
            reminderYmd: null,
            phaseLabel: 'During Training',
            description: 'Email Gratitude / Metaphor Diaries directly from Journey.',
          },
        ];

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
            <Bell className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-950">
              Live Portal Notifications &amp; Upcoming Schedule
            </h3>
            <p className="text-xs text-slate-500">
              Real-time cohort events, enrollments, email dispatches &amp; -2d checklist reminders
            </p>
          </div>
        </div>
        {unreadCount > 0 && onMarkAllRead && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer transition-colors shadow-2xs"
          >
            Mark {unreadCount} Read
          </button>
        )}
      </div>

      <BentoGrid className="lg:grid-cols-3 auto-rows-[23.5rem]">
        {/* Left Card: Upcoming Milestones & Reminders (Matches Dark Navy Coaching Footprint theme) */}
        <BentoCard
          variant="dark"
          badge="Auto -2d Queue"
          name="Upcoming Milestones"
          className="col-span-3 lg:col-span-1"
          Icon={CalendarClock}
          description="Scheduled checklist targets & -2 day reminders synced across batches."
          href="#journey"
          cta="Open Journey"
          onCtaClick={onNavigate ? () => onNavigate('journey') : undefined}
          background={
            <>
              <div className="absolute -top-12 -right-12 w-40 h-40 bg-blue-500/15 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute top-6 inset-x-0 [mask-image:linear-gradient(to_top,transparent_12%,#000_92%)] overflow-hidden">
                <Marquee pauseOnHover className="[--duration:22s] [--gap:0.75rem] py-1">
                  {previewCards.map((m) => (
                    <figure
                      key={m.id}
                      className={cn(
                        'relative w-48 shrink-0 cursor-pointer overflow-hidden rounded-2xl border p-3.5',
                        'border-white/10 bg-white/[0.06] hover:bg-white/[0.12] backdrop-blur-sm',
                        'transition-all duration-300 ease-out'
                      )}
                      onClick={() => onNavigate?.('journey')}
                    >
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-300 truncate">
                            {m.batchName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-400/15 text-amber-300 text-[9px] font-bold border border-amber-400/20 shrink-0">
                            -2d
                          </span>
                        </div>
                        <figcaption className="text-xs font-bold text-white line-clamp-2 leading-snug">
                          {m.title}
                        </figcaption>
                        <p className="text-[11px] text-slate-300/90 leading-snug line-clamp-2 mt-0.5 font-mono">
                          {m.targetYmd
                            ? `Due ${formatYmdReadable(m.targetYmd)}${
                                m.reminderYmd ? `\nRem ${formatYmdReadable(m.reminderYmd)}` : ''
                              }`
                            : m.description}
                        </p>
                      </div>
                    </figure>
                  ))}
                </Marquee>
              </div>
            </>
          }
        />

        {/* Right Card: Portal-Themed Notifications Card with Magic UI AnimatedList */}
        <BentoCard
          variant="light"
          badge="Real-Time Feed"
          name="Notifications"
          className="col-span-3 lg:col-span-2"
          Icon={Bell}
          description="Live stream of enrollments, payments, welcome & resource emails, and reminders."
          href="#notifications"
          cta="Open Journey & Alerts"
          onCtaClick={onNavigate ? () => onNavigate('journey') : undefined}
          background={
            <div className="absolute right-0 top-4 h-[250px] w-full overflow-hidden px-5 sm:px-8 pt-1 border-none transition-all duration-300 ease-out [mask-image:linear-gradient(to_top,transparent_8%,#000_90%)]">
              <AnimatedList delay={180} reverseOrder={false} className="gap-2.5">
                {displayItems.map((item) => (
                  <MagicNotificationItem
                    key={item.id}
                    item={item}
                    unread={item.timestampMs > lastSeenMs}
                    onClick={() => onNavigate?.(item.targetView)}
                  />
                ))}
              </AnimatedList>
            </div>
          }
        />
      </BentoGrid>
    </section>
  );
}
