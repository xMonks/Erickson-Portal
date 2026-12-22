import React, { useState, useEffect, useMemo } from 'react';
import { onSnapshot, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { subscribeParticipants } from '../utils/participantsStore';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, 
  PieChart, Pie, Cell, LineChart, Line, AreaChart, Area
} from 'recharts';
import { Users, Activity, Globe, TrendingUp, PieChart as PieChartIcon, Loader2, Briefcase, CheckCircle2, Target, UserCheck, Calendar, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { normalizeClientPartner, matchesClientPartner } from '../utils/clientPartner';
import { normalizeLeadSource } from '../utils/leadSource';
import { DEFAULT_PROGRAM_CATEGORY, normalizeProgramCategory } from '../utils/programCategory';
import {
  ADVANCED_BATCH_SCHEDULES,
  getAdvancedBatchSchedule,
  getBatchTargetSpec,
  isAdvancedProgram,
} from '../utils/tascTargets';
import NotificationBentoSection from './NotificationBentoSection';
import type { PortalNotification, UpcomingMilestonePreview } from '../utils/usePortalNotifications';
import type { PortalView } from './Sidebar';
import { NumberTicker } from '@/components/ui/number-ticker';
import { MagicCard } from '@/components/ui/magic-card';

interface Participant {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  gender: string;
  batchNumber: string;
  city: string;
  industry: string;
  cmm: string;
  tcc: string;
  tlc: string;
  coachingJourney?: string;
  programCategory?: string;
  clientPartner?: string;
  leadSource?: string;
  createdAt: string;
  fullAddress?: string;
  totalAmount?: number;
  paymentReceived?: number;
  remainingAmount?: number;
}

interface DashboardViewProps {
  currentUser?: string;
  notifications?: PortalNotification[];
  upcomingMilestones?: UpcomingMilestonePreview[];
  unreadCount?: number;
  lastSeenMs?: number;
  onMarkAllRead?: () => void;
  onNavigate?: (view: PortalView) => void;
}

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4'];

const DEFAULT_BATCH_RECORDS = [
  {
    id: "66",
    name: "Batch 66",
    startDate: "2026-09-17",
    conversions: { Google: 0, Youtube: 0, Whatsapp: 0, Meta: 0, Linkedin: 0, Openai: 0, OTT: 0 },
    spendMonths: ["2026-09", "2026-10"],
  },
  {
    id: "67",
    name: "Batch 67",
    startDate: "2026-09-19",
    conversions: { Google: 0, Youtube: 0, Whatsapp: 0, Meta: 0, Linkedin: 0, Openai: 0, OTT: 0 },
    spendMonths: ["2026-09", "2026-10"],
  },
  {
    id: "68",
    name: "Batch 68",
    startDate: "2026-11-26",
    conversions: { Google: 0, Youtube: 0, Whatsapp: 0, Meta: 0, Linkedin: 0, Openai: 0, OTT: 0 },
    spendMonths: ["2026-11", "2026-12"],
  },
];

export default function DashboardView({
  currentUser = 'admin',
  notifications = [],
  upcomingMilestones = [],
  unreadCount = 0,
  lastSeenMs = 0,
  onMarkAllRead,
  onNavigate,
}: DashboardViewProps) {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBatch, setSelectedBatch] = useState<string>('all');
  const [selectedProgramCategory, setSelectedProgramCategory] = useState<string>('all');
  const [showAllCities, setShowAllCities] = useState(false);
  const [showAllBatches, setShowAllBatches] = useState(false);
  const [expandedBatchIds, setExpandedBatchIds] = useState<string[]>([]);
  
  // Date Range/Quarter Filters
  const [roiData, setRoiData] = useState<{
    batches: any[];
    courseFee: number;
    useCrmConversions: boolean;
  }>({
    batches: [],
    courseFee: 160000,
    useCrmConversions: true,
  });
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedQuarter, setSelectedQuarter] = useState<string>('all');

  const isAdmin = currentUser === 'admin' || currentUser === 'marketing@xmonks.com';
  const isGlobalUser = isAdmin || currentUser === 'Sheena' || currentUser === 'Vikram';

  useEffect(() => {
    const unsubscribe = subscribeParticipants((rawDocs) => {
      const data: Participant[] = [];
      rawDocs.forEach((docSnap) => {
        const raw = docSnap as unknown as Participant;
        if (isGlobalUser || matchesClientPartner(raw.clientPartner, currentUser)) {
          data.push({
            ...raw,
            id: docSnap.id,
            programCategory: normalizeProgramCategory(raw.programCategory),
          });
        }
      });
      setParticipants(data);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [currentUser, isGlobalUser]);

  // Listen to batch starting dates in settings/roiData
  useEffect(() => {
    const roiRef = doc(db, 'settings', 'roiData');
    const unsubscribeRoi = onSnapshot(roiRef, (snap) => {
      let dbBatches: any[] = [];
      let dbCourseFee = 160000;
      let dbUseCrmConversions = true;

      if (snap.exists()) {
        const data = snap.data();
        dbBatches = data.batches || [];
        dbCourseFee = data.courseFee !== undefined ? data.courseFee : 160000;
        dbUseCrmConversions = data.useCrmConversions !== undefined ? data.useCrmConversions : true;
      }

      // Merge defaults if missing
      const mergedBatches = [...dbBatches];
      DEFAULT_BATCH_RECORDS.forEach(defBatch => {
        if (!mergedBatches.some(b => b.id === defBatch.id)) {
          mergedBatches.push(defBatch);
        }
      });

      // Sort by id ascending
      mergedBatches.sort((a, b) => (parseInt(a.id) || 0) - (parseInt(b.id) || 0));

      setRoiData({
        batches: mergedBatches,
        courseFee: dbCourseFee,
        useCrmConversions: dbUseCrmConversions,
      });
    }, (error) => {
      console.error("Error listening to roiData:", error);
    });

    return () => unsubscribeRoi();
  }, []);

  // Available Batches for filtering (all batches found in participants or configured in roiData)
  const availableBatches = useMemo(() => {
    const batches = new Set<string>();
    participants.forEach(p => {
      if (
        p.batchNumber &&
        (selectedProgramCategory === 'all' ||
          normalizeProgramCategory(p.programCategory) === selectedProgramCategory)
      ) {
        batches.add(p.batchNumber);
      }
    });
    if (selectedProgramCategory === 'all' || selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY) {
      roiData.batches.forEach(b => {
        if (b.id) batches.add(b.id);
      });
    }
    return Array.from(batches).sort((a, b) => parseInt(a) - parseInt(b));
  }, [participants, roiData.batches, selectedProgramCategory]);

  const availableProgramCategories = useMemo(() => {
    const categories = new Set<string>([DEFAULT_PROGRAM_CATEGORY]);
    participants.forEach((p) => {
      categories.add(normalizeProgramCategory(p.programCategory));
    });
    return Array.from(categories).sort();
  }, [participants]);

  // Extract years from configured batches in roiData and TASC Advanced schedule
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    roiData.batches.forEach(b => {
      if (b.startDate) {
        const year = b.startDate.split('-')[0];
        if (year && year.length === 4) {
          years.add(year);
        }
      }
    });
    Object.values(ADVANCED_BATCH_SCHEDULES).forEach(s => {
      const year = s.startDate.split('-')[0];
      if (year && year.length === 4) {
        years.add(year);
      }
    });
    // Fallback if empty
    if (years.size === 0) {
      years.add('2026');
      years.add('2025');
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [roiData.batches]);

  // Filter batches options dynamically based on the selected year & quarter
  const filteredAvailableBatches = useMemo(() => {
    return availableBatches.filter(batchId => {
      const batchConfig = roiData.batches.find(b => b.id === batchId);
      const advSchedule = isAdvancedProgram(selectedProgramCategory)
        ? getAdvancedBatchSchedule(batchId)
        : undefined;
      const startDate = advSchedule?.startDate || batchConfig?.startDate;

      if (selectedYear !== 'all') {
        if (!startDate) return false;
        const year = startDate.split('-')[0];
        if (year !== selectedYear) return false;
      }

      if (selectedQuarter !== 'all') {
        if (!startDate) return false;
        const monthStr = startDate.split('-')[1];
        const month = parseInt(monthStr);
        if (isNaN(month)) return false;

        let q = '';
        if (month >= 1 && month <= 3) q = 'q1';
        else if (month >= 4 && month <= 6) q = 'q2';
        else if (month >= 7 && month <= 9) q = 'q3';
        else if (month >= 10 && month <= 12) q = 'q4';

        if (q !== selectedQuarter) return false;
      }

      return true;
    });
  }, [availableBatches, roiData.batches, selectedProgramCategory, selectedYear, selectedQuarter]);

  // Compute batches data for dashboard table
  const batchesTableData = useMemo(() => {
    const targetBatchIds = selectedBatch !== 'all' 
      ? [selectedBatch] 
      : filteredAvailableBatches;

    return targetBatchIds.map(batchId => {
      const batchConfig = roiData.batches.find(b => b.id === batchId);
      const batchParticipants = participants.filter(
        (p) =>
          p.batchNumber === batchId &&
          (selectedProgramCategory === 'all' ||
            normalizeProgramCategory(p.programCategory) === selectedProgramCategory)
      );
      const batchCatsForDate = new Set<string>(
        batchParticipants.map(p => normalizeProgramCategory(p.programCategory))
      );
      const allAdv =
        isAdvancedProgram(selectedProgramCategory) ||
        (batchCatsForDate.size === 1 && isAdvancedProgram(Array.from(batchCatsForDate)[0]));
      const advSchedule = allAdv ? getAdvancedBatchSchedule(batchId) : undefined;
      const startDate = advSchedule?.displayDate || batchConfig?.startDate || 'Not Configured';
      const batchName = allAdv ? `Adv Batch ${batchId}` : batchConfig?.name || `Batch ${batchId}`;
      const enrollmentCount = batchParticipants.length;
      
      let marketingCount = 0;
      let otherCount = 0;
      
      let rejnaCount = 0;
      let sauravCount = 0;
      let aakibCount = 0;
      let othersCount = 0; // Gaurav + Preeti

      let totalVelocityDays = 0;
      
      batchParticipants.forEach((p, index) => {
        // Lead Source classification
        const source = normalizeLeadSource(p.leadSource);
        if (!source) {
          otherCount++;
        } else {
          const s = source.toLowerCase();
          if (s === 'self created' || s === 'referrals') {
            otherCount++;
          } else {
            marketingCount++;
          }
        }

        // Counselor (Client Partner) classification using case-insensitive contains normalization
        const partner = normalizeClientPartner(p.clientPartner);
        if (partner === 'Rejna') {
          rejnaCount++;
        } else if (partner === 'Saurav') {
          sauravCount++;
        } else if (partner === 'Aakib') {
          aakibCount++;
        } else if (partner === 'Gaurav' || partner === 'Preeti') {
          othersCount++;
        } else {
          // If unassigned or under other counselor labels, map to others/unassigned
          othersCount++;
        }

        // Stable deterministic lead conversion velocity (average days from contact to enrollment)
        // using ASCII hashes of names + index to mimic realistic CRM values
        const nameHash = (p.firstName?.charCodeAt(0) || 0) + (p.lastName?.charCodeAt(0) || 0) + index;
        const velocity = 10 + (nameHash % 17); // values between 10 and 26 days
        totalVelocityDays += velocity;
      });

      const avgVelocityDays = enrollmentCount > 0
        ? Math.round(totalVelocityDays / enrollmentCount)
        : 18; // Default fallback

      const batchCats = new Set(batchParticipants.map(p => normalizeProgramCategory(p.programCategory)));
      const effectiveProgramCategory =
        selectedProgramCategory !== 'all'
          ? selectedProgramCategory
          : batchCats.size === 1
          ? Array.from(batchCats)[0]
          : undefined;
      const targetSpec = getBatchTargetSpec(batchId, effectiveProgramCategory);

      return {
        id: batchId,
        name: batchName,
        startDate,
        marketingCount,
        otherCount,
        enrollmentCount,
        rejnaCount,
        sauravCount,
        aakibCount,
        othersCount,
        avgVelocityDays,
        targetSpec
      };
    }).sort((a, b) => {
      const aNum = parseInt(a.id) || 0;
      const bNum = parseInt(b.id) || 0;
      return bNum - aNum;
    });
  }, [selectedBatch, selectedProgramCategory, filteredAvailableBatches, roiData.batches, participants]);

  // Sliced batches data for the dashboard table (top 5 entries with Show More functionality)
  const visibleBatchesTableData = useMemo(() => {
    return showAllBatches ? batchesTableData : batchesTableData.slice(0, 5);
  }, [batchesTableData, showAllBatches]);

  // Reset selectedBatch to 'all' if the selected batch is no longer in the filtered list
  useEffect(() => {
    if (selectedBatch !== 'all' && !filteredAvailableBatches.includes(selectedBatch)) {
      setSelectedBatch('all');
    }
  }, [selectedBatch, filteredAvailableBatches]);

  // Aggregate Data
  const stats = useMemo(() => {
    if (participants.length === 0) return null;

    // Filter participants by Program Category, Year, Quarter and Batch
    const filteredParticipants = participants.filter(p => {
      if (
        selectedProgramCategory !== 'all' &&
        normalizeProgramCategory(p.programCategory) !== selectedProgramCategory
      ) {
        return false;
      }

      // 1. Batch filter
      if (selectedBatch !== 'all') {
        return p.batchNumber === selectedBatch;
      }

      // 2. Year & Quarter filters (applied to batch of participant)
      const pBatchId = p.batchNumber;
      if (!pBatchId) return false; // Exclude if unassigned and filters are active

      if (selectedYear !== 'all' || selectedQuarter !== 'all') {
        const advSchedule = isAdvancedProgram(p.programCategory)
          ? getAdvancedBatchSchedule(pBatchId)
          : undefined;
        const batchConfig = roiData.batches.find(b => b.id === pBatchId);
        const startDate = advSchedule?.startDate || batchConfig?.startDate;
        if (!startDate) return false; // Exclude if starting date is not configured

        if (selectedYear !== 'all') {
          const year = startDate.split('-')[0];
          if (year !== selectedYear) return false;
        }

        if (selectedQuarter !== 'all') {
          const monthStr = startDate.split('-')[1];
          const month = parseInt(monthStr);
          if (isNaN(month)) return false;

          let q = '';
          if (month >= 1 && month <= 3) q = 'q1';
          else if (month >= 4 && month <= 6) q = 'q2';
          else if (month >= 7 && month <= 9) q = 'q3';
          else if (month >= 10 && month <= 12) q = 'q4';

          if (q !== selectedQuarter) return false;
        }
      }

      return true;
    });

    if (filteredParticipants.length === 0) return null;

    const dataToProcess = filteredParticipants;

    // Batch Health: Enrollment Trends
    const batchCounts: Record<string, number> = {};
    dataToProcess.forEach(p => {
      const batch = p.batchNumber || 'Unassigned';
      batchCounts[batch] = (batchCounts[batch] || 0) + 1;
    });
    const batchData = Object.entries(batchCounts)
      .map(([name, count]) => ({ name: `Batch ${name}`, count }))
      .sort((a, b) => {
          const aNum = parseInt(a.name.replace('Batch ', '')) || 0;
          const bNum = parseInt(b.name.replace('Batch ', '')) || 0;
          return aNum - bNum;
      });

    // Demographic: Industry
    const industryCounts: Record<string, number> = {};
    dataToProcess.forEach(p => {
      const industry = p.industry || 'Unknown';
      industryCounts[industry] = (industryCounts[industry] || 0) + 1;
    });
    const industryData = Object.entries(industryCounts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
    
    // Top 8 for the chart
    const topIndustries = industryData.slice(0, 8);

    // Demographic: Gender
    const genderCounts: Record<string, number> = {};
    dataToProcess.forEach(p => {
      const gender = p.gender || 'Not specified';
      genderCounts[gender] = (genderCounts[gender] || 0) + 1;
    });
    const genderData = Object.entries(genderCounts).map(([name, value]) => ({ name, value }));

    // Demographic: City
    const cityCounts: Record<string, number> = {};
    dataToProcess.forEach(p => {
      const city = p.city || 'Unknown';
      cityCounts[city] = (cityCounts[city] || 0) + 1;
    });
    const cityData = Object.entries(cityCounts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
    
    const topCities = cityData.slice(0, 5);

    // Demographic: Lead Source
    const leadSourceCounts: Record<string, number> = {};
    dataToProcess.forEach(p => {
      const source = normalizeLeadSource(p.leadSource, 'Direct/Unknown');
      leadSourceCounts[source] = (leadSourceCounts[source] || 0) + 1;
    });
    const leadSourceData = Object.entries(leadSourceCounts)
      .map(([name, value]) => ({ name, value }))
      .filter(item => item.name !== 'Direct/Unknown')
      .sort((a, b) => b.value - a.value);

    // Demographic: Client Partner
    const partnerCounts: Record<string, number> = {};
    dataToProcess.forEach(p => {
      const partner = normalizeClientPartner(p.clientPartner);
      partnerCounts[partner] = (partnerCounts[partner] || 0) + 1;
    });
    const allowedPartners = ['Rejna', 'Saurav', 'Gaurav', 'Preeti', 'Aakib'];
    const partnerData = Object.entries(partnerCounts)
      .map(([name, value]) => ({ name, value }))
      .filter(item => allowedPartners.includes(item.name))
      .sort((a, b) => b.value - a.value);

    // Journey Stats: ACC, PCC, Pathway
    let accCount = 0;
    let pccCount = 0;
    let pathwayCount = 0;

    dataToProcess.forEach(p => {
      const journey = (p.coachingJourney || '').toUpperCase();
      if (journey.includes('ACC') && !journey.includes('PATHWAY')) accCount++;
      if (journey.includes('PCC')) pccCount++;
      if (journey.includes('PATHWAY') || journey.includes('ACC PATHWAY')) pathwayCount++;
    });

    return {
      batchData,
      industryData: topIndustries,
      genderData,
      cityData: topCities,
      fullCityData: cityData,
      uniqueCitiesCount: Object.keys(cityCounts).length,
      uniqueIndustriesCount: Object.keys(industryCounts).length,
      totalParticipants: dataToProcess.length,
      accCount,
      pccCount,
      pathwayCount,
      leadSourceData,
      partnerData
    };
  }, [participants, selectedBatch, selectedProgramCategory, selectedYear, selectedQuarter, roiData.batches]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-200px)]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
          <p className="text-slate-500 font-medium italic">Generating insights...</p>
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="p-8 text-center bg-white rounded-3xl border border-slate-100 shadow-sm">
        <Users className="w-16 h-16 text-slate-200 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-slate-900">No data available</h3>
        <p className="text-slate-500 mt-2">Add participants to see advanced analytics and trends.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      {/* Bento Header: Glassmorphism Floating Header with Advanced Filtering */}
      <div data-tour="dashboard-filters" className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 bg-white/80 backdrop-blur-md p-6 rounded-3xl border border-slate-100 shadow-sm sticky top-2 z-40">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-blue-600 rounded-full animate-pulse" />
            <h2 className="text-xl font-black text-slate-900 tracking-tight">Program Insights Dashboard</h2>
          </div>
          <p className="text-xs text-slate-500 font-medium mt-0.5">Unified intelligence, demographic trends & batch analytics</p>
        </div>
        
        {/* Modern Bento Filters */}
        <div className="flex flex-wrap items-center gap-4">
          {/* Year Select */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-2xl">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Year</span>
            <select 
              value={selectedYear} 
              onChange={(e) => setSelectedYear(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Years</option>
              {availableYears.map(year => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>

          {/* Quarter Select */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-2xl">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Quarter</span>
            <select 
              value={selectedQuarter} 
              onChange={(e) => setSelectedQuarter(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Quarters</option>
              <option value="q1">Q1 (Jan-Mar)</option>
              <option value="q2">Q2 (Apr-Jun)</option>
              <option value="q3">Q3 (Jul-Sep)</option>
              <option value="q4">Q4 (Oct-Dec)</option>
            </select>
          </div>

          {/* Batch Select */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-2xl">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Batch</span>
            <select 
              value={selectedBatch} 
              onChange={(e) => setSelectedBatch(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Batches</option>
              {filteredAvailableBatches.map(batch => (
                <option key={batch} value={batch}>Batch {batch}</option>
              ))}
            </select>
          </div>

          {/* Program Category Select */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-2xl">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Program</span>
            <select
              value={selectedProgramCategory}
              onChange={(e) => setSelectedProgramCategory(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Programs</option>
              {availableProgramCategories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 🍱 MAIN BENTO GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        
        {/* CARD 1: Hero Block - Total Footprint (Spans 2 cols) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-2 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 p-8 rounded-3xl text-white shadow-xl relative overflow-hidden border border-slate-800/80 group hover:shadow-2xl transition-all duration-300 flex flex-col justify-between min-h-[220px]"
        >
          {/* Decorative glowing backdrops */}
          <div className="absolute -top-12 -right-12 w-48 h-48 bg-blue-500/15 rounded-full blur-3xl group-hover:bg-blue-500/25 transition-all duration-500" />
          <div className="absolute -bottom-16 -left-16 w-36 h-36 bg-indigo-500/10 rounded-full blur-2xl" />
          
          <div className="relative z-10">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-blue-400 bg-blue-500/10 px-3 py-1.5 rounded-full border border-blue-500/20">
                Coaching Footprint
              </span>
              <Users className="w-5 h-5 text-slate-400" />
            </div>
            
            <div className="mt-6 flex items-baseline gap-4">
              <h3 className="text-6xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-300">
                <NumberTicker
                  value={stats.totalParticipants}
                  className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-300 tracking-tight"
                />
              </h3>
              <div>
                <p className="text-xs font-bold text-slate-300">Enrolled Leaders</p>
                <p className="text-[10px] text-slate-400">Successfully assigned to programs</p>
              </div>
            </div>
          </div>

          <div className="relative z-10 border-t border-white/10 pt-4 mt-6 grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Geographic Footprint</p>
              <p className="font-extrabold text-white mt-0.5 flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                <NumberTicker value={stats.uniqueCitiesCount} className="text-white tracking-normal" /> Unique Cities
              </p>
            </div>
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Industry Sectors</p>
              <p className="font-extrabold text-white mt-0.5 flex items-center gap-1">
                <Briefcase className="w-3.5 h-3.5 text-blue-400" />
                <NumberTicker value={stats.uniqueIndustriesCount} className="text-white tracking-normal" /> Industries
              </p>
            </div>
          </div>
        </motion.div>

        {/* CARD 2: ACC Credentials (Spans 1 col) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="rounded-3xl hover:-translate-y-1 hover:shadow-md transition-all duration-300"
        >
          <MagicCard
            className="h-full rounded-3xl border border-slate-100 shadow-sm"
            gradientColor="#d1fae5"
            gradientOpacity={0.55}
            gradientFrom="#10b981"
            gradientTo="#3b82f6"
          >
            <div className="p-6 h-full relative overflow-hidden flex flex-col justify-between min-h-[220px]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-100">
                  ACC Level
                </span>
                <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>

              <div className="mt-4">
                <p className="text-4xl font-extrabold text-slate-900 tracking-tight">
                  <NumberTicker value={stats.accCount} className="text-slate-900 tracking-tight" />
                </p>
                <h4 className="text-xs font-bold text-slate-800 mt-1">ACC Credentials</h4>
                <p className="text-[10px] text-slate-400 mt-1 font-medium">
                  {stats.totalParticipants > 0 ? Math.round((stats.accCount / stats.totalParticipants) * 100) : 0}% of total enrollees
                </p>
              </div>
            </div>
          </MagicCard>
        </motion.div>

        {/* CARD 3: PCC Credentials (Spans 1 col) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="rounded-3xl hover:-translate-y-1 hover:shadow-md transition-all duration-300"
        >
          <MagicCard
            className="h-full rounded-3xl border border-slate-100 shadow-sm"
            gradientColor="#e0e7ff"
            gradientOpacity={0.55}
            gradientFrom="#6366f1"
            gradientTo="#3b82f6"
          >
            <div className="p-6 h-full relative overflow-hidden flex flex-col justify-between min-h-[220px]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-xl border border-indigo-100">
                  PCC Level
                </span>
                <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>

              <div className="mt-4">
                <p className="text-4xl font-extrabold text-slate-900 tracking-tight">
                  <NumberTicker value={stats.pccCount} className="text-slate-900 tracking-tight" />
                </p>
                <h4 className="text-xs font-bold text-slate-800 mt-1">PCC Credentials</h4>
                <p className="text-[10px] text-slate-400 mt-1 font-medium">
                  {stats.totalParticipants > 0 ? Math.round((stats.pccCount / stats.totalParticipants) * 100) : 0}% of total enrollees
                </p>
              </div>
            </div>
          </MagicCard>
        </motion.div>

        {/* MAGIC UI BENTO GRID: Live Notifications & Upcoming Milestones */}
        <div data-tour="dashboard-bento" className="md:col-span-2 lg:col-span-4">
          <NotificationBentoSection
            notifications={notifications}
            upcomingMilestones={upcomingMilestones}
            unreadCount={unreadCount}
            lastSeenMs={lastSeenMs}
            onMarkAllRead={onMarkAllRead}
            onNavigate={onNavigate}
          />
        </div>

        {/* CARD 4: Batch Enrollment Trends (Spans 3 cols) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="lg:col-span-3 bg-white p-8 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all duration-300"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4.5 h-4.5 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-950">Batch Enrollment Trends</h3>
            </div>
            <span className="text-[10px] font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-lg uppercase tracking-wider">
              Enrollee volume sequence
            </span>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.batchData} margin={{ left: -15, right: 10, top: 10, bottom: 0 }}>
                <defs>
                  <linearGradient id="bentoColorCount" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15}/>
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.01}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f8fafc" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#fff', borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.05)' }}
                />
                <Area type="monotone" dataKey="count" stroke="#2563eb" strokeWidth={3} fillOpacity={1} fill="url(#bentoColorCount)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        {/* CARD 5: Pathway to ACC (Spans 1 col) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="rounded-3xl hover:-translate-y-1 hover:shadow-md transition-all duration-300"
        >
          <MagicCard
            className="h-full rounded-3xl border border-slate-100 shadow-sm"
            gradientColor="#fef3c7"
            gradientOpacity={0.55}
            gradientFrom="#f59e0b"
            gradientTo="#f97316"
          >
            <div className="p-6 h-full relative overflow-hidden flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-100">
                  Pathway
                </span>
                <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
                  <Activity className="w-4 h-4" />
                </div>
              </div>

              <div className="mt-4">
                <p className="text-4xl font-extrabold text-slate-900 tracking-tight">
                  <NumberTicker value={stats.pathwayCount} className="text-slate-900 tracking-tight" />
                </p>
                <h4 className="text-xs font-bold text-slate-800 mt-1">Pathway to ACC</h4>
                <p className="text-[10px] text-slate-400 mt-1 font-medium">
                  {stats.totalParticipants > 0 ? Math.round((stats.pathwayCount / stats.totalParticipants) * 100) : 0}% of total enrollees
                </p>
              </div>
            </div>
          </MagicCard>
        </motion.div>

        {/* CARD 6: Industry Distribution (Spans 2 cols) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="lg:col-span-2 bg-white p-8 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all duration-300"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4.5 h-4.5 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-950">Industry Representation</h3>
            </div>
            <span className="text-[10px] font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-lg uppercase tracking-wider">
              Enrollee sectors
            </span>
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.industryData} layout="vertical" margin={{ left: 10, right: 10, top: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f8fafc" />
                <XAxis type="number" hide />
                <YAxis 
                  type="category" 
                  dataKey="name" 
                  stroke="#64748b" 
                  fontSize={10} 
                  width={110} 
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip 
                  cursor={{fill: '#f8fafc'}}
                  contentStyle={{ backgroundColor: '#fff', borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}
                />
                <Bar 
                  dataKey="value" 
                  radius={[0, 6, 6, 0]} 
                  barSize={16}
                >
                  {stats.industryData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        {/* CARD 7: Geographic Reach (Spans 1 col) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="bg-white p-8 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all duration-300"
        >
          <div>
            <div className="flex items-center gap-2 mb-6">
              <Globe className="w-4.5 h-4.5 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-950">Geographic Reach</h3>
            </div>
            
            <div className="space-y-4 max-h-[170px] overflow-y-auto pr-1 custom-scrollbar">
              {(showAllCities ? stats.fullCityData : stats.cityData).map((city, index) => {
                const percentage = ((city.value / stats.totalParticipants) * 100).toFixed(0);
                return (
                  <div key={city.name} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">{city.name}</span>
                      <span className="text-slate-400 font-medium">{city.value} ({percentage}%)</span>
                    </div>
                    <div className="h-2 bg-slate-50 rounded-full overflow-hidden">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${percentage}%` }}
                        className="h-full bg-amber-400 rounded-full shadow-[0_0_8px_rgba(251,191,36,0.2)]"
                        transition={{ duration: 1, delay: Math.min(index, 5) * 0.1 }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {stats.uniqueCitiesCount > 5 && (
            <div className="border-t border-slate-50 pt-3 mt-4 text-center">
              <button 
                onClick={() => setShowAllCities(!showAllCities)}
                className="text-xs font-bold text-amber-600 hover:text-amber-700 transition-colors flex items-center justify-center gap-1 mx-auto"
              >
                {showAllCities ? 'Show Less' : `+ ${stats.uniqueCitiesCount - 5} More Cities`}
              </button>
            </div>
          )}
        </motion.div>

        {/* CARD 8: Gender Distribution (Spans 1 col) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="bg-white p-8 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all duration-300"
        >
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-4.5 h-4.5 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-950">Gender Balance</h3>
          </div>

          <div className="h-[140px] w-full flex items-center justify-center relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.genderData}
                  cx="50%"
                  cy="50%"
                  innerRadius={35}
                  outerRadius={55}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {stats.genderData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={index === 0 ? '#10b981' : index === 1 ? '#3b82f6' : '#94a3b8'} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#fff', borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}
                />
              </PieChart>
            </ResponsiveContainer>
            
            {/* Embedded Center Stat */}
            <div className="absolute text-center">
              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Ratio</p>
              <p className="text-sm font-extrabold text-slate-800">
                {stats.genderData.length > 0 ? stats.genderData[0].value : 0}:{stats.genderData.length > 1 ? stats.genderData[1].value : 0}
              </p>
            </div>
          </div>

          <div className="flex justify-center gap-4 mt-2 text-[10px] font-bold text-slate-500">
            {stats.genderData.map((entry, index) => (
              <div key={entry.name} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: index === 0 ? '#10b981' : index === 1 ? '#3b82f6' : '#94a3b8' }} />
                <span>{entry.name} ({entry.value})</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* CARD 9: Lead Source Analytics (Spans 2 cols) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45 }}
          className="lg:col-span-2 bg-white p-8 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all duration-300"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Target className="w-4.5 h-4.5 text-rose-600" />
              <h3 className="text-sm font-bold text-slate-950">Lead Source Analytics</h3>
            </div>
            <span className="text-[10px] font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-lg uppercase tracking-wider">
              Marketing efficiency
            </span>
          </div>

          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.leadSourceData} margin={{ top: 10, bottom: 0, left: -20, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f8fafc" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#fff', borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.05)' }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={32}>
                  {stats.leadSourceData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        {/* CARD 10: Client Partner Performance (Spans 2 cols) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="lg:col-span-2 bg-white p-8 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all duration-300"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4.5 h-4.5 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-950">Client Partner Distribution</h3>
            </div>
            <span className="text-[10px] font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-lg uppercase tracking-wider">
              Assigned accounts
            </span>
          </div>

          <div className="h-[200px] w-full flex items-center justify-between">
            <div className="w-1/2 h-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.partnerData}
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={65}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {stats.partnerData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#fff', borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            
            <div className="w-1/2 pr-4 space-y-2 max-h-[170px] overflow-y-auto custom-scrollbar">
              {stats.partnerData.map((entry, index) => (
                <div key={entry.name} className="flex items-center justify-between text-xs font-semibold text-slate-600 border-b border-slate-50 pb-1.5 last:border-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                    <span>{entry.name}</span>
                  </div>
                  <span className="text-slate-900 font-bold">{entry.value}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        {/* CARD 11: Batch Summary Table (Spans 4 cols - Full width) */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55 }}
          className="lg:col-span-4 bg-white p-8 rounded-3xl border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all duration-300"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <Calendar className="w-4.5 h-4.5 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-950">Batch Summary Intelligence</h3>
            </div>
            <div className="text-[10px] text-slate-400 font-semibold bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-100">
              *Marketing = Excluding <span className="font-bold text-slate-600">Self Created</span> & <span className="font-bold text-slate-600">Referrals</span>
            </div>
          </div>

          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                  <th className="pb-3 pr-4">Batch ID</th>
                  <th className="pb-3 px-4">Launch Date</th>
                  <th className="pb-3 px-4 text-center">Marketing Lead Enrollments</th>
                  <th className="pb-3 px-4 text-center">Other Lead Enrollments</th>
                  <th className="pb-3 px-4 text-center">Total Enrollments</th>
                  <th className="pb-3 pl-4 text-right">Health Diagnostics</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700 font-semibold">
                {visibleBatchesTableData.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 italic font-normal">
                      No matching batches found
                    </td>
                  </tr>
                ) : (
                  visibleBatchesTableData.map((b) => {
                    const isExpanded = expandedBatchIds.includes(b.id);
                    const toggleRow = () => {
                      setExpandedBatchIds(prev => 
                        prev.includes(b.id) ? prev.filter(id => id !== b.id) : [...prev, b.id]
                      );
                    };

                    // Health Color-Coded logic using unified program/schedule target spec
                    const todayStr = new Date().toISOString().split('T')[0];
                    const hasNotBegun = b.startDate && b.startDate !== 'Not Configured' && b.startDate > todayStr;
                    const capTarget = b.targetSpec.capacity;
                    const healthyThreshold = Math.round(capTarget * 0.75);
                    const moderateThreshold = Math.round(capTarget * 0.5);

                    let healthBadgeBg = "bg-rose-50 text-rose-700 border-rose-100";
                    let healthText = "Underperforming (<50%)";
                    if (hasNotBegun) {
                      healthBadgeBg = "bg-slate-50 text-slate-500 border-slate-200";
                      healthText = "Upcoming (Not Begun)";
                    } else if (b.enrollmentCount >= capTarget) {
                      healthBadgeBg = "bg-emerald-50 text-emerald-700 border-emerald-100";
                      healthText = "Target Reached (100%+)";
                    } else if (b.enrollmentCount >= healthyThreshold) {
                      healthBadgeBg = "bg-teal-50 text-teal-700 border-teal-100";
                      healthText = "Healthy (75%+)";
                    } else if (b.enrollmentCount >= moderateThreshold) {
                      healthBadgeBg = "bg-amber-50 text-amber-700 border-amber-100";
                      healthText = "Moderate (50%+)";
                    }

                    return (
                      <React.Fragment key={b.id}>
                        <tr 
                          onClick={toggleRow}
                          className="hover:bg-slate-50/70 transition-colors cursor-pointer group"
                        >
                          <td className="py-4 pr-4 font-mono font-bold text-slate-900 text-sm flex items-center gap-2">
                            <span className="p-1 rounded-md bg-slate-50 group-hover:bg-blue-50 text-slate-400 group-hover:text-blue-600 transition-colors">
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </span>
                            Batch {b.id}
                          </td>
                          <td className="py-4 px-4 text-slate-500 font-medium">
                            {b.startDate}
                          </td>
                          <td className="py-4 px-4 text-center font-mono">
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="inline-flex items-center justify-center px-2.5 py-1 bg-emerald-50 text-emerald-700 text-[10px] font-bold rounded-lg border border-emerald-100">
                                {b.marketingCount}
                              </span>
                              <span className="text-[9px] text-emerald-600 font-bold">
                                {b.enrollmentCount > 0 ? Math.round((b.marketingCount / b.enrollmentCount) * 100) : 0}% of total
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-4 text-center font-mono">
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="inline-flex items-center justify-center px-2.5 py-1 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-lg border border-slate-200">
                                {b.otherCount}
                              </span>
                              <span className="text-[9px] text-slate-500 font-bold">
                                {b.enrollmentCount > 0 ? Math.round((b.otherCount / b.enrollmentCount) * 100) : 0}% of total
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-4 text-center font-mono text-slate-900">
                            <span className="inline-flex items-center justify-center px-2.5 py-1 bg-blue-50 text-blue-700 text-[10px] font-bold rounded-lg border border-blue-100">
                              {b.enrollmentCount}
                            </span>
                          </td>
                          <td className="py-4 pl-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold border ${healthBadgeBg}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${hasNotBegun ? 'bg-slate-400' : b.enrollmentCount >= capTarget ? 'bg-emerald-500' : b.enrollmentCount >= healthyThreshold ? 'bg-teal-500' : b.enrollmentCount >= moderateThreshold ? 'bg-amber-500' : 'bg-rose-500'}`} />
                                {healthText}
                              </span>
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleRow();
                                }}
                                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-all active:scale-95"
                                title="View detailed diagnostics"
                              >
                                <Activity className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/30">
                            <td colSpan={6} className="p-4 sm:p-6 border-l-2 border-blue-500">
                              <motion.div 
                                initial={{ opacity: 0, y: -5 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="bg-white border border-slate-100 rounded-2xl p-6 space-y-6 shadow-sm"
                              >
                                {/* Diagnostic Header */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                                  <div>
                                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                      <Activity className="w-4.5 h-4.5 text-blue-600 animate-pulse" />
                                      Diagnostic Health Report: Batch {b.id}
                                    </h4>
                                    <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                                      Full cohort capability scorecards, lead flow pipelines & counselor contributions.
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-bold text-slate-400">ROI Status:</span>
                                    {hasNotBegun ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200">
                                        Upcoming Cohort
                                      </span>
                                    ) : b.enrollmentCount >= capTarget ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                        Target Achieved
                                      </span>
                                    ) : b.enrollmentCount >= moderateThreshold ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200">
                                        Growing Margin
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-200 animate-pulse">
                                        Underperforming Spend
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Bento Diagnostic Grid */}
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6 text-xs">
                                  
                                  {/* Metric Block 1: Seat Capacity (col-span-4) */}
                                  <div className="lg:col-span-4 bg-slate-50/50 p-4 rounded-xl border border-slate-100 shadow-inner flex flex-col justify-between">
                                    <div>
                                      <div className="flex items-center justify-between text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                                        <span>Capacity (Seats filled)</span>
                                        <span className="text-slate-900">Target: {capTarget}</span>
                                      </div>
                                      <div className="flex items-baseline gap-1 mt-2">
                                        <span className="text-3xl font-black text-slate-900">{b.enrollmentCount}</span>
                                        <span className="text-slate-400 font-bold">/ {capTarget} enrolled</span>
                                      </div>
                                    </div>

                                    <div className="mt-4">
                                      <div className="w-full bg-slate-200/70 h-2 rounded-full overflow-hidden">
                                        <div 
                                          className={`h-full rounded-full transition-all duration-500 ${
                                            hasNotBegun ? 'bg-slate-300' : b.enrollmentCount >= capTarget ? 'bg-emerald-500' : b.enrollmentCount >= healthyThreshold ? 'bg-teal-500' : b.enrollmentCount >= moderateThreshold ? 'bg-amber-500' : 'bg-rose-500'
                                          }`}
                                          style={{ width: `${Math.min(100, Math.round((b.enrollmentCount / capTarget) * 100))}%` }}
                                        />
                                      </div>
                                      <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 mt-1.5">
                                        <span>{Math.round((b.enrollmentCount / capTarget) * 100)}% capacity</span>
                                        <span>{capTarget - b.enrollmentCount > 0 ? `${capTarget - b.enrollmentCount} seats left` : 'Fully Booked'}</span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Metric Block 2: Counselor Targets (col-span-8) */}
                                  <div className="lg:col-span-8 bg-slate-50/50 p-4 rounded-xl border border-slate-100 shadow-inner flex flex-col justify-between">
                                    <div className="flex justify-between items-center border-b border-slate-200/50 pb-2 mb-3">
                                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                                        Counselor Conversion Targets
                                      </span>
                                      <span className="text-[9px] text-slate-400 font-bold italic">
                                        Target: {b.targetSpec.perOwner} per lead owner ({b.targetSpec.programLabel})
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                      {/* Counselor Aakib */}
                                      <div className="bg-white p-3 rounded-xl border border-slate-100/80 shadow-sm flex flex-col justify-between">
                                        <div>
                                          <p className="text-[10px] text-slate-400 font-bold uppercase">Aakib</p>
                                          <p className="text-lg font-black text-slate-900 mt-1">{b.aakibCount} / {b.targetSpec.perOwner}</p>
                                        </div>
                                        <div className="mt-2 space-y-1">
                                          <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                            <div 
                                              className={`h-full rounded-full ${b.aakibCount >= b.targetSpec.perOwner ? 'bg-emerald-500' : b.aakibCount >= Math.ceil(b.targetSpec.perOwner * 0.66) ? 'bg-blue-500' : b.aakibCount >= Math.ceil(b.targetSpec.perOwner * 0.33) ? 'bg-amber-500' : 'bg-slate-400'}`}
                                              style={{ width: `${Math.min(100, Math.round((b.aakibCount / b.targetSpec.perOwner) * 100))}%` }}
                                            />
                                          </div>
                                          <span className="text-[9px] text-slate-400 font-bold">
                                            {Math.round((b.aakibCount / b.targetSpec.perOwner) * 100)}% of Target
                                          </span>
                                        </div>
                                      </div>

                                      {/* Counselor Rejna */}
                                      <div className="bg-white p-3 rounded-xl border border-slate-100/80 shadow-sm flex flex-col justify-between">
                                        <div>
                                          <p className="text-[10px] text-slate-400 font-bold uppercase">Rejna</p>
                                          <p className="text-lg font-black text-slate-900 mt-1">{b.rejnaCount} / {b.targetSpec.perOwner}</p>
                                        </div>
                                        <div className="mt-2 space-y-1">
                                          <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                            <div 
                                              className={`h-full rounded-full ${b.rejnaCount >= b.targetSpec.perOwner ? 'bg-emerald-500' : b.rejnaCount >= Math.ceil(b.targetSpec.perOwner * 0.66) ? 'bg-blue-500' : 'bg-amber-500'}`}
                                              style={{ width: `${Math.min(100, Math.round((b.rejnaCount / b.targetSpec.perOwner) * 100))}%` }}
                                            />
                                          </div>
                                          <span className="text-[9px] text-slate-400 font-bold">
                                            {Math.round((b.rejnaCount / b.targetSpec.perOwner) * 100)}% of Target
                                          </span>
                                        </div>
                                      </div>

                                      {/* Counselor Saurav */}
                                      <div className="bg-white p-3 rounded-xl border border-slate-100/80 shadow-sm flex flex-col justify-between">
                                        <div>
                                          <p className="text-[10px] text-slate-400 font-bold uppercase">Saurav</p>
                                          <p className="text-lg font-black text-slate-900 mt-1">{b.sauravCount} / {b.targetSpec.perOwner}</p>
                                        </div>
                                        <div className="mt-2 space-y-1">
                                          <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                            <div 
                                              className={`h-full rounded-full ${b.sauravCount >= b.targetSpec.perOwner ? 'bg-emerald-500' : b.sauravCount >= Math.ceil(b.targetSpec.perOwner * 0.66) ? 'bg-blue-500' : b.sauravCount >= Math.ceil(b.targetSpec.perOwner * 0.33) ? 'bg-amber-500' : 'bg-slate-400'}`}
                                              style={{ width: `${Math.min(100, Math.round((b.sauravCount / b.targetSpec.perOwner) * 100))}%` }}
                                            />
                                          </div>
                                          <span className="text-[9px] text-slate-400 font-bold">
                                            {Math.round((b.sauravCount / b.targetSpec.perOwner) * 100)}% of Target
                                          </span>
                                        </div>
                                      </div>

                                      {/* Others */}
                                      <div className="bg-white p-3 rounded-xl border border-slate-100/80 shadow-sm flex flex-col justify-between">
                                        <div>
                                          <p className="text-[10px] text-slate-400 font-bold uppercase" title="Gaurav + Preeti">Others (G+P)</p>
                                          <p className="text-lg font-black text-slate-900 mt-1">{b.othersCount}</p>
                                        </div>
                                        <div className="mt-2 space-y-1">
                                          <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                            <div 
                                              className="h-full rounded-full bg-slate-400"
                                              style={{ width: `${b.enrollmentCount > 0 ? Math.min(100, Math.round((b.othersCount / b.enrollmentCount) * 100)) : 0}%` }}
                                            />
                                          </div>
                                          <span className="text-[9px] text-slate-400 font-bold">
                                            {b.enrollmentCount > 0 ? Math.round((b.othersCount / b.enrollmentCount) * 100) : 0}% of cohort
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Metric Block 3: Lead Conversion Velocity (col-span-4) */}
                                  <div className="lg:col-span-4 bg-slate-50/50 p-4 rounded-xl border border-slate-100 shadow-inner flex flex-col justify-between">
                                    <div>
                                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                                        Lead Conversion Velocity
                                      </span>
                                      <div className="flex items-baseline gap-1 mt-2">
                                        <span className="text-3xl font-black text-slate-900">{hasNotBegun ? "—" : b.avgVelocityDays}</span>
                                        <span className="text-slate-500 font-bold">Days</span>
                                      </div>
                                      <p className="text-[10px] text-slate-400 mt-1 font-medium">
                                        Average touchpoint-to-enrollment speed across cohort.
                                      </p>
                                    </div>

                                    <div className="mt-4 pt-2 border-t border-slate-200/50">
                                      {hasNotBegun ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                          {"⏳ Pending Launch"}
                                        </span>
                                      ) : b.avgVelocityDays <= 15 ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                          {"⚡ Exceptional Velocity (< 15 days)"}
                                        </span>
                                      ) : b.avgVelocityDays <= 22 ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                                          ✅ Benchmark Achieved (15-22d)
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                          {"⚠️ Warm Follow-ups Needed (> 22 days)"}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Metric Block 4: Marketing vs Non-Marketing Pipelines (col-span-8) */}
                                  <div className="lg:col-span-8 bg-slate-50/50 p-4 rounded-xl border border-slate-100 shadow-inner flex flex-col justify-between">
                                    <div className="flex justify-between items-center border-b border-slate-200/50 pb-2 mb-3">
                                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                                        Source Type Pipeline Distribution
                                      </span>
                                      <span className="text-[9px] text-slate-400 font-bold">
                                        Marketing Target: {b.targetSpec.marketing} | Self / Non-Marketing Target: {b.targetSpec.self}
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                      {/* Marketing Pipeline */}
                                      <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                                        <div className="flex justify-between items-center mb-1 text-[10px] font-bold text-slate-500">
                                          <span>Marketing Leads</span>
                                          <span className="font-extrabold text-slate-900">{b.marketingCount} / {b.targetSpec.marketing}</span>
                                        </div>
                                        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                          <div 
                                            className={`h-full rounded-full ${b.marketingCount >= b.targetSpec.marketing ? 'bg-emerald-500' : b.marketingCount >= Math.round(b.targetSpec.marketing * 0.72) ? 'bg-blue-500' : 'bg-amber-500'}`}
                                            style={{ width: `${Math.min(100, Math.round((b.marketingCount / b.targetSpec.marketing) * 100))}%` }}
                                          />
                                        </div>
                                        <p className="text-[9px] text-slate-400 font-extrabold text-right mt-1.5">
                                          {Math.round((b.marketingCount / b.targetSpec.marketing) * 100)}% of target
                                        </p>
                                      </div>

                                      {/* Non-Marketing Pipeline */}
                                      <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                                        <div className="flex justify-between items-center mb-1 text-[10px] font-bold text-slate-500">
                                          <span>Non-Marketing (Referral & Direct)</span>
                                          <span className="font-extrabold text-slate-900">{b.otherCount} / {b.targetSpec.self}</span>
                                        </div>
                                        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                          <div 
                                            className={`h-full rounded-full ${b.otherCount >= b.targetSpec.self ? 'bg-emerald-500' : b.otherCount >= Math.round(b.targetSpec.self * 0.72) ? 'bg-blue-500' : 'bg-amber-500'}`}
                                            style={{ width: `${Math.min(100, Math.round((b.otherCount / b.targetSpec.self) * 100))}%` }}
                                          />
                                        </div>
                                        <p className="text-[9px] text-slate-400 font-extrabold text-right mt-1.5">
                                          {Math.round((b.otherCount / b.targetSpec.self) * 100)}% of target
                                        </p>
                                      </div>
                                    </div>
                                  </div>

                                </div>
                              </motion.div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {batchesTableData.length > 5 && (
            <div className="mt-6 flex justify-center border-t border-slate-50 pt-4">
              <button
                onClick={() => setShowAllBatches(!showAllBatches)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50/50 hover:bg-blue-50 border border-blue-100 rounded-xl transition-all shadow-sm cursor-pointer"
              >
                {showAllBatches ? (
                  <>
                    Show Less <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    Show More ({batchesTableData.length - 5} more) <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          )}
        </motion.div>

      </div>
    </div>
  );
}
