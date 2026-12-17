import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Sparkles,
  X,
} from 'lucide-react';
import { PortalView } from './Sidebar';

export interface PlatformWalkthroughProps {
  isOpen: boolean;
  onClose: () => void;
  currentView: PortalView;
  onNavigate: (view: PortalView) => void;
  isAdmin: boolean;
  allowedViews?: PortalView[];
  currentUser: string;
}

interface SpotlightStep {
  id: string;
  title: string;
  category: 'Navigation' | 'Intelligence' | 'Operations' | 'System';
  targetView?: PortalView;
  selector: string;
  adminOnly?: boolean;
  requiresNonAdmin?: boolean;
  requiresUnrestricted?: boolean;
  summary: string;
  highlights: string[];
  example: string;
}

const SPOTLIGHT_STEPS: SpotlightStep[] = [
  {
    id: 'sidebar-nav',
    title: 'Sidebar & Role-Based Navigation',
    category: 'Navigation',
    selector: '[data-tour="sidebar-nav"]',
    summary:
      'Switch between analytics, operations, and system modules. Press Ctrl+B anytime to collapse or expand the sidebar.',
    highlights: [
      'Admins see all 10 tabs including Developer Config; Global/Client Partners see 9 tabs.',
      'Scoped users (sheena & savneet) see Participants, Journey, and Mentoring with live participant count.',
    ],
    example:
      'Example: Click "Journey" or "Mentoring" in this highlighted sidebar to jump directly to Batch 69 cohorts.',
  },
  {
    id: 'header-notifications',
    title: 'Real-Time Notification Bell',
    category: 'Navigation',
    selector: '[data-tour="header-notifications"]',
    summary:
      'Live alert center synced to Firestore activityLogs, upcoming -2d journey reminders, and participant updates.',
    highlights: [
      'Automatically filters notifications to only the tabs your role can open.',
      'Includes unread badge count, Mark all read, and click-to-jump navigation.',
    ],
    example:
      'Example: Click the bell to spot a "-2d Checklist Reminder" for Batch 69 and jump straight into Journey.',
  },
  {
    id: 'header-raise-request',
    title: 'Raise a Request & Feedback Button',
    category: 'Navigation',
    requiresNonAdmin: true,
    selector: '[data-tour="header-raise-request"]',
    summary:
      'Submit suggestions, new feature ideas, UI feedback, or bug reports straight to the Admin team and track their live resolution.',
    highlights: [
      'Available to every team member (non-admin accounts) from both the Header and Sidebar.',
      'Track Admin responses and status updates (Pending -> In Progress -> Resolved) inside My Requests.',
    ],
    example:
      'Example: Click "Raise a Request", pick Mentoring, request an extra filter, and see Admin updates under My Requests.',
  },
  {
    id: 'header-quick-actions',
    title: 'Quick Actions Drawer (Ctrl+K)',
    category: 'Navigation',
    selector: '[data-tour="header-quick-actions"]',
    requiresUnrestricted: true,
    summary:
      'Global command drawer accessible from any screen to enroll participants, send welcome emails, or share resources without leaving your current tab.',
    highlights: [
      'Add Participant manually or with AI text extraction.',
      'Send Welcome Emails or Resource Templates in a slide-over drawer.',
    ],
    example:
      'Example: Press Ctrl+K while reviewing Dashboard stats to immediately email a new Batch 69 client.',
  },
  {
    id: 'dashboard-filters',
    title: 'Dashboard Filters & Executive KPIs',
    category: 'Intelligence',
    targetView: 'dashboard',
    selector: '[data-tour="dashboard-filters"]',
    summary:
      'Slice the entire Program Insights Dashboard dynamically by Year, Quarter, Batch, or Program category.',
    highlights: [
      'Updates Enrolled Leaders, ACC/PCC counts, Industry, Cities, Gender, Lead Sources & Partner charts.',
      'Includes Show All Cities and Show All Batches drill-downs below.',
    ],
    example:
      'Example: Set Year = 2026 and Batch = Batch 68 to inspect Google Ads vs Form Submission enrollment share.',
  },
  {
    id: 'dashboard-bento',
    title: 'Live Bento Notifications & Milestones Grid',
    category: 'Intelligence',
    targetView: 'dashboard',
    selector: '[data-tour="dashboard-bento"]',
    summary:
      'Magic UI Bento Grid displaying rolling Upcoming -2d Milestones alongside real-time portal notifications.',
    highlights: [
      'Left card queues upcoming pre-launch and mentoring reminders sorted by nearest trigger date.',
      'Right card animates live enrollments, email dispatches, and edits.',
    ],
    example:
      'Example: Check the Upcoming Milestones marquee to see when Batch 69 calendar invite reminders trigger.',
  },
  {
    id: 'si-header',
    title: 'Summary Intelligence (SI) & Lead Owner CSV',
    category: 'Intelligence',
    targetView: 'si',
    selector: '[data-tour="si-header"]',
    summary:
      'Analyze TASC Essentials vs TASC Advanced cohorts, batch seat capacity, and Lead Owner conversion metrics.',
    highlights: [
      'Filter by Financial Year, Quarter, or Program track.',
      'Export formatted Lead Owner Yearly Reports directly to CSV.',
    ],
    example:
      'Example: Filter FY 2026–27 and click "Export Lead Owner CSV" to download Rejna Balan & Saurav Tiwari totals.',
  },
  {
    id: 'targets-header',
    title: 'Targets & ROI Pacing',
    category: 'Intelligence',
    targetView: 'targets',
    selector: '[data-tour="targets-header"]',
    summary:
      'Track annual seat & INR revenue goals across TASC Essentials, TASC Advanced, Weekend Essentials, and Add-ons.',
    highlights: [
      'Live attainment bars recalculate automatically as Firestore participants convert.',
      'Spot seat gaps early across quarters and client partners.',
    ],
    example:
      'Example: Compare converted Batch 69 learners against Q1 2027 seat capacity targets before launch.',
  },
  {
    id: 'ai-tabs',
    title: 'AI Ingestion & Gemini Copilot Chat',
    category: 'Intelligence',
    targetView: 'ai',
    selector: '[data-tour="ai-tabs"]',
    summary:
      'Switch between pasting unstructured text to create participants and chatting directly with your database using Gemini AI.',
    highlights: [
      'Add Participant via AI: extracts Name, Email, Mobile, Company, Role, Owner & Batch from WhatsApp/email text.',
      'Interactive Copilot Chat: answers cohort/industry/credential queries in formatted markdown.',
    ],
    example:
      'Example: Paste "Soniya S K, HSBC, 9535829289, soniyaagouraab@gmail.com, Batch 69" -> preview & save in 1 click.',
  },
  {
    id: 'participants-toolbar',
    title: 'Participants Toolbar: AI Add, CSV & Exports',
    category: 'Operations',
    targetView: 'participants',
    selector: '[data-tour="participants-toolbar"]',
    summary:
      'Add learners manually or via AI, import bulk CSV rosters with create/update controls, and export filtered Excel sheets.',
    highlights: [
      'Add with AI modal parses lead text or tables cleanly.',
      'Search, batch filter, sort columns, and run Bulk Edit / Email / Calendar Invite / Delete when checkboxes are selected.',
    ],
    example:
      'Example: Filter to Batch 69 -> click "Import CSV" to add Soniya, Megha, Nilesh & Antara at once.',
  },
  {
    id: 'participants-table',
    title: 'Participant Cards, Inline Edits & Coaching Hours',
    category: 'Operations',
    targetView: 'participants',
    selector: '[data-tour="participants-table"]',
    summary:
      'Click any row to open the Participant Card where every field has an inline edit icon—including numeric-only Coaching Hours.',
    highlights: [
      'Coaching Hours strictly validates non-negative numbers.',
      'Includes Photo upload, LinkedIn link capture, Welcome Email send, and Calendar Invite dispatch.',
    ],
    example:
      'Example: Click Nilesh Jain -> click the edit pencil on Coaching Hours -> enter "12" and save (logged automatically).',
  },
  {
    id: 'journey-countdown',
    title: 'Journey Launch Timers & Batch Dates',
    category: 'Operations',
    targetView: 'journey',
    selector: '[data-tour="journey-countdown"]',
    summary:
      'Track Upcoming vs Launched batches, edit Start & End Dates, and monitor live T-7d Welcome/Calendar countdowns.',
    highlights: [
      'Start Date auto-sets the 1-Week Pre-Launch trigger (-7d); End Date auto-sets Mentoring Start (+30d).',
      'No-date historical cohorts stay neatly categorized under Launched.',
    ],
    example:
      'Example: Batch 69 Start 21 Jan 2027 & End 14 Feb 2027 -> Trigger opens 14 Jan 2027, Mentoring starts 16 Mar 2027.',
  },
  {
    id: 'journey-map',
    title: '27-Step Island Map, Checklist & -2d Cron Reminders',
    category: 'Operations',
    targetView: 'journey',
    selector: '[data-tour="journey-map"]',
    summary:
      'Switch between the draggable 27-step Island Map and Checklist Cards across Pre (6), During (7), Post (2) & Mentoring/ACC (12).',
    highlights: [
      'Includes Mark Complete + Unmark/Undo, custom notes, and matched Resource Send buttons (e.g. Metaphor Diaries).',
      'Vercel Schedules automatically emails -2d reminders to karan.verma@xmonks.com before each target date.',
    ],
    example:
      'Example: On Step 13 (Metaphor Diaries), click "Send Email" to launch the exact template, or mark & unmark steps.',
  },
  {
    id: 'mentoring-subtabs',
    title: 'Mentoring Workspace: Manage, Attendance & Reports',
    category: 'Operations',
    targetView: 'mentoring',
    selector: '[data-tour="mentoring-subtabs"]',
    summary:
      'Standalone mentoring center with 3 focused sub-tabs plus one-click Full Mentoring Report CSV export.',
    highlights: [
      'Manage: Cohort pairings, Deliverables, Recording/Transcript checks, Oral Assessment & Step 27 ACC Completion.',
      'Attendance: S1–S9 live matrix (Present/Absent/Late/Excused) + notes · Reports: S1–S9 BarChart & Credential Funnel.',
    ],
    example:
      'Example: Switch to "Attendance" to bulk-mark S1 Present, then check "Reports" to export Batch 69 full mentoring CSV.',
  },
  {
    id: 'mentoring-groups-card',
    title: 'Mentoring Groups, Exceptions, Delete & Sat/Sun PDF',
    category: 'Operations',
    targetView: 'mentoring',
    selector: '[data-tour="mentoring-groups-card"]',
    summary:
      'Build even-numbered cohorts (min 10), opt-out exclusions, cross-batch inclusions, delete groups, and export branded PDFs.',
    highlights: [
      'Validates 1x Coach & 1x Coachee per participant (max 2), supports Saturday Only / Sunday Only / Sat & Sun PDF schedules.',
      'Delete any group right from the group pill or Delete button, or search previous batches to include carryover learners.',
    ],
    example:
      'Example: Exclude 1 learner, include a Batch 67 carryover coach, pick "Saturday Only", export Schedule PDF, or delete Group A.',
  },
  {
    id: 'welcome-email-section',
    title: 'Welcome Email Onboarding & Zoom Button',
    category: 'Operations',
    targetView: 'email',
    selector: '[data-tour="welcome-email-section"]',
    summary:
      'Send official TASC Welcome Packages with live HTML preview, sender choice, and embedded Zoom Joining Button.',
    highlights: [
      'Supports Gaurav Arora or Saurav Tiwari sender profiles, CC support, and instant Test Email verification.',
      'Automatically inserts active batch dates, timings, and Zoom credentials from Developer Config.',
    ],
    example:
      'Example: Enter client name & email -> click "Preview Email" to verify the Zoom Joining Button -> click Send.',
  },
  {
    id: 'resources-templates',
    title: 'Resources Library & Delivery Reports',
    category: 'Operations',
    targetView: 'resources',
    selector: '[data-tour="resources-templates"]',
    summary:
      'Select from rich HTML templates (Mentoring Communication, Metaphor Diaries, Thank-You Note, CKA/ACC) and batch-send cleanly.',
    highlights: [
      'Filter recipients by batch, preview rendered HTML, or customize template content in-place.',
      'Every dispatch records recipient-level status logs with Export Report CSV.',
    ],
    example:
      'Example: Pick "Mentoring Communication" -> select Batch 69 -> click Send & download Delivery Report CSV.',
  },
  {
    id: 'budget-header',
    title: 'Budget & Marketing ROI Tracker',
    category: 'Operations',
    targetView: 'budget',
    selector: '[data-tour="budget-header"]',
    summary:
      'Monitor ad platform spend, log monthly transactions, map budgets to batches for true Cost-Per-Enrollment, and export CSVs.',
    highlights: [
      'Includes Analytics, ROI attribution, and Transactions sub-tabs.',
      'Export Ads_Budget_Report CSV for accounting by month or all time.',
    ],
    example:
      'Example: Log Jan 2027 Google Ads spend -> check ROI tab for Batch 69 cost per seat -> Export CSV.',
  },
  {
    id: 'requests-desk',
    title: 'Admin User Requests & Resolution Desk',
    category: 'System',
    targetView: 'requests',
    adminOnly: true,
    selector: '[data-tour="sidebar-nav"]',
    summary:
      'Admin-only tab in the Sidebar System group to review, respond to, resolve, or export all feedback & feature requests submitted by users.',
    highlights: [
      'Filter by status (Pending, In Progress, Resolved, Dismissed), request type, or submitter.',
      'Add an Admin Resolution Note visible back to the requester and export CSV reports.',
    ],
    example:
      'Example: Open "User Requests", respond to sheena\'s suggestion with a timeline note, and click "Resolve".',
  },
  {
    id: 'developer-tabs',
    title: 'Developer Config & Real-Time Activity Log',
    category: 'System',
    targetView: 'developer',
    adminOnly: true,
    selector: '[data-tour="developer-tabs"]',
    summary:
      'Admin-only configuration hub for course schedules, Gmail SMTP passwords, batches, Zoho CRM OAuth, Gemini API key, and Activity Log.',
    highlights: [
      'Test Gmail App Passwords & Zoho CRM lead sync directly from the browser.',
      'Activity Log records every user login, edit, Coaching Hours change, email send, and mentoring group update live.',
    ],
    example:
      'Example: Open "Activity Log" to audit which user edited Megha Vasudevan or deleted a mentoring group.',
  },
];

interface HighlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export default function PlatformWalkthrough({
  isOpen,
  onClose,
  currentView,
  onNavigate,
  isAdmin,
  allowedViews,
  currentUser,
}: PlatformWalkthroughProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<HighlightRect | null>(null);
  const [viewport, setViewport] = useState({ w: 1280, h: 720 });

  const steps = useMemo(() => {
    return SPOTLIGHT_STEPS.filter((step) => {
      if (step.adminOnly && !isAdmin) return false;
      if (step.requiresNonAdmin && isAdmin) return false;
      if (step.requiresUnrestricted && allowedViews) return false;
      if (step.targetView && allowedViews && !allowedViews.includes(step.targetView)) return false;
      return true;
    });
  }, [isAdmin, allowedViews]);

  const safeIndex = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const activeStep = steps[safeIndex];

  // Track viewport size for smart popover placement
  useEffect(() => {
    const syncViewport = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  // When walkthrough opens, jump cleanly to the step matching currentView (or start at 0)
  useEffect(() => {
    if (!isOpen) return;
    const matchIdx = steps.findIndex((s) => s.targetView === currentView);
    setStepIndex(matchIdx >= 0 ? matchIdx : 0);
  }, [isOpen]);

  // Ensure the portal navigates to the active step's live view
  useEffect(() => {
    if (!isOpen || !activeStep?.targetView) return;
    if (currentView !== activeStep.targetView) {
      onNavigate(activeStep.targetView);
    }
  }, [isOpen, activeStep, currentView, onNavigate]);

  // Measure target element & keep highlight synced on scroll/resize/DOM mount
  const measureTarget = useCallback(
    (scrollIntoViewIfNeeded: boolean) => {
      if (!isOpen || !activeStep) {
        setRect(null);
        return false;
      }
      const el = document.querySelector(activeStep.selector) as HTMLElement | null;
      if (!el) {
        setRect(null);
        return false;
      }

      if (scrollIntoViewIfNeeded) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }

      const box = el.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) {
        setRect(null);
        return false;
      }

      const pad = 8;
      setRect({
        top: Math.max(4, box.top - pad),
        left: Math.max(4, box.left - pad),
        width: Math.min(window.innerWidth - 8, box.width + pad * 2),
        height: box.height + pad * 2,
      });
      return true;
    },
    [isOpen, activeStep]
  );

  useEffect(() => {
    if (!isOpen || !activeStep) return;

    // Wait briefly when tabs mount, then scroll once & continuously track rect
    let attempts = 0;
    let scrolledOnce = false;
    const retryTimer = window.setInterval(() => {
      attempts++;
      const found = measureTarget(!scrolledOnce);
      if (found) {
        scrolledOnce = true;
        // Re-measure after smooth scroll settles
        window.setTimeout(() => measureTarget(false), 320);
        window.clearInterval(retryTimer);
      } else if (attempts >= 12) {
        window.clearInterval(retryTimer);
      }
    }, 100);

    const onSync = () => measureTarget(false);
    window.addEventListener('scroll', onSync, true);
    window.addEventListener('resize', onSync);

    return () => {
      window.clearInterval(retryTimer);
      window.removeEventListener('scroll', onSync, true);
      window.removeEventListener('resize', onSync);
    };
  }, [isOpen, activeStep, currentView, measureTarget]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        setStepIndex((i) => Math.min(steps.length - 1, i + 1));
      }
      if (e.key === 'ArrowLeft') {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, steps.length, onClose]);

  if (!isOpen || !activeStep) return null;

  // Compute smart non-overlapping popover coordinates beside the highlighted element
  const cardWidth = Math.min(410, viewport.w - 24);
  const estimatedCardHeight = 355;
  const gap = 14;

  let popoverStyle: React.CSSProperties;
  if (!rect) {
    popoverStyle = {
      bottom: 20,
      right: 20,
      width: cardWidth,
    };
  } else if (rect.left < 280 && rect.left + rect.width + gap + cardWidth <= viewport.w - 12) {
    // Sidebar / left-edge elements -> place cleanly to the right
    popoverStyle = {
      top: Math.max(16, Math.min(viewport.h - estimatedCardHeight - 16, rect.top)),
      left: rect.left + rect.width + gap,
      width: cardWidth,
    };
  } else if (rect.top + rect.height + gap + estimatedCardHeight <= viewport.h - 12) {
    // Prefer below the spotlighted section
    popoverStyle = {
      top: rect.top + rect.height + gap,
      left: Math.max(12, Math.min(viewport.w - cardWidth - 12, rect.left)),
      width: cardWidth,
    };
  } else if (rect.top - gap - estimatedCardHeight >= 12) {
    // Above the spotlighted section
    popoverStyle = {
      top: rect.top - gap - estimatedCardHeight,
      left: Math.max(12, Math.min(viewport.w - cardWidth - 12, rect.left)),
      width: cardWidth,
    };
  } else {
    // Tall spotlighted section (e.g. full table/map) -> anchor cleanly in bottom-right corner
    popoverStyle = {
      bottom: 18,
      right: 18,
      width: cardWidth,
    };
  }

  return (
    <div className="fixed inset-0 z-50 pointer-events-none">
      {/* Transparent dim backdrop when no target rect exists yet, or cutout spotlight when rect exists */}
      {!rect ? (
        <div className="fixed inset-0 bg-slate-950/45 pointer-events-auto" onClick={onClose} />
      ) : (
        <motion.div
          animate={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
          transition={{ type: 'spring', stiffness: 320, damping: 32 }}
          className="fixed rounded-2xl border-2 border-blue-500 ring-4 ring-blue-400/35 shadow-[0_0_0_9999px_rgba(15,23,42,0.55)] pointer-events-none"
        >
          <span className=" -top-3 left-3 absolute px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-extrabold uppercase tracking-wider shadow-sm inline-flex items-center gap-1">
            <Sparkles className="w-2.5 h-2.5" />
            Step {safeIndex + 1} Highlighted
          </span>
        </motion.div>
      )}

      {/* Floating On-Screen Callout Popover */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeStep.id}
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.16 }}
          style={popoverStyle}
          className="fixed pointer-events-auto rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-28px)]"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Compass className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-300 truncate">
                {activeStep.category} · {safeIndex + 1} / {steps.length}
              </span>
              {allowedViews && (
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-semibold text-slate-200 shrink-0">
                  {currentUser}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Exit walkthrough"
              className="p-1 rounded-lg hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 space-y-3 overflow-y-auto">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
                {activeStep.title}
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{activeStep.summary}</p>
            </div>

            <ul className="space-y-1.5">
              {activeStep.highlights.map((item, idx) => (
                <li
                  key={idx}
                  className="text-[11px] text-slate-700 flex items-start gap-1.5 leading-relaxed"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="rounded-xl bg-indigo-50/80 border border-indigo-200/80 px-3 py-2.5">
              <p className="text-[11px] font-semibold text-indigo-950 leading-relaxed">
                {activeStep.example}
              </p>
            </div>
          </div>

          {/* Footer Controls */}
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
            <select
              aria-label="Jump to walkthrough step"
              value={safeIndex}
              onChange={(e) => setStepIndex(Number(e.target.value))}
              className="max-w-[140px] px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer focus:outline-none"
            >
              {steps.map((s, idx) => (
                <option key={s.id} value={idx}>
                  {idx + 1}. {s.title}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeIndex <= 0}
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Prev
              </button>

              {safeIndex < steps.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  Next
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Finish
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
