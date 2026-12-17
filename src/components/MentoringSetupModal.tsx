import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  applyWeekendCadenceToSchedule,
  buildDefaultScheduleSettings,
  exportMentoringSchedulePdf,
  getWeekdayName,
  MentoringScheduleSettings,
  WeekendCadence,
} from '../utils/mentoringSchedulePdf';
import { ShimmerButton } from '@/components/ui/shimmer-button';

export interface MentoringMemberRef {
  id: string;
  name: string;
  email: string;
  sourceBatch?: string;
}

export interface MentoringPairRow {
  pairIndex: number;
  coachId: string;
  coachName: string;
  coacheeId: string;
  coacheeName: string;
}

export interface MentoringGroup {
  id: string;
  name: string;
  size: number;
  members: MentoringMemberRef[];
  pairs: MentoringPairRow[];
}

export type MentoringAttendanceStatus = 'present' | 'absent' | 'excused' | 'unmarked';

export interface MentoringAttendanceState {
  records: Record<string, Record<string, MentoringAttendanceStatus>>;
  notes?: Record<string, string>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface MentoringParticipantProgress {
  checkInConfirmed?: boolean;
  recordingSubmitted?: boolean;
  transcriptSubmitted?: boolean;
  oralStatus?: 'pending' | 'scheduled' | 'cleared' | 'reassess';
  certificateIssued?: boolean;
  accStatus?: 'in_progress' | 'applied' | 'certified';
}

export interface MentoringCohortSetup {
  groups: MentoringGroup[];
  excludedMemberIds?: string[];
  includedMembers?: MentoringMemberRef[];
  schedule?: MentoringScheduleSettings;
  attendance?: MentoringAttendanceState;
  participantProgress?: Record<string, MentoringParticipantProgress>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ParticipantSearchCandidate {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  batchNumber?: string;
}

interface MentoringSetupModalProps {
  batchName: string;
  mentoringStartDate?: string;
  participants: Array<{ id: string; firstName: string; lastName: string; email: string; batchNumber?: string }>;
  allParticipants?: ParticipantSearchCandidate[];
  initialSetup?: MentoringCohortSetup;
  isSaving: boolean;
  onClose: () => void;
  onSave: (setup: MentoringCohortSetup) => Promise<void>;
}

const OPEN_SLOT_PREFIX = '__open__';

export function computeRecommendedGroupSizes(totalParticipants: number): number[] {
  if (totalParticipants <= 10) return [10];
  const evenTotal = totalParticipants % 2 === 0 ? totalParticipants : totalParticipants + 1;
  const maxGroups = Math.max(1, Math.floor(evenTotal / 10));
  const preferredGroups = Math.max(1, Math.round(evenTotal / 12));
  const numGroups = Math.min(maxGroups, preferredGroups);
  const totalPairs = evenTotal / 2;
  const basePairs = Math.floor(totalPairs / numGroups);
  const remPairs = totalPairs % numGroups;
  return Array.from({ length: numGroups }, (_, idx) => (basePairs + (idx < remPairs ? 1 : 0)) * 2);
}

function buildGroupPairs(members: MentoringMemberRef[], groupSize: number): MentoringPairRow[] {
  const safeSize = Math.max(2, groupSize);
  const realMembers = members.slice(0, safeSize);
  const openCount = Math.max(0, safeSize - realMembers.length);
  const openSlots: MentoringMemberRef[] = Array.from({ length: openCount }, (_, idx) => ({
    id: `${OPEN_SLOT_PREFIX}${realMembers.length + idx + 1}`,
    name: `Open Seat #${realMembers.length + idx + 1}`,
    email: '',
  }));

  // If 2+ real participants and either 0 or 2+ open seats exist, close real-participant cycle cleanly
  // so every real participant both coaches and is coached by a real participant right at the top.
  if (realMembers.length >= 2 && openSlots.length !== 1) {
    const realPairs: MentoringPairRow[] = realMembers.map((coach, idx) => {
      const coachee = realMembers[(idx + 1) % realMembers.length];
      return {
        pairIndex: idx + 1,
        coachId: coach.id,
        coachName: coach.name,
        coacheeId: coachee.id,
        coacheeName: coachee.name,
      };
    });
    const openPairs: MentoringPairRow[] = openSlots.map((coach, idx) => {
      const coachee = openSlots[(idx + 1) % openSlots.length];
      return {
        pairIndex: realMembers.length + idx + 1,
        coachId: coach.id,
        coachName: coach.name,
        coacheeId: coachee.id,
        coacheeName: coachee.name,
      };
    });
    return [...realPairs, ...openPairs];
  }

  // Fallback for 0, 1, or odd single-open-slot bridge
  const allSlots = [...realMembers, ...openSlots];
  return allSlots.map((coach, idx) => {
    const coachee = allSlots[(idx + 1) % allSlots.length];
    return {
      pairIndex: idx + 1,
      coachId: coach.id,
      coachName: coach.name,
      coacheeId: coachee.id,
      coacheeName: coachee.name,
    };
  });
}

function buildGroupsFromSizes(
  sizes: number[],
  members: MentoringMemberRef[],
  shuffleMembers: boolean
): MentoringGroup[] {
  const ordered = [...members];
  if (shuffleMembers) {
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
  }

  let cursor = 0;
  return sizes.map((size, idx) => {
    const labelChar = String.fromCharCode(65 + idx);
    const assigned = ordered.slice(cursor, cursor + size);
    cursor += assigned.length;
    return {
      id: `group_${idx + 1}`,
      name: `Group ${labelChar}`,
      size,
      members: assigned,
      pairs: buildGroupPairs(assigned, size),
    };
  });
}

export default function MentoringSetupModal({
  batchName,
  mentoringStartDate,
  participants,
  allParticipants = [],
  initialSetup,
  isSaving,
  onClose,
  onSave,
}: MentoringSetupModalProps) {
  const currentBatchPool: MentoringMemberRef[] = useMemo(
    () =>
      participants.map((p) => ({
        id: p.id,
        name: `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.email || 'Participant',
        email: p.email || '',
        ...(p.batchNumber ? { sourceBatch: String(p.batchNumber).trim() } : {}),
      })),
    [participants]
  );

  const [excludedMemberIds, setExcludedMemberIds] = useState<string[]>(() =>
    Array.isArray(initialSetup?.excludedMemberIds) ? initialSetup.excludedMemberIds : []
  );
  const [includedMembers, setIncludedMembers] = useState<MentoringMemberRef[]>(() =>
    Array.isArray(initialSetup?.includedMembers) ? initialSetup.includedMembers : []
  );
  const [inclusionSearch, setInclusionSearch] = useState('');
  const [showRosterPanel, setShowRosterPanel] = useState(true);

  const computeEffectivePool = (excludedIds: string[], included: MentoringMemberRef[]): MentoringMemberRef[] => {
    const excludedSet = new Set(excludedIds);
    const currentBatchIds = new Set(currentBatchPool.map((m) => m.id));
    const activeCurrent = currentBatchPool.filter((m) => !excludedSet.has(m.id));
    const activeInclusions = included.filter(
      (m) => !excludedSet.has(m.id) && !currentBatchIds.has(m.id)
    );
    return [...activeCurrent, ...activeInclusions];
  };

  const memberPool: MentoringMemberRef[] = useMemo(
    () => computeEffectivePool(excludedMemberIds, includedMembers),
    [currentBatchPool, excludedMemberIds, includedMembers]
  );

  const [groups, setGroups] = useState<MentoringGroup[]>(() => {
    const initialPool = computeEffectivePool(
      Array.isArray(initialSetup?.excludedMemberIds) ? initialSetup.excludedMemberIds : [],
      Array.isArray(initialSetup?.includedMembers) ? initialSetup.includedMembers : []
    );
    if (initialSetup?.groups?.length) {
      return initialSetup.groups;
    }
    const defaultSizes = computeRecommendedGroupSizes(initialPool.length);
    return buildGroupsFromSizes(defaultSizes, initialPool, false);
  });

  const [activeGroupIdx, setActiveGroupIdx] = useState(0);
  const [sizeInputs, setSizeInputs] = useState<string[]>(() => {
    const initialPool = computeEffectivePool(
      Array.isArray(initialSetup?.excludedMemberIds) ? initialSetup.excludedMemberIds : [],
      Array.isArray(initialSetup?.includedMembers) ? initialSetup.includedMembers : []
    );
    return (
      initialSetup?.groups?.length
        ? initialSetup.groups.map((g) => g.size)
        : computeRecommendedGroupSizes(initialPool.length)
    ).map(String);
  });
  const [scheduleSettings, setScheduleSettings] = useState<MentoringScheduleSettings>(() =>
    buildDefaultScheduleSettings(mentoringStartDate, initialSetup?.schedule)
  );
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);

  const safeGroupIdx = Math.min(activeGroupIdx, Math.max(0, groups.length - 1));
  const activeGroup = groups[safeGroupIdx];

  // Live validation across all groups
  const validation = useMemo(() => {
    const errors: string[] = [];
    const groupStats = groups.map((group, idx) => {
      const parsedSize = Number(sizeInputs[idx] ?? group.size);
      const isValidEvenSize =
        Number.isInteger(parsedSize) && parsedSize >= 10 && parsedSize % 2 === 0;
      if (!isValidEvenSize) {
        errors.push(`${group.name}: Group size must be an even number and at least 10 (entered: "${sizeInputs[idx]}").`);
      }

      const coachCount = new Map<string, number>();
      const coacheeCount = new Map<string, number>();
      let hasSelfPair = false;

      group.pairs.forEach((row) => {
        if (row.coachId && row.coachId === row.coacheeId) {
          hasSelfPair = true;
        }
        if (row.coachId && !row.coachId.startsWith(OPEN_SLOT_PREFIX)) {
          coachCount.set(row.coachId, (coachCount.get(row.coachId) || 0) + 1);
        }
        if (row.coacheeId && !row.coacheeId.startsWith(OPEN_SLOT_PREFIX)) {
          coacheeCount.set(row.coacheeId, (coacheeCount.get(row.coacheeId) || 0) + 1);
        }
      });

      if (hasSelfPair) {
        errors.push(`${group.name}: A participant cannot be both Coach and Coachee in the same pair.`);
      }

      const overCapMembers: string[] = [];
      const memberBalances = group.members.map((m) => {
        const asCoach = coachCount.get(m.id) || 0;
        const asCoachee = coacheeCount.get(m.id) || 0;
        if (asCoach > 2 || asCoachee > 2) {
          overCapMembers.push(`${m.name} (Coach: ${asCoach}, Coachee: ${asCoachee})`);
        }
        return {
          member: m,
          asCoach,
          asCoachee,
          isExactOnceEach: asCoach === 1 && asCoachee === 1,
          isOverCap: asCoach > 2 || asCoachee > 2,
        };
      });

      if (overCapMembers.length > 0) {
        errors.push(
          `${group.name}: Cannot exceed 2 times in Coach or Coachee role — ${overCapMembers.join(', ')}.`
        );
      }

      return {
        isValidEvenSize,
        hasSelfPair,
        memberBalances,
        allExactOnceEach:
          memberBalances.length > 0 && memberBalances.every((b) => b.isExactOnceEach),
      };
    });

    const totalConfiguredSeats = groups.reduce((sum, g) => sum + g.size, 0);
    const totalAssignedParticipants = groups.reduce((sum, g) => sum + g.members.length, 0);

    return {
      errors,
      canSave: errors.length === 0,
      groupStats,
      totalConfiguredSeats,
      totalAssignedParticipants,
    };
  }, [groups, sizeInputs]);

  const handleSizeInputChange = (idx: number, rawVal: string) => {
    // Allow only digits so odd/invalid numbers show clear validation before fixing
    const cleaned = rawVal.replace(/[^0-9]/g, '');
    const nextInputs = [...sizeInputs];
    nextInputs[idx] = cleaned;
    setSizeInputs(nextInputs);

    const num = Number(cleaned);
    if (Number.isInteger(num) && num >= 10 && num % 2 === 0) {
      setGroups((prev) =>
        prev.map((g, gIdx) => {
          if (gIdx !== idx) return g;
          return {
            ...g,
            size: num,
            pairs: buildGroupPairs(g.members, num),
          };
        })
      );
    }
  };

  const handleStepGroupSize = (idx: number, delta: number) => {
    const current = groups[idx]?.size || 12;
    const next = Math.max(10, current + delta);
    const evenNext = next % 2 === 0 ? next : next + 1;
    const nextInputs = [...sizeInputs];
    nextInputs[idx] = String(evenNext);
    setSizeInputs(nextInputs);
    handleRegenerateFromSizes(
      groups.map((g, gIdx) => (gIdx === idx ? evenNext : g.size)),
      false
    );
  };

  const syncGroupsWithPool = (nextPool: MentoringMemberRef[]) => {
    const poolById = new Map(nextPool.map((m) => [m.id, m]));
    const assignedIds = new Set<string>();

    // Preserve existing group assignments for remaining members
    const updatedGroups = groups.map((g) => {
      const keptMembers = g.members
        .filter((m) => poolById.has(m.id))
        .map((m) => poolById.get(m.id)!);
      keptMembers.forEach((m) => assignedIds.add(m.id));
      return { ...g, members: keptMembers };
    });

    // Place any newly included or restored members into groups with open capacity
    const unassigned = nextPool.filter((m) => !assignedIds.has(m.id));
    unassigned.forEach((member) => {
      const openGroup = updatedGroups.find((g) => g.members.length < g.size);
      if (openGroup) {
        openGroup.members.push(member);
      } else if (updatedGroups.length > 0) {
        const last = updatedGroups[updatedGroups.length - 1];
        last.size += 2;
        last.members.push(member);
      }
    });

    const rebuilt = updatedGroups.map((g) => ({
      ...g,
      pairs: buildGroupPairs(g.members, g.size),
    }));
    setGroups(rebuilt);
    setSizeInputs(rebuilt.map((g) => String(g.size)));
  };

  const handleToggleExcludeMember = (memberId: string) => {
    const exists = excludedMemberIds.includes(memberId);
    const nextExcluded = exists
      ? excludedMemberIds.filter((id) => id !== memberId)
      : [...excludedMemberIds, memberId];
    setExcludedMemberIds(nextExcluded);
    syncGroupsWithPool(computeEffectivePool(nextExcluded, includedMembers));
  };

  const handleIncludeExternalMember = (candidate: ParticipantSearchCandidate) => {
    const cleanName =
      `${candidate.firstName || ''} ${candidate.lastName || ''}`.trim() ||
      candidate.email ||
      'Participant';
    const cleanBatch = candidate.batchNumber ? String(candidate.batchNumber).trim() : '';
    const ref: MentoringMemberRef = {
      id: candidate.id,
      name: cleanBatch ? `${cleanName} (B${cleanBatch})` : cleanName,
      email: candidate.email || '',
      ...(cleanBatch ? { sourceBatch: cleanBatch } : {}),
    };
    if (includedMembers.some((m) => m.id === ref.id)) return;
    const nextIncluded = [...includedMembers, ref];
    const nextExcluded = excludedMemberIds.filter((id) => id !== ref.id);
    setIncludedMembers(nextIncluded);
    setExcludedMemberIds(nextExcluded);
    syncGroupsWithPool(computeEffectivePool(nextExcluded, nextIncluded));
    setInclusionSearch('');
  };

  const handleRemoveIncludedMember = (memberId: string) => {
    const nextIncluded = includedMembers.filter((m) => m.id !== memberId);
    setIncludedMembers(nextIncluded);
    syncGroupsWithPool(computeEffectivePool(excludedMemberIds, nextIncluded));
  };

  const inclusionSearchResults = useMemo(() => {
    const q = inclusionSearch.trim().toLowerCase();
    const currentIds = new Set(currentBatchPool.map((m) => m.id));
    const includedIds = new Set(includedMembers.map((m) => m.id));
    const eligible = allParticipants.filter(
      (p) => !currentIds.has(p.id) && !includedIds.has(p.id)
    );
    if (!q) return [];
    return eligible
      .filter((p) => {
        const fullName = `${p.firstName || ''} ${p.lastName || ''}`.toLowerCase();
        const email = (p.email || '').toLowerCase();
        const batch = String(p.batchNumber || '').toLowerCase();
        return fullName.includes(q) || email.includes(q) || batch.includes(q) || `batch ${batch}`.includes(q);
      })
      .slice(0, 8);
  }, [inclusionSearch, allParticipants, currentBatchPool, includedMembers]);

  const handleRegenerateFromSizes = (targetSizes: number[], shuffle: boolean, customPool?: MentoringMemberRef[]) => {
    const nextGroups = buildGroupsFromSizes(targetSizes, customPool ?? memberPool, shuffle);
    setGroups(nextGroups);
    setSizeInputs(targetSizes.map(String));
    setActiveGroupIdx((prev) => Math.min(prev, Math.max(0, nextGroups.length - 1)));
  };

  const handleAddGroup = () => {
    const nextSizes = [...groups.map((g) => g.size), 12];
    handleRegenerateFromSizes(nextSizes, false);
    setActiveGroupIdx(nextSizes.length - 1);
  };

  const handleRemoveGroup = (idx: number) => {
    const remaining = groups
      .filter((_, i) => i !== idx)
      .map((g, i) => ({
        ...g,
        id: `group-${i + 1}`,
        name: `Group ${String.fromCharCode(65 + i)}`,
      }));
    setGroups(remaining);
    setSizeInputs(remaining.map((g) => String(g.size)));
    setActiveGroupIdx((prev) => Math.min(prev, Math.max(0, remaining.length - 1)));
  };

  const handlePairChange = (
    groupIdx: number,
    pairIdx: number,
    role: 'coach' | 'coachee',
    selectedMemberId: string
  ) => {
    setGroups((prev) =>
      prev.map((g, gIdx) => {
        if (gIdx !== groupIdx) return g;
        const memberObj =
          g.members.find((m) => m.id === selectedMemberId) ||
          ({
            id: selectedMemberId,
            name: selectedMemberId.startsWith(OPEN_SLOT_PREFIX)
              ? `Open Seat #${selectedMemberId.replace(OPEN_SLOT_PREFIX, '')}`
              : 'Participant',
            email: '',
          } as MentoringMemberRef);

        const nextPairs = g.pairs.map((row, rIdx) => {
          if (rIdx !== pairIdx) return row;
          return role === 'coach'
            ? { ...row, coachId: memberObj.id, coachName: memberObj.name }
            : { ...row, coacheeId: memberObj.id, coacheeName: memberObj.name };
        });
        return { ...g, pairs: nextPairs };
      })
    );
  };

  const handleExportPairsCsv = () => {
    const headers = ['Group', 'Pair #', 'Coach', 'Coachee'];
    const escapeCell = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const rows: string[] = [];
    groups.forEach((g) => {
      g.pairs.forEach((p) => {
        rows.push([g.name, String(p.pairIndex), p.coachName, p.coacheeName].map(escapeCell).join(','));
      });
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${batchName.replace(/\s+/g, '_')}_Mentoring_Pairs.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const activeStats = validation.groupStats[safeGroupIdx];
  const openSlotsInActiveGroup = activeGroup
    ? Array.from({ length: Math.max(0, activeGroup.size - activeGroup.members.length) }, (_, idx) => ({
        id: `${OPEN_SLOT_PREFIX}${activeGroup.members.length + idx + 1}`,
        name: `Open Seat #${activeGroup.members.length + idx + 1}`,
        email: '',
      }))
    : [];
  const dropdownOptions = activeGroup ? [...activeGroup.members, ...openSlotsInActiveGroup] : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                Mentoring Step 1
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1">
                <Users className="w-3 h-3 text-slate-500" />
                {memberPool.length} Joining ({currentBatchPool.length} Batch
                {excludedMemberIds.length > 0 ? ` - ${excludedMemberIds.length} Excl` : ''}
                {includedMembers.length > 0 ? ` + ${includedMembers.length} Incl` : ''}) ·{' '}
                {validation.totalConfiguredSeats} Mentoring Seats
              </span>
            </div>
            <h3 className="text-xl font-bold text-slate-900 mt-1">
              {batchName} — Mentoring Cohort Setup
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Even group sizes only (min 10 per group; e.g. 24 → 12+12, 36 → 12×3). Pair Coach &amp; Coachee so each person is Coach once &amp; Coachee once (never &gt; 2 times).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 self-end sm:self-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Schedule & PDF Export Settings Bar */}
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowScheduleEditor((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-indigo-50/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 flex-wrap">
                <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-xs font-bold text-slate-900">
                  Schedule Dates, Mentor &amp; Oral Assessment PDF Details
                </span>
                {scheduleSettings.mentorName && (
                  <span className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-[10px] font-bold text-indigo-700">
                    Mentor: {scheduleSettings.mentorName}
                  </span>
                )}
                {scheduleSettings.sessions?.[0]?.date && (
                  <span className="text-[11px] text-slate-600">
                    9 Sessions ({scheduleSettings.sessions[0].date} &rarr;{' '}
                    {scheduleSettings.sessions[scheduleSettings.sessions.length - 1]?.date})
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-[10px] font-bold text-indigo-700">
                  {scheduleSettings.weekendCadence === 'saturday'
                    ? 'Saturday Only'
                    : scheduleSettings.weekendCadence === 'sunday'
                    ? 'Sunday Only'
                    : 'Sat & Sun'}
                </span>
              </div>
              <span className="text-xs font-semibold text-indigo-700 inline-flex items-center gap-1 shrink-0">
                {showScheduleEditor ? 'Hide' : 'Configure for PDF'}
                {showScheduleEditor ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </span>
            </button>

            {showScheduleEditor && (
              <div className="px-4 pb-4 pt-2 border-t border-indigo-200/60 bg-white space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Mentor Name (Header)
                    </label>
                    <input
                      type="text"
                      value={scheduleSettings.mentorName || ''}
                      onChange={(e) =>
                        setScheduleSettings((prev) => ({ ...prev, mentorName: e.target.value }))
                      }
                      placeholder="e.g. M. S MANI"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Submission Email
                    </label>
                    <input
                      type="email"
                      value={scheduleSettings.coordinatorEmail || ''}
                      onChange={(e) =>
                        setScheduleSettings((prev) => ({
                          ...prev,
                          coordinatorEmail: e.target.value,
                        }))
                      }
                      placeholder="savneet.kaur@xmonks.com"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Recording + Transcript Deadline
                    </label>
                    <input
                      type="date"
                      value={scheduleSettings.submissionDeadlineDate || ''}
                      onChange={(e) =>
                        setScheduleSettings((prev) => ({
                          ...prev,
                          submissionDeadlineDate: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Oral Assessment Date
                    </label>
                    <input
                      type="date"
                      value={scheduleSettings.oralAssessmentDate || ''}
                      onChange={(e) =>
                        setScheduleSettings((prev) => ({
                          ...prev,
                          oralAssessmentDate: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium"
                    />
                  </div>
                </div>

                {/* Weekend Day Cadence Selector */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                      Weekend Session Cadence
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Auto-schedule all 9 sessions on Saturdays only, Sundays only, or both Saturday &amp; Sunday.
                    </span>
                  </div>
                  <div className="inline-flex items-center p-1 rounded-xl bg-white border border-slate-200 shadow-2xs shrink-0">
                    {(
                      [
                        { id: 'saturday', label: 'Saturday Only' },
                        { id: 'sunday', label: 'Sunday Only' },
                        { id: 'sat_sun', label: 'Both (Sat & Sun)' },
                      ] as const
                    ).map((opt) => {
                      const active = (scheduleSettings.weekendCadence || 'sat_sun') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setScheduleSettings((prev) =>
                              applyWeekendCadenceToSchedule(
                                prev,
                                opt.id as WeekendCadence,
                                mentoringStartDate
                              )
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="max-h-56 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Session</th>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Day</th>
                          <th className="px-3 py-2">Time (IST)</th>
                          <th className="px-3 py-2">Format</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(scheduleSettings.sessions || []).map((sess, sIdx) => (
                          <tr key={sess.sessionNumber}>
                            <td className="px-3 py-1.5 font-mono text-slate-500">
                              {sess.sessionNumber}
                            </td>
                            <td className="px-3 py-1.5 font-semibold text-slate-800">
                              {sess.sessionLabel}
                            </td>
                            <td className="px-3 py-1.5">
                              <input
                                type="date"
                                value={sess.date}
                                onChange={(e) => {
                                  const nextDate = e.target.value;
                                  setScheduleSettings((prev) => ({
                                    ...prev,
                                    sessions: (prev.sessions || []).map((s, idx) =>
                                      idx === sIdx ? { ...s, date: nextDate } : s
                                    ),
                                  }));
                                }}
                                className="px-2 py-1 rounded-lg border border-slate-200 text-xs"
                              />
                            </td>
                            <td className="px-3 py-1.5 text-slate-600">
                              {getWeekdayName(sess.date)}
                            </td>
                            <td className="px-3 py-1.5">
                              <input
                                type="text"
                                value={sess.timeRange}
                                onChange={(e) => {
                                  const nextTime = e.target.value;
                                  setScheduleSettings((prev) => ({
                                    ...prev,
                                    sessions: (prev.sessions || []).map((s, idx) =>
                                      idx === sIdx ? { ...s, timeRange: nextTime } : s
                                    ),
                                  }));
                                }}
                                className="w-40 px-2 py-1 rounded-lg border border-slate-200 text-xs"
                              />
                            </td>
                            <td className="px-3 py-1.5 text-slate-600">
                              {sess.kind === 'pairs'
                                ? 'Coaching Pairs'
                                : sess.topicLabel || sess.kind}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Roster Exceptions (Exclude Current) & Cross-Batch Inclusions */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => setShowRosterPanel((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left bg-slate-50/80 hover:bg-slate-100/70 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 flex-wrap">
                <Users className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-xs font-bold text-slate-900">
                  Exceptions &amp; Previous-Batch Inclusions
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                  {memberPool.length} Active for Pairing
                </span>
                {excludedMemberIds.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700">
                    {excludedMemberIds.length} Excluded
                  </span>
                )}
                {includedMembers.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700">
                    +{includedMembers.length} Included
                  </span>
                )}
              </div>
              <span className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1 shrink-0">
                {showRosterPanel ? 'Hide' : 'Manage Roster'}
                {showRosterPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </button>

            {showRosterPanel && (
              <div className="p-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Left: Exclusions from Current Batch */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h5 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <UserMinus className="w-3.5 h-3.5 text-rose-500" />
                        Current Batch Roster (Exclude Opt-Outs)
                      </h5>
                      <p className="text-[11px] text-slate-500">
                        Click a participant to exclude them if they are not joining mentoring.
                      </p>
                    </div>
                  </div>

                  {currentBatchPool.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-2">
                      No enrolled participants found in this batch yet.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 rounded-xl bg-slate-50 border border-slate-200/80">
                      {currentBatchPool.map((m) => {
                        const isExcluded = excludedMemberIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => handleToggleExcludeMember(m.id)}
                            title={
                              isExcluded
                                ? `Click to include ${m.name} back in pairing`
                                : `Click to exclude ${m.name} from pairing`
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                              isExcluded
                                ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                                : 'bg-white border-slate-200 text-slate-800 hover:border-rose-300 hover:bg-rose-50/40'
                            }`}
                          >
                            <span className={isExcluded ? 'line-through opacity-75' : ''}>
                              {m.name}
                            </span>
                            {isExcluded ? (
                              <RotateCcw className="w-3 h-3 text-rose-600 shrink-0" />
                            ) : (
                              <X className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right: Inclusions from Previous / Other Batches */}
                <div className="space-y-2.5">
                  <div>
                    <h5 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5 text-indigo-600" />
                      Include Previous / Other Batch Participants
                    </h5>
                    <p className="text-[11px] text-slate-500">
                      Search by name, email, or batch number (e.g. Batch 68) to add to pairing.
                    </p>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={inclusionSearch}
                      onChange={(e) => setInclusionSearch(e.target.value)}
                      placeholder="Search participant name, email, or batch..."
                      className="w-full pl-8 pr-8 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                    {inclusionSearch && (
                      <button
                        type="button"
                        onClick={() => setInclusionSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {inclusionSearch.trim() && (
                      <div className="mt-1.5 rounded-xl border border-indigo-200 bg-white shadow-lg max-h-44 overflow-y-auto divide-y divide-slate-100">
                        {inclusionSearchResults.length === 0 ? (
                          <div className="px-3 py-2.5 text-xs text-slate-400 text-center">
                            No matching participants from other batches found.
                          </div>
                        ) : (
                          inclusionSearchResults.map((cand) => {
                            const fullName =
                              `${cand.firstName || ''} ${cand.lastName || ''}`.trim() ||
                              cand.email ||
                              'Participant';
                            return (
                              <div
                                key={cand.id}
                                className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-indigo-50/40"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-bold text-slate-900 truncate">
                                      {fullName}
                                    </span>
                                    {cand.batchNumber && (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold shrink-0">
                                        Batch {cand.batchNumber}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 truncate font-mono">
                                    {cand.email || 'No email'}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleIncludeExternalMember(cand)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                  Include
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {includedMembers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-indigo-50/50 border border-indigo-200/80">
                      {includedMembers.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-xs font-semibold text-indigo-900"
                        >
                          <span>{m.name}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveIncludedMember(m.id)}
                            className="text-indigo-400 hover:text-rose-600 cursor-pointer"
                            title={`Remove ${m.name}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Group Sizing Config Bar */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Group Allocation (Even Numbers Only · Min 10 / Group)
                </h4>
                <p className="text-[11px] text-slate-500">
                  {memberPool.length < 10
                    ? `Currently ${memberPool.length} participant(s) enrolled. Minimum group size is 10 (remaining seats stay open until enrollment completes).`
                    : memberPool.length % 2 !== 0
                    ? `${memberPool.length} participants enrolled (odd number). Group capacity uses even numbers (${validation.totalConfiguredSeats} seats) with 1 open seat or custom group counts.`
                    : `Recommended split for ${memberPool.length} participants: ${computeRecommendedGroupSizes(memberPool.length).join(' + ')}.`}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    handleRegenerateFromSizes(computeRecommendedGroupSizes(memberPool.length), false)
                  }
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Auto-Split ({computeRecommendedGroupSizes(memberPool.length).join(' + ')})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleRegenerateFromSizes(
                      groups.map((g) => g.size),
                      true
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Shuffle Pairs
                </button>
                <button
                  type="button"
                  onClick={handleAddGroup}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Group
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {groups.map((group, idx) => {
                const rawVal = sizeInputs[idx] ?? String(group.size);
                const parsed = Number(rawVal);
                const valid = Number.isInteger(parsed) && parsed >= 10 && parsed % 2 === 0;
                return (
                  <div
                    key={group.id}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border bg-white ${
                      valid ? 'border-slate-200' : 'border-rose-400 bg-rose-50/40'
                    }`}
                  >
                    <span className="text-xs font-bold text-slate-800">{group.name}:</span>
                    <button
                      type="button"
                      onClick={() => handleStepGroupSize(idx, -2)}
                      disabled={group.size <= 10}
                      className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold text-slate-700 cursor-pointer"
                      title="Decrease by 2"
                    >
                      -2
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={rawVal}
                      onChange={(e) => handleSizeInputChange(idx, e.target.value)}
                      className={`w-12 text-center py-1 rounded-lg border text-xs font-bold focus:outline-none ${
                        valid
                          ? 'border-slate-200 text-slate-900'
                          : 'border-rose-400 text-rose-700 bg-rose-50'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => handleStepGroupSize(idx, 2)}
                      className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                      title="Increase by 2"
                    >
                      +2
                    </button>
                    <span className="text-[11px] text-slate-400 font-medium">
                      ({group.members.length} assigned)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveGroup(idx)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                      title={`Delete ${group.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            {validation.errors.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                {validation.errors.map((err, i) => (
                  <p key={i} className="flex items-center gap-1.5 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    {err}
                  </p>
                ))}
              </div>
            )}
          </div>

          {groups.length === 0 ? (
            <div className="p-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
              <Users className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-700">
                No mentoring groups configured.
              </p>
              <p className="text-[11px] text-slate-500">
                Click <strong>+ Add Group</strong> or <strong>Auto-Split</strong> above to create a group, or click <strong>Save Mentoring Cohort Setup</strong> to clear groups.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {groups.map((group, idx) => {
                const gStat = validation.groupStats[idx];
                const isSelected = idx === safeGroupIdx;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setActiveGroupIdx(idx)}
                    className={`px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{group.name}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {group.size} seats
                    </span>
                    {gStat?.allExactOnceEach && gStat.isValidEvenSize && !gStat.hasSelfPair && (
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${isSelected ? 'text-emerald-300' : 'text-emerald-600'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Group 2-Column Coach & Coachee Table + Role Balance */}
          {activeGroup && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Two-Column Coach & Coachee Pairing Table */}
              <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {activeGroup.name} Pairing Table ({activeGroup.pairs.length} Pairs)
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    Each participant: 1× Coach &amp; 1× Coachee (Max 2)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-4 w-14">#</th>
                        <th className="py-2.5 px-4">Coach</th>
                        <th className="py-2.5 px-4">Coachee</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {activeGroup.pairs.map((row, rowIdx) => {
                        const isSelfPair = row.coachId && row.coachId === row.coacheeId;
                        return (
                          <tr
                            key={row.pairIndex}
                            className={isSelfPair ? 'bg-rose-50/70' : 'hover:bg-slate-50/60'}
                          >
                            <td className="py-2.5 px-4 text-xs font-mono font-bold text-slate-400">
                              {row.pairIndex}
                            </td>
                            <td className="py-2 px-4">
                              <select
                                value={row.coachId}
                                onChange={(e) =>
                                  handlePairChange(safeGroupIdx, rowIdx, 'coach', e.target.value)
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                              >
                                {dropdownOptions.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-4">
                              <select
                                value={row.coacheeId}
                                onChange={(e) =>
                                  handlePairChange(safeGroupIdx, rowIdx, 'coachee', e.target.value)
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                              >
                                {dropdownOptions.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Member Role Balance Strip */}
              <div className="lg:col-span-4 bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
                <div>
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {activeGroup.name} Role Balance
                  </h5>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Target: Coach 1× · Coachee 1× (Cannot exceed 2×)
                  </p>
                </div>

                {activeStats && activeStats.memberBalances.length > 0 ? (
                  <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-0.5">
                    {activeStats.memberBalances.map(({ member, asCoach, asCoachee, isExactOnceEach, isOverCap }) => (
                      <div
                        key={member.id}
                        className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                          isOverCap
                            ? 'bg-rose-50 border-rose-300 text-rose-900'
                            : isExactOnceEach
                            ? 'bg-white border-emerald-200 text-slate-800'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        <span className="font-semibold truncate">{member.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px]">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              asCoach > 2
                                ? 'bg-rose-200 text-rose-900'
                                : asCoach === 1
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            C:{asCoach}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              asCoachee > 2
                                ? 'bg-rose-200 text-rose-900'
                                : asCoachee === 1
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            E:{asCoachee}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    No participants assigned to {activeGroup.name} yet.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPairsCsv}
              disabled={groups.length === 0}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              Export Pairs CSV
            </button>
            <ShimmerButton
              type="button"
              disabled={groups.length === 0}
              onClick={() =>
                exportMentoringSchedulePdf({
                  batchName,
                  groups,
                  schedule: scheduleSettings,
                  onlyGroupIndex: groups.length > 1 ? safeGroupIdx : undefined,
                })
              }
              background="#0f172a"
              shimmerColor="#fb923c"
              borderRadius="12px"
              className="px-3.5 py-2 text-xs font-bold gap-1.5 shadow-xs"
            >
              <FileText className="w-3.5 h-3.5 text-orange-400" />
              {groups.length > 1
                ? `Export ${activeGroup?.name || 'Group'} Schedule PDF`
                : 'Export Schedule PDF'}
            </ShimmerButton>
            {groups.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  exportMentoringSchedulePdf({
                    batchName,
                    groups,
                    schedule: scheduleSettings,
                  })
                }
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                All Groups PDF
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSaving || !validation.canSave}
              onClick={() =>
                onSave({
                  groups,
                  excludedMemberIds,
                  includedMembers,
                  schedule: scheduleSettings,
                  ...(initialSetup?.attendance ? { attendance: initialSetup.attendance } : {}),
                  ...(initialSetup?.participantProgress
                    ? { participantProgress: initialSetup.participantProgress }
                    : {}),
                  updatedAt: new Date().toISOString(),
                })
              }
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Mentoring Cohort Setup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
