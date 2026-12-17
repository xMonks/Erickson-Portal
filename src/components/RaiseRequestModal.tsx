import React, { useEffect, useState } from 'react';
import { onSnapshot } from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  Bug,
  CheckCircle2,
  Clock,
  Lightbulb,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { PortalView, PORTAL_NAV_ITEMS } from './Sidebar';
import {
  PlatformRequestItem,
  RequestCategory,
  RequestPriority,
  RequestStatus,
  submitPlatformRequest,
  USER_REQUESTS_DOC,
} from '../utils/userRequests';

interface RaiseRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: string;
  currentView: PortalView;
}

const CATEGORY_OPTIONS: {
  id: RequestCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}[] = [
  { id: 'suggestion', label: 'Suggestion', icon: Lightbulb, hint: 'Improve an existing workflow' },
  { id: 'feedback', label: 'Feedback', icon: MessageSquare, hint: 'Share experience or UI notes' },
  { id: 'feature', label: 'New Feature', icon: Sparkles, hint: 'Request new portal capability' },
  { id: 'bug', label: 'Bug / Issue', icon: Bug, hint: 'Report unexpected behaviour' },
];

const PRIORITY_OPTIONS: { id: RequestPriority; label: string; style: string }[] = [
  { id: 'low', label: 'Low', style: 'border-slate-200 bg-slate-50 text-slate-700' },
  { id: 'medium', label: 'Medium', style: 'border-amber-200 bg-amber-50 text-amber-800' },
  { id: 'high', label: 'High', style: 'border-rose-200 bg-rose-50 text-rose-700' },
];

const STATUS_BADGES: Record<RequestStatus, { label: string; classes: string }> = {
  pending: { label: 'Pending Review', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  in_progress: { label: 'In Progress', classes: 'bg-blue-50 text-blue-700 border-blue-200' },
  resolved: { label: 'Resolved', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  dismissed: { label: 'Closed', classes: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export default function RaiseRequestModal({
  isOpen,
  onClose,
  currentUser,
  currentView,
}: RaiseRequestModalProps) {
  const [activeTab, setActiveTab] = useState<'new' | 'mine'>('new');
  const [category, setCategory] = useState<RequestCategory>('suggestion');
  const [moduleName, setModuleName] = useState<string>('General');
  const [priority, setPriority] = useState<RequestPriority>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [myRequests, setMyRequests] = useState<PlatformRequestItem[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    const matchedNav = PORTAL_NAV_ITEMS.find((n) => n.id === currentView);
    setModuleName(matchedNav ? matchedNav.label : 'General');
    setSubmitMessage(null);
  }, [isOpen, currentView]);

  useEffect(() => {
    if (!isOpen) return;
    const unsub = onSnapshot(USER_REQUESTS_DOC, (snap) => {
      if (snap.exists() && Array.isArray(snap.data()?.requests)) {
        const all = snap.data().requests as PlatformRequestItem[];
        setMyRequests(
          all.filter((r) => r.submittedBy.toLowerCase() === currentUser.toLowerCase())
        );
      } else {
        setMyRequests([]);
      }
    });
    return () => unsub();
  }, [isOpen, currentUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setSubmitMessage({
        type: 'error',
        text: 'Please provide both a short subject and details for your request.',
      });
      return;
    }
    setIsSubmitting(true);
    setSubmitMessage(null);
    try {
      await submitPlatformRequest({
        submittedBy: currentUser,
        category,
        module: moduleName,
        priority,
        title,
        description,
      });
      setTitle('');
      setDescription('');
      setSubmitMessage({
        type: 'success',
        text: 'Your request has been sent to the Admin team. You can track its progress under "My Requests".',
      });
    } catch (err) {
      console.error('Error submitting request:', err);
      setSubmitMessage({
        type: 'error',
        text: 'Failed to submit request. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const moduleChoices = [
    ...PORTAL_NAV_ITEMS.filter((item) => !item.adminOnly).map((item) => item.label),
    'General / Platform-wide',
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
              <MessageSquarePlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                Raise a Request or Feedback
              </h2>
              <p className="text-xs text-slate-500">
                Share suggestions, issues, or improvements directly with the Portal Admin.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-100 flex items-center gap-2 bg-white">
          <button
            type="button"
            onClick={() => setActiveTab('new')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'new'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            New Request
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mine')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'mine'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            My Requests
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] ${
                activeTab === 'mine' ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
              }`}
            >
              {myRequests.length}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          <AnimatePresence mode="wait">
            {activeTab === 'new' ? (
              <motion.form
                key="new"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleSubmit}
                className="space-y-4"
              >
                {submitMessage && (
                  <div
                    className={`p-3 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                      submitMessage.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {submitMessage.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      {submitMessage.text}
                    </span>
                    {submitMessage.type === 'success' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('mine')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Track Status
                      </button>
                    )}
                  </div>
                )}

                {/* Request Type */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Request Type</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {CATEGORY_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const selected = category === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCategory(opt.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            selected
                              ? 'bg-rose-50 border-rose-400 text-rose-900 shadow-xs'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 mb-1 ${selected ? 'text-rose-600' : 'text-slate-400'}`}
                          />
                          <p className="text-xs font-bold">{opt.label}</p>
                          <p className="text-[10px] opacity-75 leading-tight mt-0.5">{opt.hint}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Module & Priority */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Portal Section</label>
                    <select
                      value={moduleName}
                      onChange={(e) => setModuleName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    >
                      {moduleChoices.map((label) => (
                        <option key={label} value={label}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">Priority</label>
                    <div className="grid grid-cols-3 gap-2">
                      {PRIORITY_OPTIONS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setPriority(p.id)}
                          className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                            priority === p.id
                              ? `${p.style} ring-2 ring-slate-900/15`
                              : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Subject */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Subject / Summary</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Add WhatsApp export in Mentoring Groups or batch filter improvement"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400"
                  />
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Details &amp; Suggestions</label>
                  <textarea
                    rows={4}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe what would help your workflow, any specific batch or participant example, or feedback..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400 resize-y"
                  />
                </div>

                <div className="pt-2 flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500">
                    Submitting as <strong className="text-slate-700">{currentUser}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      {isSubmitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {isSubmitting ? 'Sending...' : 'Submit Request'}
                    </button>
                  </div>
                </div>
              </motion.form>
            ) : (
              <motion.div
                key="mine"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-3"
              >
                {myRequests.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-center space-y-2">
                    <Clock className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">No requests submitted yet</p>
                    <p className="text-xs text-slate-500">
                      Use the New Request tab to share feedback or suggest an improvement.
                    </p>
                  </div>
                ) : (
                  myRequests.map((req) => {
                    const badge = STATUS_BADGES[req.status] || STATUS_BADGES.pending;
                    return (
                      <div
                        key={req.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.classes}`}>
                              {badge.label}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                              {req.category}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                              {req.module}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {new Date(req.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900">{req.title}</h4>
                        <p className="text-xs text-slate-600 whitespace-pre-wrap">{req.description}</p>
                        {req.adminNote && (
                          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3 space-y-0.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                              Admin Response {req.resolvedBy ? `(${req.resolvedBy})` : ''}
                            </p>
                            <p className="text-xs text-emerald-950">{req.adminNote}</p>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}
