import React, { useEffect, useMemo, useRef, useState } from 'react';
import { line, curveCatmullRom } from 'd3-shape';
import gsap from 'gsap';
import confetti from 'canvas-confetti';
import {
  BellRing,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Gift,
  Loader2,
  Lock,
  Mail,
  MessageSquarePlus,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  JourneyChecklistItem,
  JourneyPhase,
  SentReminderRecord,
} from '../shared/journeySchedule';
import { formatYmdReadable, getMilestoneEmailAction } from '../shared/journeySchedule';
import type { PortalView } from './Sidebar';
import { BorderBeam } from '@/components/ui/border-beam';

export interface DispatchLaunchTarget {
  mode: 'welcome_email' | 'calendar_invites' | 'mentoring_email' | 'resource_email';
  phase?: JourneyPhase;
  itemId?: string;
  itemTitle?: string;
  templateId?: string;
  buttonLabel?: string;
  modalTitlePrefix?: string;
}

export interface MapMilestoneNode {
  key: string; // `${phase}:${item.id}`
  phase: JourneyPhase;
  stepNumber: number;
  item: JourneyChecklistItem;
  dueDate: Date | null;
  targetYmd?: string | null;
  reminderYmd?: string | null;
  reminderKey?: string | null;
  isUrgent: boolean;
}

interface JourneyMapCanvasProps {
  batchName: string;
  startDate?: string;
  endDate?: string;
  mentoringStartDate?: Date | null;
  nodes: MapMilestoneNode[];
  savingKey: string | null;
  allowedViews?: PortalView[];
  mentoringSetupSummary?: string;
  reminderRecipient: string;
  reminderDaysBefore: number;
  remindersEnabled: boolean;
  sentReminderKeys: Record<string, SentReminderRecord>;
  sendingReminderKey?: string | null;
  onToggleItem: (phase: JourneyPhase, itemId: string) => Promise<void>;
  onSaveNote: (phase: JourneyPhase, itemId: string, note: string) => Promise<void>;
  onSaveTargetDate: (phase: JourneyPhase, itemId: string, targetDate: string) => Promise<void>;
  onSendItemReminder: (phase: JourneyPhase, itemId: string, isTest?: boolean) => Promise<void>;
  onDeleteItem: (phase: JourneyPhase, itemId: string, title: string) => Promise<void>;
  onAddCustomStep: (phase: JourneyPhase, title: string) => Promise<void>;
  onOpenDispatch: (target: DispatchLaunchTarget) => void;
  onOpenMentoringSetup: () => void;
  onOpenMentoringAttendance?: () => void;
  onNavigate?: (view: PortalView) => void;
  mentoringFormUrl: string;
}

function formatDateShort(dt: Date | null): string {
  if (!dt) return 'Not set';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const CANVAS_HEIGHT = 430;
const X_STEP = 148;
const LEFT_PAD = 95;
const RIGHT_PAD = 120;

export default function JourneyMapCanvas({
  batchName,
  startDate,
  endDate,
  mentoringStartDate,
  nodes,
  savingKey,
  allowedViews,
  mentoringSetupSummary,
  reminderRecipient,
  reminderDaysBefore,
  remindersEnabled,
  sentReminderKeys,
  sendingReminderKey,
  onToggleItem,
  onSaveNote,
  onSaveTargetDate,
  onSendItemReminder,
  onDeleteItem,
  onAddCustomStep,
  onOpenDispatch,
  onOpenMentoringSetup,
  onOpenMentoringAttendance,
  onNavigate,
  mentoringFormUrl,
}: JourneyMapCanvasProps) {
  const [phaseFilter, setPhaseFilter] = useState<'all' | JourneyPhase>('all');
  const [zoom, setZoom] = useState<number>(1);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingTargetDate, setEditingTargetDate] = useState(false);
  const [targetDateDraft, setTargetDateDraft] = useState('');
  const [newStepTitle, setNewStepTitle] = useState('');
  const [newStepPhase, setNewStepPhase] = useState<JourneyPhase>('mentoring');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const svgContainerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragScrollLeftRef = useRef(0);

  const visibleNodes = useMemo(() => {
    if (phaseFilter === 'all') return nodes;
    return nodes.filter((n) => n.phase === phaseFilter);
  }, [nodes, phaseFilter]);

  // Select first incomplete/urgent node cleanly whenever batch or filter changes
  useEffect(() => {
    if (visibleNodes.length === 0) {
      setSelectedKey('');
      return;
    }
    if (selectedKey && visibleNodes.some((n) => n.key === selectedKey)) return;
    const nextPending = visibleNodes.find((n) => !n.item.completed) || visibleNodes[0];
    setSelectedKey(nextPending.key);
  }, [visibleNodes, selectedKey]);

  useEffect(() => {
    setEditingTargetDate(false);
    setEditingNote(false);
  }, [selectedKey]);

  const selectedNode = useMemo(
    () => visibleNodes.find((n) => n.key === selectedKey) || visibleNodes[0] || null,
    [visibleNodes, selectedKey]
  );

  useEffect(() => {
    if (!selectedNode) return;
    setEditingNote(false);
    setNoteDraft(selectedNode.item.notes || '');
  }, [selectedNode?.key]);

  // Compute coordinates along a sweeping Candy-Crush / Duolingo winding lagoon wave
  const layout = useMemo(() => {
    const coords = visibleNodes.map((node, idx) => {
      const x = LEFT_PAD + idx * X_STEP;
      const wave =
        212 + Math.sin(idx * 0.92 + 0.4) * 95 + Math.cos(idx * 0.48) * 28;
      const y = Math.max(92, Math.min(CANVAS_HEIGHT - 102, wave));
      return { ...node, x, y, idx };
    });

    const totalWidth = Math.max(820, LEFT_PAD + Math.max(0, coords.length - 1) * X_STEP + RIGHT_PAD);

    const pathGenerator = line<{ x: number; y: number }>()
      .x((d) => d.x)
      .y((d) => d.y)
      .curve(curveCatmullRom.alpha(0.55));

    const fullPathD = coords.length >= 2 ? pathGenerator(coords) || '' : '';

    // Progress path up to furthest contiguous completed milestone (or last completed)
    let furthestDoneIdx = -1;
    coords.forEach((c, idx) => {
      if (c.item.completed) furthestDoneIdx = idx;
    });
    const completedSlice = furthestDoneIdx >= 1 ? coords.slice(0, furthestDoneIdx + 1) : [];
    const completedPathD = completedSlice.length >= 2 ? pathGenerator(completedSlice) || '' : '';

    // Decorative milestone gift boxes near Phase Transitions (Launch Gate, Mentoring Start, Certificate)
    const gifts: Array<{
      id: string;
      x: number;
      y: number;
      label: string;
      theme: 'blue' | 'magenta';
    }> = [];

    const firstDuringOrPost = coords.find((c) => c.phase === 'during' || c.phase === 'post');
    if (firstDuringOrPost) {
      gifts.push({
        id: 'gift_launch',
        x: Math.max(70, firstDuringOrPost.x - X_STEP * 0.52),
        y: firstDuringOrPost.y > 220 ? firstDuringOrPost.y - 105 : firstDuringOrPost.y + 82,
        label: startDate ? `Batch Launch` : 'Launch Gate',
        theme: 'blue',
      });
    }

    const firstMentoring = coords.find((c) => c.phase === 'mentoring');
    if (firstMentoring) {
      gifts.push({
        id: 'gift_mentoring',
        x: Math.max(120, firstMentoring.x - X_STEP * 0.48),
        y: firstMentoring.y > 220 ? firstMentoring.y - 105 : firstMentoring.y + 82,
        label: mentoringStartDate
          ? `Mentoring ${formatDateShort(mentoringStartDate)}`
          : 'Mentoring Gate',
        theme: 'magenta',
      });
    }

    const certNode = coords.find((c) => c.item.id === 'tasc_certificate_release');
    if (certNode) {
      gifts.push({
        id: 'gift_cert',
        x: certNode.x + 14,
        y: certNode.y > 220 ? certNode.y - 108 : certNode.y + 82,
        label: 'TASC Certificate',
        theme: 'blue',
      });
    }

    // Scattered stylized island stepping clusters & lagoon rocks along the water
    const islandCount = Math.max(4, Math.ceil(totalWidth / 290));
    const islands = Array.from({ length: islandCount }, (_, i) => ({
      id: `isl_${i}`,
      x: 110 + i * 290 + ((i % 2) * 55 - 20),
      y: i % 2 === 0 ? 78 + (i % 3) * 18 : CANVAS_HEIGHT - 72 - (i % 3) * 16,
      rx: 68 + (i % 3) * 18,
      ry: 24 + (i % 2) * 8,
    }));

    const rocks = Array.from({ length: Math.max(6, Math.ceil(totalWidth / 210)) }, (_, i) => ({
      id: `rock_${i}`,
      x: 170 + i * 210,
      y: i % 2 === 0 ? 148 + (i % 4) * 26 : CANVAS_HEIGHT - 125 - (i % 3) * 22,
      r: 8 + (i % 3) * 4,
    }));

    return {
      coords,
      totalWidth,
      fullPathD,
      completedPathD,
      gifts,
      islands,
      rocks,
      firstIncompleteKey: coords.find((c) => !c.item.completed)?.key || '',
    };
  }, [visibleNodes, startDate, mentoringStartDate]);

  // GSAP ambient island/gift float, water ripple shimmer, and entrance bounce
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.journey-pedestal-btn',
        { scale: 0.72, opacity: 0 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.42,
          stagger: 0.025,
          ease: 'back.out(1.6)',
        }
      );

      gsap.to('.journey-gift-float', {
        y: -8,
        duration: 2.2,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        stagger: 0.35,
      });

      gsap.to('.journey-water-ripple', {
        scale: 1.18,
        opacity: 0.15,
        transformOrigin: 'center center',
        duration: 2.8,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        stagger: 0.5,
      });

      gsap.to('.journey-active-pulse', {
        scale: 1.15,
        opacity: 0.35,
        duration: 1.15,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
    }, svgContainerRef);

    return () => ctx.revert();
  }, [batchName, phaseFilter, visibleNodes.length]);

  const scrollToNodeKey = (key: string) => {
    const container = scrollContainerRef.current;
    const target = layout.coords.find((c) => c.key === key);
    if (!container || !target) return;
    const scaledX = target.x * zoom;
    const dest = Math.max(0, scaledX - container.clientWidth / 2);
    gsap.to(container, {
      scrollLeft: dest,
      duration: 0.55,
      ease: 'power2.out',
    });
  };

  const handleCompleteWithCelebration = async (node: MapMilestoneNode) => {
    const wasCompleted = node.item.completed;
    await onToggleItem(node.phase, node.item.id);
    if (!wasCompleted) {
      confetti({
        particleCount: 55,
        spread: 65,
        origin: { y: 0.65 },
        colors: ['#3b82f6', '#10b981', '#f59e0b', '#6366f1', '#ec4899'],
      });
    }
  };

  const phaseCounts = useMemo(
    () => ({
      all: nodes.length,
      pre: nodes.filter((n) => n.phase === 'pre').length,
      during: nodes.filter((n) => n.phase === 'during').length,
      post: nodes.filter((n) => n.phase === 'post').length,
      mentoring: nodes.filter((n) => n.phase === 'mentoring').length,
    }),
    [nodes]
  );

  const completedTotal = nodes.filter((n) => n.item.completed).length;
  const totalPct = nodes.length > 0 ? Math.round((completedTotal / nodes.length) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Map Header Controls */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[10px] font-bold uppercase tracking-wider text-sky-700">
                <Sparkles className="w-3 h-3 text-sky-600" />
                Interactive Island Map
              </span>
              <span className="text-xs font-bold text-slate-600">
                {completedTotal} / {nodes.length} Milestones Unlocked ({totalPct}%)
              </span>
            </div>
            <h4 className="text-lg font-bold text-slate-900">
              {batchName} Full Journey Map
            </h4>
          </div>

          {/* Phase Jump / Filter Pills + Zoom */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold">
              {([
                { id: 'all', label: `All (${phaseCounts.all})` },
                { id: 'pre', label: `Pre (${phaseCounts.pre})` },
                { id: 'during', label: `During (${phaseCounts.during})` },
                { id: 'post', label: `Post (${phaseCounts.post})` },
                { id: 'mentoring', label: `Mentoring & ACC (${phaseCounts.mentoring})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPhaseFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                    phaseFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg hover:bg-white text-slate-600 cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[11px] font-mono font-bold text-slate-700">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.3, Number((z + 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg hover:bg-white text-slate-600 cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {layout.firstIncompleteKey && (
              <button
                type="button"
                onClick={() => {
                  setSelectedKey(layout.firstIncompleteKey);
                  scrollToNodeKey(layout.firstIncompleteKey);
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-2xs cursor-pointer"
              >
                Jump to Next Step
              </button>
            )}
          </div>
        </div>

        {/* Illustrated Lagoon Map Viewport */}
        <div className="relative rounded-3xl overflow-hidden border border-sky-200 shadow-inner bg-gradient-to-b from-[#38bdf8] via-[#60a5fa] to-[#3b82f6]">
          {/* Subtle Scroll Left / Right Floating Controls */}
          <button
            type="button"
            onClick={() => {
              if (!scrollContainerRef.current) return;
              gsap.to(scrollContainerRef.current, {
                scrollLeft: Math.max(0, scrollContainerRef.current.scrollLeft - 380),
                duration: 0.45,
                ease: 'power2.out',
              });
            }}
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-md items-center justify-center cursor-pointer border border-sky-200"
            title="Pan Map Left"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!scrollContainerRef.current) return;
              gsap.to(scrollContainerRef.current, {
                scrollLeft: scrollContainerRef.current.scrollLeft + 380,
                duration: 0.45,
                ease: 'power2.out',
              });
            }}
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-md items-center justify-center cursor-pointer border border-sky-200"
            title="Pan Map Right"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {/* Draggable Horizontal Island Scroll Surface */}
          <div
            ref={scrollContainerRef}
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              if (!scrollContainerRef.current) return;
              isDraggingRef.current = true;
              dragStartXRef.current = e.pageX - scrollContainerRef.current.offsetLeft;
              dragScrollLeftRef.current = scrollContainerRef.current.scrollLeft;
            }}
            onMouseMove={(e) => {
              if (!isDraggingRef.current || !scrollContainerRef.current) return;
              e.preventDefault();
              const x = e.pageX - scrollContainerRef.current.offsetLeft;
              const walk = (x - dragStartXRef.current) * 1.25;
              scrollContainerRef.current.scrollLeft = dragScrollLeftRef.current - walk;
            }}
            onMouseUp={() => {
              isDraggingRef.current = false;
            }}
            onMouseLeave={() => {
              isDraggingRef.current = false;
            }}
            className="overflow-x-auto custom-scrollbar select-none cursor-grab active:cursor-grabbing"
          >
            <div
              ref={svgContainerRef}
              style={{
                width: `${layout.totalWidth * zoom}px`,
                height: `${CANVAS_HEIGHT * zoom}px`,
              }}
              className="relative"
            >
              <div
                style={{
                  width: `${layout.totalWidth}px`,
                  height: `${CANVAS_HEIGHT}px`,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
                className="relative"
              >
                {/* SVG Lagoon, Islands, Ripples & Winding Catmull-Rom Path */}
                <svg
                  width={layout.totalWidth}
                  height={CANVAS_HEIGHT}
                  viewBox={`0 0 ${layout.totalWidth} ${CANVAS_HEIGHT}`}
                  className="absolute inset-0 pointer-events-none"
                >
                  <defs>
                    <linearGradient id="lagoonSkyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#67d1ff" />
                      <stop offset="50%" stopColor="#46b5fb" />
                      <stop offset="100%" stopColor="#2f9bf4" />
                    </linearGradient>
                    <linearGradient id="journeyRoadGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
                      <stop offset="100%" stopColor="#dbeafe" stopOpacity="0.92" />
                    </linearGradient>
                    <linearGradient id="journeyProgressGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="50%" stopColor="#38bdf8" />
                      <stop offset="100%" stopColor="#818cf8" />
                    </linearGradient>
                    <radialGradient id="islandGrad" cx="45%" cy="35%" r="65%">
                      <stop offset="0%" stopColor="#eef8ff" />
                      <stop offset="100%" stopColor="#b7e2ff" />
                    </radialGradient>
                  </defs>

                  <rect width={layout.totalWidth} height={CANVAS_HEIGHT} fill="url(#lagoonSkyGrad)" />

                  {/* Ambient Water Ripples */}
                  {layout.islands.map((isl) => (
                    <g key={isl.id}>
                      <ellipse
                        cx={isl.x}
                        cy={isl.y}
                        rx={isl.rx + 18}
                        ry={isl.ry + 10}
                        fill="none"
                        stroke="rgba(255,255,255,0.28)"
                        strokeWidth="2"
                        className="journey-water-ripple"
                      />
                      <ellipse
                        cx={isl.x + 6}
                        cy={isl.y + 8}
                        rx={isl.rx}
                        ry={isl.ry}
                        fill="rgba(14, 116, 144, 0.14)"
                      />
                      <ellipse
                        cx={isl.x}
                        cy={isl.y}
                        rx={isl.rx}
                        ry={isl.ry}
                        fill="url(#islandGrad)"
                      />
                      <ellipse
                        cx={isl.x - 16}
                        cy={isl.y - 6}
                        rx={isl.rx * 0.45}
                        ry={isl.ry * 0.42}
                        fill="rgba(255,255,255,0.55)"
                      />
                    </g>
                  ))}

                  {/* Warm Coral Stepping Stones & Pebbles */}
                  {layout.rocks.map((rk) => (
                    <g key={rk.id}>
                      <ellipse
                        cx={rk.x}
                        cy={rk.y + 4}
                        rx={rk.r * 1.15}
                        ry={rk.r * 0.72}
                        fill="rgba(15, 23, 42, 0.16)"
                      />
                      <ellipse
                        cx={rk.x}
                        cy={rk.y}
                        rx={rk.r}
                        ry={rk.r * 0.68}
                        fill="#e07a5f"
                      />
                      <ellipse
                        cx={rk.x - rk.r * 0.25}
                        cy={rk.y - rk.r * 0.18}
                        rx={rk.r * 0.42}
                        ry={rk.r * 0.25}
                        fill="#f4a28c"
                      />
                    </g>
                  ))}

                  {/* Winding Catmull-Rom River / Island Path */}
                  {layout.fullPathD && (
                    <>
                      <path
                        d={layout.fullPathD}
                        fill="none"
                        stroke="rgba(12, 74, 110, 0.24)"
                        strokeWidth={66}
                        strokeLinecap="round"
                        transform="translate(0, 10)"
                      />
                      <path
                        d={layout.fullPathD}
                        fill="none"
                        stroke="rgba(224, 242, 254, 0.55)"
                        strokeWidth={62}
                        strokeLinecap="round"
                      />
                      <path
                        d={layout.fullPathD}
                        fill="none"
                        stroke="url(#journeyRoadGradient)"
                        strokeWidth={48}
                        strokeLinecap="round"
                      />
                    </>
                  )}

                  {/* Highlighted Completed Progress Ribbon */}
                  {layout.completedPathD && (
                    <path
                      d={layout.completedPathD}
                      fill="none"
                      stroke="url(#journeyProgressGradient)"
                      strokeWidth={14}
                      strokeLinecap="round"
                      strokeOpacity={0.65}
                    />
                  )}
                </svg>

                {/* Decorative Floating Milestone Gift Chests */}
                {layout.gifts.map((gift) => (
                  <div
                    key={gift.id}
                    style={{ left: `${gift.x}px`, top: `${gift.y}px` }}
                    className="journey-gift-float absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center gap-1"
                  >
                    <div
                      className={`w-12 h-12 rounded-2xl shadow-lg border-2 border-white/80 flex items-center justify-center transform -rotate-6 ${
                        gift.theme === 'blue'
                          ? 'bg-gradient-to-br from-blue-500 to-indigo-600 text-pink-200'
                          : 'bg-gradient-to-br from-pink-500 to-rose-600 text-sky-200'
                      }`}
                    >
                      <Gift className="w-6 h-6" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-slate-900/80 text-white text-[10px] font-bold whitespace-nowrap shadow-xs">
                      {gift.label}
                    </span>
                  </div>
                ))}

                {/* Tactile 3D Stone Pedestal Milestone Nodes */}
                {layout.coords.map((node) => {
                  const isSelected = selectedNode?.key === node.key;
                  const isCompleted = node.item.completed;
                  const isNextUp = node.key === layout.firstIncompleteKey;
                  const isBusy = savingKey === node.key;

                  const pedestalColors = isCompleted
                    ? node.phase === 'pre'
                      ? 'from-blue-400 to-blue-600 border-blue-200 shadow-[0_8px_0_#1d4ed8]'
                      : node.phase === 'during'
                      ? 'from-teal-400 to-teal-600 border-teal-200 shadow-[0_8px_0_#0f766e]'
                      : node.phase === 'post'
                      ? 'from-emerald-400 to-emerald-600 border-emerald-200 shadow-[0_8px_0_#047857]'
                      : 'from-indigo-400 to-indigo-600 border-indigo-200 shadow-[0_8px_0_#4338ca]'
                    : isNextUp
                    ? 'from-amber-400 to-orange-500 border-amber-100 shadow-[0_8px_0_#b45309]'
                    : 'from-indigo-400/90 to-slate-600 border-indigo-200/80 shadow-[0_8px_0_#312e81]';

                  return (
                    <div
                      key={node.key}
                      style={{ left: `${node.x}px`, top: `${node.y}px` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center z-10"
                    >
                      {/* Floating Stars above Completed Node OR Next Pulse */}
                      {isCompleted ? (
                        <div className="flex items-end gap-0.5 mb-1 pointer-events-none">
                          <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-500 -rotate-12 drop-shadow" />
                          <Star className="w-4 h-4 fill-amber-300 text-amber-500 -translate-y-0.5 drop-shadow" />
                          <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-500 rotate-12 drop-shadow" />
                        </div>
                      ) : isNextUp ? (
                        <div className="mb-1 px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 text-[9px] font-black uppercase tracking-wider shadow-sm animate-bounce pointer-events-none">
                          Next
                        </div>
                      ) : (
                        <div className="h-5" />
                      )}

                      {/* 3D Layered Pedestal Button */}
                      <div className="relative">
                        {(isNextUp || isSelected) && (
                          <span
                            className={`journey-active-pulse absolute -inset-2 rounded-full pointer-events-none ${
                              isSelected ? 'bg-white/60' : 'bg-amber-300/60'
                            }`}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedKey(node.key)}
                          className={`journey-pedestal-btn relative w-14 h-11 rounded-full bg-gradient-to-b border-2 flex items-center justify-center font-black text-white text-sm transition-transform hover:scale-110 active:translate-y-1 cursor-pointer ${pedestalColors} ${
                            isSelected ? 'ring-4 ring-white scale-110' : ''
                          }`}
                          title={`${node.stepNumber}. ${node.item.title}`}
                        >
                          {isCompleted ? (
                            <span className="flex items-center gap-0.5">
                              {node.stepNumber}
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </span>
                          ) : isNextUp ? (
                            <span>{node.stepNumber}</span>
                          ) : (
                            <span className="flex items-center gap-0.5 opacity-95">
                              {node.stepNumber}
                              <Lock className="w-2.5 h-2.5 opacity-75" />
                            </span>
                          )}
                          {isBusy && (
                            <span className="absolute inset-0 rounded-full bg-black/30 flex items-center justify-center text-[10px]">
                              ...
                            </span>
                          )}
                        </button>
                      </div>

                      {/* Pedestal Label Banner Below */}
                      <button
                        type="button"
                        onClick={() => setSelectedKey(node.key)}
                        className={`mt-3 max-w-[132px] px-2 py-1 rounded-xl text-center transition-all cursor-pointer shadow-sm border ${
                          isSelected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white/95 hover:bg-white text-slate-800 border-white/90'
                        }`}
                      >
                        <div className="text-[9px] font-bold uppercase tracking-wider opacity-75">
                          {node.item.dayReference ||
                            (node.phase === 'pre'
                              ? 'Pre'
                              : node.phase === 'during'
                              ? 'During'
                              : node.phase === 'post'
                              ? 'Post'
                              : 'Mentoring')}
                        </div>
                        <div className="text-[11px] font-bold leading-tight line-clamp-2">
                          {node.item.title}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Map Legend Strip */}
          <div className="px-4 py-2 bg-slate-900/80 backdrop-blur-xs text-[11px] text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-400" />
                Pre-Engagement
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-400" />
                During Training
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                Post-Engagement
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" />
                Mentoring &amp; Credentialing
              </span>
              <span className="inline-flex items-center gap-1">
                <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                Completed
              </span>
            </div>
            <span className="text-sky-200 text-[11px]">
              Drag map or click any pedestal to inspect &amp; update
            </span>
          </div>
        </div>
      </div>

      {/* Selected Milestone Action Dock + Quick Custom Step Adder */}
      {selectedNode && (
        <div className="relative overflow-hidden bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-5">
          <BorderBeam
            size={170}
            duration={10}
            colorFrom={selectedNode.item.completed ? '#10b981' : '#38bdf8'}
            colorTo={selectedNode.item.completed ? '#06b6d4' : '#6366f1'}
          />
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-bold">
                  Milestone #{selectedNode.stepNumber}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    selectedNode.phase === 'pre'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : selectedNode.phase === 'during'
                      ? 'bg-teal-50 text-teal-700 border-teal-200'
                      : selectedNode.phase === 'post'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  }`}
                >
                  {selectedNode.phase === 'pre'
                    ? 'Pre-Engagement'
                    : selectedNode.phase === 'during'
                    ? 'During Training'
                    : selectedNode.phase === 'post'
                    ? 'Post-Engagement'
                    : selectedNode.item.stageLabel || 'Mentoring & Credentialing'}
                </span>
                {selectedNode.item.dayReference && (
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold border border-indigo-200">
                    {selectedNode.item.dayReference}
                  </span>
                )}
                {selectedNode.targetYmd ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTargetDate(!editingTargetDate);
                      setTargetDateDraft(selectedNode.item.targetDate || selectedNode.targetYmd || '');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition-colors"
                    title="Click to edit milestone target date"
                  >
                    <Calendar className="w-3 h-3" />
                    Target: {formatYmdReadable(selectedNode.targetYmd)}
                    {selectedNode.item.targetDate && (
                      <span className="text-[10px] text-blue-600">(Custom)</span>
                    )}
                    <Pencil className="w-2.5 h-2.5 text-slate-500 ml-0.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTargetDate(!editingTargetDate);
                      setTargetDateDraft('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    <Calendar className="w-3 h-3" />
                    Set Target Date
                  </button>
                )}
                {selectedNode.reminderYmd &&
                  (() => {
                    const sentEntry = selectedNode.reminderKey
                      ? sentReminderKeys[selectedNode.reminderKey]
                      : undefined;
                    if (sentEntry) {
                      return (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200">
                          <Mail className="w-3 h-3" />
                          Reminder Sent · {new Date(sentEntry.sentAt).toLocaleDateString()}
                        </span>
                      );
                    }
                    if (!selectedNode.item.completed) {
                      return (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            remindersEnabled
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}
                        >
                          <BellRing className="w-3 h-3" />
                          {remindersEnabled
                            ? `Reminder (-${reminderDaysBefore}d): ${formatYmdReadable(
                                selectedNode.reminderYmd
                              )} → ${reminderRecipient}`
                            : `Reminders Paused (${formatYmdReadable(selectedNode.reminderYmd)})`}
                        </span>
                      );
                    }
                    return null;
                  })()}
                {selectedNode.item.completed && selectedNode.item.completedBy && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200">
                    <CheckCircle2 className="w-3 h-3" />
                    Completed by {selectedNode.item.completedBy}
                    {selectedNode.item.completedAt
                      ? ` on ${new Date(selectedNode.item.completedAt).toLocaleDateString()}`
                      : ''}
                  </span>
                )}
              </div>

              <h5 className="text-lg font-bold text-slate-900">{selectedNode.item.title}</h5>
              {selectedNode.item.description && (
                <p className="text-sm text-slate-600 leading-relaxed">
                  {selectedNode.item.description}
                </p>
              )}
              {mentoringSetupSummary &&
                selectedNode.item.actionType === 'mentoring_setup' && (
                  <p className="text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-1.5 inline-block">
                    Configured Cohorts: {mentoringSetupSummary}
                  </p>
                )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {selectedNode.item.completed ? (
                <button
                  type="button"
                  disabled={savingKey === selectedNode.key}
                  onClick={() => handleCompleteWithCelebration(selectedNode)}
                  className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 shadow-xs disabled:opacity-60"
                >
                  <RotateCcw className="w-4 h-4" />
                  {savingKey === selectedNode.key ? 'Updating...' : 'Unmark / Uncheck'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={savingKey === selectedNode.key}
                  onClick={() => handleCompleteWithCelebration(selectedNode)}
                  className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors bg-blue-600 hover:bg-blue-700 text-white shadow-xs disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingKey === selectedNode.key ? 'Saving...' : 'Mark Complete'}
                </button>
              )}

              {(() => {
                const emailAction = getMilestoneEmailAction(selectedNode.item);
                if (!emailAction) return null;
                return (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDispatch({
                        mode: emailAction.mode,
                        phase: selectedNode.phase,
                        itemId: selectedNode.item.id,
                        itemTitle: selectedNode.item.title,
                        templateId: emailAction.templateId,
                        buttonLabel: emailAction.label,
                        modalTitlePrefix: emailAction.modalTitlePrefix,
                      })
                    }
                    className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                      emailAction.mode === 'mentoring_email'
                        ? 'bg-indigo-600 hover:bg-indigo-700'
                        : emailAction.mode === 'resource_email'
                        ? 'bg-teal-600 hover:bg-teal-700'
                        : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                  >
                    {emailAction.mode === 'mentoring_email' ? (
                      <Mail className="w-3.5 h-3.5" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    {selectedNode.item.completed ? `Resend (${emailAction.label.replace(/^Send\s+/i, '')})` : emailAction.label}
                  </button>
                );
              })()}

              {selectedNode.item.actionType === 'calendar_invites' && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenDispatch({
                      mode: 'calendar_invites',
                      phase: selectedNode.phase,
                      itemId: selectedNode.item.id,
                      itemTitle: selectedNode.item.title,
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  Send Calendar Invites
                </button>
              )}

              {selectedNode.item.actionType === 'mentoring_form' && (
                <a
                  href={mentoringFormUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Check-in Form
                </a>
              )}

              {selectedNode.item.actionType === 'mentoring_setup' && (
                <button
                  type="button"
                  onClick={onOpenMentoringSetup}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  Setup Mentoring Cohorts
                </button>
              )}

              {onOpenMentoringAttendance &&
                (selectedNode.item.id === 'mentoring_participant_sheet' ||
                  selectedNode.item.id === 'mentoring_practice_hours' ||
                  selectedNode.item.actionType === 'mentoring_setup') && (
                  <button
                    type="button"
                    onClick={onOpenMentoringAttendance}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-emerald-300" />
                    Mentoring Attendance
                  </button>
                )}

              {selectedNode.item.actionType === 'resources' &&
                onNavigate &&
                (!allowedViews || allowedViews.includes('resources')) && (
                  <button
                    type="button"
                    onClick={() => onNavigate('resources')}
                    className="px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Resources
                  </button>
                )}

              {selectedNode.item.actionType === 'participants_view' &&
                onNavigate &&
                (!allowedViews || allowedViews.includes('participants')) && (
                  <button
                    type="button"
                    onClick={() => onNavigate('participants')}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Open Participants
                  </button>
                )}

              {!selectedNode.item.completed && (
                <button
                  type="button"
                  disabled={sendingReminderKey === selectedNode.key}
                  onClick={() => onSendItemReminder(selectedNode.phase, selectedNode.item.id, false)}
                  className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title={`Send checklist reminder email now to ${reminderRecipient}`}
                >
                  {sendingReminderKey === selectedNode.key ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <BellRing className="w-3.5 h-3.5" />
                  )}
                  Send Reminder
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setEditingNote(!editingNote);
                  setNoteDraft(selectedNode.item.notes || '');
                }}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                title="Record Note"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() =>
                  onDeleteItem(selectedNode.phase, selectedNode.item.id, selectedNode.item.title)
                }
                className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 cursor-pointer"
                title="Delete Milestone"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Inline Custom Target Date Editor */}
          {editingTargetDate && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-blue-50/70 border border-blue-200 text-xs">
              <span className="font-bold text-slate-700 inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Target Date (auto-reminds -{reminderDaysBefore}d to {reminderRecipient}):
              </span>
              <input
                type="date"
                value={targetDateDraft}
                onChange={(e) => setTargetDateDraft(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-blue-300 bg-white text-xs font-medium"
              />
              <button
                type="button"
                disabled={!targetDateDraft || savingKey === selectedNode.key}
                onClick={async () => {
                  await onSaveTargetDate(selectedNode.phase, selectedNode.item.id, targetDateDraft);
                  setEditingTargetDate(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                Save Target
              </button>
              {selectedNode.item.targetDate && (
                <button
                  type="button"
                  disabled={savingKey === selectedNode.key}
                  onClick={async () => {
                    await onSaveTargetDate(selectedNode.phase, selectedNode.item.id, '');
                    setEditingTargetDate(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                >
                  Reset to Auto
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingTargetDate(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Note Display / Editor */}
          {selectedNode.item.notes && !editingNote && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <strong className="text-slate-900">Recorded Note:</strong> {selectedNode.item.notes}
            </div>
          )}

          {editingNote && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    await onSaveNote(selectedNode.phase, selectedNode.item.id, noteDraft);
                    setEditingNote(false);
                  }
                  if (e.key === 'Escape') setEditingNote(false);
                }}
                placeholder="Record notes, links, or assessment remarks..."
                className="flex-1 px-3 py-2 text-xs rounded-xl bg-white border border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                type="button"
                onClick={async () => {
                  await onSaveNote(selectedNode.phase, selectedNode.item.id, noteDraft);
                  setEditingNote(false);
                }}
                className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Save Note
              </button>
              <button
                type="button"
                onClick={() => setEditingNote(false)}
                className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Add Custom Milestone Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newStepTitle.trim()) return;
              await onAddCustomStep(newStepPhase, newStepTitle.trim());
              setNewStepTitle('');
            }}
            className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-2"
          >
            <select
              value={newStepPhase}
              onChange={(e) => setNewStepPhase(e.target.value as JourneyPhase)}
              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700"
            >
              <option value="pre">Pre-Engagement</option>
              <option value="during">During Training</option>
              <option value="post">Post-Engagement</option>
              <option value="mentoring">Mentoring &amp; ACC</option>
            </select>
            <input
              type="text"
              value={newStepTitle}
              onChange={(e) => setNewStepTitle(e.target.value)}
              placeholder="Add custom milestone to this batch's Journey Map..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={!newStepTitle.trim() || savingKey === `${newStepPhase}:add`}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Milestone
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
