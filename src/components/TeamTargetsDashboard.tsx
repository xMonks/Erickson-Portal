import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { motion } from 'motion/react';
import {
  Target,
  Users,
  TrendingUp,
  Coins,
  Calendar,
  Award,
  Plus,
  Minus,
  Check,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { normalizeClientPartner, matchesClientPartner } from '../utils/clientPartner';
import { normalizeProgramCategory } from '../utils/programCategory';
import { logActivity } from '../utils/activityLogger';
import { NumberTicker } from '@/components/ui/number-ticker';
import {
  CORE_TEAM_MEMBERS,
  CoreTeamMember,
  FY26_27_ADDONS_TARGET,
  FY26_27_INDIVIDUAL_TARGETS,
  FY26_27_PROGRAM_TARGETS,
  FY26_27_SUBTOTAL_BATCHES,
  FY26_27_SUBTOTAL_REVENUE,
  FY26_27_SUBTOTAL_SEATS,
  FY26_27_TOTAL_REVENUE,
  FY26_27_TOTAL_SEATS,
  MONTHLY_EXPECTATION_MAX,
  MONTHLY_EXPECTATION_MIN,
  MONTHLY_TEAM_EXPECTATION_MAX,
  MONTHLY_TEAM_EXPECTATION_MIN,
  TICKET_VALUE_INR,
  formatINR,
  getAdvancedBatchSchedule,
  isAdvancedProgram,
  isWeekendBatch,
} from '../utils/tascTargets';

interface ParticipantRecord {
  id: string;
  batchNumber: string;
  programCategory: string;
  clientPartner: string;
  leadSource?: string;
}

interface RoiBatchConfig {
  id: string;
  name?: string;
  startDate?: string;
}

interface TeamTargetsDashboardProps {
  currentUser?: string;
  compactHeader?: boolean;
}

const DEFAULT_FY26_27_BATCHES: RoiBatchConfig[] = [
  { id: '64', name: 'Batch 64', startDate: '2026-05-28' },
  { id: '65', name: 'Batch 65', startDate: '2026-07-16' },
  { id: '66', name: 'Batch 66', startDate: '2026-09-17' },
  { id: '67', name: 'Batch 67', startDate: '2026-09-19' },
  { id: '68', name: 'Batch 68', startDate: '2026-11-26' },
];

function getFinancialYearFromDate(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  const year = parseInt(parts[0] || '', 10);
  const month = parseInt(parts[1] || '', 10);
  if (isNaN(year) || isNaN(month)) return '';
  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  return `${fyStartYear}-${fyEndShort}`;
}

function getFyElapsedMonths(): number {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1-12
  // FY 2026-27 is Apr 2026 - Mar 2027
  if (year < 2026 || (year === 2026 && month < 4)) return 1;
  if (year > 2027 || (year === 2027 && month > 3)) return 12;
  if (year === 2026) return month - 3; // Apr = 1 ... Dec = 9
  return month + 9; // Jan 2027 = 10 ... Mar 2027 = 12
}

export default function TeamTargetsDashboard({
  currentUser = 'admin',
  compactHeader = false,
}: TeamTargetsDashboardProps) {
  const [participants, setParticipants] = useState<ParticipantRecord[]>([]);
  const [roiBatches, setRoiBatches] = useState<RoiBatchConfig[]>(DEFAULT_FY26_27_BATCHES);
  const [addonsManualSeats, setAddonsManualSeats] = useState<number>(0);
  const [savingAddons, setSavingAddons] = useState(false);
  const [addonsSavedToast, setAddonsSavedToast] = useState(false);
  const [loading, setLoading] = useState(true);

  const normalizedUser = currentUser.toLowerCase().trim();
  const isGlobalUser =
    !normalizedUser ||
    normalizedUser === 'admin' ||
    normalizedUser === 'admin@xmonks.com' ||
    normalizedUser === 'support@xmonks.com' ||
    normalizedUser === 'deepak' ||
    normalizedUser === 'gaurav';

  useEffect(() => {
    const q = query(collection(db, 'participants'));
    const unsubParticipants = onSnapshot(
      q,
      (snapshot) => {
        const list: ParticipantRecord[] = snapshot.docs.map((d) => {
          const data = d.data() as Record<string, any>;
          return {
            id: d.id,
            batchNumber: String(data.batchNumber || '').trim(),
            programCategory: normalizeProgramCategory(data.programCategory),
            clientPartner: data.clientPartner || '',
            leadSource: data.leadSource || '',
          };
        });
        setParticipants(list);
        setLoading(false);
      },
      (err) => {
        console.error('Error listening to participants in TeamTargetsDashboard:', err);
        setLoading(false);
      }
    );

    const unsubRoi = onSnapshot(
      doc(db, 'settings', 'roiData'),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data().batches)) {
          setRoiBatches(snap.data().batches);
        }
      },
      (err) => {
        console.error('Error listening to roiData in TeamTargetsDashboard:', err);
      }
    );

    const unsubTargets = onSnapshot(
      doc(db, 'settings', 'tascTargets'),
      (snap) => {
        if (snap.exists()) {
          const rawVal = Number(snap.data().addonsActualSeats);
          if (!isNaN(rawVal) && rawVal >= 0) {
            setAddonsManualSeats(rawVal);
          }
        }
      },
      (err) => {
        console.error('Error listening to tascTargets:', err);
      }
    );

    return () => {
      unsubParticipants();
      unsubRoi();
      unsubTargets();
    };
  }, []);

  const handleUpdateAddonsSeats = async (nextVal: number) => {
    const clamped = Math.max(0, Math.round(nextVal));
    setAddonsManualSeats(clamped);
    setSavingAddons(true);
    try {
      await setDoc(
        doc(db, 'settings', 'tascTargets'),
        {
          addonsActualSeats: clamped,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      void logActivity({
        actor: currentUser,
        area: 'targets',
        action: 'Updated add-ons seats',
        summary: `Updated Add-ons (GRV & PV) manual seats to ${clamped}`,
        details: { addonsActualSeats: clamped },
      });
      setAddonsSavedToast(true);
      setTimeout(() => setAddonsSavedToast(false), 1800);
    } catch (err) {
      console.error('Error saving add-ons seats:', err);
    } finally {
      setSavingAddons(false);
    }
  };

  const dashboardStats = useMemo(() => {
    // Identify FY 2026-27 batches from roiBatches (Apr 2026 - Mar 2027)
    const fy2627BatchIds = new Set<string>();
    roiBatches.forEach((b) => {
      if (b.id && getFinancialYearFromDate(b.startDate) === '2026-27') {
        fy2627BatchIds.add(String(b.id).trim());
      }
    });
    // Ensure baseline FY 2026-27 cohorts (64-68) are always included even if roiData omits one
    ['64', '65', '66', '67', '68'].forEach((id) => fy2627BatchIds.add(id));

    type ProgramKey = 'essentials' | 'advanced' | 'weekend';

    const programActuals: Record<
      ProgramKey,
      {
        total: number;
        batches: Set<string>;
        byMember: Record<CoreTeamMember, number>;
        otherOwners: number;
      }
    > = {
      essentials: {
        total: 0,
        batches: new Set(),
        byMember: { Aakib: 0, Rejna: 0, Saurav: 0 },
        otherOwners: 0,
      },
      advanced: {
        total: 0,
        batches: new Set(),
        byMember: { Aakib: 0, Rejna: 0, Saurav: 0 },
        otherOwners: 0,
      },
      weekend: {
        total: 0,
        batches: new Set(),
        byMember: { Aakib: 0, Rejna: 0, Saurav: 0 },
        otherOwners: 0,
      },
    };

    let taggedAddonParticipants = 0;

    participants.forEach((p) => {
      const catLower = normalizeProgramCategory(p.programCategory).toLowerCase();
      const owner = normalizeClientPartner(p.clientPartner);

      if (catLower.includes('add-on') || catLower.includes('addon') || catLower.includes('grv')) {
        taggedAddonParticipants += 1;
        return;
      }

      if (isAdvancedProgram(p.programCategory)) {
        // All TASC Advanced cohorts are part of the FY 2026-27 target plan
        const key: ProgramKey = 'advanced';
        programActuals[key].total += 1;
        if (p.batchNumber) programActuals[key].batches.add(p.batchNumber);
        if ((CORE_TEAM_MEMBERS as readonly string[]).includes(owner)) {
          programActuals[key].byMember[owner as CoreTeamMember] += 1;
        } else {
          programActuals[key].otherOwners += 1;
        }
        return;
      }

      // For Essentials (Weekday / Weekend), count FY 2026-27 cohorts
      if (!fy2627BatchIds.has(p.batchNumber)) return;

      const key: ProgramKey = isWeekendBatch(p.batchNumber, p.programCategory)
        ? 'weekend'
        : 'essentials';
      programActuals[key].total += 1;
      if (p.batchNumber) programActuals[key].batches.add(p.batchNumber);
      if ((CORE_TEAM_MEMBERS as readonly string[]).includes(owner)) {
        programActuals[key].byMember[owner as CoreTeamMember] += 1;
      } else {
        programActuals[key].otherOwners += 1;
      }
    });

    const programRows = FY26_27_PROGRAM_TARGETS.map((cfg) => {
      const actual = programActuals[cfg.id];
      const actualRevenue = actual.total * cfg.ticketValue;
      const seatPct = cfg.totalSeats > 0 ? Math.round((actual.total / cfg.totalSeats) * 100) : 0;
      return {
        ...cfg,
        actualSeats: actual.total,
        actualBatchesCount: actual.batches.size,
        actualBatchesList: Array.from(actual.batches).sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0)),
        actualByMember: actual.byMember,
        actualOtherOwners: actual.otherOwners,
        actualRevenue,
        seatPct,
      };
    });

    const subtotalActualSeats = programRows.reduce((s, r) => s + r.actualSeats, 0);
    const subtotalActualRevenue = programRows.reduce((s, r) => s + r.actualRevenue, 0);
    const subtotalActualBatches = programRows.reduce((s, r) => s + r.actualBatchesCount, 0);

    const addonsActualSeats = addonsManualSeats + taggedAddonParticipants;
    const addonsActualRevenue = addonsActualSeats * TICKET_VALUE_INR;

    const grandActualSeats = subtotalActualSeats + addonsActualSeats;
    const grandActualRevenue = subtotalActualRevenue + addonsActualRevenue;

    const elapsedMonths = getFyElapsedMonths();

    const individualRows = FY26_27_INDIVIDUAL_TARGETS.map((cfg) => {
      const actualEssentials = programActuals.essentials.byMember[cfg.member];
      const actualAdvanced = programActuals.advanced.byMember[cfg.member];
      const actualWeekend = programActuals.weekend.byMember[cfg.member];
      const actualTotal = actualEssentials + actualAdvanced + actualWeekend;
      const actualRevenue = actualTotal * cfg.ticketValue;
      const pct = cfg.annualTarget > 0 ? Math.round((actualTotal / cfg.annualTarget) * 100) : 0;
      const monthlyAvg = elapsedMonths > 0 ? actualTotal / elapsedMonths : actualTotal;

      return {
        ...cfg,
        actualEssentials,
        actualAdvanced,
        actualWeekend,
        actualTotal,
        actualRevenue,
        pct,
        monthlyAvg,
        isCurrentUserRow: !isGlobalUser && matchesClientPartner(cfg.member, currentUser),
      };
    });

    const teamMonthlyAvg = elapsedMonths > 0 ? subtotalActualSeats / elapsedMonths : subtotalActualSeats;

    return {
      programRows,
      subtotalActualSeats,
      subtotalActualRevenue,
      subtotalActualBatches,
      addonsActualSeats,
      addonsActualRevenue,
      grandActualSeats,
      grandActualRevenue,
      individualRows,
      elapsedMonths,
      teamMonthlyAvg,
    };
  }, [participants, roiBatches, addonsManualSeats, isGlobalUser, currentUser]);

  const totalAttainmentPct = Math.round((dashboardStats.grandActualSeats / FY26_27_TOTAL_SEATS) * 100);
  const programAttainmentPct = Math.round(
    (dashboardStats.subtotalActualSeats / FY26_27_SUBTOTAL_SEATS) * 100
  );

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-slate-100 p-10 flex items-center justify-center gap-3 text-slate-500 text-sm font-semibold shadow-sm">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        <span>Loading FY 2026–27 Target Dashboard...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & KPI Overview Strip */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 sm:p-8 space-y-6"
      >
        <div data-tour="targets-header" className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Target className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className={`${
                    compactHeader ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                  } font-black text-slate-950 tracking-tight`}
                >
                  FY 2026–27 TASC Team Target Dashboard
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200/70">
                  Apr 2026 – Mar 2027
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-1">
                Annual seat &amp; INR revenue goals across{' '}
                <span className="font-semibold text-slate-700">TASC Essentials (36/batch)</span>,{' '}
                <span className="font-semibold text-indigo-700">TASC Advanced (21/batch)</span>,{' '}
                <span className="font-semibold text-violet-700">Weekend Essentials (18/batch)</span> &amp;{' '}
                <span className="font-semibold text-slate-700">Add-ons (GRV &amp; PV)</span> at{' '}
                <span className="font-mono font-bold text-slate-800">{formatINR(TICKET_VALUE_INR)}</span> ticket value.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs bg-slate-50 border border-slate-200/80 px-3.5 py-2 rounded-2xl shrink-0">
            <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="font-semibold text-slate-600">
              Live FY attainment:{' '}
              <strong className="font-mono font-black text-slate-950">
                {dashboardStats.grandActualSeats} / {FY26_27_TOTAL_SEATS} seats ({totalAttainmentPct}%)
              </strong>
            </span>
          </div>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-slate-50/80 border border-slate-200/70 rounded-2xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              <span>Total Seats FY 2026–27</span>
              <Users className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-950 font-mono">
                <NumberTicker value={dashboardStats.grandActualSeats} className="text-slate-950 font-mono tracking-normal" />
              </span>
              <span className="text-xs font-bold text-slate-500 font-mono">
                / {FY26_27_TOTAL_SEATS} seats
              </span>
            </div>
            <div className="mt-3 space-y-1">
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, totalAttainmentPct)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-bold text-slate-500">
                <span>{totalAttainmentPct}% achieved</span>
                <span>{Math.max(0, FY26_27_TOTAL_SEATS - dashboardStats.grandActualSeats)} remaining</span>
              </div>
            </div>
          </div>

          <div className="bg-slate-50/80 border border-slate-200/70 rounded-2xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              <span>Total Revenue Goal (INR)</span>
              <Coins className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="mt-2">
              <div className="text-2xl font-black text-slate-950 font-mono">
                {formatINR(dashboardStats.grandActualRevenue)}
              </div>
              <div className="text-[11px] font-bold text-slate-500 font-mono mt-0.5">
                Target: {formatINR(FY26_27_TOTAL_REVENUE)}
              </div>
            </div>
            <div className="mt-3 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2.5 py-1 rounded-lg inline-flex items-center justify-between">
              <span>Ticket Value</span>
              <span className="font-mono">{formatINR(TICKET_VALUE_INR)} / seat</span>
            </div>
          </div>

          <div className="bg-slate-50/80 border border-slate-200/70 rounded-2xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              <span>Programs Subtotal</span>
              <Calendar className="w-3.5 h-3.5 text-indigo-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-950 font-mono">
                {dashboardStats.subtotalActualSeats}
              </span>
              <span className="text-xs font-bold text-slate-500 font-mono">
                / {FY26_27_SUBTOTAL_SEATS} seats
              </span>
            </div>
            <div className="mt-3 space-y-1">
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, programAttainmentPct)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-bold text-slate-500">
                <span>{dashboardStats.subtotalActualBatches} / {FY26_27_SUBTOTAL_BATCHES} batches active</span>
                <span>{formatINR(FY26_27_SUBTOTAL_REVENUE)}</span>
              </div>
            </div>
          </div>

          <div className="bg-slate-50/80 border border-slate-200/70 rounded-2xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              <span>Monthly Expectation</span>
              <TrendingUp className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-950 font-mono">
                {MONTHLY_EXPECTATION_MIN}–{MONTHLY_EXPECTATION_MAX}
              </span>
              <span className="text-xs font-bold text-slate-500">seats / mo / member</span>
            </div>
            <div className="mt-3 text-[10px] font-bold text-slate-600 bg-white border border-slate-200/80 px-2.5 py-1 rounded-lg flex items-center justify-between">
              <span>Team pace ({dashboardStats.elapsedMonths} mo):</span>
              <span className="font-mono font-black text-slate-900">
                {dashboardStats.teamMonthlyAvg.toFixed(1)} / {MONTHLY_TEAM_EXPECTATION_MIN}–{MONTHLY_TEAM_EXPECTATION_MAX} mo
              </span>
            </div>
          </div>
        </div>

        {/* Table 1: FY 2026-27 Program Target Matrix */}
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[860px]">
            <thead>
              <tr className="border-b-2 border-slate-200 bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4 rounded-tl-xl">Program</th>
                <th className="py-3.5 px-3 text-center">Seats / Batch</th>
                <th className="py-3.5 px-3 text-center">Aakib</th>
                <th className="py-3.5 px-3 text-center">Rejna</th>
                <th className="py-3.5 px-3 text-center">Saurav</th>
                <th className="py-3.5 px-3 text-center">No. of Batches</th>
                <th className="py-3.5 px-4 text-center">Total Seats (Actual / Target)</th>
                <th className="py-3.5 px-3 text-right">Ticket Value (INR)</th>
                <th className="py-3.5 px-4 text-right rounded-tr-xl">Total Revenue (INR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700 font-semibold">
              {dashboardStats.programRows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="font-extrabold text-slate-900">{row.program}</div>
                    <div className="text-[10px] text-slate-400 font-medium">{row.subtitle}</div>
                  </td>
                  <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-900">
                    {row.seatsPerBatch}
                  </td>
                  {CORE_TEAM_MEMBERS.map((member) => {
                    const actualCount = row.actualByMember[member];
                    const perBatchTarget = row.perOwnerPerBatch[member];
                    const annualProgramTarget = perBatchTarget * row.plannedBatches;
                    return (
                      <td key={member} className="py-3.5 px-3 text-center font-mono">
                        <div className="font-bold text-slate-900">{perBatchTarget} <span className="text-[10px] font-normal text-slate-400">/batch</span></div>
                        <div className="text-[10px] text-slate-500">
                          {actualCount} / {annualProgramTarget} yr
                        </div>
                      </td>
                    );
                  })}
                  <td className="py-3.5 px-3 text-center font-mono">
                    <span className="font-bold text-slate-900">{row.actualBatchesCount}</span>
                    <span className="text-slate-400"> / {row.plannedBatches}</span>
                    {row.actualBatchesList.length > 0 && (
                      <div className="text-[10px] text-slate-400 font-sans truncate max-w-[140px] mx-auto">
                        {row.id === 'advanced'
                          ? row.actualBatchesList
                              .map((bId) => {
                                const sched = getAdvancedBatchSchedule(bId);
                                return sched ? `B${bId} (${sched.shortMonth})` : `B${bId}`;
                              })
                              .join(', ')
                          : `B${row.actualBatchesList.join(', B')}`}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-col items-center gap-1">
                      <div className="font-mono text-xs">
                        <span className="font-black text-slate-950">{row.actualSeats}</span>
                        <span className="text-slate-400"> / {row.totalSeats}</span>
                        <span
                          className={`ml-1.5 text-[10px] font-extrabold ${
                            row.seatPct >= 100
                              ? 'text-emerald-600'
                              : row.seatPct >= 60
                              ? 'text-blue-600'
                              : 'text-amber-600'
                          }`}
                        >
                          ({row.seatPct}%)
                        </span>
                      </div>
                      <div className="w-28 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.seatPct >= 100
                              ? 'bg-emerald-500'
                              : row.seatPct >= 60
                              ? 'bg-blue-600'
                              : 'bg-amber-500'
                          }`}
                          style={{ width: `${Math.min(100, row.seatPct)}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono text-slate-600">
                    {formatINR(row.ticketValue)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono">
                    <div className="font-extrabold text-slate-900">{formatINR(row.totalRevenue)}</div>
                    <div className="text-[10px] text-emerald-700 font-bold">
                      Realized: {formatINR(row.actualRevenue)}
                    </div>
                  </td>
                </tr>
              ))}

              {/* Subtotal Row */}
              <tr className="bg-slate-100/80 font-extrabold text-slate-900 border-t border-slate-200">
                <td className="py-3 px-4" colSpan={5}>
                  Subtotal (Programs)
                </td>
                <td className="py-3 px-3 text-center font-mono">
                  {dashboardStats.subtotalActualBatches} / {FY26_27_SUBTOTAL_BATCHES}
                </td>
                <td className="py-3 px-4 text-center font-mono">
                  {dashboardStats.subtotalActualSeats} / {FY26_27_SUBTOTAL_SEATS}{' '}
                  <span className="text-[10px] text-blue-700">({programAttainmentPct}%)</span>
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-400">—</td>
                <td className="py-3 px-4 text-right font-mono">
                  <div>{formatINR(FY26_27_SUBTOTAL_REVENUE)}</div>
                  <div className="text-[10px] text-emerald-700 font-bold">
                    Realized: {formatINR(dashboardStats.subtotalActualRevenue)}
                  </div>
                </td>
              </tr>

              {/* Add-ons (GRV & PV) Row */}
              <tr className="hover:bg-slate-50/80 transition-colors">
                <td className="py-3.5 px-4" colSpan={5}>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{FY26_27_ADDONS_TARGET.program}</span>
                    {savingAddons && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
                    {addonsSavedToast && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                        <Check className="w-3 h-3" /> Saved
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3.5 px-3 text-center font-mono text-slate-400">—</td>
                <td className="py-3.5 px-4 text-center">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpdateAddonsSeats(addonsManualSeats - 1)}
                      aria-label="Decrease add-ons seats"
                      className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono text-xs">
                      <strong className="text-slate-950">{dashboardStats.addonsActualSeats}</strong>
                      <span className="text-slate-400"> / {FY26_27_ADDONS_TARGET.totalSeats}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleUpdateAddonsSeats(addonsManualSeats + 1)}
                      aria-label="Increase add-ons seats"
                      className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </td>
                <td className="py-3.5 px-3 text-right font-mono text-slate-600">
                  {formatINR(FY26_27_ADDONS_TARGET.ticketValue)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono">
                  <div className="font-extrabold text-slate-900">
                    {formatINR(FY26_27_ADDONS_TARGET.totalRevenue)}
                  </div>
                  <div className="text-[10px] text-emerald-700 font-bold">
                    Realized: {formatINR(dashboardStats.addonsActualRevenue)}
                  </div>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-slate-900 text-white text-xs font-black">
                <td className="py-3.5 px-4 rounded-bl-xl" colSpan={6}>
                  Total Seats FY 2026–27
                </td>
                <td className="py-3.5 px-4 text-center font-mono">
                  {dashboardStats.grandActualSeats} / {FY26_27_TOTAL_SEATS}{' '}
                  <span className="text-blue-300 text-[11px]">({totalAttainmentPct}%)</span>
                </td>
                <td className="py-3.5 px-3 text-right font-mono text-slate-400">—</td>
                <td className="py-3.5 px-4 text-right font-mono rounded-br-xl">
                  <div>{formatINR(FY26_27_TOTAL_REVENUE)}</div>
                  <div className="text-[10px] text-emerald-300 font-bold">
                    Realized: {formatINR(dashboardStats.grandActualRevenue)}
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </motion.div>

      {/* Table 2: Individual Annual Targets & Team Monthly Expectation */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 sm:p-8 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
              <Award className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-950 tracking-tight">
                Individual Annual Targets (FY 2026–27)
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                Per-counselor breakdown across Essentials (I–II), Advanced (III–IV) &amp; Weekend Essentials.
              </p>
            </div>
          </div>

          <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200/80 px-3.5 py-1.5 rounded-xl">
            Monthly Expectation: {MONTHLY_EXPECTATION_MIN} to {MONTHLY_EXPECTATION_MAX} seats / month per team member
          </div>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b-2 border-slate-200 bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4 rounded-tl-xl">Team Member</th>
                <th className="py-3.5 px-3 text-center">Essentials (I–II)</th>
                <th className="py-3.5 px-3 text-center">Advanced (III–IV)</th>
                <th className="py-3.5 px-3 text-center">Weekend Essentials</th>
                <th className="py-3.5 px-4 text-center">Annual Target</th>
                <th className="py-3.5 px-3 text-center">Monthly Pace</th>
                <th className="py-3.5 px-3 text-right">Ticket Value</th>
                <th className="py-3.5 px-4 text-right rounded-tr-xl">Revenue Contribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700 font-semibold">
              {dashboardStats.individualRows.map((row) => (
                <tr
                  key={row.member}
                  className={`transition-colors ${
                    row.isCurrentUserRow ? 'bg-blue-50/60 hover:bg-blue-50' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-800 font-extrabold text-[11px] flex items-center justify-center">
                        {row.member.charAt(0)}
                      </span>
                      <span className="font-extrabold text-slate-950">{row.member}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-center font-mono">
                    <span className="font-extrabold text-slate-900">{row.actualEssentials}</span>
                    <span className="text-slate-400"> / {row.essentials}</span>
                  </td>
                  <td className="py-3.5 px-3 text-center font-mono">
                    <span className="font-extrabold text-indigo-700">{row.actualAdvanced}</span>
                    <span className="text-slate-400"> / {row.advanced}</span>
                  </td>
                  <td className="py-3.5 px-3 text-center font-mono">
                    <span className="font-extrabold text-violet-700">{row.actualWeekend}</span>
                    <span className="text-slate-400"> / {row.weekend}</span>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-col items-center gap-1">
                      <div className="font-mono">
                        <span className="font-black text-slate-950">{row.actualTotal}</span>
                        <span className="text-slate-400"> / {row.annualTarget}</span>
                        <span
                          className={`ml-1.5 text-[10px] font-extrabold ${
                            row.pct >= 100
                              ? 'text-emerald-600'
                              : row.pct >= 60
                              ? 'text-blue-600'
                              : 'text-amber-600'
                          }`}
                        >
                          ({row.pct}%)
                        </span>
                      </div>
                      <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.pct >= 100
                              ? 'bg-emerald-500'
                              : row.pct >= 60
                              ? 'bg-blue-600'
                              : 'bg-amber-500'
                          }`}
                          style={{ width: `${Math.min(100, row.pct)}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-center font-mono">
                    <span className="font-bold text-slate-900">{row.monthlyAvg.toFixed(1)}</span>
                    <span className="text-slate-400"> / 8–9 mo</span>
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono text-slate-600">
                    {formatINR(row.ticketValue)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono">
                    <div className="font-extrabold text-slate-900">
                      {formatINR(row.revenueContribution)}
                    </div>
                    <div className="text-[10px] text-emerald-700 font-bold">
                      Realized: {formatINR(row.actualRevenue)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-900">
                <td className="py-3 px-4 rounded-bl-xl">Combined Team (Programs)</td>
                <td className="py-3 px-3 text-center font-mono">
                  {dashboardStats.individualRows.reduce((s, r) => s + r.actualEssentials, 0)} / 216
                </td>
                <td className="py-3 px-3 text-center font-mono">
                  {dashboardStats.individualRows.reduce((s, r) => s + r.actualAdvanced, 0)} / 42
                </td>
                <td className="py-3 px-3 text-center font-mono">
                  {dashboardStats.individualRows.reduce((s, r) => s + r.actualWeekend, 0)} / 36
                </td>
                <td className="py-3 px-4 text-center font-mono">
                  {dashboardStats.individualRows.reduce((s, r) => s + r.actualTotal, 0)} / 294
                </td>
                <td className="py-3 px-3 text-center font-mono">
                  {dashboardStats.teamMonthlyAvg.toFixed(1)} / {MONTHLY_TEAM_EXPECTATION_MIN}–{MONTHLY_TEAM_EXPECTATION_MAX} mo
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-400">—</td>
                <td className="py-3 px-4 text-right font-mono rounded-br-xl">
                  {formatINR(FY26_27_SUBTOTAL_REVENUE)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </motion.div>
    </div>
  );
}
