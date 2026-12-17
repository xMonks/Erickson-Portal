import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Loader2,
  MessageSquarePlus,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  buildDefaultScheduleSettings,
  formatOrdinalDate,
  getWeekdayName,
  MentoringSessionSlot,
} from '../utils/mentoringSchedulePdf';
import type {
  MentoringAttendanceState,
  MentoringAttendanceStatus,
  MentoringCohortSetup,
  MentoringGroup,
  MentoringMemberRef,
} from './MentoringSetupModal';

interface MentoringAttendanceModalProps {
  batchName: string;
  mentoringStartDate?: string;
  participants: Array<{
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    batchNumber?: string;
  }>;
  mentoringSetup?: MentoringCohortSetup;
  isSaving: boolean;
  embedded?: boolean;
  onClose?: () => void;
  onOpenCohortSetup?: () => void;
  onSave: (attendance: MentoringAttendanceState) => Promise<void>;
}

const NEXT_STATUS: Record<MentoringAttendanceStatus, MentoringAttendanceStatus> = {
  unmarked: 'present',
  present: 'absent',
  absent: 'excused',
  excused: 'unmarked',
};

function shortDateLabel(ymd?: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return 'TBD';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
}

function getRecordKey(groupId: string, memberId: string): string {
  return `${groupId}:${memberId}`;
}

export default function MentoringAttendanceModal({
  batchName,
  mentoringStartDate,
  participants,
  mentoringSetup,
  isSaving,
  embedded = false,
  onClose,
  onOpenCohortSetup,
  onSave,
}: MentoringAttendanceModalProps) {
  const hasConfiguredGroups = Boolean(mentoringSetup?.groups?.length);

  const effectiveGroups: MentoringGroup[] = useMemo(() => {
    if (mentoringSetup?.groups?.length) {
      return mentoringSetup.groups;
    }
    const excludedSet = new Set(mentoringSetup?.excludedMemberIds || []);
    const batchMembers: MentoringMemberRef[] = participants
      .filter((p) => !excludedSet.has(p.id))
      .map((p) => ({
        id: p.id,
        name: `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.email || 'Participant',
        email: p.email || '',
        ...(p.batchNumber ? { sourceBatch: String(p.batchNumber).trim() } : {}),
      }));
    const included = (mentoringSetup?.includedMembers || []).filter(
      (m) => !excludedSet.has(m.id) && !batchMembers.some((b) => b.id === m.id)
    );
    return [
      {
        id: 'group_1',
        name: 'Group A',
        size: Math.max(10, batchMembers.length + included.length),
        members: [...batchMembers, ...included],
        pairs: [],
      },
    ];
  }, [mentoringSetup, participants]);

  const sessions: MentoringSessionSlot[] = useMemo(() => {
    const built = buildDefaultScheduleSettings(mentoringStartDate, mentoringSetup?.schedule);
    return built.sessions || [];
  }, [mentoringStartDate, mentoringSetup?.schedule]);

  const [activeGroupIdx, setActiveGroupIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'absences' | 'unmarked'>('all');
  const [records, setRecords] = useState<Record<string, Record<string, MentoringAttendanceStatus>>>(
    () => JSON.parse(JSON.stringify(mentoringSetup?.attendance?.records || {}))
  );
  const [notesMap, setNotesMap] = useState<Record<string, string>>(
    () => ({ ...(mentoringSetup?.attendance?.notes || {}) })
  );
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  useEffect(() => {
    setRecords(JSON.parse(JSON.stringify(mentoringSetup?.attendance?.records || {})));
    setNotesMap({ ...(mentoringSetup?.attendance?.notes || {}) });
    setActiveGroupIdx(0);
  }, [batchName, mentoringSetup?.attendance]);

  const safeGroupIdx = Math.min(activeGroupIdx, Math.max(0, effectiveGroups.length - 1));
  const activeGroup = effectiveGroups[safeGroupIdx];

  const getCellStatus = (
    groupId: string,
    memberId: string,
    sessionNumber: number
  ): MentoringAttendanceStatus => {
    const key = getRecordKey(groupId, memberId);
    return records[key]?.[String(sessionNumber)] || 'unmarked';
  };

  const handleCycleCell = (groupId: string, memberId: string, sessionNumber: number) => {
    const key = getRecordKey(groupId, memberId);
    const sKey = String(sessionNumber);
    setRecords((prev) => {
      const current = prev[key]?.[sKey] || 'unmarked';
      const next = NEXT_STATUS[current];
      const nextRow = { ...(prev[key] || {}) };
      if (next === 'unmarked') {
        delete nextRow[sKey];
      } else {
        nextRow[sKey] = next;
      }
      return { ...prev, [key]: nextRow };
    });
  };

  const handleMarkSessionAll = (sessionNumber: number) => {
    if (!activeGroup || activeGroup.members.length === 0) return;
    const sKey = String(sessionNumber);
    const allAlreadyPresent = activeGroup.members.every(
      (m) => getCellStatus(activeGroup.id, m.id, sessionNumber) === 'present'
    );
    const nextVal: MentoringAttendanceStatus = allAlreadyPresent ? 'unmarked' : 'present';
    setRecords((prev) => {
      const next = { ...prev };
      activeGroup.members.forEach((m) => {
        const key = getRecordKey(activeGroup.id, m.id);
        const row = { ...(next[key] || {}) };
        if (nextVal === 'unmarked') {
          delete row[sKey];
        } else {
          row[sKey] = nextVal;
        }
        next[key] = row;
      });
      return next;
    });
  };

  const computeGroupStats = (group: MentoringGroup) => {
    let presentCount = 0;
    let absentCount = 0;
    let excusedCount = 0;
    let markedCells = 0;
    const sessionsWithMarks = new Set<number>();

    const memberStats = group.members.map((member) => {
      let mPresent = 0;
      let mAbsent = 0;
      let mExcused = 0;
      let mMarked = 0;
      sessions.forEach((sess) => {
        const st = getCellStatus(group.id, member.id, sess.sessionNumber);
        if (st !== 'unmarked') {
          mMarked++;
          markedCells++;
          sessionsWithMarks.add(sess.sessionNumber);
        }
        if (st === 'present') {
          mPresent++;
          presentCount++;
        } else if (st === 'absent') {
          mAbsent++;
          absentCount++;
        } else if (st === 'excused') {
          mExcused++;
          excusedCount++;
        }
      });
      const pctOfMarked = mMarked > 0 ? Math.round((mPresent / mMarked) * 100) : null;
      const pctOfTotal = sessions.length > 0 ? Math.round((mPresent / sessions.length) * 100) : 0;
      return {
        member,
        present: mPresent,
        absent: mAbsent,
        excused: mExcused,
        marked: mMarked,
        pctOfMarked,
        pctOfTotal,
      };
    });

    const overallRate = markedCells > 0 ? Math.round((presentCount / markedCells) * 100) : null;
    const eligibleCount = memberStats.filter(
      (s) => s.marked === 0 || (s.pctOfMarked !== null && s.pctOfMarked >= 80)
    ).length;

    return {
      presentCount,
      absentCount,
      excusedCount,
      markedCells,
      sessionsMarkedCount: sessionsWithMarks.size,
      overallRate,
      eligibleCount,
      memberStats,
    };
  };

  const activeStats = useMemo(
    () => (activeGroup ? computeGroupStats(activeGroup) : null),
    [activeGroup, records, sessions]
  );

  const filteredMemberStats = useMemo(() => {
    if (!activeStats) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeStats.memberStats.filter((item) => {
      if (q) {
        const match =
          item.member.name.toLowerCase().includes(q) ||
          item.member.email.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (statusFilter === 'absences') {
        return item.absent > 0 || item.excused > 0;
      }
      if (statusFilter === 'unmarked') {
        return item.marked < sessions.length;
      }
      return true;
    });
  }, [activeStats, searchQuery, statusFilter, sessions.length]);

  const handleExportCsv = () => {
    const escapeCell = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const headers = [
      'Group',
      'Participant',
      'Email',
      'Source Batch',
      ...sessions.map((s) => `S${s.sessionNumber} (${shortDateLabel(s.date)})`),
      'Present',
      'Absent',
      'Excused',
      'Marked / 9',
      'Attendance % (Marked)',
      'Notes',
    ];
    const csvRows: string[] = [];
    effectiveGroups.forEach((grp) => {
      const gStats = computeGroupStats(grp);
      gStats.memberStats.forEach((ms) => {
        const key = getRecordKey(grp.id, ms.member.id);
        const rowCells = [
          grp.name,
          ms.member.name,
          ms.member.email,
          ms.member.sourceBatch || batchName.replace(/^Batch\s+/i, ''),
          ...sessions.map((s) => {
            const st = getCellStatus(grp.id, ms.member.id, s.sessionNumber);
            return st === 'unmarked' ? '' : st.toUpperCase();
          }),
          String(ms.present),
          String(ms.absent),
          String(ms.excused),
          String(ms.marked),
          ms.pctOfMarked !== null ? `${ms.pctOfMarked}%` : 'N/A',
          notesMap[key] || '',
        ];
        csvRows.push(rowCells.map(escapeCell).join(','));
      });
    });

    const csv = [headers.map(escapeCell).join(','), ...csvRows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${batchName.replace(/\s+/g, '_')}_Mentoring_Attendance.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    const cleanedNotes: Record<string, string> = {};
    Object.entries(notesMap).forEach(([k, v]) => {
      const trimmed = String(v || '').trim();
      if (trimmed) cleanedNotes[k] = trimmed;
    });
    const cleanedRecords: Record<string, Record<string, MentoringAttendanceStatus>> = {};
    Object.entries(records).forEach(([k, row]) => {
      const filtered: Record<string, MentoringAttendanceStatus> = {};
      Object.entries(row || {}).forEach(([sKey, st]) => {
        if (st && st !== 'unmarked') filtered[sKey] = st;
      });
      if (Object.keys(filtered).length > 0) cleanedRecords[k] = filtered;
    });

    await onSave({
      records: cleanedRecords,
      notes: cleanedNotes,
      updatedAt: new Date().toISOString(),
    });
  };

  const cardContent = (
    <div
      className={
        embedded
          ? 'bg-white rounded-3xl border border-slate-200 shadow-sm w-full flex flex-col overflow-hidden'
          : 'bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden'
      }
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/80">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold uppercase tracking-wider text-indigo-700 inline-flex items-center gap-1">
                <ClipboardCheck className="w-3 h-3" />
                Mentoring Attendance Tracker
              </span>
              {mentoringSetup?.attendance?.updatedAt && (
                <span className="text-[11px] text-slate-500 font-medium">
                  Last saved{' '}
                  {new Date(mentoringSetup.attendance.updatedAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                  {mentoringSetup.attendance.updatedBy
                    ? ` by ${mentoringSetup.attendance.updatedBy}`
                    : ''}
                </span>
              )}
            </div>
            <h3 className="text-xl font-bold text-slate-900 mt-1">
              {batchName} — Mentoring Session Attendance (Sessions 1–9)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any session cell to cycle status:{' '}
              <strong className="text-emerald-700">Present (P)</strong> →{' '}
              <strong className="text-rose-700">Absent (A)</strong> →{' '}
              <strong className="text-amber-700">Excused (E)</strong> →{' '}
              <strong className="text-slate-500">Unmarked</strong>. Click a column&apos;s{' '}
              <strong>All P</strong> button to mark an entire session quickly.
            </p>
          </div>
          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 self-end sm:self-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {!hasConfiguredGroups && (
            <div className="px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Mentoring groups haven&apos;t been split yet — showing current cohort roster under{' '}
                  <strong>Group A</strong>. You can still mark attendance now or set up groups first.
                </span>
              </div>
              {onOpenCohortSetup && (
                <button
                  type="button"
                  onClick={onOpenCohortSetup}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Open Cohort Setup
                </button>
              )}
            </div>
          )}

          {/* Group Switcher + KPI Strip */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {effectiveGroups.map((group, idx) => {
                const stats = computeGroupStats(group);
                const selected = idx === safeGroupIdx;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setActiveGroupIdx(idx)}
                    className={`px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{group.name}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] ${
                        selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {group.members.length} members
                    </span>
                    {stats.overallRate !== null && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                          selected
                            ? 'bg-emerald-400/20 text-emerald-200'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {stats.overallRate}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeStats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Active Roster</div>
                  <div className="text-sm font-black text-slate-900 mt-0.5">
                    {activeGroup?.members.length || 0} Members
                  </div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Sessions Logged</div>
                  <div className="text-sm font-black text-blue-700 mt-0.5 font-mono">
                    {activeStats.sessionsMarkedCount} / {sessions.length}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Present Rate</div>
                  <div className="text-sm font-black text-emerald-900 mt-0.5 font-mono">
                    {activeStats.overallRate !== null ? `${activeStats.overallRate}%` : '—'}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-200">
                  <div className="text-[10px] font-bold uppercase text-indigo-700">80%+ Eligible</div>
                  <div className="text-sm font-black text-indigo-900 mt-0.5 font-mono">
                    {activeStats.eligibleCount} / {activeGroup?.members.length || 0}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Search, Filter & Legend Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2.5 flex-wrap flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search participant or email..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div className="inline-flex items-center p-0.5 rounded-xl bg-white border border-slate-200 text-[11px] font-semibold">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'absences', label: 'Absences / Excused' },
                    { id: 'unmarked', label: 'Pending Marks' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                      statusFilter === f.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                P · Present
              </span>
              <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                A · Absent
              </span>
              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                E · Excused
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white text-slate-500 border border-slate-200">
                — · Unmarked
              </span>
            </div>
          </div>

          {/* Attendance Matrix Table */}
          {activeGroup && activeGroup.members.length > 0 ? (
            <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[920px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                      <th className="py-3 px-4 sticky left-0 z-10 bg-slate-50 border-r border-slate-200 min-w-[230px]">
                        Participant ({filteredMemberStats.length})
                      </th>
                      {sessions.map((sess) => {
                        const allPresent = activeGroup.members.every(
                          (m) => getCellStatus(activeGroup.id, m.id, sess.sessionNumber) === 'present'
                        );
                        return (
                          <th
                            key={sess.sessionNumber}
                            className="py-2.5 px-2 text-center border-r border-slate-100 min-w-[78px]"
                            title={`Session ${sess.sessionNumber} (${sess.sessionLabel}): ${formatOrdinalDate(sess.date)} · ${getWeekdayName(sess.date)} · ${sess.timeRange}`}
                          >
                            <div className="font-extrabold text-slate-800">S{sess.sessionNumber}</div>
                            <div className="text-[10px] font-medium text-slate-500">
                              {shortDateLabel(sess.date)}
                            </div>
                            <div className="text-[9px] font-semibold text-indigo-600 truncate max-w-[70px] mx-auto">
                              {sess.kind === 'intro'
                                ? 'Intro'
                                : sess.kind === 'demo'
                                ? 'Demo'
                                : 'Pairs'}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleMarkSessionAll(sess.sessionNumber)}
                              className={`mt-1 px-1.5 py-0.5 rounded text-[9px] font-bold border transition-colors cursor-pointer ${
                                allPresent
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                              title={
                                allPresent
                                  ? `Clear Session ${sess.sessionNumber} marks`
                                  : `Mark all in ${activeGroup.name} Present for Session ${sess.sessionNumber}`
                              }
                            >
                              {allPresent ? 'Clear' : 'All P'}
                            </button>
                          </th>
                        );
                      })}
                      <th className="py-3 px-3 text-center min-w-[100px] bg-slate-50">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredMemberStats.length === 0 ? (
                      <tr>
                        <td colSpan={sessions.length + 2} className="py-10 text-center text-slate-400">
                          No participants match the current search/filter.
                        </td>
                      </tr>
                    ) : (
                      filteredMemberStats.map((ms) => {
                        const rowKey = getRecordKey(activeGroup.id, ms.member.id);
                        const existingNote = notesMap[rowKey] || '';
                        const isEditingNote = editingNoteKey === rowKey;
                        return (
                          <tr key={ms.member.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 sticky left-0 z-10 bg-white border-r border-slate-200">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 truncate">
                                    {ms.member.name}
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate font-mono">
                                    {ms.member.email || 'No email'}
                                  </div>
                                  {existingNote && !isEditingNote && (
                                    <div className="mt-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] text-amber-900 truncate max-w-[180px]">
                                      {existingNote}
                                    </div>
                                  )}
                                  {isEditingNote && (
                                    <div className="mt-1.5 flex items-center gap-1">
                                      <input
                                        type="text"
                                        autoFocus
                                        value={noteDraft}
                                        onChange={(e) => setNoteDraft(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            setNotesMap((prev) => ({ ...prev, [rowKey]: noteDraft }));
                                            setEditingNoteKey(null);
                                          }
                                          if (e.key === 'Escape') setEditingNoteKey(null);
                                        }}
                                        placeholder="Absence / makeup note..."
                                        className="w-36 px-2 py-0.5 rounded border border-blue-400 text-[11px] focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setNotesMap((prev) => ({ ...prev, [rowKey]: noteDraft }));
                                          setEditingNoteKey(null);
                                        }}
                                        className="p-1 bg-blue-600 text-white rounded cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteKey(isEditingNote ? null : rowKey);
                                    setNoteDraft(existingNote);
                                  }}
                                  className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded cursor-pointer shrink-0"
                                  title="Add attendance note"
                                >
                                  <MessageSquarePlus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>

                            {sessions.map((sess) => {
                              const st = getCellStatus(
                                activeGroup.id,
                                ms.member.id,
                                sess.sessionNumber
                              );
                              return (
                                <td
                                  key={sess.sessionNumber}
                                  className="py-2 px-1.5 text-center border-r border-slate-100"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCycleCell(
                                        activeGroup.id,
                                        ms.member.id,
                                        sess.sessionNumber
                                      )
                                    }
                                    title={`${ms.member.name} · Session ${sess.sessionNumber} (${shortDateLabel(sess.date)}): ${st.toUpperCase()} — Click to change`}
                                    className={`w-10 h-8 rounded-xl border text-xs font-extrabold transition-all cursor-pointer inline-flex items-center justify-center ${
                                      st === 'present'
                                        ? 'bg-emerald-500 border-emerald-600 text-white shadow-2xs hover:bg-emerald-600'
                                        : st === 'absent'
                                        ? 'bg-rose-500 border-rose-600 text-white shadow-2xs hover:bg-rose-600'
                                        : st === 'excused'
                                        ? 'bg-amber-400 border-amber-500 text-slate-950 shadow-2xs hover:bg-amber-500'
                                        : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-blue-300 hover:text-blue-600'
                                    }`}
                                  >
                                    {st === 'present'
                                      ? 'P'
                                      : st === 'absent'
                                      ? 'A'
                                      : st === 'excused'
                                      ? 'E'
                                      : '—'}
                                  </button>
                                </td>
                              );
                            })}

                            <td className="py-2 px-3 text-center">
                              <div className="inline-flex flex-col items-center gap-0.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold font-mono border ${
                                    ms.pctOfMarked === null
                                      ? 'bg-slate-100 text-slate-500 border-slate-200'
                                      : ms.pctOfMarked >= 80
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : ms.pctOfMarked >= 50
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}
                                >
                                  {ms.present}/{ms.marked || sessions.length}
                                  {ms.pctOfMarked !== null ? ` (${ms.pctOfMarked}%)` : ''}
                                </span>
                                {(ms.absent > 0 || ms.excused > 0) && (
                                  <span className="text-[10px] text-slate-500 font-mono">
                                    {ms.absent > 0 ? `${ms.absent}A` : ''}
                                    {ms.absent > 0 && ms.excused > 0 ? ' · ' : ''}
                                    {ms.excused > 0 ? `${ms.excused}E` : ''}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="py-12 rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
              <Users className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">
                No participants available in {activeGroup?.name || 'this group'}
              </p>
              <p className="text-xs text-slate-500">
                Enroll participants in {batchName} or include participants from previous batches in Cohort Setup.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export Attendance CSV
          </button>

          <div className="flex items-center justify-end gap-2">
            {!embedded && onClose ? (
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setRecords(JSON.parse(JSON.stringify(mentoringSetup?.attendance?.records || {})));
                  setNotesMap({ ...(mentoringSetup?.attendance?.notes || {}) });
                }}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Reset Unsaved
              </button>
            )}
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Save Mentoring Attendance
            </button>
          </div>
        </div>
      </div>
  );

  if (embedded) return cardContent;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs">
      {cardContent}
    </div>
  );
}
