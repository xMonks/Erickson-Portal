import React, { useState, useEffect, useMemo, useRef } from 'react';
import { onSnapshot, writeBatch, doc, updateDoc, setDoc, deleteDoc, deleteField } from 'firebase/firestore';
import { db } from '../firebase';
import { subscribeParticipants } from '../utils/participantsStore';
import { Search, Filter, X, ChevronDown, ChevronUp, Download, Upload, Loader2, Mail, Phone, MapPin, Building2, Briefcase, GraduationCap, Linkedin, Plus, Send, Trash2, AlertCircle, CalendarPlus, Edit3, MessageCircle, Sparkles, Camera, ExternalLink, Image, Check, Pencil, Clock } from 'lucide-react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import RandomFactWidget from './RandomFactWidget';
import AIParticipantModal from './AIParticipantModal';
import { normalizeClientPartner, matchesClientPartner } from '../utils/clientPartner';
import { normalizeLeadSource, matchesLeadSource } from '../utils/leadSource';
import { DEFAULT_PROGRAM_CATEGORY, PROGRAM_CATEGORY_OPTIONS, normalizeProgramCategory } from '../utils/programCategory';
import { logActivity } from '../utils/activityLogger';

const STRICT_PARTICIPANT_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

// Types
interface Participant {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  countryCode: string;
  phone: string;
  company: string;
  designation: string;
  gender: string;
  batchNumber: string;
  city: string;
  industry: string;
  linkedIn: string;
  coachingJourney: string;
  programCategory?: string;
  otherPrograms: string;
  cmm: string;
  tcc: string;
  tlc: string;
  coachingHours?: number;
  clientPartner?: string;
  leadSource?: string;
  createdAt: string;
  profilePicture?: string;
  fullAddress?: string;
  totalAmount?: number;
  paymentReceived?: number;
  remainingAmount?: number;
  paymentStatus?: string;
}

interface FilterState {
  gender: string[];
  batchNumber: string[];
  programCategory: string[];
  industry: string[];
  coachingJourney: string[];
  otherPrograms: string[];
  city: string[];
  cmm: string[];
  tcc: string[];
  tlc: string[];
  leadSource: string[];
  clientPartner: string[];
  paymentStatus: string[];
}

interface ParticipantsViewProps {
  currentUser?: string;
}

export default function ParticipantsView({ currentUser = 'admin' }: ParticipantsViewProps) {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [filters, setFilters] = useState<FilterState>({
    gender: [],
    batchNumber: [],
    programCategory: [],
    industry: [],
    coachingJourney: [],
    otherPrograms: [],
    city: [],
    cmm: [],
    tcc: [],
    tlc: [],
    leadSource: [],
    clientPartner: [],
    paymentStatus: []
  });
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [sortConfig, setSortConfig] = useState<{ key: keyof Participant; direction: 'asc' | 'desc' } | null>({
    key: 'firstName',
    direction: 'asc'
  });

  // Upload State
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [importSummary, setImportSummary] = useState<{
    total: number;
    created: number;
    updated: number;
    failed: number;
    errors: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Selected Participant State
  const [selectedParticipant, setSelectedParticipant] = useState<Participant | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [editForm, setEditForm] = useState<Partial<Participant>>({});
  const [coachingHoursInput, setCoachingHoursInput] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  // Per-field inline editing inside Participant Card
  type InlineFieldKey =
    | 'name'
    | 'role'
    | 'email'
    | 'phone'
    | 'industry'
    | 'city'
    | 'fullAddress'
    | 'gender'
    | 'batchNumber'
    | 'cmm'
    | 'tcc'
    | 'tlc'
    | 'coachingHours'
    | 'programCategory'
    | 'coachingJourney'
    | 'otherPrograms'
    | 'clientPartner'
    | 'leadSource'
    | 'totalAmount'
    | 'paymentReceived'
    | 'paymentStatus';

  const [editingField, setEditingField] = useState<InlineFieldKey | null>(null);
  const [inlineVal, setInlineVal] = useState<string>('');
  const [inlineSecondaryVal, setInlineSecondaryVal] = useState<string>('');
  const [isSavingInline, setIsSavingInline] = useState(false);

  const sanitizeNumericInput = (raw: string): string => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const firstDot = cleaned.indexOf('.');
    if (firstDot === -1) return cleaned;
    return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
  };

  useEffect(() => {
    setEditingField(null);
  }, [selectedParticipant?.id]);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [isAddingToCalendar, setIsAddingToCalendar] = useState(false);
  const [showCalendarDropdown, setShowCalendarDropdown] = useState(false);
  const [isBulkAddingToCalendar, setIsBulkAddingToCalendar] = useState(false);
  const [showBulkCalendarDropdown, setShowBulkCalendarDropdown] = useState(false);
  const [calendarLinks, setCalendarLinks] = useState<any>(null);
  const [emailStatus, setEmailStatus] = useState<{ type: 'success' | 'error' | null; message: string }>({ type: null, message: '' });
  const [selectedSender, setSelectedSender] = useState<"gaurav" | "saurav">("gaurav");

  useEffect(() => {
    // Real-time listener for calendar links and email settings
    const docRef = doc(db, 'settings', 'calendarLinks');
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setCalendarLinks({
          ...data,
          zoomLink: data.zoomLink || "https://us06web.zoom.us/j/85070565878?pwd=VCLc9OaHuJAaxWnWiPrj3ybPjiH8M3.1",
          zoomMeetingId: data.zoomMeetingId || "850 7056 5878",
          zoomPasscode: data.zoomPasscode || "462023",
          zoomButtonLabel: data.zoomButtonLabel || "Join Zoom Meeting"
        });
      }
    }, (error) => {
      console.error("Error listening to calendar links in ParticipantsView:", error);
    });
    return () => unsubscribe();
  }, []);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Quick Photo & LinkedIn Modal States
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [photoInputVal, setPhotoInputVal] = useState("");
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");

  const [showLinkedInModal, setShowLinkedInModal] = useState(false);
  const [linkedInInputVal, setLinkedInInputVal] = useState("");
  const [isSavingLinkedIn, setIsSavingLinkedIn] = useState(false);
  const [linkedInError, setLinkedInError] = useState("");

  const handleOpenPhotoModal = () => {
    setPhotoInputVal(selectedParticipant?.profilePicture || "");
    setPhotoError("");
    setShowPhotoModal(true);
  };

  const handleSavePhoto = async () => {
    if (!selectedParticipant) return;
    setIsSavingPhoto(true);
    setPhotoError("");
    try {
      const cleanUrl = photoInputVal.trim();
      const docRef = doc(db, 'participants', selectedParticipant.id);
      await updateDoc(docRef, { profilePicture: cleanUrl });
      void logActivity({
        actor: currentUser,
        area: 'participants',
        action: 'Updated participant photo',
        summary: `Updated profile photo for ${selectedParticipant.firstName} ${selectedParticipant.lastName || ''}`.trim(),
        targetId: selectedParticipant.id,
        targetLabel: selectedParticipant.email,
      });
      setSelectedParticipant(prev => prev ? { ...prev, profilePicture: cleanUrl } : null);
      setParticipants(prev => prev.map(p => p.id === selectedParticipant.id ? { ...p, profilePicture: cleanUrl } : p));
      setShowPhotoModal(false);
    } catch (err: any) {
      console.error("Error saving photo URL:", err);
      setPhotoError(err.message || "Failed to update profile photo.");
    } finally {
      setIsSavingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!selectedParticipant) return;
    setIsSavingPhoto(true);
    try {
      const docRef = doc(db, 'participants', selectedParticipant.id);
      await updateDoc(docRef, { profilePicture: "" });
      void logActivity({
        actor: currentUser,
        area: 'participants',
        action: 'Removed participant photo',
        summary: `Removed profile photo for ${selectedParticipant.firstName} ${selectedParticipant.lastName || ''}`.trim(),
        targetId: selectedParticipant.id,
        targetLabel: selectedParticipant.email,
      });
      setSelectedParticipant(prev => prev ? { ...prev, profilePicture: "" } : null);
      setParticipants(prev => prev.map(p => p.id === selectedParticipant.id ? { ...p, profilePicture: "" } : p));
      setShowPhotoModal(false);
    } catch (err: any) {
      console.error("Error removing photo:", err);
      setPhotoError("Failed to remove profile photo.");
    } finally {
      setIsSavingPhoto(false);
    }
  };

  const handleOpenLinkedInModal = () => {
    setLinkedInInputVal(selectedParticipant?.linkedIn || "");
    setLinkedInError("");
    setShowLinkedInModal(true);
  };

  const handleSaveLinkedIn = async () => {
    if (!selectedParticipant) return;
    setIsSavingLinkedIn(true);
    setLinkedInError("");
    try {
      let cleanVal = linkedInInputVal.trim();
      if (cleanVal) {
        if (!cleanVal.startsWith("http://") && !cleanVal.startsWith("https://")) {
          const stripped = cleanVal.replace(/^(linkedin\.com\/in\/|in\/)/, "");
          cleanVal = `https://www.linkedin.com/in/${stripped}`;
        }
      }
      const docRef = doc(db, 'participants', selectedParticipant.id);
      await updateDoc(docRef, { linkedIn: cleanVal });
      void logActivity({
        actor: currentUser,
        area: 'participants',
        action: 'Updated participant LinkedIn',
        summary: `Updated LinkedIn URL for ${selectedParticipant.firstName} ${selectedParticipant.lastName || ''}`.trim(),
        targetId: selectedParticipant.id,
        targetLabel: selectedParticipant.email,
      });
      setSelectedParticipant(prev => prev ? { ...prev, linkedIn: cleanVal } : null);
      setParticipants(prev => prev.map(p => p.id === selectedParticipant.id ? { ...p, linkedIn: cleanVal } : p));
      setShowLinkedInModal(false);
    } catch (err: any) {
      console.error("Error saving LinkedIn profile:", err);
      setLinkedInError(err.message || "Failed to update LinkedIn profile.");
    } finally {
      setIsSavingLinkedIn(false);
    }
  };

  const handleRemoveLinkedIn = async () => {
    if (!selectedParticipant) return;
    setIsSavingLinkedIn(true);
    try {
      const docRef = doc(db, 'participants', selectedParticipant.id);
      await updateDoc(docRef, { linkedIn: "" });
      void logActivity({
        actor: currentUser,
        area: 'participants',
        action: 'Removed participant LinkedIn',
        summary: `Removed LinkedIn URL for ${selectedParticipant.firstName} ${selectedParticipant.lastName || ''}`.trim(),
        targetId: selectedParticipant.id,
        targetLabel: selectedParticipant.email,
      });
      setSelectedParticipant(prev => prev ? { ...prev, linkedIn: "" } : null);
      setParticipants(prev => prev.map(p => p.id === selectedParticipant.id ? { ...p, linkedIn: "" } : p));
      setShowLinkedInModal(false);
    } catch (err: any) {
      console.error("Error removing LinkedIn:", err);
      setLinkedInError("Failed to remove LinkedIn.");
    } finally {
      setIsSavingLinkedIn(false);
    }
  };

  // Bulk Edit State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkEditing, setIsBulkEditing] = useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [bulkEditForm, setBulkEditForm] = useState<Partial<Participant>>({});

  const isAdmin = currentUser === 'admin' || currentUser === 'marketing@xmonks.com';
  const isGlobalUser = isAdmin || currentUser === 'Sheena' || currentUser === 'sheena' || currentUser === 'savneet' || currentUser === 'Vikram';

  // Import Config State
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const [importConfig, setImportConfig] = useState({ createNew: true, updateExisting: true });

  // AI Add Participant State
  const [showAiAddModal, setShowAiAddModal] = useState(false);
  const [inlineAiText, setInlineAiText] = useState("");
  const [isInlineAiLoading, setIsInlineAiLoading] = useState(false);
  const [inlineAiError, setInlineAiError] = useState("");

  const handleInlineAiAutofill = async () => {
    if (!inlineAiText.trim()) return;
    setIsInlineAiLoading(true);
    setInlineAiError("");
    try {
      const activeBatch = editForm.batchNumber || filters.batchNumber[0] || "65";
      const res = await fetch("/api/ai/parse-participant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: inlineAiText.trim(),
          defaultBatchNumber: activeBatch
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to convert details.");
      if (data.participants && data.participants.length > 0) {
        const p = data.participants[0];
        setEditForm(prev => ({
          ...prev,
          firstName: p.firstName || prev.firstName || "",
          lastName: p.lastName || prev.lastName || "",
          email: p.email || prev.email || "",
          countryCode: p.countryCode || prev.countryCode || "+91",
          phone: p.phone || prev.phone || "",
          company: p.company || prev.company || "",
          designation: p.designation || prev.designation || "",
          gender: p.gender || prev.gender || "",
          batchNumber: p.batchNumber || prev.batchNumber || activeBatch,
          city: p.city || prev.city || "",
          industry: p.industry || prev.industry || "",
          linkedIn: p.linkedIn || prev.linkedIn || "",
          coachingJourney: p.coachingJourney || prev.coachingJourney || "TASC",
          programCategory: normalizeProgramCategory(p.programCategory || prev.programCategory),
          otherPrograms: p.otherPrograms || prev.otherPrograms || "",
          cmm: p.cmm || prev.cmm || "",
          tcc: p.tcc || prev.tcc || "",
          tlc: p.tlc || prev.tlc || "",
          clientPartner: p.clientPartner || prev.clientPartner || "",
          leadSource: p.leadSource || prev.leadSource || "Direct",
          totalAmount: typeof p.totalAmount === "number" ? p.totalAmount : (prev.totalAmount ?? 160000),
          paymentReceived: typeof p.paymentReceived === "number" ? p.paymentReceived : (prev.paymentReceived ?? 0),
          paymentStatus: p.paymentStatus || prev.paymentStatus || "Pending",
          fullAddress: p.fullAddress || prev.fullAddress || ""
        }));
        setInlineAiText("");
      } else {
        setInlineAiError("No participant details could be identified in the text.");
      }
    } catch (err: any) {
      setInlineAiError(err.message || "Failed to autofill.");
    } finally {
      setIsInlineAiLoading(false);
    }
  };

  const handleAddNewClick = () => {
    setSelectedParticipant(null);
    setEditingField(null);
    setEditForm({ programCategory: DEFAULT_PROGRAM_CATEGORY });
    setCoachingHoursInput('');
    setIsAddingNew(true);
  };

  const handleEditClick = () => {
    setEditingField(null);
    setEditForm(
      selectedParticipant
        ? {
            ...selectedParticipant,
            programCategory: normalizeProgramCategory(selectedParticipant.programCategory),
          }
        : { programCategory: DEFAULT_PROGRAM_CATEGORY }
    );
    setCoachingHoursInput(
      selectedParticipant && typeof selectedParticipant.coachingHours === 'number'
        ? String(selectedParticipant.coachingHours)
        : ''
    );
    setIsEditing(true);
  };

  const startInlineEdit = (field: InlineFieldKey) => {
    if (!selectedParticipant) return;
    setInlineSecondaryVal('');
    switch (field) {
      case 'name':
        setInlineVal(selectedParticipant.firstName || '');
        setInlineSecondaryVal(selectedParticipant.lastName || '');
        break;
      case 'role':
        setInlineVal(selectedParticipant.designation || '');
        setInlineSecondaryVal(selectedParticipant.company || '');
        break;
      case 'email':
        setInlineVal(selectedParticipant.email || '');
        break;
      case 'phone':
        setInlineVal(selectedParticipant.countryCode || '');
        setInlineSecondaryVal(selectedParticipant.phone || '');
        break;
      case 'coachingHours':
        setInlineVal(typeof selectedParticipant.coachingHours === 'number' ? String(selectedParticipant.coachingHours) : '');
        break;
      case 'programCategory':
        setInlineVal(normalizeProgramCategory(selectedParticipant.programCategory));
        break;
      case 'totalAmount':
        setInlineVal(selectedParticipant.totalAmount !== undefined ? String(selectedParticipant.totalAmount) : '');
        break;
      case 'paymentReceived':
        setInlineVal(selectedParticipant.paymentReceived !== undefined ? String(selectedParticipant.paymentReceived) : '');
        break;
      default:
        setInlineVal(String((selectedParticipant as Record<string, any>)[field] || ''));
        break;
    }
    setEditingField(field);
  };

  const handleSaveInlineField = async (field: InlineFieldKey) => {
    if (!selectedParticipant || isSavingInline) return;

    const firestorePatch: Record<string, any> = { updatedAt: new Date().toISOString() };
    const statePatch: Partial<Participant> = {};
    const trimmed = inlineVal.trim();
    const trimmedSecondary = inlineSecondaryVal.trim();

    if (field === 'name') {
      if (!trimmed) {
        alert('First Name is required.');
        return;
      }
      firestorePatch.firstName = trimmed;
      firestorePatch.lastName = trimmedSecondary;
      statePatch.firstName = trimmed;
      statePatch.lastName = trimmedSecondary;
    } else if (field === 'role') {
      firestorePatch.designation = trimmed;
      firestorePatch.company = trimmedSecondary;
      statePatch.designation = trimmed;
      statePatch.company = trimmedSecondary;
    } else if (field === 'email') {
      if (!trimmed || !STRICT_PARTICIPANT_EMAIL_REGEX.test(trimmed)) {
        alert('Please enter a valid email address (e.g. name@domain.com). Multiple emails or "/" separators are not allowed.');
        return;
      }
      const targetProg = normalizeProgramCategory(selectedParticipant.programCategory).toLowerCase();
      const targetBatch = String(selectedParticipant.batchNumber || '').trim();
      const duplicate = participants.find(
        (p) =>
          p.id !== selectedParticipant.id &&
          (p.email || '').trim().toLowerCase() === trimmed.toLowerCase() &&
          normalizeProgramCategory(p.programCategory).toLowerCase() === targetProg &&
          String(p.batchNumber || '').trim() === targetBatch
      );
      if (duplicate) {
        alert(`A participant with email ${trimmed} is already enrolled in ${normalizeProgramCategory(selectedParticipant.programCategory)} (Batch ${targetBatch || 'N/A'}).`);
        return;
      }
      firestorePatch.email = trimmed;
      statePatch.email = trimmed;
    } else if (field === 'phone') {
      firestorePatch.countryCode = trimmed;
      firestorePatch.phone = trimmedSecondary;
      statePatch.countryCode = trimmed;
      statePatch.phone = trimmedSecondary;
    } else if (field === 'coachingHours') {
      if (trimmed === '') {
        firestorePatch.coachingHours = deleteField();
        statePatch.coachingHours = undefined;
      } else {
        const num = Number(trimmed);
        if (!/^\d+(\.\d+)?$/.test(trimmed) || !Number.isFinite(num) || num < 0) {
          alert('Coaching Hours only accepts valid non-negative numbers.');
          return;
        }
        firestorePatch.coachingHours = num;
        statePatch.coachingHours = num;
      }
    } else if (field === 'totalAmount') {
      const num = trimmed === '' ? 0 : Number(trimmed);
      if (!Number.isFinite(num) || num < 0) {
        alert('Total Amount must be a valid non-negative number.');
        return;
      }
      const remaining = num - (selectedParticipant.paymentReceived || 0);
      firestorePatch.totalAmount = num;
      firestorePatch.remainingAmount = remaining;
      statePatch.totalAmount = num;
      statePatch.remainingAmount = remaining;
    } else if (field === 'paymentReceived') {
      const num = trimmed === '' ? 0 : Number(trimmed);
      if (!Number.isFinite(num) || num < 0) {
        alert('Payment Received must be a valid non-negative number.');
        return;
      }
      const remaining = (selectedParticipant.totalAmount || 0) - num;
      firestorePatch.paymentReceived = num;
      firestorePatch.remainingAmount = remaining;
      statePatch.paymentReceived = num;
      statePatch.remainingAmount = remaining;
    } else if (field === 'programCategory') {
      const normalizedCat = normalizeProgramCategory(trimmed);
      firestorePatch.programCategory = normalizedCat;
      statePatch.programCategory = normalizedCat;
    } else if (field === 'leadSource') {
      const normalizedSource = trimmed ? normalizeLeadSource(trimmed) : '';
      firestorePatch.leadSource = normalizedSource;
      statePatch.leadSource = normalizedSource;
    } else if (field === 'clientPartner') {
      const normalizedPartner = trimmed ? normalizeClientPartner(trimmed) : '';
      firestorePatch.clientPartner = normalizedPartner;
      statePatch.clientPartner = normalizedPartner;
    } else {
      firestorePatch[field] = trimmed;
      (statePatch as Record<string, any>)[field] = trimmed;
    }

    setIsSavingInline(true);
    try {
      await updateDoc(doc(db, 'participants', selectedParticipant.id), firestorePatch);
      const updatedParticipant = { ...selectedParticipant, ...statePatch } as Participant;
      setSelectedParticipant(updatedParticipant);
      setParticipants(prev => prev.map(p => (p.id === selectedParticipant.id ? updatedParticipant : p)));
      void logActivity({
        actor: currentUser,
        area: 'participants',
        action: 'Updated participant field',
        summary: `Updated ${field} for ${updatedParticipant.firstName} ${updatedParticipant.lastName || ''}`.trim(),
        targetId: selectedParticipant.id,
        targetLabel: updatedParticipant.email,
        details: { field },
      });
      setEditingField(null);
    } catch (err: any) {
      console.error('Error updating participant field:', err);
      alert('Failed to save changes.');
    } finally {
      setIsSavingInline(false);
    }
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setIsAddingNew(false);
    setEditForm({});
    setEmailStatus({ type: null, message: '' });
    setShowDeleteConfirm(false);
  };

  const handleDeleteParticipant = async () => {
    if (!selectedParticipant) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, 'participants', selectedParticipant.id));
      void logActivity({
        actor: currentUser,
        area: 'participants',
        action: 'Deleted participant',
        summary: `Deleted ${selectedParticipant.firstName} ${selectedParticipant.lastName || ''}`.trim() + (selectedParticipant.batchNumber ? ` (Batch ${selectedParticipant.batchNumber})` : ''),
        targetId: selectedParticipant.id,
        targetLabel: selectedParticipant.email,
      });
      setSelectedParticipant(null);
      setShowDeleteConfirm(false);
    } catch (error) {
      console.error("Error deleting participant:", error);
      setEmailStatus({ type: 'error', message: 'Failed to delete participant.' });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSendWelcomeEmail = async () => {
    if (!selectedParticipant || !selectedParticipant.email) {
      setEmailStatus({ type: 'error', message: 'Participant does not have an email address.' });
      return;
    }

    setIsSendingEmail(true);
    setEmailStatus({ type: null, message: '' });

    try {
      const response = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientName: `${selectedParticipant.firstName || ''} ${selectedParticipant.lastName || ''}`.trim(),
          clientEmail: selectedParticipant.email,
          isTest: false,
          ccEmail: "",
          senderId: selectedSender,
          courseDatesPart1: calendarLinks?.courseDatesPart1,
          courseDatesPart2: calendarLinks?.courseDatesPart2,
          courseTimings: calendarLinks?.courseTimings,
          courseTimingNote: calendarLinks?.courseTimingNote,
          batchStartDate: calendarLinks?.batchStartDate,
          zoomLink: calendarLinks?.zoomLink,
          zoomMeetingId: calendarLinks?.zoomMeetingId,
          zoomPasscode: calendarLinks?.zoomPasscode,
          zoomButtonLabel: calendarLinks?.zoomButtonLabel
        }),
      });

      const data = await response.json();

      if (response.ok) {
        setEmailStatus({ type: 'success', message: 'Welcome email sent successfully!' });
        void logActivity({
          actor: currentUser,
          area: 'email',
          action: 'Sent welcome email',
          summary: `Sent welcome email to ${selectedParticipant.firstName} ${selectedParticipant.lastName || ''}`.trim() + ` (${selectedParticipant.email})`,
          targetId: selectedParticipant.id,
          targetLabel: selectedParticipant.email,
          details: { sender: selectedSender },
        });
      } else {
        setEmailStatus({ type: 'error', message: data.error || 'Failed to send email.' });
      }
    } catch (error) {
      setEmailStatus({ type: 'error', message: 'An unexpected error occurred.' });
    } finally {
      setIsSendingEmail(false);
      // Auto-hide success message after 3 seconds
      setTimeout(() => {
        setEmailStatus(prev => prev.type === 'success' ? { type: null, message: '' } : prev);
      }, 3000);
    }
  };

  const handleAddToCalendar = async (linkNumber: number) => {
    if (!selectedParticipant || !selectedParticipant.email) {
      setEmailStatus({ type: 'error', message: 'Participant does not have an email address.' });
      return;
    }

    if (!calendarLinks || !calendarLinks[`link${linkNumber}`]) {
      setEmailStatus({ type: 'error', message: `Calendar Link ${linkNumber} is not configured in Developer settings.` });
      return;
    }

    const templateLink = calendarLinks[`link${linkNumber}`];
    let eventId = "";
    
    try {
      const url = new URL(templateLink);
      eventId = url.searchParams.get("tmeid") || "";
    } catch {
      setEmailStatus({ type: 'error', message: 'Invalid calendar template link configured.' });
      return;
    }

    if (!eventId) {
      setEmailStatus({ type: 'error', message: 'Could not extract event ID (tmeid) from the configured link.' });
      return;
    }

    setIsAddingToCalendar(true);
    setShowCalendarDropdown(false);
    setEmailStatus({ type: null, message: '' });

    try {
      const response = await fetch("/api/add-to-calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: selectedParticipant.email, eventId }),
      });

      const data = await response.json();

      if (response.ok) {
        setEmailStatus({ type: 'success', message: 'Added to calendar successfully!' });
        void logActivity({
          actor: currentUser,
          area: 'participants',
          action: 'Added participant to calendar',
          summary: `Added ${selectedParticipant.firstName} ${selectedParticipant.lastName || ''}`.trim() + ` (${selectedParticipant.email}) to Calendar #${linkNumber}`,
          targetId: selectedParticipant.id,
          targetLabel: selectedParticipant.email,
          details: { calendar: linkNumber },
        });
      } else {
        setEmailStatus({ type: 'error', message: data.error || 'Failed to add to calendar.' });
      }
    } catch (error) {
      setEmailStatus({ type: 'error', message: 'An unexpected error occurred.' });
    } finally {
      setIsAddingToCalendar(false);
      // Auto-hide success message after 3 seconds
      setTimeout(() => {
        setEmailStatus(prev => prev.type === 'success' ? { type: null, message: '' } : prev);
      }, 3000);
    }
  };

  const handleSaveEdit = async () => {
    if (!isAddingNew && !selectedParticipant) return;

    if (!editForm.firstName || !editForm.email) {
      alert('First Name and Email are required.');
      return;
    }

    const trimmedEmail = editForm.email.trim();
    if (!STRICT_PARTICIPANT_EMAIL_REGEX.test(trimmedEmail)) {
      alert('Please enter a valid email address (e.g. name@domain.com). Multiple emails separated by "/" are not allowed.');
      return;
    }

    const targetProg = normalizeProgramCategory(editForm.programCategory).toLowerCase();
    const targetBatch = String(editForm.batchNumber || '').trim();
    const duplicate = participants.find(
      (p) =>
        p.id !== selectedParticipant?.id &&
        (p.email || '').trim().toLowerCase() === trimmedEmail.toLowerCase() &&
        normalizeProgramCategory(p.programCategory).toLowerCase() === targetProg &&
        String(p.batchNumber || '').trim() === targetBatch
    );
    if (duplicate) {
      alert(
        `A participant with email ${trimmedEmail} is already enrolled in ${normalizeProgramCategory(editForm.programCategory)} (Batch ${targetBatch || 'N/A'}).`
      );
      return;
    }

    setIsSaving(true);
    try {
      if (isAddingNew) {
        const docRef = doc(db, 'participants', `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
        const trimmedHours = coachingHoursInput.trim();
        const parsedHours = trimmedHours && /^\d+(\.\d+)?$/.test(trimmedHours) ? Number(trimmedHours) : undefined;
        const newParticipant = {
          ...editForm,
          email: trimmedEmail,
          ...(editForm.clientPartner ? { clientPartner: normalizeClientPartner(editForm.clientPartner) } : {}),
          ...(parsedHours !== undefined ? { coachingHours: parsedHours } : {}),
          programCategory: normalizeProgramCategory(editForm.programCategory),
          remainingAmount: (editForm.totalAmount || 0) - (editForm.paymentReceived || 0),
          createdAt: new Date().toISOString()
        };
        
        // Remove undefined fields
        Object.keys(newParticipant).forEach(key => {
          if ((newParticipant as Record<string, any>)[key] === undefined) {
            delete (newParticipant as Record<string, any>)[key];
          }
        });
        
        await setDoc(docRef, newParticipant);
        void logActivity({
          actor: currentUser,
          area: 'participants',
          action: 'Added participant',
          summary: `Added ${newParticipant.firstName} ${newParticipant.lastName || ''}`.trim() + (newParticipant.batchNumber ? ` to Batch ${newParticipant.batchNumber}` : ''),
          targetId: docRef.id,
          targetLabel: newParticipant.email,
        });
        setIsAddingNew(false);
      } else if (selectedParticipant) {
        const docRef = doc(db, 'participants', selectedParticipant.id);
        const trimmedHours = coachingHoursInput.trim();
        const parsedHours = trimmedHours && /^\d+(\.\d+)?$/.test(trimmedHours) ? Number(trimmedHours) : undefined;
        const updatedData: Record<string, any> = {
          ...editForm,
          email: trimmedEmail,
          ...(editForm.clientPartner ? { clientPartner: normalizeClientPartner(editForm.clientPartner) } : {}),
          coachingHours: parsedHours,
          programCategory: normalizeProgramCategory(editForm.programCategory),
          remainingAmount: (editForm.totalAmount || 0) - (editForm.paymentReceived || 0)
        };
        
        // Remove undefined fields from local state object, and clear coachingHours in Firestore if emptied
        const firestorePayload: Record<string, any> = {};
        Object.keys(updatedData).forEach(key => {
          if (updatedData[key] === undefined) {
            delete updatedData[key];
            if (key === 'coachingHours' && selectedParticipant.coachingHours !== undefined) {
              firestorePayload.coachingHours = deleteField();
            }
          } else {
            firestorePayload[key] = updatedData[key];
          }
        });

        const changedKeys = Object.keys(updatedData).filter((k) => {
          if (k === 'id' || k === 'createdAt' || k === 'updatedAt') return false;
          return updatedData[k] !== (selectedParticipant as Record<string, any>)[k];
        });
        if (updatedData.coachingHours === undefined && selectedParticipant.coachingHours !== undefined && !changedKeys.includes('coachingHours')) {
          changedKeys.push('coachingHours');
        }

        await updateDoc(docRef, firestorePayload);
        void logActivity({
          actor: currentUser,
          area: 'participants',
          action: 'Updated participant',
          summary: `Updated ${updatedData.firstName || selectedParticipant.firstName} ${updatedData.lastName || selectedParticipant.lastName || ''}`.trim() + (changedKeys.length > 0 ? ` (${changedKeys.slice(0, 5).join(', ')}${changedKeys.length > 5 ? '...' : ''})` : ''),
          targetId: selectedParticipant.id,
          targetLabel: updatedData.email || selectedParticipant.email,
        });
        const nextParticipant = { ...selectedParticipant, ...updatedData } as Participant;
        if (parsedHours === undefined) delete nextParticipant.coachingHours;
        setSelectedParticipant(nextParticipant);
        setIsEditing(false);
      }
    } catch (error) {
      console.error('Error saving participant:', error);
      alert('Failed to save participant');
    } finally {
      setIsSaving(false);
    }
  };

  const handleBulkEditSubmit = async () => {
    // Filter out empty string values to only update fields the user filled in
    const fieldsToUpdate = Object.fromEntries(
      Object.entries(bulkEditForm).filter(([_, v]) => v !== '' && v !== undefined)
    );

    if (Object.keys(fieldsToUpdate).length === 0) {
      alert("Please specify at least one field to update.");
      return;
    }
    
    setIsSaving(true);
    try {
      const batchSize = 400;
        
      for (let i = 0; i < selectedIds.length; i += batchSize) {
        const batch = writeBatch(db);
        const currentBatch = selectedIds.slice(i, i + batchSize);
        
        currentBatch.forEach((id) => {
          const docRef = doc(db, 'participants', id);
          batch.update(docRef, { ...fieldsToUpdate, updatedAt: new Date().toISOString() });
        });
        
        await batch.commit();
      }
      void logActivity({
        actor: currentUser,
        area: 'participants',
        action: 'Bulk updated participants',
        summary: `Bulk updated ${selectedIds.length} participant(s) (${Object.keys(fieldsToUpdate).join(', ')})`,
        details: { count: selectedIds.length, fields: Object.keys(fieldsToUpdate).join(', ') },
      });
      setIsBulkEditing(false);
      setBulkEditForm({});
      setSelectedIds([]);
      // Reload is handled by onSnapshot
    } catch (err) {
      console.error(err);
      alert("Error performing bulk edit.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleBulkAddToCalendar = async (calendarNum: number) => {
    if (selectedIds.length === 0 || !calendarLinks) return;
    
    const calendarLink = calendarLinks[`link${calendarNum}`];
    if (!calendarLink) {
      setEmailStatus({ type: 'error', message: `Calendar link ${calendarNum} is not configured.` });
      return;
    }

    // Extract tmeid from link
    const url = new URL(calendarLink);
    const tmeid = url.searchParams.get('tmeid');
    const tmsrc = url.searchParams.get('tmsrc');

    if (!tmeid) {
      setEmailStatus({ type: 'error', message: 'Invalid calendar link format. Could not find tmeid.' });
      return;
    }

    setIsBulkAddingToCalendar(true);
    setShowBulkCalendarDropdown(false);
    setEmailStatus({ type: null, message: '' });

    const selectedParticipants = participants.filter(p => selectedIds.includes(p.id));
    
    let successCount = 0;
    let failCount = 0;

    for (const participant of selectedParticipants) {
      if (!participant.email) continue;

      try {
        const response = await fetch("/api/add-to-calendar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: participant.email,
            eventId: tmeid,
            calendarId: tmsrc || undefined
          }),
        });

        if (response.ok) {
          successCount++;
        } else {
          failCount++;
        }
      } catch (err) {
        failCount++;
      }
      // Small delay
      await new Promise(r => setTimeout(r, 200));
    }

    setIsBulkAddingToCalendar(false);
    void logActivity({
      actor: currentUser,
      area: 'participants',
      action: 'Bulk calendar sync',
      summary: `Synced ${selectedParticipants.length} participant(s) to Calendar #${calendarNum} (${successCount} succeeded, ${failCount} failed)`,
      details: { calendar: calendarNum, succeeded: successCount, failed: failCount },
    });
    setEmailStatus({ 
      type: failCount === 0 ? 'success' : 'error', 
      message: `Bulk calendar sync complete: ${successCount} succeeded, ${failCount} failed.` 
    });
    
    if (failCount === 0) {
      setSelectedIds([]);
    }
    
    setTimeout(() => setEmailStatus({ type: null, message: '' }), 5000);
  };

  const handleBulkDeleteSubmit = async () => {
    setIsSaving(true);
    try {
      const batchSize = 400;
        
      for (let i = 0; i < selectedIds.length; i += batchSize) {
        const batch = writeBatch(db);
        const currentBatch = selectedIds.slice(i, i + batchSize);
        
        currentBatch.forEach((id) => {
          batch.delete(doc(db, 'participants', id));
        });
        
        await batch.commit();
      }
      void logActivity({
        actor: currentUser,
        area: 'participants',
        action: 'Bulk deleted participants',
        summary: `Bulk deleted ${selectedIds.length} participant(s)`,
        details: { count: selectedIds.length },
      });
      setShowBulkDeleteConfirm(false);
      setSelectedIds([]);
    } catch (err) {
      console.error(err);
      alert("Error deleting participants.");
    } finally {
      setIsSaving(false);
    }
  };

  // Subscribe to shared participants cache
  useEffect(() => {
    const unsubscribe = subscribeParticipants((rawDocs) => {
      const data: Participant[] = rawDocs.map((raw) => ({
        ...raw,
        id: raw.id,
        programCategory: normalizeProgramCategory(raw.programCategory),
      } as Participant));
      setParticipants(data);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Extract unique values for filters
  const filterOptions = useMemo(() => {
    const options = {
      gender: new Set<string>(),
      batchNumber: new Set<string>(),
      programCategory: new Set<string>(),
      industry: new Set<string>(),
      coachingJourney: new Set<string>(),
      otherPrograms: new Set<string>(),
      city: new Set<string>(),
      cmm: new Set<string>(),
      tcc: new Set<string>(),
      tlc: new Set<string>(),
      leadSource: new Set<string>(),
      clientPartner: new Set<string>(),
      paymentStatus: new Set<string>()
    };

    participants.forEach(p => {
      if (p.gender) options.gender.add(p.gender);
      if (p.batchNumber) options.batchNumber.add(p.batchNumber);
      options.programCategory.add(normalizeProgramCategory(p.programCategory));
      if (p.industry) options.industry.add(p.industry);
      if (p.coachingJourney) options.coachingJourney.add(p.coachingJourney);
      if (p.otherPrograms) options.otherPrograms.add(p.otherPrograms);
      if (p.city) options.city.add(p.city);
      if (p.cmm) options.cmm.add(p.cmm);
      if (p.tcc) options.tcc.add(p.tcc);
      if (p.tlc) options.tlc.add(p.tlc);
      if (p.leadSource) options.leadSource.add(normalizeLeadSource(p.leadSource));
      if (p.clientPartner) options.clientPartner.add(normalizeClientPartner(p.clientPartner));
      if (p.paymentStatus) options.paymentStatus.add(p.paymentStatus);
    });

    return {
      gender: Array.from(options.gender).sort(),
      batchNumber: Array.from(options.batchNumber).sort((a, b) => parseInt(a) - parseInt(b)),
      programCategory: Array.from(options.programCategory).sort(),
      industry: Array.from(options.industry).sort(),
      coachingJourney: Array.from(options.coachingJourney).sort(),
      otherPrograms: Array.from(options.otherPrograms).sort(),
      city: Array.from(options.city).sort(),
      cmm: Array.from(options.cmm).sort(),
      tcc: Array.from(options.tcc).sort(),
      tlc: Array.from(options.tlc).sort(),
      leadSource: Array.from(options.leadSource).sort(),
      clientPartner: Array.from(options.clientPartner).sort(),
      paymentStatus: Array.from(options.paymentStatus).sort()
    };
  }, [participants]);

  // Handle filter changes
  const toggleFilter = (category: keyof FilterState, value: string) => {
    setFilters(prev => {
      const current = prev[category];
      const updated = current.includes(value)
        ? current.filter(item => item !== value)
        : [...current, value];
      return { ...prev, [category]: updated };
    });
  };

  const clearFilters = () => {
    setFilters({
      gender: [],
      batchNumber: [],
      programCategory: [],
      industry: [],
      coachingJourney: [],
      otherPrograms: [],
      city: [],
      cmm: [],
      tcc: [],
      tlc: [],
      leadSource: [],
      clientPartner: [],
      paymentStatus: []
    });
    setSearchTerm('');
  };

  const handleSort = (key: keyof Participant) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // Apply search, filters, and sorting
  const filteredAndSortedParticipants = useMemo(() => {
    let result = participants;

    // Role-based data gating
    if (currentUser && !isGlobalUser) {
      result = result.filter(p => matchesClientPartner(p.clientPartner, currentUser));
    }

    // Search
    if (searchTerm) {
      const lowerSearch = searchTerm.toLowerCase();
      result = result.filter(p => 
        (p.firstName || '').toLowerCase().includes(lowerSearch) ||
        (p.lastName || '').toLowerCase().includes(lowerSearch) ||
        (p.email || '').toLowerCase().includes(lowerSearch) ||
        (p.company || '').toLowerCase().includes(lowerSearch) ||
        (p.industry || '').toLowerCase().includes(lowerSearch) ||
        (p.designation || '').toLowerCase().includes(lowerSearch) ||
        normalizeProgramCategory(p.programCategory).toLowerCase().includes(lowerSearch)
      );
    }

    // Filters
    if (filters.gender.length > 0) {
      result = result.filter(p => filters.gender.includes(p.gender));
    }
    if (filters.batchNumber.length > 0) {
      result = result.filter(p => filters.batchNumber.includes(p.batchNumber));
    }
    if (filters.programCategory.length > 0) {
      result = result.filter(p => filters.programCategory.includes(normalizeProgramCategory(p.programCategory)));
    }
    if (filters.industry.length > 0) {
      result = result.filter(p => filters.industry.includes(p.industry));
    }
    if (filters.coachingJourney.length > 0) {
      result = result.filter(p => filters.coachingJourney.includes(p.coachingJourney));
    }
    if (filters.otherPrograms.length > 0) {
      result = result.filter(p => filters.otherPrograms.includes(p.otherPrograms));
    }
    if (filters.city.length > 0) {
      result = result.filter(p => filters.city.includes(p.city));
    }
    if (filters.cmm.length > 0) {
      result = result.filter(p => filters.cmm.includes(p.cmm));
    }
    if (filters.tcc.length > 0) {
      result = result.filter(p => filters.tcc.includes(p.tcc));
    }
    if (filters.tlc.length > 0) {
      result = result.filter(p => filters.tlc.includes(p.tlc));
    }
    if (filters.leadSource.length > 0) {
      result = result.filter(p => p.leadSource && filters.leadSource.some(fs => matchesLeadSource(p.leadSource, fs)));
    }
    if (filters.clientPartner.length > 0) {
      result = result.filter(p => p.clientPartner && filters.clientPartner.some(fp => matchesClientPartner(p.clientPartner, fp)));
    }
    if (filters.paymentStatus.length > 0) {
      result = result.filter(p => p.paymentStatus && filters.paymentStatus.includes(p.paymentStatus));
    }

    // Sorting
    if (sortConfig) {
      result.sort((a, b) => {
        const aValue = a[sortConfig.key] || '';
        const bValue = b[sortConfig.key] || '';
        
        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return result;
  }, [participants, searchTerm, filters, sortConfig]);

  const activeFilterCount = Object.values(filters).reduce((acc: number, current: any) => acc + (current?.length || 0), 0) as number;

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(filteredAndSortedParticipants.map(p => p.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (e: React.ChangeEvent<HTMLInputElement>, id: string) => {
    if (e.target.checked) {
      setSelectedIds(prev => [...prev, id]);
    } else {
      setSelectedIds(prev => prev.filter(selectedId => selectedId !== id));
    }
  };

  const exportToExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(filteredAndSortedParticipants.map(p => ({
      'First Name': p.firstName,
      'Last Name': p.lastName,
      'Email': p.email,
      'Phone': `+${p.countryCode} ${p.phone}`,
      'Company': p.company,
      'Designation': p.designation,
      'Gender': p.gender,
      'Batch Number': p.batchNumber,
      'Program Category': normalizeProgramCategory(p.programCategory),
      'City': p.city,
      'Industry': p.industry,
      'LinkedIn': p.linkedIn,
      'Coaching Journey': p.coachingJourney,
      'Other Programs': p.otherPrograms,
      'CMM': p.cmm,
      'TCC': p.tcc,
      'TLC': p.tlc,
      'Coaching Hours': p.coachingHours ?? '',
      'Client Partner': p.clientPartner || '',
      'Lead Source': p.leadSource || '',
      'Profile Picture URL': p.profilePicture || '',
      'Full Address': p.fullAddress || '',
      'Total Amount': p.totalAmount || 0,
      'Payment Received': p.paymentReceived || 0,
      'Remaining Amount': p.remainingAmount || 0,
      'Payment Status': p.paymentStatus || ''
    })));
    
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Participants");
    XLSX.writeFile(workbook, "Participants_Export.xlsx");
  };

  const downloadTemplate = () => {
    const headers = [
      'First Name', 'Last Name', 'Email', 'Country Code', 'Phone', 
      'Company', 'Designation', 'Gender', 'Batch Number', 'Program Category', 'City', 
      'Industry', 'LinkedIn', 'Coaching Journey', 'Any other program done from us?', 
      'CMM', 'TCC', 'TLC', 'Coaching Hours', 'Client Partner', 'Lead Source', 'Profile Picture URL',
      'Full Address', 'Total Amount', 'Payment Received', 'Remaining Amount', 'Payment Status'
    ];
    
    const csvContent = Papa.unparse({
      fields: headers,
      data: [{
        'First Name': 'John',
        'Last Name': 'Doe',
        'Email': 'john.doe@example.com',
        'Country Code': '1',
        'Phone': '5551234567',
        'Company': 'Acme Corp',
        'Designation': 'Manager',
        'Gender': 'Male',
        'Batch Number': '1',
        'Program Category': DEFAULT_PROGRAM_CATEGORY,
        'City': 'New York',
        'Industry': 'Technology',
        'LinkedIn': 'https://linkedin.com/in/johndoe',
        'Coaching Journey': 'Started',
        'Any other program done from us?': 'None',
        'CMM': 'Current',
        'TCC': 'No',
        'TLC': 'Yes',
        'Coaching Hours': 30,
        'Client Partner': 'Aakib',
        'Lead Source': 'Website',
        'Profile Picture URL': 'https://example.com/photo.jpg',
        'Full Address': '123 Main St, New York, NY 10001',
        'Total Amount': 5000,
        'Payment Received': 2000,
        'Remaining Amount': 3000,
        'Payment Status': 'Partial Payment'
      }]
    });
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'Participant_Import_Template.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    
    setPendingImportFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processImport = () => {
    if (!pendingImportFile) return;

    setIsUploading(true);
    setUploadProgress(0);
    setImportSummary(null);

    Papa.parse(pendingImportFile, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const records = results.data;
          const batchSize = 400; // Safe limit under 500
          
          let createdCount = 0;
          let updatedCount = 0;
          let failedCount = 0;
          const errorMessages: string[] = [];
          
          // Create a map of existing (email + programCategory) to IDs for upsert
          // so participants enrolled in multiple programs (e.g. TASC Essentials & TASC Advanced) stay separate
          const emailProgramToIdMap = new Map<string, string>();
          participants.forEach(p => {
            if (p.email) {
              const key = `${p.email.toLowerCase().trim()}::${normalizeProgramCategory(p.programCategory).toLowerCase()}`;
              emailProgramToIdMap.set(key, p.id);
            }
          });
          
          for (let i = 0; i < records.length; i += batchSize) {
            const batch = writeBatch(db);
            const currentBatch = records.slice(i, i + batchSize);
            
            currentBatch.forEach((record: any, index: number) => {
              const email = (record['Email'] || '').trim();
              
              if (!email || !STRICT_PARTICIPANT_EMAIL_REGEX.test(email)) {
                failedCount++;
                errorMessages.push(`Row ${i + index + 2}: Missing or invalid Email ("${email || 'empty'}").`);
                return; // Skip this record
              }

              // Extract only valid/provided fields
              const extractValidFields = (rec: any) => {
                const data: any = {};
                const setIfValid = (key: string, val: string | undefined) => {
                   const trimmed = (val || '').trim();
                   if (trimmed) data[key] = trimmed;
                };
                const setIfValidNum = (key: string, val: string | undefined) => {
                   const trimmed = (val || '').trim();
                   if (trimmed && !isNaN(Number(trimmed))) data[key] = Number(trimmed);
                };
                setIfValid('firstName', rec['First Name']);
                setIfValid('lastName', rec['Last Name '] || rec['Last Name']);
                setIfValid('countryCode', rec['Country Code '] || rec['Country Code']);
                setIfValid('phone', rec['Phone']);
                setIfValid('company', rec['Company']);
                setIfValid('designation', rec['Designation']);
                setIfValid('gender', rec['Gender']);
                setIfValid('batchNumber', rec['Batch Number']);
                setIfValid('city', rec['City']);
                setIfValid('industry', rec['Industry']);
                setIfValid('linkedIn', rec['LinkedIn']);
                setIfValid('coachingJourney', rec['Coaching Journey']);
                setIfValid('programCategory', rec['Program Category'] || rec['Program']);
                setIfValid('otherPrograms', rec['Any other program done from us?']);
                setIfValid('cmm', rec['CMM']);
                setIfValid('tcc', rec['TCC']);
                setIfValid('tlc', rec['TLC']);
                setIfValidNum('coachingHours', rec['Coaching Hours']);
                setIfValid('clientPartner', rec['Client Partner']);
                if (data.clientPartner) data.clientPartner = normalizeClientPartner(data.clientPartner);
                setIfValid('leadSource', rec['Lead Source']);
                if (data.leadSource) data.leadSource = normalizeLeadSource(data.leadSource);
                setIfValid('profilePicture', rec['Profile Picture URL']);
                setIfValid('fullAddress', rec['Full Address']);
                setIfValidNum('totalAmount', rec['Total Amount']);
                setIfValidNum('paymentReceived', rec['Payment Received']);
                setIfValid('paymentStatus', rec['Payment Status']);
                
                // Recalculate remaining amount automatically
                if (data.totalAmount !== undefined || data.paymentReceived !== undefined) {
                  // Wait until merge state to calc exact remaining amount properly based on old values vs new
                  // Actually just calculating based on what is provided is tricky if we don't know the existing values
                  // But we handle that in the merge below
                }

                return data;
              };

              const emailKey = email.toLowerCase();
              const validFields = extractValidFields(record);
              const targetProgramKey = normalizeProgramCategory(validFields.programCategory).toLowerCase();
              const upsertKey = `${emailKey}::${targetProgramKey}`;
              
              if (emailProgramToIdMap.has(upsertKey)) {
                // Update existing
                if (importConfig.updateExisting) {
                  const existingId = emailProgramToIdMap.get(upsertKey)!;
                  const docRef = doc(db, 'participants', existingId);
                  
                  // For updates, it's a bit harder to update remaining amount directly if we don't fetch first. 
                  // Let's just trust they provide both if providing any, or just update whatever fields given.
                  // We can recalculate remaining amount if both are provided.
                  if (validFields.totalAmount !== undefined && validFields.paymentReceived !== undefined) {
                    validFields.remainingAmount = validFields.totalAmount - validFields.paymentReceived;
                  }

                  batch.set(docRef, { ...validFields, updatedAt: new Date().toISOString() }, { merge: true });
                  updatedCount++;
                } else {
                  errorMessages.push(`Row ${i + index + 2}: Skipped (Update existing disabled for email ${email}).`);
                  failedCount++;
                }
              } else {
                // Create new
                if (importConfig.createNew) {
                  const newId = `p_${Date.now()}_${i}_${index}_${Math.random().toString(36).slice(2, 6)}`;
                  const docRef = doc(db, 'participants', newId);
                  emailProgramToIdMap.set(upsertKey, newId);
                  
                  if (validFields.totalAmount !== undefined || validFields.paymentReceived !== undefined) {
                    validFields.remainingAmount = (validFields.totalAmount || 0) - (validFields.paymentReceived || 0);
                  }

                  batch.set(docRef, { 
                    firstName: '', lastName: '', countryCode: '', phone: '', company: '', designation: '', gender: '', batchNumber: '', city: '', industry: '', linkedIn: '', coachingJourney: '', programCategory: DEFAULT_PROGRAM_CATEGORY, otherPrograms: '', cmm: '', tcc: '', tlc: '', clientPartner: '', leadSource: '', profilePicture: '', fullAddress: '', totalAmount: 0, paymentReceived: 0, remainingAmount: 0,
                    ...validFields, 
                    email: email, 
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString()
                  });
                  createdCount++;
                } else {
                  errorMessages.push(`Row ${i + index + 2}: Skipped (Create new disabled for email ${email}).`);
                  failedCount++;
                }
              }
            });
            
            await batch.commit();
            setUploadProgress(Math.round(((i + currentBatch.length) / records.length) * 100));
          }
          
          setImportSummary({
            total: records.length,
            created: createdCount,
            updated: updatedCount,
            failed: failedCount,
            errors: errorMessages
          });

          void logActivity({
            actor: currentUser,
            area: 'participants',
            action: 'Imported participants CSV',
            summary: `CSV import finished: ${createdCount} created, ${updatedCount} updated, ${failedCount} failed (out of ${records.length})`,
            targetLabel: pendingImportFile.name,
            details: { total: records.length, created: createdCount, updated: updatedCount, failed: failedCount },
          });
          
        } catch (err) {
          console.error('Error uploading:', err);
          alert('Error uploading data.');
        } finally {
          setIsUploading(false);
          setUploadProgress(0);
          setPendingImportFile(null);
        }
      },
      error: (error) => {
        console.error('Error parsing CSV:', error);
        alert('Error parsing CSV file.');
        setIsUploading(false);
        setPendingImportFile(null);
      }
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8 text-center text-red-600">
        <p className="text-xl font-semibold">{error}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header */}
        <div data-tour="participants-toolbar" className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-xl shadow-sm border border-gray-100">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Participant Directory</h1>
            <p className="text-gray-500 mt-1">Showing {filteredAndSortedParticipants.length} of {participants.length} participants</p>
          </div>
          <div className="flex flex-wrap gap-3 w-full md:w-auto">
            <button 
              onClick={() => setShowAiAddModal(true)}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 text-white rounded-lg hover:from-purple-700 hover:to-blue-700 transition-all font-medium text-sm shadow-sm cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
              Add with AI
            </button>
            <button 
              onClick={handleAddNewClick}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Participant
            </button>
            {isAdmin && (
              <>
                <button 
                  onClick={downloadTemplate}
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium text-sm shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  Template
                </button>
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                />
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm shadow-sm disabled:opacity-50"
                >
                  {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {isUploading ? `Uploading ${uploadProgress}%` : 'Import CSV'}
                </button>
                <button 
                  onClick={exportToExcel}
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium text-sm shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  Export
                </button>
              </>
            )}
          </div>
        </div>

        {/* Entertainment Widget */}
        <RandomFactWidget />

        {/* Search and Filter Bar */}
        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col gap-4">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Search by name, email, company, industry, or role..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
            <button
              onClick={() => setIsFilterOpen(!isFilterOpen)}
              className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-medium text-sm transition-all ${
                isFilterOpen || activeFilterCount > 0 
                  ? 'bg-blue-50 text-blue-700 border border-blue-200' 
                  : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Filter className="w-4 h-4" />
              Filters
              {activeFilterCount > 0 && (
                <span className="bg-blue-600 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Expanded Filters */}
          {isFilterOpen && (
            <div className="pt-4 border-t border-gray-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              
              {/* Batch Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Batch Number</h3>
                  {filters.batchNumber.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.batchNumber.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.batchNumber.map(batch => (
                    <button
                      key={batch}
                      onClick={() => toggleFilter('batchNumber', batch)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.batchNumber.includes(batch)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      Batch {batch}
                    </button>
                  ))}
                </div>
              </div>

              {/* Program Category Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Program Category</h3>
                  {filters.programCategory.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.programCategory.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.programCategory.filter(Boolean).map(category => (
                    <button
                      key={category}
                      onClick={() => toggleFilter('programCategory', category)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.programCategory.includes(category)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {category}
                    </button>
                  ))}
                </div>
              </div>

              {/* Journey Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Coaching Journey</h3>
                  {filters.coachingJourney.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.coachingJourney.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.coachingJourney.filter(Boolean).map(journey => (
                    <button
                      key={journey}
                      onClick={() => toggleFilter('coachingJourney', journey)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.coachingJourney.includes(journey)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {journey}
                    </button>
                  ))}
                </div>
              </div>

              {/* Gender Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Gender</h3>
                  {filters.gender.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.gender.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.gender.filter(Boolean).map(gender => (
                    <button
                      key={gender}
                      onClick={() => toggleFilter('gender', gender)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.gender.includes(gender)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {gender}
                    </button>
                  ))}
                </div>
              </div>

              {/* City Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">City</h3>
                  {filters.city.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.city.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.city.filter(Boolean).map(city => (
                    <button
                      key={city}
                      onClick={() => toggleFilter('city', city)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.city.includes(city)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {city}
                    </button>
                  ))}
                </div>
              </div>

              {/* Industry Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Industry</h3>
                  {filters.industry.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.industry.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.industry.filter(Boolean).map(industry => (
                    <button
                      key={industry}
                      onClick={() => toggleFilter('industry', industry)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.industry.includes(industry)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {industry}
                    </button>
                  ))}
                </div>
              </div>

              {/* Other Programs Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Other Programs</h3>
                  {filters.otherPrograms.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.otherPrograms.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.otherPrograms.filter(Boolean).map(program => (
                    <button
                      key={program}
                      onClick={() => toggleFilter('otherPrograms', program)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.otherPrograms.includes(program)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {program}
                    </button>
                  ))}
                </div>
              </div>

              {/* CMM Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">CMM</h3>
                  {filters.cmm.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.cmm.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.cmm.filter(Boolean).map(cmm => (
                    <button
                      key={cmm}
                      onClick={() => toggleFilter('cmm', cmm)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.cmm.includes(cmm)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {cmm}
                    </button>
                  ))}
                </div>
              </div>

              {/* TCC Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">TCC</h3>
                  {filters.tcc.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.tcc.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.tcc.filter(Boolean).map(tcc => (
                    <button
                      key={tcc}
                      onClick={() => toggleFilter('tcc', tcc)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.tcc.includes(tcc)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {tcc}
                    </button>
                  ))}
                </div>
              </div>

              {/* TLC Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">TLC</h3>
                  {filters.tlc.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.tlc.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.tlc.filter(Boolean).map(tlc => (
                    <button
                      key={tlc}
                      onClick={() => toggleFilter('tlc', tlc)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.tlc.includes(tlc)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {tlc}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lead Source Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Lead Source</h3>
                  {filters.leadSource.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.leadSource.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.leadSource.filter(Boolean).map(source => (
                    <button
                      key={source}
                      onClick={() => toggleFilter('leadSource', source)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.leadSource.includes(source)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {source}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lead Owner Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Lead Owner</h3>
                  {filters.clientPartner.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.clientPartner.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.clientPartner.filter(Boolean).map(partner => (
                    <button
                      key={partner}
                      onClick={() => toggleFilter('clientPartner', partner)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.clientPartner.includes(partner)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {partner}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Status Filter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">Payment Status</h3>
                  {filters.paymentStatus.length > 0 && (
                    <span className="text-xs text-blue-600 font-medium">{filters.paymentStatus.length} selected</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                  {filterOptions.paymentStatus.filter(Boolean).map(status => (
                    <button
                      key={status}
                      onClick={() => toggleFilter('paymentStatus', status)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all duration-200 ${
                        filters.paymentStatus.includes(status)
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clear Filters */}
              <div className="flex items-end justify-end lg:col-span-4">
                <button
                  onClick={clearFilters}
                  className="text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors flex items-center gap-1"
                >
                  <X className="w-4 h-4" />
                  Clear all filters
                </button>
              </div>

            </div>
          )}
        </div>

        {/* Data Table */}
        <div data-tour="participants-table" className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/50 border-b border-gray-100">
                  <th className="p-4 w-12 text-center text-xs">
                    <input 
                      type="checkbox" 
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                      checked={filteredAndSortedParticipants.length > 0 && selectedIds.length === filteredAndSortedParticipants.length}
                      onChange={handleSelectAll}
                    />
                  </th>
                  <th 
                    className="p-4 text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                    onClick={() => handleSort('firstName')}
                  >
                    <div className="flex items-center gap-1">
                      Name
                      {sortConfig?.key === 'firstName' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />
                      )}
                    </div>
                  </th>
                  <th className="p-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Contact</th>
                  <th 
                    className="p-4 text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                    onClick={() => handleSort('company')}
                  >
                    <div className="flex items-center gap-1">
                      Company & Role
                      {sortConfig?.key === 'company' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />
                      )}
                    </div>
                  </th>
                  <th 
                    className="p-4 text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                    onClick={() => handleSort('batchNumber')}
                  >
                    <div className="flex items-center gap-1">
                      Batch
                      {sortConfig?.key === 'batchNumber' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />
                      )}
                    </div>
                  </th>
                  <th 
                    className="p-4 text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                    onClick={() => handleSort('programCategory')}
                  >
                    <div className="flex items-center gap-1">
                      Program
                      {sortConfig?.key === 'programCategory' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />
                      )}
                    </div>
                  </th>
                  <th className="p-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Journey</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredAndSortedParticipants.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-gray-500">
                      No participants found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  filteredAndSortedParticipants.map((participant) => (
                    <tr 
                      key={participant.id} 
                      onClick={() => setSelectedParticipant(participant)}
                      className="hover:bg-gray-50/50 transition-colors cursor-pointer"
                    >
                      <td className="p-4 w-12 text-center" onClick={(e) => e.stopPropagation()}>
                        <input 
                          type="checkbox" 
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                          checked={selectedIds.includes(participant.id)}
                          onChange={(e) => handleSelectOne(e, participant.id)}
                        />
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <img 
                            src={participant.profilePicture || `https://ui-avatars.com/api/?name=${encodeURIComponent((participant.firstName || '') + ' ' + (participant.lastName || ''))}&background=random&color=fff`} 
                            alt={participant.firstName} 
                            className="w-10 h-10 rounded-full shadow-sm object-cover"
                            referrerPolicy="no-referrer"
                          />
                          <div>
                            <div className="font-medium text-gray-900">{participant.firstName} {participant.lastName}</div>
                            <div className="text-sm text-gray-500 mt-0.5">{participant.city}</div>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 overflow-visible">
                        <div className="flex flex-col gap-1">
                          <div className="text-sm text-gray-900 flex items-center gap-2">
                            {participant.email}
                            <a href={`mailto:${participant.email}`} className="p-1 hover:bg-gray-100 rounded text-gray-400 hover:text-blue-600 transition-colors" title="Send Email">
                              <Mail className="w-3.5 h-3.5" />
                            </a>
                          </div>
                          <div className="text-sm text-gray-500 flex items-center gap-2">
                            +{participant.countryCode} {participant.phone}
                            {participant.phone && (
                              <a 
                                href={`https://api.whatsapp.com/send?phone=91${participant.phone.replace(/\D/g, '')}`} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="p-1 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 rounded transition-colors group relative"
                                title="WhatsApp"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-4">
                        <div className="text-sm font-medium text-gray-900">{participant.company}</div>
                        <div className="text-sm text-gray-500 mt-0.5">{participant.designation}</div>
                        {participant.industry && (
                          <span className="inline-block mt-1.5 px-2 py-0.5 bg-gray-100 text-gray-600 text-[10px] rounded font-medium">
                            {participant.industry}
                          </span>
                        )}
                      </td>
                      <td className="p-4">
                        <span className="inline-flex items-center justify-center px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-medium rounded-full">
                          Batch {participant.batchNumber}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="inline-flex items-center px-2.5 py-1 bg-indigo-50 text-indigo-700 text-xs font-semibold rounded-lg border border-indigo-100 whitespace-nowrap">
                          {normalizeProgramCategory(participant.programCategory)}
                        </span>
                      </td>
                      <td className="p-4">
                        <div className="flex flex-wrap gap-1.5">
                          {participant.coachingJourney && (
                            <span className="px-2 py-1 bg-green-50 text-green-700 text-xs font-medium rounded border border-green-100">
                              {participant.coachingJourney}
                            </span>
                          )}
                          {participant.cmm && (
                            <span className="px-2 py-1 bg-purple-50 text-purple-700 text-xs font-medium rounded border border-purple-100">
                              CMM
                            </span>
                          )}
                          {participant.tcc && (
                            <span className="px-2 py-1 bg-orange-50 text-orange-700 text-xs font-medium rounded border border-orange-100">
                              TCC
                            </span>
                          )}
                          {participant.tlc && (
                            <span className="px-2 py-1 bg-pink-50 text-pink-700 text-xs font-medium rounded border border-pink-100">
                              TLC
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* Participant Details Modal */}
      <AnimatePresence>
        {(selectedParticipant || isAddingNew) && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setSelectedParticipant(null);
                setIsEditing(false);
                setIsAddingNew(false);
              }}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-3xl sm:max-w-4xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between p-6 border-b border-gray-100 bg-gray-50/50">
                <div className="flex items-start gap-4">
                  {!isEditing && !isAddingNew && selectedParticipant && (
                    <div className="relative group shrink-0">
                      <img 
                        src={selectedParticipant.profilePicture || `https://ui-avatars.com/api/?name=${encodeURIComponent((selectedParticipant.firstName || '') + ' ' + (selectedParticipant.lastName || ''))}&background=random&color=fff&size=128`} 
                        alt={selectedParticipant.firstName} 
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl shadow-md border-2 border-white object-cover bg-white"
                        referrerPolicy="no-referrer"
                      />
                      <button
                        type="button"
                        onClick={handleOpenPhotoModal}
                        className="absolute inset-0 bg-black/40 text-white rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 cursor-pointer"
                        title="Update Photo URL"
                      >
                        <Camera className="w-5 h-5" />
                        <span className="text-[10px] font-bold">Edit Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenPhotoModal}
                        className="absolute -bottom-1 -right-1 p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-md transition-transform hover:scale-110 cursor-pointer"
                        title="Change Photo URL"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="min-w-0">
                    {!isEditing && !isAddingNew && selectedParticipant && editingField === 'name' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          autoFocus
                          value={inlineVal}
                          onChange={(e) => setInlineVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('name'); }
                            if (e.key === 'Escape') setEditingField(null);
                          }}
                          placeholder="First Name"
                          className="px-2.5 py-1 text-base font-bold text-gray-900 bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 w-36"
                        />
                        <input
                          type="text"
                          value={inlineSecondaryVal}
                          onChange={(e) => setInlineSecondaryVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('name'); }
                            if (e.key === 'Escape') setEditingField(null);
                          }}
                          placeholder="Last Name"
                          className="px-2.5 py-1 text-base font-bold text-gray-900 bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 w-36"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveInlineField('name')}
                          disabled={isSavingInline}
                          className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
                          title="Save Name"
                        >
                          {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingField(null)}
                          className="p-1.5 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-lg cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
                          {isAddingNew ? 'New Participant' : isEditing ? 'Edit Participant' : `${selectedParticipant?.firstName} ${selectedParticipant?.lastName}`}
                        </h2>
                        {!isEditing && !isAddingNew && selectedParticipant && (
                          <button
                            type="button"
                            onClick={() => startInlineEdit('name')}
                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Name"
                            aria-label="Edit Name"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                    {!isEditing && !isAddingNew && selectedParticipant && (
                      <>
                        {editingField === 'role' ? (
                          <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            <input
                              type="text"
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('role'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              placeholder="Designation"
                              className="px-2.5 py-1 text-xs font-medium text-gray-900 bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 w-40"
                            />
                            <span className="text-xs text-gray-400">at</span>
                            <input
                              type="text"
                              value={inlineSecondaryVal}
                              onChange={(e) => setInlineSecondaryVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('role'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              placeholder="Company"
                              className="px-2.5 py-1 text-xs font-medium text-gray-900 bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 w-40"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveInlineField('role')}
                              disabled={isSavingInline}
                              className="p-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md cursor-pointer disabled:opacity-50"
                              title="Save Role"
                            >
                              {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingField(null)}
                              className="p-1 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-md cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 mt-1">
                            <p className="text-gray-500 font-medium flex items-center gap-2 text-xs sm:text-sm">
                              <Briefcase className="w-4 h-4 text-gray-400 shrink-0" />
                              <span>
                                {selectedParticipant.designation || selectedParticipant.company
                                  ? `${selectedParticipant.designation || ''}${selectedParticipant.designation && selectedParticipant.company ? ' at ' : ''}${selectedParticipant.company || ''}`
                                  : 'Add designation & company'}
                              </span>
                            </p>
                            <button
                              type="button"
                              onClick={() => startInlineEdit('role')}
                              className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              title="Edit Designation & Company"
                              aria-label="Edit Designation and Company"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {/* LinkedIn ID & Quick Photo buttons right in header */}
                        <div className="flex flex-wrap items-center gap-2 mt-2.5">
                          {selectedParticipant.linkedIn ? (
                            <div className="inline-flex items-center gap-1 bg-sky-50 border border-sky-200/80 rounded-lg px-2.5 py-1">
                              <a
                                href={selectedParticipant.linkedIn.startsWith('http') ? selectedParticipant.linkedIn : `https://linkedin.com/in/${selectedParticipant.linkedIn}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-900 hover:underline"
                                title="Open LinkedIn Profile"
                              >
                                <Linkedin className="w-3.5 h-3.5 text-sky-600" />
                                <span>LinkedIn Profile</span>
                                <ExternalLink className="w-3 h-3 text-sky-500" />
                              </a>
                              <button
                                type="button"
                                onClick={handleOpenLinkedInModal}
                                className="ml-1 text-[11px] text-sky-600 hover:text-sky-900 font-bold px-1 hover:bg-sky-100 rounded cursor-pointer"
                                title="Edit LinkedIn URL / ID"
                              >
                                Edit
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={handleOpenLinkedInModal}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-sky-50 border border-dashed border-sky-300 text-sky-700 hover:text-sky-800 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                              title="Add LinkedIn profile link or handle"
                            >
                              <Linkedin className="w-3.5 h-3.5 text-sky-600" />
                              <span>+ Add LinkedIn ID</span>
                            </button>
                          )}

                          {!selectedParticipant.profilePicture && (
                            <button
                              type="button"
                              onClick={handleOpenPhotoModal}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-blue-50 border border-dashed border-blue-300 text-blue-700 hover:text-blue-800 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                              title="Set direct photo image link"
                            >
                              <Camera className="w-3.5 h-3.5 text-blue-600" />
                              <span>+ Add Photo URL</span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {!isEditing && !isAddingNew && (
                    <button
                      type="button"
                      onClick={handleEditClick}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 text-gray-700 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50/50 rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                      title="Edit all fields"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setSelectedParticipant(null);
                      setIsEditing(false);
                      setIsAddingNew(false);
                    }}
                    className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-6 overflow-y-auto custom-scrollbar">
                {isEditing || isAddingNew ? (
                  <div className="space-y-6">
                    {isAddingNew && (
                      <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-50/90 via-purple-50/70 to-blue-50/90 border border-indigo-100/80 shadow-sm space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                            </div>
                            <div>
                              <span className="text-xs font-bold text-slate-800">AI Smart Autofill</span>
                              <span className="ml-2 text-[10px] text-indigo-600 bg-indigo-100/60 px-1.5 py-0.5 rounded font-medium">Gemini</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowAiAddModal(true)}
                            className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            Open 2-Column AI Ingestion
                            <Sparkles className="w-3 h-3 text-amber-500" />
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Paste messy participant details (from email, WhatsApp, or lead notes) and let AI extract fields:
                        </p>
                        <div className="flex gap-2">
                          <textarea
                            value={inlineAiText}
                            onChange={(e) => setInlineAiText(e.target.value)}
                            placeholder="e.g. Dr. Ananya Sen, ananya@example.com, +91 9820123456, Director at Apex Health, Mumbai, Batch 65..."
                            rows={2}
                            className="flex-1 px-3 py-2 text-xs rounded-lg border border-indigo-200/80 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-mono resize-none"
                          />
                          <button
                            type="button"
                            onClick={handleInlineAiAutofill}
                            disabled={isInlineAiLoading || !inlineAiText.trim()}
                            className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors shadow-xs disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed self-end"
                          >
                            {isInlineAiLoading ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Parsing...
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                                Autofill
                              </>
                            )}
                          </button>
                        </div>
                        {inlineAiError && (
                          <p className="text-xs text-red-600 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5" />
                            {inlineAiError}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">First Name</label>
                        <input type="text" value={editForm.firstName || ''} onChange={e => setEditForm({...editForm, firstName: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Last Name</label>
                        <input type="text" value={editForm.lastName || ''} onChange={e => setEditForm({...editForm, lastName: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Email</label>
                        <input type="email" value={editForm.email || ''} onChange={e => setEditForm({...editForm, email: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                      </div>
                      <div className="flex gap-2">
                        <div className="w-1/3">
                          <label className="block text-xs font-medium text-gray-700 mb-1">Code</label>
                          <input type="text" value={editForm.countryCode || ''} onChange={e => setEditForm({...editForm, countryCode: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                        </div>
                        <div className="flex-1">
                          <label className="block text-xs font-medium text-gray-700 mb-1">Phone</label>
                          <input type="text" value={editForm.phone || ''} onChange={e => setEditForm({...editForm, phone: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Company</label>
                        <input type="text" value={editForm.company || ''} onChange={e => setEditForm({...editForm, company: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Designation</label>
                        <input type="text" value={editForm.designation || ''} onChange={e => setEditForm({...editForm, designation: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Industry</label>
                        <input type="text" value={editForm.industry || ''} onChange={e => setEditForm({...editForm, industry: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">City</label>
                        <input type="text" value={editForm.city || ''} onChange={e => setEditForm({...editForm, city: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-gray-700 mb-1">Full Address</label>
                        <textarea rows={2} value={editForm.fullAddress || ''} onChange={e => setEditForm({...editForm, fullAddress: e.target.value})} placeholder="123 Main St, Apartment 4B..." className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none" />
                      </div>
                      {/* Profile Picture URL with Live Preview */}
                      <div className="sm:col-span-2 p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl flex flex-col sm:flex-row items-center gap-4">
                        <div className="relative group shrink-0">
                          <img 
                            src={editForm.profilePicture || `https://ui-avatars.com/api/?name=${encodeURIComponent((editForm.firstName || 'P') + ' ' + (editForm.lastName || ''))}&background=random&color=fff&size=128`} 
                            alt="Preview" 
                            className="w-16 h-16 rounded-2xl border-2 border-white shadow-sm object-cover bg-white"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent((editForm.firstName || 'P') + ' ' + (editForm.lastName || ''))}&background=random&color=fff&size=128`;
                            }}
                          />
                        </div>
                        <div className="flex-1 w-full space-y-1">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                              <Camera className="w-3.5 h-3.5 text-blue-600" />
                              Profile Photo URL
                            </label>
                            {editForm.profilePicture && (
                              <button
                                type="button"
                                onClick={() => setEditForm({ ...editForm, profilePicture: '' })}
                                className="text-[11px] text-rose-500 hover:text-rose-700 font-semibold cursor-pointer"
                              >
                                Clear Photo
                              </button>
                            )}
                          </div>
                          <input 
                            type="url" 
                            value={editForm.profilePicture || ''} 
                            onChange={e => setEditForm({...editForm, profilePicture: e.target.value})} 
                            placeholder="https://media.licdn.com/... or public image link" 
                            className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono" 
                          />
                          <p className="text-[11px] text-gray-400">Direct image link (LinkedIn profile picture, Google Drive public image, CDN)</p>
                        </div>
                      </div>

                      {/* LinkedIn URL / ID */}
                      <div className="sm:col-span-2 p-3.5 bg-sky-50/60 border border-sky-100 rounded-2xl space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                            <Linkedin className="w-3.5 h-3.5 text-sky-600" />
                            LinkedIn Profile (URL or Username Handle)
                          </label>
                          {editForm.linkedIn && (
                            <a 
                              href={editForm.linkedIn.startsWith('http') ? editForm.linkedIn : `https://linkedin.com/in/${editForm.linkedIn}`}
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-[11px] text-sky-600 hover:underline flex items-center gap-1 font-semibold"
                            >
                              <span>Test Link</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <input 
                          type="text" 
                          value={editForm.linkedIn || ''} 
                          onChange={e => setEditForm({...editForm, linkedIn: e.target.value})} 
                          placeholder="e.g. kirtiahuja or https://linkedin.com/in/kirtiahuja" 
                          className="w-full px-3 py-2 text-xs border border-sky-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 font-mono" 
                        />
                        <p className="text-[11px] text-sky-700/70">Paste full profile URL or just the username handle</p>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Gender</label>
                        <input type="text" value={editForm.gender || ''} onChange={e => setEditForm({...editForm, gender: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                      </div>
                    </div>

                    <div className="pt-4 border-t border-gray-100">
                      <h3 className="text-sm font-semibold text-gray-900 mb-4">Financial Details</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Total Amount</label>
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-gray-500 font-medium">₹</span>
                            <input type="number" min="0" value={editForm.totalAmount || ''} onChange={e => setEditForm({...editForm, totalAmount: e.target.value ? Number(e.target.value) : undefined})} className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Payment Received</label>
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-gray-500 font-medium">₹</span>
                            <input type="number" min="0" value={editForm.paymentReceived || ''} onChange={e => setEditForm({...editForm, paymentReceived: e.target.value ? Number(e.target.value) : undefined})} className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Remaining Amount</label>
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-gray-500 font-medium">₹</span>
                            <input type="number" readOnly value={(editForm.totalAmount || 0) - (editForm.paymentReceived || 0)} className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-500 cursor-not-allowed font-medium" />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Payment Status</label>
                          <select value={editForm.paymentStatus || ''} onChange={e => setEditForm({...editForm, paymentStatus: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
                            <option value="">Select Status</option>
                            <option value="Full Payment">Full Payment</option>
                            <option value="Partial Payment">Partial Payment</option>
                            <option value="No Payment">No Payment</option>
                          </select>
                        </div>
                      </div>
                    </div>
                    
                    <div className="pt-4 border-t border-gray-100">
                      <h3 className="text-sm font-semibold text-gray-900 mb-4">Program Details</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Batch Number</label>
                          <input type="text" value={editForm.batchNumber || ''} onChange={e => setEditForm({...editForm, batchNumber: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">CMM</label>
                          <select value={editForm.cmm || ''} onChange={e => setEditForm({...editForm, cmm: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
                            <option value="">Select Status</option>
                            <option value="Current">Current</option>
                            <option value="Past">Past</option>
                            <option value="No Status">No Status</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">TCC</label>
                          <input type="text" value={editForm.tcc || ''} onChange={e => setEditForm({...editForm, tcc: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">TLC</label>
                          <input type="text" value={editForm.tlc || ''} onChange={e => setEditForm({...editForm, tlc: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Coaching Hours</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="e.g. 24"
                            value={coachingHoursInput}
                            onChange={e => setCoachingHoursInput(sanitizeNumericInput(e.target.value))}
                            className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Program Category</label>
                          <input
                            type="text"
                            list="program-category-suggestions"
                            value={editForm.programCategory ?? DEFAULT_PROGRAM_CATEGORY}
                            onChange={e => setEditForm({...editForm, programCategory: e.target.value})}
                            placeholder={DEFAULT_PROGRAM_CATEGORY}
                            className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                          />
                          <datalist id="program-category-suggestions">
                            {PROGRAM_CATEGORY_OPTIONS.map((option) => (
                              <option key={option} value={option} />
                            ))}
                          </datalist>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Coaching Journey</label>
                          <input type="text" value={editForm.coachingJourney || ''} onChange={e => setEditForm({...editForm, coachingJourney: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Other Programs</label>
                          <input type="text" value={editForm.otherPrograms || ''} onChange={e => setEditForm({...editForm, otherPrograms: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Client Partner</label>
                          <input type="text" value={editForm.clientPartner || ''} onChange={e => setEditForm({...editForm, clientPartner: e.target.value})} className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">Lead Source</label>
                          <input 
                            type="text" 
                            list="lead-source-suggestions"
                            value={editForm.leadSource || ''} 
                            onChange={e => setEditForm({...editForm, leadSource: e.target.value})} 
                            placeholder="e.g. ChatGPT Ads, Google Ads..."
                            className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" 
                          />
                          <datalist id="lead-source-suggestions">
                            <option value="ChatGPT Ads" />
                            <option value="Google Ads" />
                            <option value="SEO / Organic" />
                            <option value="WhatsApp Direct" />
                            <option value="LinkedIn B2B" />
                            <option value="Website" />
                            <option value="Referral" />
                          </datalist>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : selectedParticipant ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  
                  {/* Contact Information */}
                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider">Contact Info</h3>
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 text-gray-600">
                        <Mail className="w-5 h-5 text-gray-400 mt-0.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-gray-900">Email</p>
                            {editingField !== 'email' && (
                              <button
                                type="button"
                                onClick={() => startInlineEdit('email')}
                                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                title="Edit Email"
                                aria-label="Edit Email"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {editingField === 'email' ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              <input
                                type="email"
                                autoFocus
                                value={inlineVal}
                                onChange={(e) => setInlineVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('email'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                              />
                              <button type="button" onClick={() => handleSaveInlineField('email')} disabled={isSavingInline} className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Email">
                                {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              </button>
                              <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <a href={`mailto:${selectedParticipant.email}`} className="text-sm text-blue-600 hover:underline break-all">
                                {selectedParticipant.email}
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-start gap-3 text-gray-600">
                        <Phone className="w-5 h-5 text-gray-400 mt-0.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-gray-900">Phone</p>
                            {editingField !== 'phone' && (
                              <button
                                type="button"
                                onClick={() => startInlineEdit('phone')}
                                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                title="Edit Phone"
                                aria-label="Edit Phone"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {editingField === 'phone' ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              <input
                                type="text"
                                value={inlineVal}
                                onChange={(e) => setInlineVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('phone'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                placeholder="91"
                                className="w-16 px-2 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                              />
                              <input
                                type="text"
                                autoFocus
                                value={inlineSecondaryVal}
                                onChange={(e) => setInlineSecondaryVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('phone'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                placeholder="Phone number"
                                className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                              />
                              <button type="button" onClick={() => handleSaveInlineField('phone')} disabled={isSavingInline} className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Phone">
                                {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              </button>
                              <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm">+{selectedParticipant.countryCode} {selectedParticipant.phone}</span>
                              {selectedParticipant.phone && (
                                <a 
                                  href={`https://api.whatsapp.com/send?phone=91${selectedParticipant.phone.replace(/\D/g, '')}`} 
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 rounded-lg text-xs font-medium transition-colors"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  WhatsApp
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      {/* LinkedIn row (Always visible!) */}
                      <div className="flex items-start gap-3 text-gray-600">
                        <Linkedin className="w-5 h-5 text-sky-600 mt-0.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-medium text-gray-900">LinkedIn Profile</p>
                            <button
                              type="button"
                              onClick={handleOpenLinkedInModal}
                              className="inline-flex items-center gap-1 text-xs text-sky-600 hover:text-sky-800 hover:underline font-semibold cursor-pointer"
                              title="Edit LinkedIn Profile"
                            >
                              <span>{selectedParticipant.linkedIn ? 'Edit ID' : '+ Add ID'}</span>
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                          {selectedParticipant.linkedIn ? (
                            <a 
                              href={selectedParticipant.linkedIn.startsWith('http') ? selectedParticipant.linkedIn : `https://linkedin.com/in/${selectedParticipant.linkedIn}`} 
                              target="_blank" 
                              rel="noopener noreferrer" 
                              className="text-sm text-sky-600 hover:underline break-all inline-flex items-center gap-1 mt-0.5 font-medium"
                            >
                              <span>{selectedParticipant.linkedIn.replace(/^https?:\/\/(www\.)?linkedin\.com\/in\/?/, '') || 'View Profile'}</span>
                              <ExternalLink className="w-3 h-3 text-sky-400" />
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={handleOpenLinkedInModal}
                              className="text-xs text-slate-400 hover:text-sky-600 font-medium mt-0.5 text-left block cursor-pointer"
                            >
                              No LinkedIn ID linked. Click to add.
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Photo URL row (Always visible!) */}
                      <div className="flex items-start gap-3 text-gray-600">
                        <Camera className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-medium text-gray-900">Profile Photo</p>
                            <button
                              type="button"
                              onClick={handleOpenPhotoModal}
                              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:underline font-semibold cursor-pointer"
                              title="Edit Profile Photo"
                            >
                              <span>{selectedParticipant.profilePicture ? 'Change Photo' : '+ Add Photo'}</span>
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                          {selectedParticipant.profilePicture ? (
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-xs text-slate-500 truncate max-w-[200px]" title={selectedParticipant.profilePicture}>
                                Custom Photo URL linked
                              </span>
                              <a
                                href={selectedParticipant.profilePicture}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-blue-600 hover:underline inline-flex items-center gap-0.5 font-medium"
                              >
                                View <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={handleOpenPhotoModal}
                              className="text-xs text-slate-400 hover:text-blue-600 font-medium mt-0.5 text-left block cursor-pointer"
                            >
                              Using default initials avatar. Click to set custom photo URL.
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Professional Details */}
                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider">Professional Details</h3>
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 text-gray-600">
                        <Building2 className="w-5 h-5 text-gray-400 mt-0.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-gray-900">Industry</p>
                            {editingField !== 'industry' && (
                              <button
                                type="button"
                                onClick={() => startInlineEdit('industry')}
                                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                title="Edit Industry"
                                aria-label="Edit Industry"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {editingField === 'industry' ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              <input
                                type="text"
                                autoFocus
                                value={inlineVal}
                                onChange={(e) => setInlineVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('industry'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                              />
                              <button type="button" onClick={() => handleSaveInlineField('industry')} disabled={isSavingInline} className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Industry">
                                {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              </button>
                              <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <p className="text-sm">{selectedParticipant.industry || 'Not specified'}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-start gap-3 text-gray-600">
                        <MapPin className="w-5 h-5 text-gray-400 mt-0.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-gray-900">City</p>
                            {editingField !== 'city' && (
                              <button
                                type="button"
                                onClick={() => startInlineEdit('city')}
                                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                title="Edit City"
                                aria-label="Edit City"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {editingField === 'city' ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              <input
                                type="text"
                                autoFocus
                                value={inlineVal}
                                onChange={(e) => setInlineVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('city'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                              />
                              <button type="button" onClick={() => handleSaveInlineField('city')} disabled={isSavingInline} className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save City">
                                {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              </button>
                              <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <p className="text-sm">{selectedParticipant.city || 'Not specified'}</p>
                          )}
                        </div>
                      </div>
                      {(selectedParticipant.fullAddress || editingField === 'fullAddress') && (
                        <div className="flex items-start gap-3 text-gray-600">
                          <div className="w-5 h-5 opacity-0 shrink-0"></div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-medium text-gray-900">Full Address</p>
                              {editingField !== 'fullAddress' && (
                                <button
                                  type="button"
                                  onClick={() => startInlineEdit('fullAddress')}
                                  className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                  title="Edit Full Address"
                                  aria-label="Edit Full Address"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            {editingField === 'fullAddress' ? (
                              <div className="flex items-start gap-1.5 mt-1">
                                <textarea
                                  rows={2}
                                  autoFocus
                                  value={inlineVal}
                                  onChange={(e) => setInlineVal(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') setEditingField(null);
                                  }}
                                  className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
                                />
                                <button type="button" onClick={() => handleSaveInlineField('fullAddress')} disabled={isSavingInline} className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Address">
                                  {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                </button>
                                <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <p className="text-sm text-gray-500">{selectedParticipant.fullAddress}</p>
                            )}
                          </div>
                        </div>
                      )}
                      <div className="flex items-start gap-3 text-gray-600">
                        <div className="w-5 h-5 flex items-center justify-center text-gray-400 mt-0.5 shrink-0">
                          <span className="text-sm font-bold">G</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-gray-900">Gender</p>
                            {editingField !== 'gender' && (
                              <button
                                type="button"
                                onClick={() => startInlineEdit('gender')}
                                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                title="Edit Gender"
                                aria-label="Edit Gender"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {editingField === 'gender' ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              <input
                                type="text"
                                autoFocus
                                list="inline-gender-suggestions"
                                value={inlineVal}
                                onChange={(e) => setInlineVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('gender'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                              />
                              <datalist id="inline-gender-suggestions">
                                <option value="Female" />
                                <option value="Male" />
                                <option value="Non-binary" />
                              </datalist>
                              <button type="button" onClick={() => handleSaveInlineField('gender')} disabled={isSavingInline} className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Gender">
                                {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              </button>
                              <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <p className="text-sm">{selectedParticipant.gender || 'Not specified'}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Coaching Program Details */}
                  <div className="md:col-span-2 space-y-4 pt-6 border-t border-gray-100">
                    <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                      <GraduationCap className="w-5 h-5 text-gray-400" />
                      Program Details
                    </h3>
                    
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                      {/* Batch Number */}
                      <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <p className="text-xs text-gray-500 font-medium">Batch Number</p>
                          {editingField !== 'batchNumber' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('batchNumber')}
                              className="p-0.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                              title="Edit Batch Number"
                              aria-label="Edit Batch Number"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {editingField === 'batchNumber' ? (
                          <div className="flex items-center gap-1 mt-1">
                            <input
                              type="text"
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('batchNumber'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="w-full min-w-0 px-2 py-1 text-sm font-semibold bg-white border border-blue-400 rounded focus:outline-none"
                            />
                            <button type="button" onClick={() => handleSaveInlineField('batchNumber')} disabled={isSavingInline} className="p-1 bg-blue-600 text-white rounded cursor-pointer disabled:opacity-50" title="Save">
                              {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1 bg-white border border-gray-200 text-gray-600 rounded cursor-pointer" title="Cancel">
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <p className="font-semibold text-gray-900">{selectedParticipant.batchNumber || '-'}</p>
                        )}
                      </div>

                      {/* CMM */}
                      <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <p className="text-xs text-gray-500 font-medium">CMM</p>
                          {editingField !== 'cmm' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('cmm')}
                              className="p-0.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                              title="Edit CMM"
                              aria-label="Edit CMM"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {editingField === 'cmm' ? (
                          <div className="flex items-center gap-1 mt-1">
                            <select
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('cmm'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="w-full min-w-0 px-1.5 py-1 text-xs font-semibold bg-white border border-blue-400 rounded focus:outline-none"
                            >
                              <option value="">None</option>
                              <option value="Current">Current</option>
                              <option value="Past">Past</option>
                              <option value="No Status">No Status</option>
                            </select>
                            <button type="button" onClick={() => handleSaveInlineField('cmm')} disabled={isSavingInline} className="p-1 bg-blue-600 text-white rounded cursor-pointer disabled:opacity-50" title="Save">
                              {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1 bg-white border border-gray-200 text-gray-600 rounded cursor-pointer" title="Cancel">
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <p className="font-semibold text-gray-900">{selectedParticipant.cmm || '-'}</p>
                        )}
                      </div>

                      {/* TCC */}
                      <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <p className="text-xs text-gray-500 font-medium">TCC</p>
                          {editingField !== 'tcc' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('tcc')}
                              className="p-0.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                              title="Edit TCC"
                              aria-label="Edit TCC"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {editingField === 'tcc' ? (
                          <div className="flex items-center gap-1 mt-1">
                            <input
                              type="text"
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('tcc'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="w-full min-w-0 px-2 py-1 text-sm font-semibold bg-white border border-blue-400 rounded focus:outline-none"
                            />
                            <button type="button" onClick={() => handleSaveInlineField('tcc')} disabled={isSavingInline} className="p-1 bg-blue-600 text-white rounded cursor-pointer disabled:opacity-50" title="Save">
                              {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1 bg-white border border-gray-200 text-gray-600 rounded cursor-pointer" title="Cancel">
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <p className="font-semibold text-gray-900">{selectedParticipant.tcc || '-'}</p>
                        )}
                      </div>

                      {/* TLC */}
                      <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <p className="text-xs text-gray-500 font-medium">TLC</p>
                          {editingField !== 'tlc' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('tlc')}
                              className="p-0.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                              title="Edit TLC"
                              aria-label="Edit TLC"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {editingField === 'tlc' ? (
                          <div className="flex items-center gap-1 mt-1">
                            <input
                              type="text"
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('tlc'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="w-full min-w-0 px-2 py-1 text-sm font-semibold bg-white border border-blue-400 rounded focus:outline-none"
                            />
                            <button type="button" onClick={() => handleSaveInlineField('tlc')} disabled={isSavingInline} className="p-1 bg-blue-600 text-white rounded cursor-pointer disabled:opacity-50" title="Save">
                              {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1 bg-white border border-gray-200 text-gray-600 rounded cursor-pointer" title="Cancel">
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <p className="font-semibold text-gray-900">{selectedParticipant.tlc || '-'}</p>
                        )}
                      </div>

                      {/* Coaching Hours (Numeric only) */}
                      <div className="bg-amber-50/70 p-3 rounded-lg border border-amber-200/80">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <p className="text-xs text-amber-800 font-medium flex items-center gap-1">
                            <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                            <span>Coaching Hours</span>
                          </p>
                          {editingField !== 'coachingHours' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('coachingHours')}
                              className="p-0.5 text-amber-600 hover:text-amber-800 hover:bg-amber-100 rounded transition-colors cursor-pointer"
                              title="Edit Coaching Hours"
                              aria-label="Edit Coaching Hours"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {editingField === 'coachingHours' ? (
                          <div className="flex items-center gap-1 mt-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              autoFocus
                              placeholder="0"
                              value={inlineVal}
                              onChange={(e) => setInlineVal(sanitizeNumericInput(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('coachingHours'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="w-full min-w-0 px-2 py-1 text-sm font-semibold bg-white border border-amber-400 rounded focus:outline-none"
                            />
                            <button type="button" onClick={() => handleSaveInlineField('coachingHours')} disabled={isSavingInline} className="p-1 bg-amber-600 hover:bg-amber-700 text-white rounded cursor-pointer disabled:opacity-50" title="Save Coaching Hours">
                              {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1 bg-white border border-gray-200 text-gray-600 rounded cursor-pointer" title="Cancel">
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <p className="font-semibold text-amber-950">
                            {typeof selectedParticipant.coachingHours === 'number' ? `${selectedParticipant.coachingHours} hrs` : '-'}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                      {/* Program Category */}
                      <div className="bg-indigo-50/70 p-4 rounded-xl border border-indigo-100">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <p className="text-sm font-medium text-indigo-900">Program Category</p>
                          {editingField !== 'programCategory' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('programCategory')}
                              className="p-1 text-indigo-400 hover:text-indigo-700 hover:bg-indigo-100 rounded-md transition-colors cursor-pointer"
                              title="Edit Program Category"
                              aria-label="Edit Program Category"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {editingField === 'programCategory' ? (
                          <div className="flex items-center gap-1.5 mt-1">
                            <input
                              type="text"
                              autoFocus
                              list="inline-program-category-suggestions"
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('programCategory'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-indigo-400 rounded-lg focus:outline-none"
                            />
                            <datalist id="inline-program-category-suggestions">
                              {PROGRAM_CATEGORY_OPTIONS.map((option) => (
                                <option key={option} value={option} />
                              ))}
                            </datalist>
                            <button type="button" onClick={() => handleSaveInlineField('programCategory')} disabled={isSavingInline} className="p-1.5 bg-indigo-600 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Program Category">
                              {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm font-semibold text-indigo-700">{normalizeProgramCategory(selectedParticipant.programCategory)}</p>
                        )}
                      </div>

                      {/* Coaching Journey */}
                      <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <p className="text-sm font-medium text-blue-900">Coaching Journey</p>
                          {editingField !== 'coachingJourney' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('coachingJourney')}
                              className="p-1 text-blue-400 hover:text-blue-700 hover:bg-blue-100 rounded-md transition-colors cursor-pointer"
                              title="Edit Coaching Journey"
                              aria-label="Edit Coaching Journey"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {editingField === 'coachingJourney' ? (
                          <div className="flex items-center gap-1.5 mt-1">
                            <input
                              type="text"
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('coachingJourney'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none"
                            />
                            <button type="button" onClick={() => handleSaveInlineField('coachingJourney')} disabled={isSavingInline} className="p-1.5 bg-blue-600 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Coaching Journey">
                              {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm text-blue-800">{selectedParticipant.coachingJourney || 'Not specified'}</p>
                        )}
                      </div>

                      {/* Other Programs */}
                      <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <p className="text-sm font-medium text-gray-900">Other Programs</p>
                          {editingField !== 'otherPrograms' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('otherPrograms')}
                              className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              title="Edit Other Programs"
                              aria-label="Edit Other Programs"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {editingField === 'otherPrograms' ? (
                          <div className="flex items-center gap-1.5 mt-1">
                            <input
                              type="text"
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('otherPrograms'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none"
                            />
                            <button type="button" onClick={() => handleSaveInlineField('otherPrograms')} disabled={isSavingInline} className="p-1.5 bg-blue-600 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Other Programs">
                              {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm text-gray-600">{selectedParticipant.otherPrograms || 'None'}</p>
                        )}
                      </div>

                      {/* Client Partner */}
                      <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <p className="text-sm font-medium text-gray-900">Client Partner</p>
                          {editingField !== 'clientPartner' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('clientPartner')}
                              className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              title="Edit Client Partner"
                              aria-label="Edit Client Partner"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {editingField === 'clientPartner' ? (
                          <div className="flex items-center gap-1.5 mt-1">
                            <input
                              type="text"
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('clientPartner'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none"
                            />
                            <button type="button" onClick={() => handleSaveInlineField('clientPartner')} disabled={isSavingInline} className="p-1.5 bg-blue-600 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Client Partner">
                              {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm text-gray-600">{selectedParticipant.clientPartner || 'Not specified'}</p>
                        )}
                      </div>

                      {/* Lead Source */}
                      <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <p className="text-sm font-medium text-gray-900">Lead Source</p>
                          {editingField !== 'leadSource' && (
                            <button
                              type="button"
                              onClick={() => startInlineEdit('leadSource')}
                              className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              title="Edit Lead Source"
                              aria-label="Edit Lead Source"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {editingField === 'leadSource' ? (
                          <div className="flex items-center gap-1.5 mt-1">
                            <input
                              type="text"
                              autoFocus
                              list="inline-lead-source-suggestions"
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('leadSource'); }
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-blue-400 rounded-lg focus:outline-none"
                            />
                            <datalist id="inline-lead-source-suggestions">
                              <option value="ChatGPT Ads" />
                              <option value="Google Ads" />
                              <option value="SEO / Organic" />
                              <option value="WhatsApp Direct" />
                              <option value="LinkedIn B2B" />
                              <option value="Website" />
                              <option value="Referral" />
                            </datalist>
                            <button type="button" onClick={() => handleSaveInlineField('leadSource')} disabled={isSavingInline} className="p-1.5 bg-blue-600 text-white rounded-lg cursor-pointer disabled:opacity-50" title="Save Lead Source">
                              {isSavingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button type="button" onClick={() => setEditingField(null)} className="p-1.5 bg-white border border-gray-200 text-gray-600 rounded-lg cursor-pointer" title="Cancel">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm text-gray-600">{selectedParticipant.leadSource || 'Not specified'}</p>
                        )}
                      </div>
                    </div>

                    {/* Financial Summary */}
                    <div className="mt-6">
                      <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
                        <div className="p-1 bg-green-100 text-green-600 rounded">
                          <span className="font-bold text-xs">₹</span>
                        </div>
                        Financial Details
                      </h3>
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="bg-white p-3 rounded-lg border border-gray-200">
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <p className="text-xs text-gray-500 font-medium">Total Amount</p>
                            {editingField !== 'totalAmount' && (
                              <button
                                type="button"
                                onClick={() => startInlineEdit('totalAmount')}
                                className="p-0.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                                title="Edit Total Amount"
                                aria-label="Edit Total Amount"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          {editingField === 'totalAmount' ? (
                            <div className="flex items-center gap-1 mt-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoFocus
                                value={inlineVal}
                                onChange={(e) => setInlineVal(sanitizeNumericInput(e.target.value))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('totalAmount'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                className="w-full min-w-0 px-2 py-1 text-sm font-semibold bg-white border border-blue-400 rounded focus:outline-none"
                              />
                              <button type="button" onClick={() => handleSaveInlineField('totalAmount')} disabled={isSavingInline} className="p-1 bg-blue-600 text-white rounded cursor-pointer disabled:opacity-50" title="Save">
                                {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              </button>
                              <button type="button" onClick={() => setEditingField(null)} className="p-1 bg-white border border-gray-200 text-gray-600 rounded cursor-pointer" title="Cancel">
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <p className="font-semibold text-gray-900">₹{(selectedParticipant.totalAmount || 0).toLocaleString()}</p>
                          )}
                        </div>
                        <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-100">
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <p className="text-xs text-emerald-700 font-medium">Payment Received</p>
                            {editingField !== 'paymentReceived' && (
                              <button
                                type="button"
                                onClick={() => startInlineEdit('paymentReceived')}
                                className="p-0.5 text-emerald-500 hover:text-emerald-800 hover:bg-emerald-100 rounded transition-colors cursor-pointer"
                                title="Edit Payment Received"
                                aria-label="Edit Payment Received"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          {editingField === 'paymentReceived' ? (
                            <div className="flex items-center gap-1 mt-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoFocus
                                value={inlineVal}
                                onChange={(e) => setInlineVal(sanitizeNumericInput(e.target.value))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('paymentReceived'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                className="w-full min-w-0 px-2 py-1 text-sm font-semibold bg-white border border-emerald-400 rounded focus:outline-none"
                              />
                              <button type="button" onClick={() => handleSaveInlineField('paymentReceived')} disabled={isSavingInline} className="p-1 bg-emerald-600 text-white rounded cursor-pointer disabled:opacity-50" title="Save">
                                {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              </button>
                              <button type="button" onClick={() => setEditingField(null)} className="p-1 bg-white border border-gray-200 text-gray-600 rounded cursor-pointer" title="Cancel">
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <p className="font-semibold text-emerald-700">₹{(selectedParticipant.paymentReceived || 0).toLocaleString()}</p>
                          )}
                        </div>
                        <div className="bg-orange-50 p-3 rounded-lg border border-orange-100">
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <p className="text-xs text-orange-700 font-medium">Remaining Amount</p>
                            <span className="text-[10px] font-semibold text-orange-500 uppercase">Auto</span>
                          </div>
                          <p className="font-semibold text-orange-700">₹{((selectedParticipant.totalAmount || 0) - (selectedParticipant.paymentReceived || 0)).toLocaleString()}</p>
                        </div>
                        <div className="bg-blue-50 p-3 rounded-lg border border-blue-100">
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <p className="text-xs text-blue-700 font-medium">Payment Status</p>
                            {editingField !== 'paymentStatus' && (
                              <button
                                type="button"
                                onClick={() => startInlineEdit('paymentStatus')}
                                className="p-0.5 text-blue-400 hover:text-blue-700 hover:bg-blue-100 rounded transition-colors cursor-pointer"
                                title="Edit Payment Status"
                                aria-label="Edit Payment Status"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          {editingField === 'paymentStatus' ? (
                            <div className="flex items-center gap-1 mt-1">
                              <select
                                autoFocus
                                value={inlineVal}
                                onChange={(e) => setInlineVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); handleSaveInlineField('paymentStatus'); }
                                  if (e.key === 'Escape') setEditingField(null);
                                }}
                                className="w-full min-w-0 px-1.5 py-1 text-xs font-semibold bg-white border border-blue-400 rounded focus:outline-none"
                              >
                                <option value="">Not Specified</option>
                                <option value="Full Payment">Full Payment</option>
                                <option value="Partial Payment">Partial Payment</option>
                                <option value="No Payment">No Payment</option>
                              </select>
                              <button type="button" onClick={() => handleSaveInlineField('paymentStatus')} disabled={isSavingInline} className="p-1 bg-blue-600 text-white rounded cursor-pointer disabled:opacity-50" title="Save">
                                {isSavingInline ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              </button>
                              <button type="button" onClick={() => setEditingField(null)} className="p-1 bg-white border border-gray-200 text-gray-600 rounded cursor-pointer" title="Cancel">
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <p className="font-semibold text-blue-700">{selectedParticipant.paymentStatus || 'Not Specified'}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                </div>
                ) : null}
              </div>
              
              {/* Modal Footer */}
              <div className="p-4 border-t border-gray-100 bg-gray-50 flex flex-col gap-3">
                {/* Notification Banner if present */}
                {emailStatus.message && (
                  <div className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold ${emailStatus.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                    <span>{emailStatus.message}</span>
                    <button 
                      type="button" 
                      onClick={() => setEmailStatus({ type: null, message: '' })} 
                      className="ml-2 hover:opacity-75 cursor-pointer text-xs underline"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
                  {/* Left: Sender Selection */}
                  <div className="flex items-center gap-2">
                    {!isEditing && !isAddingNew && (
                      <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded-xl border border-slate-200 shadow-2xs">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider shrink-0">Sender:</span>
                        <select
                          value={selectedSender}
                          onChange={(e) => setSelectedSender(e.target.value as "gaurav" | "saurav")}
                          className="text-xs font-semibold bg-transparent text-slate-700 outline-none cursor-pointer py-0.5"
                        >
                          <option value="gaurav">Gaurav Arora (marketing@xmonks.com)</option>
                          <option value="saurav">Saurav Tiwari (saurav@erickson.co.in)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Right: Action Buttons (Guaranteed No-Crop Flex-Wrap) */}
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {isEditing || isAddingNew ? (
                      <>
                        <button
                          type="button"
                          onClick={handleCancelEdit}
                          disabled={isSaving}
                          className="px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-100 transition-colors font-semibold text-xs sm:text-sm shadow-2xs disabled:opacity-50 shrink-0 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveEdit}
                          disabled={isSaving}
                          className="flex items-center gap-2 px-5 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors font-semibold text-xs sm:text-sm shadow-sm disabled:opacity-50 shrink-0 cursor-pointer"
                        >
                          {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                          Save Changes
                        </button>
                      </>
                    ) : (
                      <>
                        {showDeleteConfirm ? (
                          <div className="flex items-center gap-2 bg-rose-50 p-1.5 rounded-xl border border-rose-200">
                            <span className="text-xs text-rose-700 font-bold ml-1">Delete participant?</span>
                            <button
                              type="button"
                              onClick={() => setShowDeleteConfirm(false)}
                              disabled={isDeleting}
                              className="px-2.5 py-1 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={handleDeleteParticipant}
                              disabled={isDeleting}
                              className="flex items-center gap-1 px-3 py-1 bg-rose-600 text-white rounded-lg hover:bg-rose-700 text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
                            >
                              {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                              Confirm
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowDeleteConfirm(true)}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-xl transition-colors font-semibold text-xs sm:text-sm shrink-0 shadow-2xs cursor-pointer mr-auto sm:mr-0"
                            title="Delete this participant"
                          >
                            <Trash2 className="w-4 h-4 text-rose-500" />
                            <span>Delete</span>
                          </button>
                        )}
                        
                        {!showDeleteConfirm && (
                          <>
                            {selectedParticipant?.email && (
                              <div className="relative shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setShowCalendarDropdown(!showCalendarDropdown)}
                                  disabled={isAddingToCalendar}
                                  className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors font-semibold text-xs sm:text-sm shadow-xs disabled:opacity-50 shrink-0 whitespace-nowrap cursor-pointer"
                                >
                                  {isAddingToCalendar ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarPlus className="w-4 h-4" />}
                                  <span>Add to Calendar</span>
                                </button>
                                
                                {showCalendarDropdown && (
                                  <div className="absolute bottom-full right-0 mb-2 w-48 bg-white border border-slate-200 shadow-xl rounded-xl overflow-hidden z-30">
                                    <div className="p-2 space-y-1">
                                      {[1, 2, 3, 4].map(num => (
                                        <button
                                          key={num}
                                          type="button"
                                          onClick={() => handleAddToCalendar(num)}
                                          className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 rounded-lg transition-colors cursor-pointer"
                                        >
                                          Calendar {num}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={handleSendWelcomeEmail}
                              disabled={isSendingEmail}
                              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors font-semibold text-xs sm:text-sm shadow-xs disabled:opacity-50 shrink-0 whitespace-nowrap cursor-pointer"
                            >
                              {isSendingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                              <span>Send Welcome Email</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleEditClick}
                              className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 rounded-xl transition-colors font-semibold text-xs sm:text-sm shadow-2xs shrink-0 whitespace-nowrap cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-gray-500" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedParticipant(null);
                                setEmailStatus({ type: null, message: '' });
                                setShowDeleteConfirm(false);
                              }}
                              className="px-4 py-2 bg-gray-900 text-white hover:bg-gray-800 rounded-xl transition-colors font-semibold text-xs sm:text-sm shadow-xs shrink-0 whitespace-nowrap cursor-pointer"
                            >
                              Close
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Quick Photo URL Modal */}
      <AnimatePresence>
        {showPhotoModal && selectedParticipant && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden p-6 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2 text-slate-900">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Camera className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base">Profile Photo URL</h3>
                    <p className="text-xs text-slate-500">{selectedParticipant.firstName} {selectedParticipant.lastName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPhotoModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Photo Preview & Input */}
              <div className="flex flex-col items-center gap-3 py-2">
                <img
                  src={photoInputVal.trim() || `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedParticipant.firstName + ' ' + selectedParticipant.lastName)}&background=random&color=fff&size=128`}
                  alt="Preview"
                  className="w-24 h-24 rounded-2xl border-4 border-slate-100 shadow-md object-cover bg-white"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedParticipant.firstName + ' ' + selectedParticipant.lastName)}&background=random&color=fff&size=128`;
                  }}
                />
                <span className="text-[11px] font-medium text-slate-400">Live Avatar Preview</span>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Paste Image or Photo URL</label>
                <input
                  type="url"
                  value={photoInputVal}
                  onChange={(e) => setPhotoInputVal(e.target.value)}
                  placeholder="https://media.licdn.com/... or image link"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                  autoFocus
                />
                <p className="text-[11px] text-slate-400">Supports LinkedIn CDN URLs, Google Drive shared direct links, Cloudinary, etc.</p>
              </div>

              {photoError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{photoError}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                {selectedParticipant.profilePicture ? (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={isSavingPhoto}
                    className="text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer disabled:opacity-50"
                  >
                    Remove Photo
                  </button>
                ) : <div />}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPhotoModal(false)}
                    disabled={isSavingPhoto}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePhoto}
                    disabled={isSavingPhoto}
                    className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {isSavingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Save Photo
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Quick LinkedIn ID / URL Modal */}
      <AnimatePresence>
        {showLinkedInModal && selectedParticipant && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden p-6 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2 text-slate-900">
                  <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                    <Linkedin className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base">LinkedIn Profile</h3>
                    <p className="text-xs text-slate-500">{selectedParticipant.firstName} {selectedParticipant.lastName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLinkedInModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">LinkedIn URL or Profile ID</label>
                <div className="relative">
                  <input
                    type="text"
                    value={linkedInInputVal}
                    onChange={(e) => setLinkedInInputVal(e.target.value)}
                    placeholder="e.g. kirtiahuja or https://linkedin.com/in/kirtiahuja"
                    className="w-full px-3 py-2 text-xs border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 font-mono"
                    autoFocus
                  />
                </div>
                <p className="text-[11px] text-slate-400">You can paste the full URL or just the username / profile ID handle.</p>
              </div>

              {linkedInInputVal.trim() && (
                <div className="p-3 bg-sky-50/70 border border-sky-100 rounded-xl text-xs space-y-1">
                  <span className="font-semibold text-sky-900">Link preview:</span>
                  <a
                    href={linkedInInputVal.startsWith('http') ? linkedInInputVal : `https://linkedin.com/in/${linkedInInputVal.replace(/^(linkedin\.com\/in\/|in\/)/, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-600 hover:underline flex items-center gap-1 font-mono break-all"
                  >
                    <span>{linkedInInputVal.startsWith('http') ? linkedInInputVal : `https://linkedin.com/in/${linkedInInputVal.replace(/^(linkedin\.com\/in\/|in\/)/, '')}`}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              )}

              {linkedInError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{linkedInError}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                {selectedParticipant.linkedIn ? (
                  <button
                    type="button"
                    onClick={handleRemoveLinkedIn}
                    disabled={isSavingLinkedIn}
                    className="text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer disabled:opacity-50"
                  >
                    Remove
                  </button>
                ) : <div />}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLinkedInModal(false)}
                    disabled={isSavingLinkedIn}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveLinkedIn}
                    disabled={isSavingLinkedIn}
                    className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {isSavingLinkedIn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Save LinkedIn
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Summary Modal */}
      <AnimatePresence>
        {importSummary && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                <h2 className="text-xl font-bold text-gray-900">Import Summary</h2>
                <button
                  onClick={() => setImportSummary(null)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="p-6 overflow-y-auto custom-scrollbar">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                  <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 text-center">
                    <p className="text-xs font-medium text-gray-500 mb-1">Total Rows</p>
                    <p className="text-2xl font-bold text-gray-900">{importSummary.total}</p>
                  </div>
                  <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-100 text-center">
                    <p className="text-xs font-medium text-emerald-700 mb-1">Created</p>
                    <p className="text-2xl font-bold text-emerald-600">{importSummary.created}</p>
                  </div>
                  <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 text-center">
                    <p className="text-xs font-medium text-blue-700 mb-1">Updated</p>
                    <p className="text-2xl font-bold text-blue-600">{importSummary.updated}</p>
                  </div>
                  <div className="bg-rose-50 p-4 rounded-xl border border-rose-100 text-center">
                    <p className="text-xs font-medium text-rose-700 mb-1">Failed</p>
                    <p className="text-2xl font-bold text-rose-600">{importSummary.failed}</p>
                  </div>
                </div>

                {importSummary.errors.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-500" />
                      Errors ({importSummary.errors.length})
                    </h3>
                    <div className="bg-rose-50/50 border border-rose-100 rounded-lg p-3 max-h-48 overflow-y-auto custom-scrollbar">
                      <ul className="space-y-1.5">
                        {importSummary.errors.map((err, i) => (
                          <li key={i} className="text-sm text-rose-700 flex items-start gap-2">
                            <span className="mt-1.5 w-1 h-1 rounded-full bg-rose-400 shrink-0"></span>
                            {err}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
              
              <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end">
                <button
                  onClick={() => setImportSummary(null)}
                  className="px-6 py-2 bg-gray-900 text-white rounded-lg hover:bg-gray-800 transition-colors font-medium text-sm shadow-sm"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Bulk Actions Bar */}
      <AnimatePresence>
        {selectedIds.length > 0 && (
          <motion.div 
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-gray-900 text-white rounded-full shadow-[0_8px_30px_rgb(0,0,0,0.2)] border border-gray-700 px-6 py-4 flex items-center gap-6 z-40 w-[90%] max-w-3xl justify-between"
          >
            <div className="flex items-center gap-3">
              <div className="bg-blue-600 text-white w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm">
                {selectedIds.length}
              </div>
              <span className="font-medium hidden sm:inline">Participants selected</span>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              {showBulkDeleteConfirm ? (
                <div className="flex items-center gap-2 bg-rose-900/50 rounded-full pl-4 pr-1 py-1 mr-2 border border-rose-800 absolute right-full md:relative md:right-auto pr-3 md:pr-1">
                  <span className="text-sm font-medium text-rose-200 hidden md:inline">Are you sure?</span>
                  <button 
                    onClick={() => setShowBulkDeleteConfirm(false)}
                    className="px-3 py-1 text-xs md:text-sm bg-gray-800 text-gray-300 rounded-full hover:text-white transition-colors"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleBulkDeleteSubmit} 
                    disabled={isSaving} 
                    className="px-3 py-1 text-xs md:text-sm bg-rose-600 text-white rounded-full hover:bg-rose-500 flex items-center gap-1 transition-colors"
                  >
                    {isSaving ? <Loader2 className="w-3 h-3 animate-spin"/> : <Trash2 className="w-3 h-3"/>}
                    Delete {selectedIds.length}
                  </button>
                </div>
              ) : (
                <button 
                  onClick={() => setShowBulkDeleteConfirm(true)}
                  className="px-4 py-2 text-sm font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-900/30 rounded-full transition-colors flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" /> <span className="hidden sm:inline">Delete</span>
                </button>
              )}
              
              <button 
                onClick={() => {
                  setSelectedIds([]);
                  setShowBulkDeleteConfirm(false);
                }}
                className="px-4 py-2 text-sm font-medium text-gray-300 hover:text-white hover:bg-gray-800 rounded-full transition-colors"
              >
                Clear
              </button>
              <div className="relative">
                <button 
                  onClick={() => setShowBulkCalendarDropdown(!showBulkCalendarDropdown)}
                  disabled={isBulkAddingToCalendar}
                  className="px-4 py-2 text-sm font-medium text-indigo-400 hover:text-indigo-300 hover:bg-indigo-900/30 rounded-full transition-colors flex items-center gap-2 disabled:opacity-50"
                >
                  {isBulkAddingToCalendar ? <Loader2 className="w-4 h-4 animate-spin"/> : <CalendarPlus className="w-4 h-4" />}
                  <span className="hidden sm:inline">Add to Calendar</span>
                </button>
                
                {showBulkCalendarDropdown && (
                  <div className="absolute bottom-full left-0 mb-4 w-48 bg-gray-800 border border-gray-700 shadow-2xl rounded-2xl overflow-hidden z-20">
                    <div className="p-2 space-y-1">
                      {[1, 2, 3, 4].map(num => (
                        <button
                          key={num}
                          onClick={() => handleBulkAddToCalendar(num)}
                          className="w-full text-left px-3 py-2.5 text-sm text-gray-300 hover:bg-gray-700 hover:text-white rounded-xl transition-colors font-medium"
                        >
                          Calendar {num}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                onClick={() => setIsBulkEditing(true)}
                className="px-5 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-full shadow-sm shadow-blue-900 transition-colors"
              >
                Bulk Edit
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bulk Edit Modal */}
      <AnimatePresence>
        {isBulkEditing && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsBulkEditing(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="flex items-center justify-between p-6 border-b border-gray-100 bg-gray-50/50">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Bulk Edit Participants</h2>
                  <p className="text-sm text-gray-500 mt-1">Editing {selectedIds.length} selected participants</p>
                </div>
                <button
                  onClick={() => setIsBulkEditing(false)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto custom-scrollbar flex-1 space-y-6">
                <div className="bg-blue-50 text-blue-800 p-4 rounded-xl text-sm mb-4">
                  Only the fields you fill out below will be updated. Empty fields will remain unchanged for the selected participants.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Company</label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.company || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, company: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.city || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, city: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Industry</label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.industry || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, industry: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Batch Number</label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.batchNumber || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, batchNumber: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Program Category</label>
                    <input
                      type="text"
                      list="bulk-program-category-suggestions"
                      placeholder={`No Change (e.g. ${DEFAULT_PROGRAM_CATEGORY})`}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.programCategory || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, programCategory: e.target.value })}
                    />
                    <datalist id="bulk-program-category-suggestions">
                      {PROGRAM_CATEGORY_OPTIONS.map((option) => (
                        <option key={option} value={option} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Coaching Journey</label>
                    <select
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.coachingJourney || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, coachingJourney: e.target.value })}
                    >
                      <option value="">No Change</option>
                      <option value="Not Started">Not Started</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Other Programs</label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.otherPrograms || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, otherPrograms: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4 border-t border-gray-100 pt-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">CMM</label>
                    <select
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.cmm || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, cmm: e.target.value })}
                    >
                      <option value="">No Change</option>
                      <option value="Current">Current</option>
                      <option value="Past">Past</option>
                      <option value="No Status">No Status</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">TCC</label>
                    <select
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.tcc || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, tcc: e.target.value })}
                    >
                      <option value="">No Change</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">TLC</label>
                    <select
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.tlc || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, tlc: e.target.value })}
                    >
                      <option value="">No Change</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 pt-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Client Partner</label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.clientPartner || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, clientPartner: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Lead Source</label>
                    <input
                      type="text"
                      list="lead-source-suggestions"
                      placeholder="e.g. ChatGPT Ads, Google Ads..."
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={bulkEditForm.leadSource || ''}
                      onChange={e => setBulkEditForm({ ...bulkEditForm, leadSource: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3 z-10">
                <button
                  onClick={() => setIsBulkEditing(false)}
                  disabled={isSaving}
                  className="px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium text-sm shadow-sm disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleBulkEditSubmit}
                  disabled={isSaving}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm shadow-sm disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Apply Changes
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Config Modal */}
      <AnimatePresence>
        {pendingImportFile && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col"
            >
              <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                <h2 className="text-xl font-bold text-gray-900">Import Configuration</h2>
                <button
                  onClick={() => setPendingImportFile(null)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="p-6 space-y-6">
                <p className="text-sm text-gray-600">
                  You are about to import <span className="font-semibold">{pendingImportFile.name}</span>. How would you like to process the records? Match is based on Email.
                </p>

                <div className="space-y-4">
                  <label className="flex items-start gap-3 p-3 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors">
                    <input
                      type="checkbox"
                      className="mt-1 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                      checked={importConfig.createNew}
                      onChange={(e) => setImportConfig(prev => ({ ...prev, createNew: e.target.checked }))}
                    />
                    <div>
                      <div className="font-medium text-gray-900 text-sm">Create New Records</div>
                      <div className="text-xs text-gray-500 mt-0.5">Add participants if their email does not exist in the system.</div>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors">
                    <input
                      type="checkbox"
                      className="mt-1 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                      checked={importConfig.updateExisting}
                      onChange={(e) => setImportConfig(prev => ({ ...prev, updateExisting: e.target.checked }))}
                    />
                    <div>
                      <div className="font-medium text-gray-900 text-sm">Update Existing Records</div>
                      <div className="text-xs text-gray-500 mt-0.5">Update matched participants. Only filled columns will be updated. Empty columns are ignored.</div>
                    </div>
                  </label>
                </div>

                {!importConfig.createNew && !importConfig.updateExisting && (
                  <div className="p-3 bg-amber-50 text-amber-700 text-sm rounded-lg flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    You must select at least one operation to proceed.
                  </div>
                )}
              </div>
              
              <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3 z-10">
                <button
                  onClick={() => setPendingImportFile(null)}
                  disabled={isUploading}
                  className="px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium text-sm shadow-sm disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={processImport}
                  disabled={isUploading || (!importConfig.createNew && !importConfig.updateExisting)}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm shadow-sm disabled:opacity-50"
                >
                  {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {isUploading ? `Processing...` : 'Start Import'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* AI Participant Ingestion Modal */}
      <AIParticipantModal
        isOpen={showAiAddModal}
        onClose={() => setShowAiAddModal(false)}
        availableBatches={filterOptions.batchNumber}
        defaultBatch={filters.batchNumber[0] || "65"}
        onSuccess={(newParticipants) => {
          if (newParticipants && newParticipants.length > 0) {
            setSelectedParticipant(newParticipants[0]);
          }
        }}
      />
    </div>
  );
}
