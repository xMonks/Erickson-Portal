import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coins,
  Compass,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Filter,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Lock,
  Mail,
  Maximize2,
  Play,
  Search,
  Send,
  Shield,
  Sparkles,
  Target,
  Trash2,
  UserCheck,
  Users,
  Video,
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

interface WalkthroughFeature {
  title: string;
  detail: string;
  badge?: string;
}

interface WalkthroughExample {
  scenario: string;
  steps: string[];
  outcome: string;
}

interface WalkthroughModule {
  id: string;
  title: string;
  subtitle: string;
  category: 'Essentials' | 'Intelligence' | 'Operations' | 'System';
  targetView?: PortalView;
  adminOnly?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
  summary: string;
  features: WalkthroughFeature[];
  example: WalkthroughExample;
}

const WALKTHROUGH_MODULES: WalkthroughModule[] = [
  {
    id: 'overview',
    title: 'Navigation, Roles & Live Alerts',
    subtitle: 'Role scopes, notification bell, quick actions & shortcuts',
    category: 'Essentials',
    icon: Compass,
    accentColor: 'blue',
    summary:
      'Your sidebar and header adapt automatically to your account permissions while keeping live notifications, batch counts, and one-click actions always within reach.',
    features: [
      {
        title: 'Role-Based Access Scopes',
        detail:
          'Master Admin (admin / marketing@xmonks.com) sees all 10 tabs including Developer Config. Global users (Sheena, Vikram) see 9 tabs. Operations-scoped users (sheena, savneet) see Participants, Journey, and Mentoring.',
        badge: 'Auth',
      },
      {
        title: 'Header Notification Bell',
        detail:
          'Combines live activityLogs, upcoming -2d journey reminders, and participant updates scoped to your allowed tabs, with unread badges and Mark all read.',
        badge: 'Real-Time',
      },
      {
        title: 'Quick Actions Drawer (Ctrl+K)',
        detail:
          'Available to non-restricted users to immediately Add Participants (Form or AI), dispatch Welcome Emails, or send Resource Templates from any screen.',
        badge: 'Shortcut',
      },
      {
        title: 'Collapsible Sidebar (Ctrl+B)',
        detail:
          'Toggle between full labeled navigation and compact icon rail on desktop, or open the slide-over drawer on mobile.',
      },
    ],
    example: {
      scenario: 'Log in as "savneet" vs "admin" and jump straight to an upcoming batch alert',
      steps: [
        'Sign in with username "savneet" (password "savneet@123") -> Portal opens directly on Participants with only Participants, Journey & Mentoring visible.',
        'Click the top-right Notification Bell -> see only alerts relevant to your 3 allowed tabs (e.g., Batch 69 -2d checklist reminders or mentoring updates).',
        'Click any notification item -> Portal marks it read and jumps straight to that target view.',
      ],
      outcome: 'Zero clutter for operations staff and full cross-system visibility for admins.',
    },
  },
  {
    id: 'dashboard',
    title: 'Program Insights Dashboard',
    subtitle: 'Cohort KPIs, credential progress, demographics & live Bento grid',
    category: 'Intelligence',
    targetView: 'dashboard',
    icon: LayoutDashboard,
    accentColor: 'blue',
    summary:
      'Executive overview of enrolled leaders across all batches with interactive charts, multi-dimension filters, and a Magic UI live notification & upcoming milestone Bento Grid.',
    features: [
      {
        title: 'Multi-Filter Control Bar',
        detail:
          'Slice all charts and KPIs dynamically by Year, Quarter, Batch number, or Program type (TASC Essentials, TASC Advanced, ACC/PCC).',
      },
      {
        title: 'Credential & Footprint KPIs',
        detail:
          'Animated NumberTicker cards for Enrolled Leaders, Unique Cities, Industry Sectors, ACC Credentials, PCC Credentials, and Pathway to ACC.',
        badge: 'Animated',
      },
      {
        title: 'Demographic & Channel Charts',
        detail:
          'Visual charts for Batch Enrollment Trends, Industry Representation, Geographic Reach (with Show All Cities toggle), Gender Balance, Lead Source Analytics, and Client Partner Distribution.',
      },
      {
        title: 'Live Notifications & Upcoming Milestones Bento Grid',
        detail:
          'Two-column Magic UI card showing rolling Upcoming -2d Milestones on the left and live AnimatedList portal notifications on the right.',
        badge: 'Live Sync',
      },
    ],
    example: {
      scenario: 'Analyze Batch 68 enrollment demographics and lead sources for Q4 2026',
      steps: [
        'Open Dashboard -> select Year: 2026 and Batch: Batch 68 in the top filter bar.',
        'Inspect Lead Source Analytics to compare Google Ads vs Form Submission vs Self Created conversions.',
        'Click Show All Cities inside Geographic Reach and check the Upcoming Milestones Bento card to preview next due journey triggers.',
      ],
      outcome: 'Instant executive readiness snapshot without building manual spreadsheets.',
    },
  },
  {
    id: 'si',
    title: 'Summary Intelligence (SI)',
    subtitle: 'TASC Essentials vs Advanced cohorts, capacity & lead owner CSV',
    category: 'Intelligence',
    targetView: 'si',
    icon: Activity,
    accentColor: 'indigo',
    summary:
      'Deep batch capacity, Module I–IV progression, and lead-owner conversion analytics across TASC Essentials and TASC Advanced programs.',
    features: [
      {
        title: 'TASC Essentials & TASC Advanced Breakdowns',
        detail:
          'Separate intelligence panels tracking Module I/II vs Module III/IV enrollment volumes and completion ratios.',
      },
      {
        title: 'Batch Capacity & Lead Acquisition',
        detail:
          'Monitor seat fill rates against batch capacity targets and expand historical batches using Show All Batches.',
      },
      {
        title: 'Lead Owner Yearly Report CSV Export',
        detail:
          'Generate clean period-scoped CSV exports (SI_Lead_Owner_Yearly_Report_*.csv) breaking down conversions per owner across the year.',
        badge: 'CSV Export',
      },
    ],
    example: {
      scenario: 'Download annual conversion attribution by Lead Owner for management review',
      steps: [
        'Go to Summary Intelligence and select the active reporting period.',
        'Review Batch Capacity & Lead Acquisition for Batch 67–69 fill percentages.',
        'Click Export Lead Owner CSV -> downloads the formatted spreadsheet showing Rejna Balan, Saurav Tiwari, and Aakib totals.',
      ],
      outcome: 'Ready-to-share quarterly/yearly sales and cohort intelligence report in 1 click.',
    },
  },
  {
    id: 'targets',
    title: 'Targets & ROI',
    subtitle: 'Enrollment targets, partner pacing & goal attainment tracking',
    category: 'Intelligence',
    targetView: 'targets',
    icon: Target,
    accentColor: 'emerald',
    summary:
      'Track quarterly and annual seat targets across teams and client partners, comparing live Firestore enrollments against target benchmarks.',
    features: [
      {
        title: 'Team & Partner Target Gauges',
        detail:
          'Compare target seats vs converted participants per quarter and per client partner with visual progress indicators.',
      },
      {
        title: 'Live Attainment Pacing',
        detail:
          'Automatically recalculates percentage achieved as new participants are added or converted in the Participants tab.',
        badge: 'Live Calc',
      },
    ],
    example: {
      scenario: 'Check how many additional seats are needed to hit the Q1 2027 batch target',
      steps: [
        'Open Targets & ROI from the Intelligence group.',
        'Compare Batch 69 converted learners against the quarterly target allocation.',
        'Identify which client partner or channel needs additional follow-ups before launch.',
      ],
      outcome: 'Clear visibility into enrollment shortfalls before welcome emails go out.',
    },
  },
  {
    id: 'ai',
    title: 'AI Insights & Copilot',
    subtitle: 'Unstructured text-to-participant ingestion & Gemini Q&A copilot',
    category: 'Intelligence',
    targetView: 'ai',
    icon: Sparkles,
    accentColor: 'violet',
    summary:
      'Powered by Gemini AI: convert messy WhatsApp chats, emails, or CRM pastes directly into validated Firestore participant records, or ask natural-language questions across your entire database.',
    features: [
      {
        title: 'Tab 1 — AI Participant Ingestion',
        detail:
          'Paste raw text (names, phones, emails, companies, roles, notes, batch #) -> AI extracts structured fields into an editable preview table before saving to Firestore.',
        badge: 'Gemini AI',
      },
      {
        title: 'Tab 2 — AI Insights Chat Copilot',
        detail:
          'Ask questions like "Which batch had the highest banking industry representation?" or "List all Batch 69 learners pending coaching hours" and receive formatted markdown answers.',
      },
    ],
    example: {
      scenario: 'Parse a WhatsApp enrollment message into Batch 69 in 5 seconds',
      steps: [
        'Open AI Insights -> stay on the Ingest tab.',
        'Paste: "Soniya S K, HSBC, Financial Crime Investigator, 9535829289, soniyaagouraab@gmail.com, Batch 69, Lead Owner Rejna".',
        'Click Extract -> review the structured participant card -> click Save to Firestore.',
      ],
      outcome: 'Eliminates manual form typing for multi-line WhatsApp/email leads.',
    },
  },
  {
    id: 'participants',
    title: 'Participants Management',
    subtitle: 'Inline editing, Coaching Hours, bulk actions, CSV/AI & onboarding',
    category: 'Operations',
    targetView: 'participants',
    icon: Users,
    accentColor: 'blue',
    summary:
      'Central participant roster synced with Firestore. Inspect and edit every field inline, track Coaching Hours, import CSVs, trigger Welcome Emails & Calendar Invites, or run bulk updates.',
    features: [
      {
        title: 'Inline Field Editing + Numeric Coaching Hours',
        detail:
          'Every field on a participant card has an edit pencil icon (Name, Email, Phone, Company, Position, City, Batch, Client Partner, Credential Level, and numeric-only Coaching Hours).',
        badge: 'Inline Edit',
      },
      {
        title: 'Single & Bulk Communications',
        detail:
          'Send a Welcome Email or Calendar Invite to one learner or select checkboxes for Bulk Welcome Email, Bulk Calendar Invites, Bulk Edit, or Bulk Delete.',
      },
      {
        title: 'AI Add, CSV Import & Zoho CRM Sync',
        detail:
          'Add participants manually, via Add with AI modal, by uploading CSV/XLSX files (with Create New / Update Existing toggles), or synced from Zoho CRM.',
        badge: 'CRM + CSV',
      },
      {
        title: 'Photo & LinkedIn Capture Modals',
        detail:
          'Attach participant profile photos and LinkedIn URLs directly from their roster card for cohort directories.',
      },
    ],
    example: {
      scenario: 'Update Coaching Hours & send Batch 69 Welcome Packages',
      steps: [
        'Filter the Participants roster to Batch 69 and locate "Nilesh Jain".',
        'Click the pencil icon next to Coaching Hours, enter "12" (non-numeric characters are blocked), and save.',
        'Select Soniya S K, Megha Vasudevan, Nilesh Jain, and Antara Palit -> click Bulk Send Welcome Email and Bulk Calendar Invite.',
      ],
      outcome: 'Accurate participant logs in Firestore and instant audit trail in Developer Config -> Activity.',
    },
  },
  {
    id: 'journey',
    title: 'Journey & Automated Reminders',
    subtitle: '27-step Island Map, T-7d countdown, Start/End dates & -2d Cron emails',
    category: 'Operations',
    targetView: 'journey',
    icon: ClipboardCheck,
    accentColor: 'amber',
    summary:
      'Manage the end-to-end 27-step cohort lifecycle across Pre-Engagement, During Training, Post-Engagement, and Mentoring & ACC—complete with live T-7d countdowns and automated -2d email reminders.',
    features: [
      {
        title: 'Horizontal Batch Strip & Date Engine',
        detail:
          'Filter All / Upcoming / Launched cohorts, add new batches, or Edit Start & End Dates. Automatically computes 1-Week Pre-Launch Target (Start - 7d) and Mentoring Start Date (End + 30d).',
        badge: 'Auto Dates',
      },
      {
        title: 'Interactive Horizontal Island Map & Checklist Cards',
        detail:
          'Switch between the draggable/zoomable 27-node Island Map (filtered by All, Pre 6, During 7, Post 2, Mentoring & ACC 12) and detailed Checklist Cards with Mark Complete + Unmark/Undo.',
        badge: '27 Steps',
      },
      {
        title: 'Automated -2d Email Reminders (Vercel Schedules)',
        detail:
          'Every checklist item with a target date automatically triggers a reminder email 2 days prior (-2d) to karan.verma@xmonks.com via Vercel Schedules cron, plus manual Send Reminder & Reminders Queue preview.',
        badge: '-2d Cron',
      },
      {
        title: 'Direct Resource Template Send Buttons',
        detail:
          'Steps linked to built-in templates (like Metaphor Diaries, Mentoring Communication, Thank-You Note) expose direct Send Email actions inside the checklist.',
      },
    ],
    example: {
      scenario: 'Schedule Batch 69 lifecycle dates and complete Pre/During milestones',
      steps: [
        'Select Batch 69 -> click Edit Dates -> set Start Date: 21 Jan 2027 and End Date: 14 Feb 2027.',
        'Watch the live T-7d Countdown lock onto 14 Jan 2027 (Welcome Email & Calendar Invites) and Mentoring Start onto 16 Mar 2027.',
        'On Step 13 (Metaphor Diaries, Day 25), click the matched Send Template button, or click Mark Complete (and Unmark anytime if clicked by mistake).',
      ],
      outcome: 'Zero missed pre-launch tasks and predictable -2d reminder alerts before every milestone.',
    },
  },
  {
    id: 'mentoring',
    title: 'Mentoring (Manage, Attendance & Reports)',
    subtitle: 'Cohort pairs, exceptions, Sat/Sun PDF, S1–S9 attendance & ACC Step 27',
    category: 'Operations',
    targetView: 'mentoring',
    icon: Award,
    accentColor: 'indigo',
    summary:
      'Dedicated standalone mentoring workspace synced with Journey: build even-numbered groups (min 10), manage opt-outs & cross-batch inclusions, export Sat/Sun PDFs, mark S1–S9 attendance, track oral assessments/ACC, and export reports.',
    features: [
      {
        title: 'Manage Sub-Tab — Cohort Pairs, Exclusions, Inclusions & Delete Group',
        detail:
          'Enforces even group sizes (min 10; 24->12+12, 36->12x3) and 1x Coach / 1x Coachee balance (max 2). Exclude non-joining batch learners, search & include previous-batch learners, and delete groups cleanly from the card or modal.',
        badge: 'Pairing Engine',
      },
      {
        title: 'Saturday / Sunday Schedule PDF Export',
        detail:
          'Configure Mentor Name, Recording + Transcript Deadline, Oral Assessment Date, and Weekend Cadence (Saturday Only, Sunday Only, or Sat & Sun) -> exports branded Erickson PDF.',
        badge: 'PDF Export',
      },
      {
        title: 'Deliverables, Oral Assessment & Step 27 ACC Tracking',
        detail:
          'Track Check-in, Audio Recording, Verbatim Transcript, Oral Assessment (Passed/Pending), Certificate Release, and ACC Completion & Congratulations (Step 27) per participant.',
      },
      {
        title: 'Attendance Sub-Tab & Reports Sub-Tab',
        detail:
          'Inline S1–S9 matrix (Present / Absent / Late / Excused) with bulk column fill & notes, plus Reports tab featuring Session S1–S9 BarChart, Credential Funnel, Cross-Batch Summary, and Full CSV export.',
        badge: 'S1–S9 + Charts',
      },
    ],
    example: {
      scenario: 'Configure Batch 69 mentoring with 1 opt-out, 1 previous-batch inclusion & S1 attendance',
      steps: [
        'Open Mentoring -> select Batch 69 -> click Setup Groups & Pairs.',
        'Exclude a non-joining learner, search "Batch 67" under Inclusions to add a carryover coach, verify 1x Coach / 1x Coachee balance, pick "Saturday Only", and Export Schedule PDF.',
        'Switch to the Attendance sub-tab to mark Session 1 (Present/Absent) and check the Reports sub-tab to review cohort attendance rates & download the Full Mentoring Report CSV.',
      ],
      outcome: 'Balanced mentoring cohorts, audit-ready schedule PDFs, and live credential readiness tracking.',
    },
  },
  {
    id: 'email_resources',
    title: 'Welcome Email & Resources Library',
    subtitle: 'HTML email templates, Zoom joining buttons & dispatch logs',
    category: 'Operations',
    targetView: 'resources',
    icon: Mail,
    accentColor: 'purple',
    summary:
      'Rich template studio and email dispatcher supporting branded Erickson templates, Zoom joining buttons, custom variables, and delivery reports.',
    features: [
      {
        title: 'Welcome Email View',
        detail:
          'Onboard individual or batch learners with live email preview, sender selector (Gaurav Arora / Saurav Tiwari), calendar details, and Zoom Joining Button.',
        badge: 'Onboarding',
      },
      {
        title: 'Resources Template Dropdown & Editor',
        detail:
          'Browse built-in & custom templates (Welcome Email, Mentoring Communication, Metaphor Diaries, Metaphor Reminders, Thank-You Note, CKA & ACC Guidance), preview styled HTML, or edit templates.',
      },
      {
        title: 'Batch Dispatch & Delivery Report CSV',
        detail:
          'Send a selected template to filtered recipients and export recipient-level success/error logs (Export Report CSV).',
        badge: 'CSV Logs',
      },
    ],
    example: {
      scenario: 'Preview and send the "Mentoring Communication" template with Zoom details',
      steps: [
        'Open Resources -> select "Mentoring Communication" from the template dropdown.',
        'Click Preview to verify the Zoom Joining Button (Meeting ID 319 114 1277, Passcode 9HW1GW) and Google Form link.',
        'Click Send to batch recipients and open Delivery Report to confirm every email succeeded.',
      ],
      outcome: 'Consistent, branded HTML communications with zero manual copy-pasting.',
    },
  },
  {
    id: 'budget',
    title: 'Budget & Spend Analytics',
    subtitle: 'Ad platform spend, batch ROI attribution & CSV reports',
    category: 'Operations',
    targetView: 'budget',
    icon: Coins,
    accentColor: 'emerald',
    summary:
      'Track ad transactions across Meta, Google Ads, and LinkedIn, map spend to specific batches, and calculate true Cost-Per-Enrollment & ROI.',
    features: [
      {
        title: 'Analytics, ROI & Transactions Sub-Tabs',
        detail:
          'Switch between visual spend distribution charts, batch-level ROI calculations, and full transaction ledger filtering by month/platform.',
      },
      {
        title: 'Add Batch Budget & Transaction Logging',
        detail:
          'Create batch ROI profiles linking ad budgets with converted participant counts to track Cost Per Lead and ROI.',
      },
      {
        title: 'CSV Ledger Export',
        detail:
          'Download Ads_Budget_Report_*.csv filtered by selected month or all time.',
        badge: 'CSV Export',
      },
    ],
    example: {
      scenario: 'Calculate Batch 69 Cost-Per-Enrollment after Google Ads spend',
      steps: [
        'Open Budget & Spend -> record monthly Google Ads spend under Transactions.',
        'Switch to the ROI sub-tab -> review Batch 69 spend divided by converted seats.',
        'Click Export CSV to save the monthly accounting sheet.',
      ],
      outcome: 'Transparent marketing ROI directly tied to enrolled Firestore batches.',
    },
  },
  {
    id: 'developer',
    title: 'Developer Config & Live Activity Log',
    subtitle: 'Admin-only settings, SMTP, Zoho CRM, batches, Gemini & audit trail',
    category: 'System',
    targetView: 'developer',
    adminOnly: true,
    icon: FileText,
    accentColor: 'slate',
    summary:
      'System control plane (Admin only) managing course dates/Zoom links, Gmail App Passwords, batch directory, Zoho CRM OAuth sync, Gemini API key, and the platform-wide Activity Log.',
    features: [
      {
        title: '6 Configuration Sub-Tabs',
        detail:
          'Settings (course dates, Zoom, Gratitude Diaries URL), Email (Sender 1/2 Gmail App Passwords + Connection Test), Batches, Zoho CRM (OAuth exchange & lead pull test), AI (Gemini key), and Activity.',
        badge: 'Admin Only',
      },
      {
        title: 'Real-Time Platform Activity Audit Log',
        detail:
          'Every sign-in/out, participant edit, Coaching Hours change, email send, journey checklist toggle, mentoring group delete, and reminder cron is recorded with actor, role, timestamp, and details.',
        badge: 'Audit Trail',
      },
    ],
    example: {
      scenario: 'Verify who edited a Batch 69 participant or sent a -2d reminder',
      steps: [
        'Open Developer Config -> switch to the Activity tab.',
        'Filter by area (e.g., Auth, Participants, Email, Journey) or search "Batch 69".',
        'Inspect exact actor ("savneet", "admin", "system"), timestamp, and summary of the action.',
      ],
      outcome: 'Complete operational accountability across every user on the platform.',
    },
  },
] as WalkthroughModule[];

const COLOR_BADGES: Record<string, string> = {
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  violet: 'bg-violet-50 text-violet-700 border-violet-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-300',
};

/**
 * Interactive visual diagram tailored to each walkthrough module so users see
 * annotated UI flows, interactive micro-controls, and concrete examples.
 */
function ModuleVisualPreview({ module }: { module: WalkthroughModule }) {
  const [demoDoneSteps, setDemoDoneSteps] = useState<Record<string, boolean>>({
    step1: true,
    step2: true,
    step3: false,
  });
  const [demoHours, setDemoHours] = useState<string>('12');
  const [demoAttendance, setDemoAttendance] = useState<'present' | 'absent' | 'late'>('present');

  switch (module.id) {
    case 'overview':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Visual Role &amp; Alert Flow
            </span>
            <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[10px] font-bold text-blue-700">
              Live Access Matrix
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">Admin</span>
                <Shield className="w-3.5 h-3.5 text-slate-700" />
              </div>
              <p className="text-[11px] text-slate-500">admin · marketing@xmonks.com</p>
              <span className="inline-block px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-semibold">
                All 10 Tabs + Dev Config
              </span>
            </div>
            <div className="rounded-xl bg-white border border-indigo-200 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">Operations Scoped</span>
                <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
              </div>
              <p className="text-[11px] text-slate-500">sheena · savneet</p>
              <span className="inline-block px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-semibold">
                Participants · Journey · Mentoring
              </span>
            </div>
            <div className="rounded-xl bg-white border border-emerald-200 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">Partners &amp; Global</span>
                <Bell className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <p className="text-[11px] text-slate-500">Sheena · Vikram · Rejna · Saurav</p>
              <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                9 Tabs · Scoped Bell Alerts
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-600">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono">
              Ctrl+K → Quick Actions
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono">
              Ctrl+B → Collapse Sidebar
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 inline-flex items-center gap-1">
              <Bell className="w-3 h-3 text-blue-600" /> Notification Bell filters by allowedViews
            </span>
          </div>
        </div>
      );

    case 'dashboard':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Visual Dashboard Layout
            </span>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600">
              <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Year: 2026</span>
              <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Batch: All</span>
              <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Program: TASC</span>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-slate-900 text-white p-3">
              <p className="text-[10px] text-blue-300 font-bold uppercase">Enrolled Leaders</p>
              <p className="text-2xl font-black mt-0.5">1,459</p>
              <p className="text-[10px] text-slate-400">134 Cities · 763 Industries</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-[10px] text-emerald-700 font-bold uppercase">ACC / PCC</p>
              <p className="text-xl font-black text-slate-900 mt-0.5">141 / 80</p>
              <p className="text-[10px] text-slate-500">1,241 Pathway to ACC</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-[10px] text-blue-700 font-bold uppercase">Bento Alerts</p>
              <p className="text-xs font-bold text-slate-800 mt-1">Upcoming -2d Queue</p>
              <p className="text-[10px] text-slate-500">+ Live Portal Events</p>
            </div>
          </div>
        </div>
      );

    case 'si':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Visual Summary Intelligence Breakdown
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700 inline-flex items-center gap-1">
              <Download className="w-3 h-3" /> Lead Owner CSV
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="font-bold text-slate-900">TASC Essentials (Mod I &amp; II)</p>
              <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full w-4/5 bg-blue-600 rounded-full" />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">Tracks capacity, seat fill rate &amp; owner conversions</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="font-bold text-slate-900">TASC Advanced (Mod III &amp; IV)</p>
              <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full w-3/5 bg-indigo-600 rounded-full" />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">Progression &amp; Lead Owner Yearly Report export</p>
            </div>
          </div>
        </div>
      );

    case 'targets':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
            Visual Target Pacing Example
          </span>
          <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-900">Q1 2027 Batch Target (Example)</span>
              <span className="font-bold text-emerald-700">18 / 24 seats (75%)</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full w-3/4 bg-emerald-500 rounded-full" />
            </div>
            <p className="text-[11px] text-slate-500">
              Auto-updates live from converted enrollments in Participants.
            </p>
          </div>
        </div>
      );

    case 'ai':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
            Visual Gemini Ingestion Pipeline
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center text-xs">
            <div className="sm:col-span-5 rounded-xl bg-white border border-slate-200 p-3 font-mono text-[11px] text-slate-600">
              &quot;Megha Vasudevan, Haspaces, 8884339602, svmegha@gmail.com, Batch 69, Saurav&quot;
            </div>
            <div className="sm:col-span-1 flex justify-center">
              <ArrowRight className="w-4 h-4 text-violet-600" />
            </div>
            <div className="sm:col-span-5 rounded-xl bg-violet-50 border border-violet-200 p-3 space-y-1">
              <p className="font-bold text-violet-900 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-violet-600" /> Extracted Record
              </p>
              <p className="text-[11px] text-violet-800">
                Name: Megha Vasudevan · Batch: 69 · Owner: Saurav Tiwari
              </p>
            </div>
          </div>
        </div>
      );

    case 'participants':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Interactive Participant Card Preview (Try Editing Coaching Hours)
            </span>
            <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[10px] font-bold text-blue-700">
              Batch 69 Example
            </span>
          </div>
          <div className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  Soniya S K
                  <Edit3 className="w-3 h-3 text-slate-400" />
                </p>
                <p className="text-[11px] text-slate-500">
                  Financial Crime Investigator · HSBC · soniyaagouraab@gmail.com
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 text-[10px] font-bold inline-flex items-center gap-1">
                  <Mail className="w-3 h-3" /> Welcome
                </span>
                <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-bold inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Invite
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-600">Coaching Hours (Numeric Only):</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={demoHours}
                  onChange={(e) => setDemoHours(e.target.value.replace(/[^0-9.]/g, ''))}
                  className="w-16 px-2 py-1 rounded-lg border border-indigo-300 bg-indigo-50/40 text-xs font-bold text-slate-900 text-center"
                />
                <span className="text-[10px] text-slate-400">hrs</span>
              </div>
              <span className="text-[10px] text-slate-500">
                Every field has an inline <Edit3 className="w-3 h-3 inline text-slate-400" /> edit icon + Bulk Selection bar
              </span>
            </div>
          </div>
        </div>
      );

    case 'journey':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Interactive 4-Phase Journey &amp; -2d Reminder Timeline (Try Toggling)
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
              T-7d Trigger: 14 Jan → -2d Mail: 12 Jan
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {[
              { key: 'step1', phase: 'Pre (1–6)', label: 'Welcome & Invites', color: 'border-blue-200 bg-blue-50/70 text-blue-900' },
              { key: 'step2', phase: 'During (7–13)', label: 'Metaphor Diaries', color: 'border-teal-200 bg-teal-50/70 text-teal-900' },
              { key: 'step3', phase: 'Post (14–15)', label: 'Thank-You & Manual', color: 'border-emerald-200 bg-emerald-50/70 text-emerald-900' },
            ].map((item) => {
              const done = demoDoneSteps[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setDemoDoneSteps((p) => ({ ...p, [item.key]: !p[item.key] }))}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                    done ? 'border-emerald-400 bg-emerald-50 text-emerald-900' : item.color
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase">{item.phase}</span>
                    {done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 opacity-60" />
                    )}
                  </div>
                  <p className="font-bold mt-1 text-[11px]">{item.label}</p>
                  <p className="text-[10px] opacity-75 mt-0.5">{done ? 'Completed (click to unmark)' : 'Click to mark done'}</p>
                </button>
              );
            })}
            <div className="p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 text-indigo-900 text-left">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase">Mentoring (16–27)</span>
                <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
              </div>
              <p className="font-bold mt-1 text-[11px]">Starts End + 30d</p>
              <p className="text-[10px] opacity-75 mt-0.5">Ends at Step 27 ACC</p>
            </div>
          </div>
        </div>
      );

    case 'mentoring':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Visual Mentoring Sub-Tabs: Manage · Attendance · Reports
            </span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
              Min 10 Even Seats · C:1 E:1
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">1. Manage &amp; Pairs</span>
                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
              </div>
              <p className="text-[11px] text-slate-600">
                Group A (10 seats) · Exclusions + Cross-batch Inclusions · Delete Group · Sat/Sun PDF
              </p>
              <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                C:1 · E:1 Balanced
              </span>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1.5">
              <span className="font-bold text-slate-900 block">2. Interactive S1 Attendance</span>
              <div className="flex items-center gap-1.5 pt-0.5">
                {(['present', 'absent', 'late'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setDemoAttendance(status)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase cursor-pointer border ${
                      demoAttendance === status
                        ? status === 'present'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : status === 'absent'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-500">Click P/A/L across S1–S9 + Notes</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">3. Reports &amp; Step 27</span>
                <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
              </div>
              <p className="text-[11px] text-slate-600">
                S1–S9 BarChart, Credential Funnel, ACC Completion &amp; Full CSV export
              </p>
            </div>
          </div>
        </div>
      );

    case 'email_resources':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
            Visual Email &amp; Resource Dispatch Flow
          </span>
          <div className="rounded-xl bg-white border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-bold text-slate-900">Template: Mentoring Communication</p>
              <p className="text-[11px] text-slate-500">
                Includes Zoom Meeting ID <span className="font-mono">319 114 1277</span> + Passcode + Google Form
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold inline-flex items-center gap-1">
                <Video className="w-3.5 h-3.5" /> Join Zoom Session
              </span>
              <span className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1">
                <Send className="w-3 h-3" /> Delivery CSV
              </span>
            </div>
          </div>
        </div>
      );

    case 'budget':
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
            Visual Spend → ROI Attribution
          </span>
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Analytics</p>
              <p className="font-bold text-slate-900 mt-1">Channel Share</p>
              <p className="text-[10px] text-slate-500">Meta · Google · LinkedIn</p>
            </div>
            <div className="rounded-xl bg-white border border-emerald-200 p-3">
              <p className="text-[10px] font-bold text-emerald-700 uppercase">ROI Tab</p>
              <p className="font-bold text-slate-900 mt-1">Batch Cost / Seat</p>
              <p className="text-[10px] text-slate-500">Linked to Participants</p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <p className="text-[10px] font-bold text-slate-500 uppercase">Transactions</p>
              <p className="font-bold text-slate-900 mt-1">Monthly CSV</p>
              <p className="text-[10px] text-slate-500">Audit-ready ledger</p>
            </div>
          </div>
        </div>
      );

    case 'developer':
    default:
      return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
            Visual Admin Control Plane &amp; Audit Log Entry
          </span>
          <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {['Settings', 'Email', 'Batches', 'Zoho', 'AI', 'Activity'].map((t) => (
                <span
                  key={t}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                    t === 'Activity'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {t}
                </span>
              ))}
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div>
                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold text-[10px] uppercase mr-2">
                  JOURNEY
                </span>
                <span className="font-semibold text-slate-800">
                  Updated mentoring deliverables for Batch 69
                </span>
              </div>
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold shrink-0">
                savneet
              </span>
            </div>
          </div>
        </div>
      );
  }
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
  const [activeIndex, setActiveIndex] = useState(0);
  const [onlyMyAccess, setOnlyMyAccess] = useState(Boolean(allowedViews || !isAdmin));
  const [searchQuery, setSearchQuery] = useState('');
  const [isMiniMode, setIsMiniMode] = useState(false);

  const canAccessModule = (mod: WalkthroughModule) => {
    if (mod.adminOnly && !isAdmin) return false;
    if (mod.targetView && allowedViews && !allowedViews.includes(mod.targetView)) return false;
    return true;
  };

  const visibleModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return WALKTHROUGH_MODULES.filter((mod) => {
      if (onlyMyAccess && !canAccessModule(mod)) return false;
      if (!q) return true;
      return (
        mod.title.toLowerCase().includes(q) ||
        mod.subtitle.toLowerCase().includes(q) ||
        mod.summary.toLowerCase().includes(q) ||
        mod.features.some(
          (f) => f.title.toLowerCase().includes(q) || f.detail.toLowerCase().includes(q)
        ) ||
        mod.example.scenario.toLowerCase().includes(q)
      );
    });
  }, [onlyMyAccess, searchQuery, isAdmin, allowedViews]);

  const safeIndex = Math.min(activeIndex, Math.max(0, visibleModules.length - 1));
  const activeModule = visibleModules[safeIndex] || visibleModules[0];

  // Jump to the module corresponding to currentView when opening
  useEffect(() => {
    if (!isOpen) {
      setIsMiniMode(false);
      return;
    }
    const matchingIdx = visibleModules.findIndex((m) => m.targetView === currentView);
    if (matchingIdx >= 0) {
      setActiveIndex(matchingIdx);
    } else {
      setActiveIndex(0);
    }
  }, [isOpen]);

  // Keyboard navigation inside walkthrough
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        setActiveIndex((prev) => Math.min(visibleModules.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, visibleModules.length, onClose]);

  const handleSelectStep = (idx: number, syncLiveTab = isMiniMode) => {
    setActiveIndex(idx);
    const mod = visibleModules[idx];
    if (syncLiveTab && mod?.targetView && canAccessModule(mod)) {
      onNavigate(mod.targetView);
    }
  };

  const handleEnterMiniLiveTour = () => {
    setIsMiniMode(true);
    if (activeModule?.targetView && canAccessModule(activeModule)) {
      onNavigate(activeModule.targetView);
    }
  };

  if (!isOpen) return null;

  // Floating Live Guided Bar Mode (walks across real live portal tabs)
  if (isMiniMode && activeModule) {
    const ModIcon = activeModule.icon;
    const hasLiveAccess = canAccessModule(activeModule);
    return (
      <div className="fixed bottom-5 right-5 z-50 w-[410px] max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="text-xs font-bold truncate">
              Live Guided Tour · Step {safeIndex + 1}/{visibleModules.length}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsMiniMode(false)}
              title="Expand Visual Guide"
              className="p-1.5 rounded-lg hover:bg-white/15 text-slate-200 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Walkthrough"
              className="p-1.5 rounded-lg hover:bg-white/15 text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
              <ModIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 leading-tight">{activeModule.title}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{activeModule.subtitle}</p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">{activeModule.summary}</p>

          <div className="rounded-xl bg-indigo-50/70 border border-indigo-200/80 p-3 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              Example: {activeModule.example.scenario}
            </p>
            <p className="text-[11px] text-slate-700 leading-relaxed">
              {activeModule.example.steps[0]}
            </p>
          </div>

          {!hasLiveAccess && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              This module is outside &quot;{currentUser}&quot;&apos;s active tab permissions.
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={safeIndex <= 0}
              onClick={() => handleSelectStep(safeIndex - 1, true)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              onClick={() => setIsMiniMode(false)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              Full Visual Guide
            </button>
            {safeIndex < visibleModules.length - 1 ? (
              <button
                type="button"
                onClick={() => handleSelectStep(safeIndex + 1, true)}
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
                <Check className="w-3.5 h-3.5" />
                Finish
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/55 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Top Studio Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-xs shrink-0">
              <Compass className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  Erickson Portal — Interactive Visual Walkthrough
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[10px] font-bold text-blue-700">
                  {visibleModules.length} Modules · Step {safeIndex + 1}/{Math.max(1, visibleModules.length)}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Complete visual guide with interactive previews &amp; worked examples for every portal capability.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(allowedViews || !isAdmin) && (
              <button
                type="button"
                onClick={() => {
                  setOnlyMyAccess((v) => !v);
                  setActiveIndex(0);
                }}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  onlyMyAccess
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                {onlyMyAccess ? `My Access (${currentUser})` : 'Showing All Modules'}
              </button>
            )}
            <button
              type="button"
              onClick={handleEnterMiniLiveTour}
              className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              title="Dock walkthrough into a floating bar and walk through live tabs"
            >
              <Play className="w-3.5 h-3.5" />
              Follow Live on Screen
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close walkthrough"
              className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Module Index */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/50 flex flex-col min-h-0 max-h-56 lg:max-h-none">
            <div className="p-3 border-b border-slate-200/80 bg-white">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setActiveIndex(0);
                  }}
                  placeholder="Search features, e.g. PDF, Coaching Hours, -2d..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {visibleModules.map((mod, idx) => {
                const Icon = mod.icon;
                const isSelected = idx === safeIndex;
                const unlocked = canAccessModule(mod);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => handleSelectStep(idx, false)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200/80 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        isSelected ? 'bg-white/15 text-blue-300' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            isSelected ? 'text-blue-300' : 'text-slate-400'
                          }`}
                        >
                          {idx + 1}. {mod.category}
                        </span>
                        {!unlocked && (
                          <Lock
                            className={`w-3 h-3 shrink-0 ${
                              isSelected ? 'text-amber-300' : 'text-amber-500'
                            }`}
                          />
                        )}
                      </div>
                      <p className="text-xs font-bold truncate mt-0.5">{mod.title}</p>
                      <p
                        className={`text-[11px] truncate ${
                          isSelected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {mod.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}

              {visibleModules.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">
                  No walkthrough modules matched &quot;{searchQuery}&quot;.
                </div>
              )}
            </div>
          </div>

          {/* Right Detailed Visual Guide & Worked Example */}
          <div className="lg:col-span-8 overflow-y-auto p-5 sm:p-6 space-y-5 bg-white">
            {activeModule && (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeModule.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="space-y-5"
                >
                  {/* Module Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${
                            COLOR_BADGES[activeModule.accentColor] || COLOR_BADGES.blue
                          }`}
                        >
                          {activeModule.category} · Step {safeIndex + 1}
                        </span>
                        {activeModule.adminOnly && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                            Admin Only
                          </span>
                        )}
                      </div>
                      <h3 className="text-xl font-extrabold text-slate-900 tracking-tight">
                        {activeModule.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {activeModule.summary}
                      </p>
                    </div>

                    {activeModule.targetView && canAccessModule(activeModule) && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate(activeModule.targetView!);
                          onClose();
                        }}
                        className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start"
                      >
                        Open Live Tab
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Visual Interactive Preview */}
                  <ModuleVisualPreview module={activeModule} />

                  {/* All Capabilities Grid */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-slate-400" />
                      What You Can Do Here
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {activeModule.features.map((feat) => (
                        <div
                          key={feat.title}
                          className="rounded-2xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-slate-900">{feat.title}</p>
                            {feat.badge && (
                              <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-600 shrink-0">
                                {feat.badge}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">{feat.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Real-World Worked Example */}
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/45 p-4 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold uppercase tracking-wider">
                        Worked Example
                      </span>
                      <h4 className="text-xs sm:text-sm font-bold text-indigo-950">
                        {activeModule.example.scenario}
                      </h4>
                    </div>
                    <ol className="space-y-1.5 pl-4 list-decimal text-xs text-slate-700">
                      {activeModule.example.steps.map((step, sIdx) => (
                        <li key={sIdx} className="leading-relaxed">
                          {step}
                        </li>
                      ))}
                    </ol>
                    <p className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      Result: {activeModule.example.outcome}
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </div>

        {/* Footer Step Controls */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Tip: Use Left / Right arrow keys to step through modules</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safeIndex <= 0}
              onClick={() => handleSelectStep(safeIndex - 1, false)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            {safeIndex < visibleModules.length - 1 ? (
              <button
                type="button"
                onClick={() => handleSelectStep(safeIndex + 1, false)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                Next Module
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Complete Walkthrough
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
