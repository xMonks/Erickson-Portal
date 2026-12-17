import React, { forwardRef, useRef } from 'react';
import {
  BellRing,
  Calendar,
  Database,
  FileSpreadsheet,
  Mail,
  Sparkles,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AnimatedBeam } from '@/components/ui/animated-beam';

const PipelineNode = forwardRef<
  HTMLDivElement,
  {
    className?: string;
    label: string;
    sublabel?: string;
    children?: React.ReactNode;
  }
>(({ className, label, sublabel, children }, ref) => (
  <div className="flex flex-col items-center gap-1.5 z-10">
    <div
      ref={ref}
      className={cn(
        'flex size-12 items-center justify-center rounded-2xl border-2 border-slate-200 bg-white p-2.5 shadow-[0_4px_16px_-4px_rgba(15,23,42,0.12)] transition-transform hover:scale-105',
        className
      )}
    >
      {children}
    </div>
    <span className="text-[11px] font-bold text-slate-800 text-center leading-tight whitespace-nowrap">
      {label}
    </span>
    {sublabel && (
      <span className="text-[10px] text-slate-400 text-center leading-none whitespace-nowrap hidden sm:block">
        {sublabel}
      </span>
    )}
  </div>
));

PipelineNode.displayName = 'PipelineNode';

export default function AutomationBeamPipeline() {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputCsvRef = useRef<HTMLDivElement>(null);
  const inputDatesRef = useRef<HTMLDivElement>(null);
  const inputPartnersRef = useRef<HTMLDivElement>(null);
  const centerHubRef = useRef<HTMLDivElement>(null);
  const outputDbRef = useRef<HTMLDivElement>(null);
  const outputEmailRef = useRef<HTMLDivElement>(null);
  const outputReminderRef = useRef<HTMLDivElement>(null);

  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-full">
            Live Data &amp; Automation Pipeline
          </span>
          <h3 className="text-base font-bold text-slate-900 mt-1.5">
            AI Ingestion, Journey Schedules &amp; Automated Dispatch Architecture
          </h3>
        </div>
        <span className="text-xs text-slate-500 font-medium">
          Real-time sync across Firestore, Gmail SMTP &amp; Vercel Schedules
        </span>
      </div>

      <div
        ref={containerRef}
        className="relative flex w-full items-center justify-between overflow-hidden rounded-2xl border border-slate-100 bg-gradient-to-br from-slate-50/90 via-white to-blue-50/40 px-4 sm:px-10 py-7 min-h-[250px]"
      >
        <div className="flex size-full max-w-4xl mx-auto flex-row items-center justify-between gap-6 sm:gap-10">
          {/* Left Source Nodes */}
          <div className="flex flex-col justify-between gap-6">
            <PipelineNode
              ref={inputCsvRef}
              label="CSV & Notes"
              sublabel="Raw lead intake"
              className="border-indigo-200"
            >
              <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
            </PipelineNode>
            <PipelineNode
              ref={inputDatesRef}
              label="Cohort Dates"
              sublabel="26 journey steps"
              className="border-blue-200"
            >
              <Calendar className="w-5 h-5 text-blue-600" />
            </PipelineNode>
            <PipelineNode
              ref={inputPartnersRef}
              label="Team & Partners"
              sublabel="Targets & cohorts"
              className="border-teal-200"
            >
              <Users className="w-5 h-5 text-teal-600" />
            </PipelineNode>
          </div>

          {/* Center Processing Hub */}
          <div className="flex flex-col items-center justify-center z-10">
            <PipelineNode
              ref={centerHubRef}
              label="Erickson AI Hub"
              sublabel="Gemini + Journey Rules"
              className="size-16 rounded-3xl border-blue-500/40 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 shadow-xl shadow-blue-900/20"
            >
              <Sparkles className="w-7 h-7 text-amber-300" />
            </PipelineNode>
          </div>

          {/* Right Output Nodes */}
          <div className="flex flex-col justify-between gap-6">
            <PipelineNode
              ref={outputDbRef}
              label="Firestore Sync"
              sublabel="Live analytics"
              className="border-emerald-200"
            >
              <Database className="w-5 h-5 text-emerald-600" />
            </PipelineNode>
            <PipelineNode
              ref={outputEmailRef}
              label="Resource Dispatch"
              sublabel="Welcome & Diaries"
              className="border-sky-200"
            >
              <Mail className="w-5 h-5 text-sky-600" />
            </PipelineNode>
            <PipelineNode
              ref={outputReminderRef}
              label="-2d Reminders"
              sublabel="Scheduled cron alerts"
              className="border-amber-200"
            >
              <BellRing className="w-5 h-5 text-amber-600" />
            </PipelineNode>
          </div>
        </div>

        {/* Incoming Beams */}
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={inputCsvRef}
          toRef={centerHubRef}
          curvature={-45}
          gradientStartColor="#6366f1"
          gradientStopColor="#3b82f6"
          duration={4}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={inputDatesRef}
          toRef={centerHubRef}
          gradientStartColor="#3b82f6"
          gradientStopColor="#06b6d4"
          duration={4.5}
          delay={0.4}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={inputPartnersRef}
          toRef={centerHubRef}
          curvature={45}
          gradientStartColor="#14b8a6"
          gradientStopColor="#3b82f6"
          duration={5}
          delay={0.8}
        />

        {/* Outgoing Beams */}
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={centerHubRef}
          toRef={outputDbRef}
          curvature={-45}
          gradientStartColor="#3b82f6"
          gradientStopColor="#10b981"
          duration={4.2}
          delay={0.3}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={centerHubRef}
          toRef={outputEmailRef}
          gradientStartColor="#6366f1"
          gradientStopColor="#0ea5e9"
          duration={4.6}
          delay={0.7}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={centerHubRef}
          toRef={outputReminderRef}
          curvature={45}
          gradientStartColor="#3b82f6"
          gradientStopColor="#f59e0b"
          duration={5}
          delay={1.1}
        />
      </div>
    </div>
  );
}
