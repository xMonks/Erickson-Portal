import React, { useEffect, useMemo, useState } from 'react';
import { onSnapshot } from 'firebase/firestore';
import { saveAs } from 'file-saver';
import {
  Bug,
  CheckCircle2,
  Clock,
  Download,
  Inbox,
  Lightbulb,
  Loader2,
  MessageSquare,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  User,
  XCircle,
} from 'lucide-react';
import { NumberTicker } from '@/components/ui/number-ticker';
import {
  deletePlatformRequest,
  PlatformRequestItem,
  RequestCategory,
  RequestStatus,
  updatePlatformRequest,
  USER_REQUESTS_DOC,
} from '../utils/userRequests';

interface RequestsViewProps {
  currentUser?: string;
}

const STATUS_META: Record<
  RequestStatus,
  { label: string; badge: string }
> = {
  pending: {
    label: 'Pending Review',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  in_progress: {
    label: 'In Progress',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  resolved: {
    label: 'Resolved',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  dismissed: {
    label: 'Dismissed',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

const CATEGORY_META: Record<
  RequestCategory,
  { label: string; icon: React.ComponentType<{ className?: string }>; badge: string }
> = {
  suggestion: {
    label: 'Suggestion',
    icon: Lightbulb,
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  feedback: {
    label: 'Feedback',
    icon: MessageSquare,
    badge: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  feature: {
    label: 'New Feature',
    icon: Sparkles,
    badge: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  bug: {
    label: 'Bug / Issue',
    icon: Bug,
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export default function RequestsView({ currentUser = 'admin' }: RequestsViewProps) {
  const [requests, setRequests] = useState<PlatformRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<RequestStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<RequestCategory | 'all'>('all');
  const [submitterFilter, setSubmitterFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(USER_REQUESTS_DOC, (snap) => {
      if (snap.exists() && Array.isArray(snap.data()?.requests)) {
        const list = snap.data().requests as PlatformRequestItem[];
        setRequests(list);
        setNoteDrafts((prev) => {
          const next = { ...prev };
          list.forEach((item) => {
            if (next[item.id] === undefined) {
              next[item.id] = item.adminNote || '';
            }
          });
          return next;
        });
      } else {
        setRequests([]);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const stats = useMemo(() => {
    return {
      total: requests.length,
      pending: requests.filter((r) => r.status === 'pending').length,
      inProgress: requests.filter((r) => r.status === 'in_progress').length,
      resolved: requests.filter((r) => r.status === 'resolved').length,
    };
  }, [requests]);

  const uniqueSubmitters = useMemo(() => {
    const set = new Set<string>();
    requests.forEach((r) => {
      if (r.submittedBy) set.add(r.submittedBy);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (submitterFilter !== 'all' && r.submittedBy !== submitterFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.submittedBy.toLowerCase().includes(q) ||
        r.module.toLowerCase().includes(q) ||
        (r.adminNote || '').toLowerCase().includes(q)
      );
    });
  }, [requests, statusFilter, categoryFilter, submitterFilter, searchQuery]);

  const handleStatusChange = async (item: PlatformRequestItem, nextStatus: RequestStatus) => {
    setBusyId(item.id);
    try {
      await updatePlatformRequest({
        id: item.id,
        status: nextStatus,
        adminNote: noteDrafts[item.id] ?? item.adminNote ?? '',
        actor: currentUser,
      });
    } catch (err) {
      console.error('Error updating request:', err);
      alert('Failed to update request status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: PlatformRequestItem) => {
    if (!window.confirm(`Permanently delete request "${item.title}" from ${item.submittedBy}?`)) {
      return;
    }
    setBusyId(item.id);
    try {
      await deletePlatformRequest(item.id, currentUser);
    } catch (err) {
      console.error('Error deleting request:', err);
      alert('Failed to delete request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Created At',
      'Submitted By',
      'Category',
      'Portal Section',
      'Priority',
      'Status',
      'Title',
      'Description',
      'Admin Response',
      'Resolved By',
      'Resolved At',
    ];
    const esc = (v: string | undefined) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = filteredRequests.map((r) =>
      [
        r.id,
        r.createdAt,
        r.submittedBy,
        r.category,
        r.module,
        r.priority,
        r.status,
        r.title,
        r.description,
        r.adminNote,
        r.resolvedBy,
        r.resolvedAt,
      ]
        .map(esc)
        .join(',')
    );
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    saveAs(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `Platform_User_Requests_${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Hero Summary Card */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-bold uppercase tracking-wider text-rose-700">
              <Inbox className="w-3.5 h-3.5" />
              Admin Request &amp; Feedback Desk
            </span>
            <h2 className="text-2xl font-extrabold text-slate-950 tracking-tight">
              User Suggestions, Feedback &amp; Issue Requests
            </h2>
            <p className="text-sm text-slate-500">
              Review portal requests submitted by team members, add resolution notes, and update status in real time.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRequests.length === 0}
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer self-start md:self-auto"
          >
            <Download className="w-4 h-4 text-slate-500" />
            Export Requests CSV
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Total Requests
            </span>
            <div className="text-3xl font-black text-slate-900 font-mono">
              <NumberTicker value={stats.total} />
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
              Pending Review
            </span>
            <div className="text-3xl font-black text-amber-900 font-mono">
              <NumberTicker value={stats.pending} className="text-amber-900" />
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
              In Progress
            </span>
            <div className="text-3xl font-black text-blue-900 font-mono">
              <NumberTicker value={stats.inProgress} className="text-blue-900" />
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Resolved
            </span>
            <div className="text-3xl font-black text-emerald-900 font-mono">
              <NumberTicker value={stats.resolved} className="text-emerald-900" />
            </div>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All (${requests.length})` },
              { id: 'pending', label: `Pending (${stats.pending})` },
              { id: 'in_progress', label: `In Progress (${stats.inProgress})` },
              { id: 'resolved', label: `Resolved (${stats.resolved})` },
              { id: 'dismissed', label: 'Dismissed' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as RequestCategory | 'all')}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="all">All Types</option>
            <option value="suggestion">Suggestions</option>
            <option value="feedback">Feedback</option>
            <option value="feature">New Features</option>
            <option value="bug">Bugs / Issues</option>
          </select>

          <select
            value={submitterFilter}
            onChange={(e) => setSubmitterFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="all">All Users</option>
            {uniqueSubmitters.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, note, module..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>
      </div>

      {/* Request Cards */}
      {filteredRequests.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-12 text-center space-y-2">
          <Inbox className="w-9 h-9 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No requests match this filter</h3>
          <p className="text-xs text-slate-500">
            When team members click &quot;Raise a Request&quot;, their suggestions and feedback appear here in real time.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((item) => {
            const sMeta = STATUS_META[item.status] || STATUS_META.pending;
            const cMeta = CATEGORY_META[item.category] || CATEGORY_META.suggestion;
            const CatIcon = cMeta.icon;
            const isBusy = busyId === item.id;

            return (
              <div
                key={item.id}
                className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${sMeta.badge}`}
                      >
                        {sMeta.label}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 ${cMeta.badge}`}
                      >
                        <CatIcon className="w-3 h-3" />
                        {cMeta.label}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {item.module}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          item.priority === 'high'
                            ? 'bg-rose-100 text-rose-800'
                            : item.priority === 'medium'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.priority} Priority
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">{item.title}</h3>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                      <User className="w-3.5 h-3.5 text-slate-500" />
                      {item.submittedBy}
                    </span>
                    <span className="text-[11px]">{new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50/70 border border-slate-100 rounded-2xl p-3.5">
                  {item.description}
                </p>

                {/* Resolution Note & Action Bar */}
                <div className="pt-2 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                  <div className="lg:col-span-7 space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">
                      Admin Response / Resolution Note (visible to {item.submittedBy})
                    </label>
                    <input
                      type="text"
                      value={noteDrafts[item.id] ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Add resolution summary, timeline, or feedback response..."
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>

                  <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-2">
                    {item.status !== 'in_progress' && item.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(item, 'in_progress')}
                        className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        In Progress
                      </button>
                    )}

                    {item.status !== 'resolved' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(item, 'resolved')}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Resolve
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(item, 'pending')}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reopen
                      </button>
                    )}

                    {item.status !== 'dismissed' && item.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(item, 'dismissed')}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Dismiss
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(item)}
                      title="Delete request"
                      className="p-2 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {item.resolvedAt && item.resolvedBy && (
                  <p className="text-[11px] text-emerald-700 font-semibold">
                    Resolved by {item.resolvedBy} on {new Date(item.resolvedAt).toLocaleString()}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
