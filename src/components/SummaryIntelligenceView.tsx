import React, { useState, useEffect, useMemo, useRef } from 'react';
import { collection, onSnapshot, query, doc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Activity,
  Loader2,
  Users,
  Download,
  TrendingUp,
  Check,
  RotateCcw,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { saveAs } from 'file-saver';
import { NumberTicker } from '@/components/ui/number-ticker';
import { normalizeClientPartner, matchesClientPartner } from '../utils/clientPartner';
import { normalizeLeadSource } from '../utils/leadSource';
import { DEFAULT_PROGRAM_CATEGORY, normalizeProgramCategory } from '../utils/programCategory';
import {
  ADVANCED_BATCH_SCHEDULES,
  FY26_27_SUBTOTAL_SEATS,
  FY26_27_TOTAL_SEATS,
  TICKET_VALUE_INR,
  formatINR,
  getAdvancedBatchSchedule,
  getBatchTargetSpec,
  isAdvancedProgram,
  isWeekendBatch as isWeekendBatchHelper,
} from '../utils/tascTargets';
import TeamTargetsDashboard from './TeamTargetsDashboard';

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
}

interface SummaryIntelligenceViewProps {
  currentUser?: string;
}

const DEFAULT_BATCH_RECORDS = [
  {
    id: '66',
    name: 'Batch 66',
    startDate: '2026-09-17',
    conversions: { Google: 0, Youtube: 0, Whatsapp: 0, Meta: 0, Linkedin: 0, Openai: 0, OTT: 0 },
    spendMonths: ['2026-09', '2026-10'],
  },
  {
    id: '67',
    name: 'Batch 67',
    startDate: '2026-09-19',
    conversions: { Google: 0, Youtube: 0, Whatsapp: 0, Meta: 0, Linkedin: 0, Openai: 0, OTT: 0 },
    spendMonths: ['2026-09', '2026-10'],
  },
  {
    id: '68',
    name: 'Batch 68',
    startDate: '2026-11-26',
    conversions: { Google: 0, Youtube: 0, Whatsapp: 0, Meta: 0, Linkedin: 0, Openai: 0, OTT: 0 },
    spendMonths: ['2026-11', '2026-12'],
  },
];

const isWeekendBatch = (batchId: string, programCategory?: string | null) =>
  isWeekendBatchHelper(batchId, programCategory);
const getBatchCapacityTarget = (batchId: string, programCategory?: string | null) =>
  getBatchTargetSpec(batchId, programCategory).capacity;
const getOwnerBatchTarget = (batchId: string, programCategory?: string | null) =>
  getBatchTargetSpec(batchId, programCategory).perOwner;
const getBatchPipelineTargets = (batchId: string, programCategory?: string | null) => {
  const spec = getBatchTargetSpec(batchId, programCategory);
  return { marketing: spec.marketing, self: spec.self };
};

const QUARTER_OPTIONS = [
  { id: 'q1', label: 'Q1 (Apr-Jun)', shortLabel: 'Q1' },
  { id: 'q2', label: 'Q2 (Jul-Sep)', shortLabel: 'Q2' },
  { id: 'q3', label: 'Q3 (Oct-Dec)', shortLabel: 'Q3' },
  { id: 'q4', label: 'Q4 (Jan-Mar)', shortLabel: 'Q4' },
] as const;

const getQuarterFromDate = (dateStr?: string): string => {
  if (!dateStr) return '';
  const month = parseInt(dateStr.split('-')[1] || '', 10);
  if (isNaN(month)) return '';
  if (month >= 4 && month <= 6) return 'q1';
  if (month >= 7 && month <= 9) return 'q2';
  if (month >= 10 && month <= 12) return 'q3';
  if (month >= 1 && month <= 3) return 'q4';
  return '';
};

const getFinancialYearFromDate = (dateStr?: string): string => {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  const year = parseInt(parts[0] || '', 10);
  const month = parseInt(parts[1] || '', 10);
  if (isNaN(year) || isNaN(month)) return '';
  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  return `${fyStartYear}-${fyEndShort}`;
};

export default function SummaryIntelligenceView({ currentUser = 'admin' }: SummaryIntelligenceViewProps) {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBatch, setSelectedBatch] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedFinancialYear, setSelectedFinancialYear] = useState<string>('2026-27');
  const [selectedQuarters, setSelectedQuarters] = useState<string[]>([]);
  const [isQuarterDropdownOpen, setIsQuarterDropdownOpen] = useState(false);
  const quarterDropdownRef = useRef<HTMLDivElement>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<'all' | 'weekday' | 'weekend'>('all');
  const [selectedProgramCategory, setSelectedProgramCategory] = useState<string>('all');
  const [showAllBatches, setShowAllBatches] = useState(false);
  const [expandedBatchIds, setExpandedBatchIds] = useState<string[]>(['68']);
  const [reportPeriod, setReportPeriod] = useState<string>('fy:2026-27');
  const [yearlyTrackFilter, setYearlyTrackFilter] = useState<'all' | 'essentials' | 'advanced' | 'weekend'>('all');
  const [expandedOwnerNames, setExpandedOwnerNames] = useState<string[]>([]);
  const [roiBatches, setRoiBatches] = useState<any[]>(DEFAULT_BATCH_RECORDS);

  const hasCustomFilters =
    selectedFinancialYear !== '2026-27' ||
    selectedYear !== 'all' ||
    selectedQuarters.length > 0 ||
    selectedSchedule !== 'all' ||
    selectedBatch !== 'all' ||
    selectedProgramCategory !== 'all' ||
    yearlyTrackFilter !== 'all';

  const handleResetFilters = () => {
    setSelectedFinancialYear('2026-27');
    setSelectedYear('all');
    setSelectedQuarters([]);
    setSelectedSchedule('all');
    setSelectedBatch('all');
    setSelectedProgramCategory('all');
    setYearlyTrackFilter('all');
  };

  useEffect(() => {
    if (!isQuarterDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (quarterDropdownRef.current && !quarterDropdownRef.current.contains(event.target as Node)) {
        setIsQuarterDropdownOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsQuarterDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isQuarterDropdownOpen]);

  const toggleQuarterSelection = (quarterId: string) => {
    setSelectedQuarters((prev) => {
      const next = prev.includes(quarterId)
        ? prev.filter((id) => id !== quarterId)
        : [...prev, quarterId];
      return QUARTER_OPTIONS.map((q) => q.id).filter((id) => next.includes(id));
    });
  };

  const quarterFilterLabel = useMemo(() => {
    if (selectedQuarters.length === 0 || selectedQuarters.length === QUARTER_OPTIONS.length) {
      return 'All Quarters';
    }
    if (selectedQuarters.length === 1) {
      return QUARTER_OPTIONS.find((q) => q.id === selectedQuarters[0])?.label || 'All Quarters';
    }
    return QUARTER_OPTIONS.filter((q) => selectedQuarters.includes(q.id))
      .map((q) => q.shortLabel)
      .join(', ');
  }, [selectedQuarters]);

  const isAdmin = currentUser === 'admin' || currentUser === 'marketing@xmonks.com';
  const isGlobalUser = isAdmin || currentUser === 'Sheena' || currentUser === 'Vikram';

  useEffect(() => {
    const q = query(collection(db, 'participants'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data: Participant[] = [];
        snapshot.forEach((docSnap) => {
          const p = docSnap.data() as Participant;
          if (isGlobalUser || matchesClientPartner(p.clientPartner, currentUser)) {
            data.push({
              id: docSnap.id,
              ...p,
              programCategory: normalizeProgramCategory(p.programCategory),
            });
          }
        });
        setParticipants(data);
        setLoading(false);
      },
      (error) => {
        console.error('Error listening to participants in SummaryIntelligenceView:', error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [currentUser, isGlobalUser]);

  useEffect(() => {
    const roiRef = doc(db, 'settings', 'roiData');
    const unsubscribeRoi = onSnapshot(
      roiRef,
      (snap) => {
        let dbBatches: any[] = [];
        if (snap.exists()) {
          const data = snap.data();
          dbBatches = data.batches || [];
        }

        const mergedBatches = [...dbBatches];
        DEFAULT_BATCH_RECORDS.forEach((defBatch) => {
          if (!mergedBatches.some((b) => b.id === defBatch.id)) {
            mergedBatches.push(defBatch);
          }
        });

        mergedBatches.sort((a, b) => (parseInt(a.id) || 0) - (parseInt(b.id) || 0));
        setRoiBatches(mergedBatches);
      },
      (error) => {
        console.error('Error listening to roiData in SummaryIntelligenceView:', error);
      }
    );

    return () => unsubscribeRoi();
  }, []);

  interface CohortOption {
    key: string;
    batchId: string;
    displayName: string;
    programCategory: string;
    isAdvanced: boolean;
    isWeekend: boolean;
    startDate: string;
    displayStartDate: string;
  }

  // Available Cohorts for filtering (disambiguates TASC Advanced vs TASC Essentials batches)
  const availableCohorts = useMemo<CohortOption[]>(() => {
    const cohortMap = new Map<string, CohortOption>();

    participants.forEach((p) => {
      if (!p.batchNumber) return;
      const pCat = normalizeProgramCategory(p.programCategory);
      if (selectedProgramCategory !== 'all' && pCat !== selectedProgramCategory) return;

      const adv = isAdvancedProgram(pCat);
      const key = adv ? `adv-${p.batchNumber}` : p.batchNumber;
      if (cohortMap.has(key)) return;

      if (adv) {
        const advSchedule = getAdvancedBatchSchedule(p.batchNumber);
        cohortMap.set(key, {
          key,
          batchId: p.batchNumber,
          displayName: `Adv Batch ${p.batchNumber}`,
          programCategory: 'TASC Advanced',
          isAdvanced: true,
          isWeekend: false,
          startDate: advSchedule?.startDate || '',
          displayStartDate: advSchedule?.displayDate || 'Not Configured',
        });
      } else {
        const cfg = roiBatches.find((b) => b.id === p.batchNumber);
        const startDate = cfg?.startDate || '';
        cohortMap.set(key, {
          key,
          batchId: p.batchNumber,
          displayName: `Batch ${p.batchNumber}`,
          programCategory: DEFAULT_PROGRAM_CATEGORY,
          isAdvanced: false,
          isWeekend: isWeekendBatch(p.batchNumber, DEFAULT_PROGRAM_CATEGORY),
          startDate,
          displayStartDate: startDate || 'Not Configured',
        });
      }
    });

    if (selectedProgramCategory === 'all' || selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY) {
      roiBatches.forEach((b) => {
        if (!b.id || cohortMap.has(b.id)) return;
        const startDate = b.startDate || '';
        cohortMap.set(b.id, {
          key: b.id,
          batchId: b.id,
          displayName: `Batch ${b.id}`,
          programCategory: DEFAULT_PROGRAM_CATEGORY,
          isAdvanced: false,
          isWeekend: isWeekendBatch(b.id, DEFAULT_PROGRAM_CATEGORY),
          startDate,
          displayStartDate: startDate || 'Not Configured',
        });
      });
    }

    if (selectedProgramCategory === 'all' || isAdvancedProgram(selectedProgramCategory)) {
      Object.values(ADVANCED_BATCH_SCHEDULES).forEach((sched) => {
        const key = `adv-${sched.batchId}`;
        if (cohortMap.has(key)) return;
        cohortMap.set(key, {
          key,
          batchId: sched.batchId,
          displayName: `Adv Batch ${sched.batchId}`,
          programCategory: 'TASC Advanced',
          isAdvanced: true,
          isWeekend: false,
          startDate: sched.startDate,
          displayStartDate: sched.displayDate,
        });
      });
    }

    return Array.from(cohortMap.values()).sort((a, b) => {
      if (a.startDate && b.startDate) {
        const dateCmp = b.startDate.localeCompare(a.startDate);
        if (dateCmp !== 0) return dateCmp;
      } else if (a.startDate || b.startDate) {
        return a.startDate ? -1 : 1;
      }
      if (a.isAdvanced !== b.isAdvanced) return a.isAdvanced ? -1 : 1;
      return (parseInt(b.batchId) || 0) - (parseInt(a.batchId) || 0);
    });
  }, [participants, roiBatches, selectedProgramCategory]);

  const availableBatches = useMemo(
    () => availableCohorts.map((c) => c.batchId),
    [availableCohorts]
  );

  const availableProgramCategories = useMemo(() => {
    const categories = new Set<string>([DEFAULT_PROGRAM_CATEGORY]);
    participants.forEach((p) => {
      categories.add(normalizeProgramCategory(p.programCategory));
    });
    return Array.from(categories).sort();
  }, [participants]);

  // Extract years from configured batches in roiData and Advanced schedule
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    roiBatches.forEach((b) => {
      if (b.startDate) {
        const year = b.startDate.split('-')[0];
        if (year && year.length === 4) {
          years.add(year);
        }
      }
    });
    Object.values(ADVANCED_BATCH_SCHEDULES).forEach((s) => {
      const year = s.startDate.split('-')[0];
      if (year && year.length === 4) {
        years.add(year);
      }
    });
    if (years.size === 0) {
      years.add('2026');
      years.add('2025');
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [roiBatches]);

  // Extract financial years (Apr - Mar) from configured batches in roiData and Advanced schedule
  const availableFinancialYears = useMemo(() => {
    const fys = new Set<string>();
    roiBatches.forEach((b) => {
      const fy = getFinancialYearFromDate(b.startDate);
      if (fy) fys.add(fy);
    });
    Object.values(ADVANCED_BATCH_SCHEDULES).forEach((s) => {
      const fy = getFinancialYearFromDate(s.startDate);
      if (fy) fys.add(fy);
    });
    if (fys.size === 0) {
      fys.add('2026-27');
      fys.add('2025-26');
    }
    return Array.from(fys).sort((a, b) => b.localeCompare(a));
  }, [roiBatches]);

  // Filter cohort options dynamically based on selected year, financial year, quarter & schedule
  const filteredAvailableCohorts = useMemo(() => {
    return availableCohorts.filter((cohort) => {
      const startDate = cohort.startDate;

      if (selectedYear !== 'all') {
        if (!startDate) return false;
        const year = startDate.split('-')[0];
        if (year !== selectedYear) return false;
      }

      if (selectedFinancialYear !== 'all') {
        if (getFinancialYearFromDate(startDate) !== selectedFinancialYear) return false;
      }

      if (selectedQuarters.length > 0) {
        const q = getQuarterFromDate(startDate);
        if (!q || !selectedQuarters.includes(q)) return false;
      }

      if (selectedSchedule === 'weekend' && !cohort.isWeekend) return false;
      if (selectedSchedule === 'weekday' && cohort.isWeekend) return false;

      return true;
    });
  }, [availableCohorts, selectedYear, selectedFinancialYear, selectedQuarters, selectedSchedule]);

  // Reset selectedBatch to 'all' if the selected cohort is no longer in the filtered list
  useEffect(() => {
    if (selectedBatch !== 'all' && !filteredAvailableCohorts.some((c) => c.key === selectedBatch)) {
      setSelectedBatch('all');
    }
  }, [selectedBatch, filteredAvailableCohorts]);

  // Compute batches data for SI table
  const batchesTableData = useMemo(() => {
    const targetCohorts =
      selectedBatch !== 'all'
        ? filteredAvailableCohorts.filter((c) => c.key === selectedBatch)
        : filteredAvailableCohorts;

    return targetCohorts
      .map((cohort) => {
        const batchId = cohort.batchId;
        const startDate = cohort.startDate || 'Not Configured';
        const displayStartDate = cohort.displayStartDate;
        const batchName = cohort.displayName;

        const batchParticipants = participants.filter((p) => {
          if (p.batchNumber !== batchId) return false;
          const pCat = normalizeProgramCategory(p.programCategory);
          if (selectedProgramCategory !== 'all' && pCat !== selectedProgramCategory) return false;
          return cohort.isAdvanced ? isAdvancedProgram(pCat) : !isAdvancedProgram(pCat);
        });
        const enrollmentCount = batchParticipants.length;

        let marketingCount = 0;
        let otherCount = 0;

        let rejnaCount = 0;
        let sauravCount = 0;
        let aakibCount = 0;

        const marketingSourceCounts: Record<string, number> = {};
        const ownerBreakdownMap: Record<
          string,
          {
            owner: string;
            isCore: boolean;
            total: number;
            marketingCount: number;
            nonMarketingCount: number;
            sourceCounts: Record<string, { count: number; isMarketing: boolean }>;
          }
        > = {};

        const CORE_OWNERS = ['Rejna', 'Saurav', 'Aakib'] as const;
        CORE_OWNERS.forEach((coreOwner) => {
          if (isGlobalUser || matchesClientPartner(coreOwner, currentUser)) {
            ownerBreakdownMap[coreOwner] = {
              owner: coreOwner,
              isCore: true,
              total: 0,
              marketingCount: 0,
              nonMarketingCount: 0,
              sourceCounts: {},
            };
          }
        });

        batchParticipants.forEach((p) => {
          const source = normalizeLeadSource(p.leadSource);
          const isMarketing =
            Boolean(source) &&
            source.toLowerCase() !== 'self created' &&
            source.toLowerCase() !== 'referrals';
          const sourceLabel = source || 'Unspecified';

          if (!isMarketing) {
            otherCount++;
          } else {
            marketingCount++;
            marketingSourceCounts[source] = (marketingSourceCounts[source] || 0) + 1;
          }

          const partner = normalizeClientPartner(p.clientPartner);
          if (partner === 'Rejna') {
            rejnaCount++;
          } else if (partner === 'Saurav') {
            sauravCount++;
          } else if (partner === 'Aakib') {
            aakibCount++;
          }

          if (!ownerBreakdownMap[partner]) {
            ownerBreakdownMap[partner] = {
              owner: partner,
              isCore: (CORE_OWNERS as readonly string[]).includes(partner),
              total: 0,
              marketingCount: 0,
              nonMarketingCount: 0,
              sourceCounts: {},
            };
          }
          const ownerEntry = ownerBreakdownMap[partner];
          ownerEntry.total += 1;
          if (isMarketing) {
            ownerEntry.marketingCount += 1;
          } else {
            ownerEntry.nonMarketingCount += 1;
          }
          if (!ownerEntry.sourceCounts[sourceLabel]) {
            ownerEntry.sourceCounts[sourceLabel] = { count: 0, isMarketing };
          }
          ownerEntry.sourceCounts[sourceLabel].count += 1;
        });

        const marketingSources = Object.entries(marketingSourceCounts)
          .map(([sourceName, count]) => ({
            name: sourceName,
            count,
            pctOfMarketing: marketingCount > 0 ? Math.round((count / marketingCount) * 100) : 0,
            pctOfTotal: enrollmentCount > 0 ? Math.round((count / enrollmentCount) * 100) : 0,
          }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

        const ownerLeadSources = Object.values(ownerBreakdownMap)
          .map((entry) => ({
            owner: entry.owner,
            isCore: entry.isCore,
            total: entry.total,
            marketingCount: entry.marketingCount,
            nonMarketingCount: entry.nonMarketingCount,
            marketingPct: entry.total > 0 ? Math.round((entry.marketingCount / entry.total) * 100) : 0,
            nonMarketingPct:
              entry.total > 0 ? 100 - Math.round((entry.marketingCount / entry.total) * 100) : 0,
            sources: Object.entries(entry.sourceCounts)
              .map(([name, info]) => ({
                name,
                count: info.count,
                isMarketing: info.isMarketing,
                pctOfOwner: entry.total > 0 ? Math.round((info.count / entry.total) * 100) : 0,
              }))
              .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
          }))
          .sort((a, b) => {
            const aIdx = (CORE_OWNERS as readonly string[]).indexOf(a.owner);
            const bIdx = (CORE_OWNERS as readonly string[]).indexOf(b.owner);
            if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
            if (aIdx !== -1) return -1;
            if (bIdx !== -1) return 1;
            if (a.owner === 'Unassigned') return 1;
            if (b.owner === 'Unassigned') return -1;
            return b.total - a.total || a.owner.localeCompare(b.owner);
          });

        const marketingSharePct =
          enrollmentCount > 0 ? Math.round((marketingCount / enrollmentCount) * 100) : 0;
        const otherSharePct = enrollmentCount > 0 ? 100 - marketingSharePct : 0;

        const targetSpec = getBatchTargetSpec(batchId, cohort.programCategory);
        const weekend = targetSpec.isWeekend;
        const capacityTarget = targetSpec.capacity;
        const ownerTarget = targetSpec.perOwner;
        const pipelineTargets = { marketing: targetSpec.marketing, self: targetSpec.self };

        return {
          key: cohort.key,
          id: batchId,
          name: batchName,
          displayName: cohort.displayName,
          startDate,
          displayStartDate,
          isWeekend: weekend,
          isAdvanced: targetSpec.isAdvanced,
          programLabel: targetSpec.programLabel,
          capacityTarget,
          ownerTarget,
          pipelineTargets,
          marketingCount,
          otherCount,
          marketingSharePct,
          otherSharePct,
          enrollmentCount,
          rejnaCount,
          sauravCount,
          aakibCount,
          marketingSources,
          ownerLeadSources,
        };
      });
  }, [selectedBatch, selectedProgramCategory, filteredAvailableCohorts, participants, isGlobalUser, currentUser]);

  // Auto-expand first visible batch when selecting a single batch
  useEffect(() => {
    if (selectedBatch !== 'all') {
      setExpandedBatchIds((prev) => (prev.includes(selectedBatch) ? prev : [...prev, selectedBatch]));
    }
  }, [selectedBatch]);

  const visibleBatchesTableData = useMemo(() => {
    return showAllBatches ? batchesTableData : batchesTableData.slice(0, 5);
  }, [batchesTableData, showAllBatches]);

  // Active period (Financial Year Apr-Mar or Calendar Year Jan-Dec) for the Lead Owner-Wise Yearly Report
  const activeReportPeriod = useMemo(() => {
    if (selectedFinancialYear !== 'all') {
      return {
        key: `fy:${selectedFinancialYear}`,
        type: 'fy' as const,
        value: selectedFinancialYear,
        label: `FY ${selectedFinancialYear}`,
      };
    }
    if (selectedYear !== 'all') {
      return {
        key: `cal:${selectedYear}`,
        type: 'cal' as const,
        value: selectedYear,
        label: selectedYear,
      };
    }
    if (selectedBatch !== 'all') {
      const selectedCohort = availableCohorts.find((c) => c.key === selectedBatch);
      const fy = getFinancialYearFromDate(selectedCohort?.startDate);
      if (fy) {
        return {
          key: `fy:${fy}`,
          type: 'fy' as const,
          value: fy,
          label: `FY ${fy}`,
        };
      }
    }
    if (reportPeriod.startsWith('fy:')) {
      const fyVal = reportPeriod.slice(3);
      if (availableFinancialYears.includes(fyVal)) {
        return { key: reportPeriod, type: 'fy' as const, value: fyVal, label: `FY ${fyVal}` };
      }
    } else if (reportPeriod.startsWith('cal:')) {
      const calVal = reportPeriod.slice(4);
      if (availableYears.includes(calVal)) {
        return { key: reportPeriod, type: 'cal' as const, value: calVal, label: calVal };
      }
    }
    const fallbackFy = availableFinancialYears[0] || '2026-27';
    return {
      key: `fy:${fallbackFy}`,
      type: 'fy' as const,
      value: fallbackFy,
      label: `FY ${fallbackFy}`,
    };
  }, [selectedFinancialYear, selectedYear, selectedBatch, availableCohorts, availableFinancialYears, availableYears, reportPeriod]);

  // Chronological cohorts for the active report period (respecting year, FY, quarter, schedule & batch filters)
  const yearlyReportBatches = useMemo(() => {
    interface ReportCohort {
      key: string;
      id: string;
      label: string;
      displayName: string;
      startDate: string;
      programCategory?: string;
      isAdvanced: boolean;
      isWeekend: boolean;
    }

    const cohorts: ReportCohort[] = [];

    // 1. Configured ROI cohorts (TASC Essentials Weekday & Weekend)
    if (
      yearlyTrackFilter !== 'advanced' &&
      (selectedProgramCategory === 'all' || !isAdvancedProgram(selectedProgramCategory))
    ) {
      roiBatches.forEach((b) => {
        if (!b.startDate) return;
        const yr = b.startDate.split('-')[0];

        if (activeReportPeriod.type === 'fy') {
          if (getFinancialYearFromDate(b.startDate) !== activeReportPeriod.value) return;
        } else {
          if (yr !== activeReportPeriod.value) return;
        }

        if (selectedYear !== 'all' && yr !== selectedYear) return;
        if (selectedFinancialYear !== 'all' && getFinancialYearFromDate(b.startDate) !== selectedFinancialYear) {
          return;
        }

        if (selectedQuarters.length > 0) {
          const q = getQuarterFromDate(b.startDate);
          if (!q || !selectedQuarters.includes(q)) return;
        }

        const weekend = isWeekendBatch(b.id);
        if (yearlyTrackFilter === 'weekend' && !weekend) return;
        if (yearlyTrackFilter === 'essentials' && weekend) return;
        if (selectedSchedule === 'weekend' && !weekend) return;
        if (selectedSchedule === 'weekday' && weekend) return;
        if (selectedBatch !== 'all' && b.id !== selectedBatch) return;

        if (
          selectedProgramCategory !== 'all' &&
          selectedProgramCategory !== DEFAULT_PROGRAM_CATEGORY &&
          !availableBatches.includes(b.id)
        ) {
          return;
        }

        cohorts.push({
          key: b.id,
          id: b.id,
          label: `B${b.id}`,
          displayName: `Batch ${b.id}`,
          startDate: b.startDate,
          programCategory: DEFAULT_PROGRAM_CATEGORY,
          isAdvanced: false,
          isWeekend: weekend,
        });
      });
    }

    // 2. TASC Advanced cohorts (Batch 1: Apr 2026 [Q1], Batch 2: Oct 2026 [Q3])
    if (
      (yearlyTrackFilter === 'all' || yearlyTrackFilter === 'advanced') &&
      selectedSchedule !== 'weekend' &&
      (selectedProgramCategory === 'all' || isAdvancedProgram(selectedProgramCategory))
    ) {
      const advBatchIds = new Set<string>(Object.keys(ADVANCED_BATCH_SCHEDULES));
      participants.forEach((p) => {
        if (isAdvancedProgram(p.programCategory) && p.batchNumber) {
          advBatchIds.add(p.batchNumber);
        }
      });

      Array.from(advBatchIds)
        .sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0))
        .forEach((batchId) => {
          const cohortKey = `adv-${batchId}`;
          const advSchedule = getAdvancedBatchSchedule(batchId);
          const startDate = advSchedule?.startDate || '';
          if (!startDate) return;

          const yr = startDate.split('-')[0];

          if (activeReportPeriod.type === 'fy') {
            if (getFinancialYearFromDate(startDate) !== activeReportPeriod.value) return;
          } else {
            if (yr !== activeReportPeriod.value) return;
          }

          if (selectedYear !== 'all' && yr !== selectedYear) return;
          if (
            selectedFinancialYear !== 'all' &&
            getFinancialYearFromDate(startDate) !== selectedFinancialYear
          ) {
            return;
          }

          if (selectedQuarters.length > 0) {
            const q = getQuarterFromDate(startDate);
            if (!q || !selectedQuarters.includes(q)) return;
          }

          if (selectedBatch !== 'all' && cohortKey !== selectedBatch) return;

          cohorts.push({
            key: cohortKey,
            id: batchId,
            label: `Adv B${batchId}`,
            displayName: `Adv Batch ${batchId}`,
            startDate,
            programCategory: 'TASC Advanced',
            isAdvanced: true,
            isWeekend: false,
          });
        });
    }

    return cohorts.sort((a, b) => {
      const dateCmp = (a.startDate || '').localeCompare(b.startDate || '');
      if (dateCmp !== 0) return dateCmp;
      if (a.isAdvanced !== b.isAdvanced) return a.isAdvanced ? 1 : -1;
      return (parseInt(a.id) || 0) - (parseInt(b.id) || 0);
    });
  }, [
    roiBatches,
    participants,
    activeReportPeriod,
    selectedYear,
    selectedFinancialYear,
    selectedQuarters,
    selectedSchedule,
    selectedBatch,
    selectedProgramCategory,
    yearlyTrackFilter,
    availableBatches,
  ]);

  // Lead Owner-wise yearly report data
  const leadOwnerYearlyReport = useMemo(() => {
    const CORE_OWNERS = ['Rejna', 'Saurav', 'Aakib'] as const;
    const cohortKeySet = new Set(yearlyReportBatches.map((b) => b.key));
    const batchCount = yearlyReportBatches.length;

    const isFullFy2627Scope =
      activeReportPeriod.type === 'fy' &&
      activeReportPeriod.value === '2026-27' &&
      selectedYear === 'all' &&
      (selectedFinancialYear === 'all' || selectedFinancialYear === '2026-27') &&
      selectedQuarters.length === 0 &&
      selectedBatch === 'all';

    const essBatches = yearlyReportBatches.filter((b) => !b.isAdvanced);
    const advBatches = yearlyReportBatches.filter((b) => b.isAdvanced);

    let perOwnerAnnualTarget = yearlyReportBatches.reduce(
      (sum, b) => sum + getOwnerBatchTarget(b.id, b.programCategory),
      0
    );
    let totalCoreTarget = yearlyReportBatches.reduce(
      (sum, b) => sum + getBatchCapacityTarget(b.id, b.programCategory),
      0
    );

    let essTarget = essBatches.reduce(
      (sum, b) => sum + getBatchCapacityTarget(b.id, b.programCategory),
      0
    );
    let essWeekdayTarget = essBatches
      .filter((b) => !b.isWeekend)
      .reduce((sum, b) => sum + getBatchCapacityTarget(b.id, b.programCategory), 0);
    let essWeekendTarget = essBatches
      .filter((b) => b.isWeekend)
      .reduce((sum, b) => sum + getBatchCapacityTarget(b.id, b.programCategory), 0);
    let essWeekdayOwnerTarget = essBatches
      .filter((b) => !b.isWeekend)
      .reduce((sum, b) => sum + getOwnerBatchTarget(b.id, b.programCategory), 0);
    let essWeekendOwnerTarget = essBatches
      .filter((b) => b.isWeekend)
      .reduce((sum, b) => sum + getOwnerBatchTarget(b.id, b.programCategory), 0);
    let essOwnerTarget = essWeekdayOwnerTarget + essWeekendOwnerTarget;

    let advTarget = advBatches.reduce(
      (sum, b) => sum + getBatchCapacityTarget(b.id, b.programCategory),
      0
    );
    let advOwnerTarget = advBatches.reduce(
      (sum, b) => sum + getOwnerBatchTarget(b.id, b.programCategory),
      0
    );

    if (isFullFy2627Scope) {
      const allowsEssentialsWeekday =
        (selectedProgramCategory === 'all' || selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY) &&
        selectedSchedule !== 'weekend' &&
        (yearlyTrackFilter === 'all' || yearlyTrackFilter === 'essentials');
      const allowsEssentialsWeekend =
        (selectedProgramCategory === 'all' || selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY) &&
        selectedSchedule !== 'weekday' &&
        (yearlyTrackFilter === 'all' || yearlyTrackFilter === 'weekend');
      const allowsAdvanced =
        (selectedProgramCategory === 'all' || isAdvancedProgram(selectedProgramCategory)) &&
        selectedSchedule !== 'weekend' &&
        (yearlyTrackFilter === 'all' || yearlyTrackFilter === 'advanced');

      essWeekdayTarget = allowsEssentialsWeekday ? 216 : 0;
      essWeekdayOwnerTarget = allowsEssentialsWeekday ? 72 : 0;
      essWeekendTarget = allowsEssentialsWeekend ? 36 : 0;
      essWeekendOwnerTarget = allowsEssentialsWeekend ? 12 : 0;
      essTarget = essWeekdayTarget + essWeekendTarget;
      essOwnerTarget = essWeekdayOwnerTarget + essWeekendOwnerTarget;

      advTarget = allowsAdvanced ? 42 : 0;
      advOwnerTarget = allowsAdvanced ? 14 : 0;

      totalCoreTarget = essTarget + advTarget;
      perOwnerAnnualTarget = essOwnerTarget + advOwnerTarget;
    }

    interface OwnerAccumulator {
      owner: string;
      isCore: boolean;
      total: number;
      essTotal: number;
      essWeekdayTotal: number;
      essWeekendTotal: number;
      advTotal: number;
      marketingCount: number;
      nonMarketingCount: number;
      batchCounts: Record<string, number>;
      sourceBreakdown: Record<string, { count: number; isMarketing: boolean }>;
    }

    const ownerMap = new Map<string, OwnerAccumulator>();

    const ensureOwner = (owner: string, isCore: boolean): OwnerAccumulator => {
      let existing = ownerMap.get(owner);
      if (!existing) {
        const batchCounts: Record<string, number> = {};
        yearlyReportBatches.forEach((b) => {
          batchCounts[b.key] = 0;
        });
        existing = {
          owner,
          isCore,
          total: 0,
          essTotal: 0,
          essWeekdayTotal: 0,
          essWeekendTotal: 0,
          advTotal: 0,
          marketingCount: 0,
          nonMarketingCount: 0,
          batchCounts,
          sourceBreakdown: {},
        };
        ownerMap.set(owner, existing);
      }
      return existing;
    };

    CORE_OWNERS.forEach((coreOwner) => {
      if (isGlobalUser || matchesClientPartner(coreOwner, currentUser)) {
        ensureOwner(coreOwner, true);
      }
    });

    const columnBatchTotals: Record<string, number> = {};
    yearlyReportBatches.forEach((b) => {
      columnBatchTotals[b.key] = 0;
    });

    let yearlyTotal = 0;
    let totalMarketing = 0;
    let totalNonMarketing = 0;

    let essEnrolled = 0;
    let essWeekdayEnrolled = 0;
    let essWeekendEnrolled = 0;
    let essMarketing = 0;
    let essNonMarketing = 0;

    let advEnrolled = 0;
    let advMarketing = 0;
    let advNonMarketing = 0;

    participants.forEach((p) => {
      if (
        selectedProgramCategory !== 'all' &&
        normalizeProgramCategory(p.programCategory) !== selectedProgramCategory
      ) {
        return;
      }

      const isAdv = isAdvancedProgram(p.programCategory);
      const cohortKey = isAdv ? `adv-${p.batchNumber}` : p.batchNumber;

      if (!cohortKeySet.has(cohortKey)) return;

      const owner = normalizeClientPartner(p.clientPartner);
      const isCore = (CORE_OWNERS as readonly string[]).includes(owner);
      const entry = ensureOwner(owner, isCore);

      const normalizedSource = normalizeLeadSource(p.leadSource);
      const sourceLabel = normalizedSource || 'Unspecified';
      const isMarketing =
        Boolean(normalizedSource) &&
        normalizedSource.toLowerCase() !== 'self created' &&
        normalizedSource.toLowerCase() !== 'referrals';

      entry.total += 1;
      if (isAdv) {
        entry.advTotal += 1;
        advEnrolled += 1;
        if (isMarketing) advMarketing += 1;
        else advNonMarketing += 1;
      } else {
        entry.essTotal += 1;
        essEnrolled += 1;
        if (isWeekendBatch(p.batchNumber, p.programCategory)) {
          entry.essWeekendTotal += 1;
          essWeekendEnrolled += 1;
        } else {
          entry.essWeekdayTotal += 1;
          essWeekdayEnrolled += 1;
        }
        if (isMarketing) essMarketing += 1;
        else essNonMarketing += 1;
      }
      entry.batchCounts[cohortKey] = (entry.batchCounts[cohortKey] || 0) + 1;

      if (isMarketing) {
        entry.marketingCount += 1;
        totalMarketing += 1;
      } else {
        entry.nonMarketingCount += 1;
        totalNonMarketing += 1;
      }

      if (!entry.sourceBreakdown[sourceLabel]) {
        entry.sourceBreakdown[sourceLabel] = { count: 0, isMarketing };
      }
      entry.sourceBreakdown[sourceLabel].count += 1;

      columnBatchTotals[cohortKey] = (columnBatchTotals[cohortKey] || 0) + 1;
      yearlyTotal += 1;
    });

    const rows = Array.from(ownerMap.values())
      .map((entry) => {
        const target = entry.isCore ? perOwnerAnnualTarget : null;
        const targetPct = target && target > 0 ? Math.round((entry.total / target) * 100) : null;
        const sharePct = yearlyTotal > 0 ? (entry.total / yearlyTotal) * 100 : 0;
        const avgPerBatch = batchCount > 0 ? entry.total / batchCount : 0;
        const sources = Object.entries(entry.sourceBreakdown)
          .map(([name, info]) => ({ name, count: info.count, isMarketing: info.isMarketing }))
          .sort((a, b) => b.count - a.count);

        return {
          ...entry,
          target,
          targetPct,
          essTarget: entry.isCore ? essOwnerTarget : null,
          essWeekdayTarget: entry.isCore ? essWeekdayOwnerTarget : null,
          essWeekendTarget: entry.isCore ? essWeekendOwnerTarget : null,
          advTarget: entry.isCore ? advOwnerTarget : null,
          sharePct,
          avgPerBatch,
          sources,
        };
      })
      .sort((a, b) => {
        const aCoreIdx = (CORE_OWNERS as readonly string[]).indexOf(a.owner);
        const bCoreIdx = (CORE_OWNERS as readonly string[]).indexOf(b.owner);
        if (aCoreIdx !== -1 && bCoreIdx !== -1) return aCoreIdx - bCoreIdx;
        if (aCoreIdx !== -1) return -1;
        if (bCoreIdx !== -1) return 1;
        if (a.owner === 'Unassigned') return 1;
        if (b.owner === 'Unassigned') return -1;
        if (b.total !== a.total) return b.total - a.total;
        return a.owner.localeCompare(b.owner);
      });

    const coreRows = rows.filter((r) => r.isCore);

    const monthShortNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const advCohortSummaries = advBatches.map((b) => {
      const mIdx = parseInt(b.startDate?.split('-')[1] || '0', 10) - 1;
      const monthTag = mIdx >= 0 && mIdx < 12 ? monthShortNames[mIdx] : '';
      const enrolled = columnBatchTotals[b.key] || 0;
      const target = getBatchCapacityTarget(b.id, b.programCategory);
      return {
        key: b.key,
        shortLabel: monthTag ? `B${b.id} (${monthTag})` : `B${b.id}`,
        enrolled,
        target,
      };
    });

    const essPct = essTarget > 0 ? Math.round((essEnrolled / essTarget) * 100) : 0;
    const advPct = advTarget > 0 ? Math.round((advEnrolled / advTarget) * 100) : 0;

    return {
      rows,
      coreRows,
      columnBatchTotals,
      yearlyTotal,
      totalMarketing,
      totalNonMarketing,
      totalCoreTarget,
      batchCount,
      isFullFy2627Unfiltered:
        isFullFy2627Scope &&
        selectedProgramCategory === 'all' &&
        selectedSchedule === 'all' &&
        yearlyTrackFilter === 'all',
      essentialsCard: {
        active:
          yearlyTrackFilter !== 'advanced' &&
          (selectedProgramCategory === 'all' || selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY),
        enrolled: essEnrolled,
        target: essTarget,
        pct: essPct,
        cohortCount: essBatches.length,
        weekdayEnrolled: essWeekdayEnrolled,
        weekdayTarget: essWeekdayTarget,
        weekdayOwnerTarget: essWeekdayOwnerTarget,
        weekendEnrolled: essWeekendEnrolled,
        weekendTarget: essWeekendTarget,
        weekendOwnerTarget: essWeekendOwnerTarget,
        marketing: essMarketing,
        nonMarketing: essNonMarketing,
      },
      advancedCard: {
        active:
          yearlyTrackFilter !== 'essentials' &&
          yearlyTrackFilter !== 'weekend' &&
          (selectedProgramCategory === 'all' || isAdvancedProgram(selectedProgramCategory)),
        enrolled: advEnrolled,
        target: advTarget,
        ownerTarget: advOwnerTarget,
        pct: advPct,
        cohortCount: advBatches.length,
        marketing: advMarketing,
        nonMarketing: advNonMarketing,
        cohorts: advCohortSummaries,
      },
    };
  }, [
    yearlyReportBatches,
    participants,
    activeReportPeriod,
    selectedYear,
    selectedFinancialYear,
    selectedQuarters,
    selectedSchedule,
    selectedBatch,
    selectedProgramCategory,
    yearlyTrackFilter,
    isGlobalUser,
    currentUser,
  ]);

  const handleExportLeadOwnerCsv = () => {
    const escapeCsv = (val: string | number) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'Lead Owner',
      'Team',
      'Marketing Leads',
      'Non-Marketing Leads',
      'TASC Essentials (Weekday)',
      'TASC Advanced',
      'Weekend Essentials',
      ...yearlyReportBatches.map(
        (b) =>
          `${b.displayName} (${
            b.isAdvanced ? 'TASC Advanced' : b.isWeekend ? 'Weekend' : 'Weekday'
          })`
      ),
      `Total (${activeReportPeriod.label})`,
      'Annual Target',
      'Target Attainment %',
      'Yearly Share %',
      'Avg / Batch',
    ];

    const lines = [headers.map(escapeCsv).join(',')];

    leadOwnerYearlyReport.rows.forEach((row) => {
      lines.push(
        [
          row.owner,
          row.isCore ? 'Core Team' : 'Support / Other',
          row.marketingCount,
          row.nonMarketingCount,
          row.essWeekdayTotal,
          row.advTotal,
          row.essWeekendTotal,
          ...yearlyReportBatches.map((b) => row.batchCounts[b.key] || 0),
          row.total,
          row.target ?? '-',
          row.targetPct !== null ? `${row.targetPct}%` : '-',
          `${row.sharePct.toFixed(1)}%`,
          row.avgPerBatch.toFixed(1),
        ]
          .map(escapeCsv)
          .join(',')
      );
    });

    lines.push(
      [
        'Total',
        'All Owners',
        leadOwnerYearlyReport.totalMarketing,
        leadOwnerYearlyReport.totalNonMarketing,
        leadOwnerYearlyReport.essentialsCard.weekdayEnrolled,
        leadOwnerYearlyReport.advancedCard.enrolled,
        leadOwnerYearlyReport.essentialsCard.weekendEnrolled,
        ...yearlyReportBatches.map((b) => leadOwnerYearlyReport.columnBatchTotals[b.key] || 0),
        leadOwnerYearlyReport.yearlyTotal,
        leadOwnerYearlyReport.totalCoreTarget,
        leadOwnerYearlyReport.totalCoreTarget > 0
          ? `${Math.round((leadOwnerYearlyReport.yearlyTotal / leadOwnerYearlyReport.totalCoreTarget) * 100)}%`
          : '-',
        leadOwnerYearlyReport.yearlyTotal > 0 ? '100.0%' : '0.0%',
        leadOwnerYearlyReport.batchCount > 0
          ? (leadOwnerYearlyReport.yearlyTotal / leadOwnerYearlyReport.batchCount).toFixed(1)
          : '0.0',
      ]
        .map(escapeCsv)
        .join(',')
    );

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    saveAs(blob, `SI_Lead_Owner_Yearly_Report_${activeReportPeriod.label.replace(/\s+/g, '_')}.csv`);
  };

  // Global Executive Intelligence across all active filters (overall target, both programs, and lead owner breakdown)
  const globalIntelligence = useMemo(() => {
    const CORE_OWNERS = ['Rejna', 'Saurav', 'Aakib'] as const;
    const targetCohorts =
      selectedBatch !== 'all'
        ? filteredAvailableCohorts.filter((c) => c.key === selectedBatch)
        : filteredAvailableCohorts;

    const cohortKeySet = new Set(targetCohorts.map((c) => c.key));
    const essCohorts = targetCohorts.filter((c) => !c.isAdvanced);
    const advCohorts = targetCohorts.filter((c) => c.isAdvanced);

    const isFullFy2627Scope =
      selectedFinancialYear === '2026-27' &&
      selectedYear === 'all' &&
      selectedQuarters.length === 0 &&
      selectedBatch === 'all';

    // Cohort-sum baseline targets
    let essWeekdayTarget = essCohorts
      .filter((c) => !c.isWeekend)
      .reduce((sum, c) => sum + getBatchCapacityTarget(c.batchId, c.programCategory), 0);
    let essWeekendTarget = essCohorts
      .filter((c) => c.isWeekend)
      .reduce((sum, c) => sum + getBatchCapacityTarget(c.batchId, c.programCategory), 0);
    let advTarget = advCohorts.reduce(
      (sum, c) => sum + getBatchCapacityTarget(c.batchId, c.programCategory),
      0
    );

    let essWeekdayOwnerTarget = essCohorts
      .filter((c) => !c.isWeekend)
      .reduce((sum, c) => sum + getOwnerBatchTarget(c.batchId, c.programCategory), 0);
    let essWeekendOwnerTarget = essCohorts
      .filter((c) => c.isWeekend)
      .reduce((sum, c) => sum + getOwnerBatchTarget(c.batchId, c.programCategory), 0);
    let advOwnerTarget = advCohorts.reduce(
      (sum, c) => sum + getOwnerBatchTarget(c.batchId, c.programCategory),
      0
    );

    let essPlannedBatchCount = essCohorts.length;
    let advPlannedBatchCount = advCohorts.length;

    if (isFullFy2627Scope) {
      const includesEssentials =
        selectedProgramCategory === 'all' || selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY;
      const includesAdvanced =
        selectedProgramCategory === 'all' || isAdvancedProgram(selectedProgramCategory);

      if (includesEssentials) {
        essWeekdayTarget = selectedSchedule !== 'weekend' ? 216 : 0;
        essWeekdayOwnerTarget = selectedSchedule !== 'weekend' ? 72 : 0;
        essWeekendTarget = selectedSchedule !== 'weekday' ? 36 : 0;
        essWeekendOwnerTarget = selectedSchedule !== 'weekday' ? 12 : 0;
        essPlannedBatchCount =
          (selectedSchedule !== 'weekend' ? 6 : 0) + (selectedSchedule !== 'weekday' ? 2 : 0);
      } else {
        essWeekdayTarget = 0;
        essWeekdayOwnerTarget = 0;
        essWeekendTarget = 0;
        essWeekendOwnerTarget = 0;
        essPlannedBatchCount = 0;
      }

      if (includesAdvanced && selectedSchedule !== 'weekend') {
        advTarget = 42;
        advOwnerTarget = 14;
        advPlannedBatchCount = 2;
      } else {
        advTarget = 0;
        advOwnerTarget = 0;
        advPlannedBatchCount = 0;
      }
    }

    const essTarget = essWeekdayTarget + essWeekendTarget;
    const essOwnerTarget = essWeekdayOwnerTarget + essWeekendOwnerTarget;
    const totalTarget = essTarget + advTarget;
    const totalOwnerTarget = essOwnerTarget + advOwnerTarget;

    interface GlobalOwnerAcc {
      owner: string;
      isCore: boolean;
      essActual: number;
      essWeekdayActual: number;
      essWeekendActual: number;
      advActual: number;
      totalActual: number;
      marketingCount: number;
      nonMarketingCount: number;
    }

    const ownerMap = new Map<string, GlobalOwnerAcc>();
    const ensureOwner = (owner: string, isCore: boolean): GlobalOwnerAcc => {
      let existing = ownerMap.get(owner);
      if (!existing) {
        existing = {
          owner,
          isCore,
          essActual: 0,
          essWeekdayActual: 0,
          essWeekendActual: 0,
          advActual: 0,
          totalActual: 0,
          marketingCount: 0,
          nonMarketingCount: 0,
        };
        ownerMap.set(owner, existing);
      }
      return existing;
    };

    CORE_OWNERS.forEach((coreOwner) => {
      if (isGlobalUser || matchesClientPartner(coreOwner, currentUser)) {
        ensureOwner(coreOwner, true);
      }
    });

    let essEnrolled = 0;
    let essWeekdayEnrolled = 0;
    let essWeekendEnrolled = 0;
    let essMarketing = 0;
    let essNonMarketing = 0;

    let advEnrolled = 0;
    let advMarketing = 0;
    let advNonMarketing = 0;

    const advCohortCounts: Record<string, number> = {};
    advCohorts.forEach((c) => {
      advCohortCounts[c.key] = 0;
    });

    participants.forEach((p) => {
      const pCat = normalizeProgramCategory(p.programCategory);
      if (selectedProgramCategory !== 'all' && pCat !== selectedProgramCategory) return;

      const adv = isAdvancedProgram(pCat);
      const cohortKey = adv ? `adv-${p.batchNumber}` : p.batchNumber;
      if (!cohortKeySet.has(cohortKey)) return;

      const normalizedSource = normalizeLeadSource(p.leadSource);
      const isMarketing =
        Boolean(normalizedSource) &&
        normalizedSource.toLowerCase() !== 'self created' &&
        normalizedSource.toLowerCase() !== 'referrals';

      const owner = normalizeClientPartner(p.clientPartner);
      const isCore = (CORE_OWNERS as readonly string[]).includes(owner);
      const ownerAcc = ensureOwner(owner, isCore);

      ownerAcc.totalActual += 1;
      if (isMarketing) {
        ownerAcc.marketingCount += 1;
      } else {
        ownerAcc.nonMarketingCount += 1;
      }

      if (adv) {
        advEnrolled += 1;
        advCohortCounts[cohortKey] = (advCohortCounts[cohortKey] || 0) + 1;
        if (isMarketing) advMarketing += 1;
        else advNonMarketing += 1;
        ownerAcc.advActual += 1;
      } else {
        const weekend = isWeekendBatch(p.batchNumber, pCat);
        essEnrolled += 1;
        if (weekend) {
          essWeekendEnrolled += 1;
          ownerAcc.essWeekendActual += 1;
        } else {
          essWeekdayEnrolled += 1;
          ownerAcc.essWeekdayActual += 1;
        }
        if (isMarketing) essMarketing += 1;
        else essNonMarketing += 1;
        ownerAcc.essActual += 1;
      }
    });

    const totalEnrolled = essEnrolled + advEnrolled;
    const totalMarketing = essMarketing + advMarketing;
    const totalNonMarketing = essNonMarketing + advNonMarketing;
    const marketingPct = totalEnrolled > 0 ? Math.round((totalMarketing / totalEnrolled) * 100) : 0;
    const nonMarketingPct = totalEnrolled > 0 ? 100 - marketingPct : 0;

    const essMarketingPct = essEnrolled > 0 ? Math.round((essMarketing / essEnrolled) * 100) : 0;
    const advMarketingPct = advEnrolled > 0 ? Math.round((advMarketing / advEnrolled) * 100) : 0;

    const ownerRows = Array.from(ownerMap.values())
      .map((entry) => {
        const eTarget = entry.isCore ? essOwnerTarget : null;
        const ewTarget = entry.isCore ? essWeekdayOwnerTarget : null;
        const ewkTarget = entry.isCore ? essWeekendOwnerTarget : null;
        const aTarget = entry.isCore ? advOwnerTarget : null;
        const cTarget = entry.isCore ? totalOwnerTarget : null;
        return {
          ...entry,
          essTarget: eTarget,
          essPct: eTarget && eTarget > 0 ? Math.round((entry.essActual / eTarget) * 100) : null,
          essWeekdayTarget: ewTarget,
          essWeekdayPct:
            ewTarget && ewTarget > 0 ? Math.round((entry.essWeekdayActual / ewTarget) * 100) : null,
          essWeekendTarget: ewkTarget,
          essWeekendPct:
            ewkTarget && ewkTarget > 0 ? Math.round((entry.essWeekendActual / ewkTarget) * 100) : null,
          advTarget: aTarget,
          advPct: aTarget && aTarget > 0 ? Math.round((entry.advActual / aTarget) * 100) : null,
          totalTarget: cTarget,
          totalPct: cTarget && cTarget > 0 ? Math.round((entry.totalActual / cTarget) * 100) : null,
          marketingPct:
            entry.totalActual > 0 ? Math.round((entry.marketingCount / entry.totalActual) * 100) : 0,
          nonMarketingPct:
            entry.totalActual > 0
              ? 100 - Math.round((entry.marketingCount / entry.totalActual) * 100)
              : 0,
          revenue: entry.totalActual * TICKET_VALUE_INR,
          sharePct: totalEnrolled > 0 ? (entry.totalActual / totalEnrolled) * 100 : 0,
        };
      })
      .sort((a, b) => {
        const aCoreIdx = (CORE_OWNERS as readonly string[]).indexOf(a.owner);
        const bCoreIdx = (CORE_OWNERS as readonly string[]).indexOf(b.owner);
        if (aCoreIdx !== -1 && bCoreIdx !== -1) return aCoreIdx - bCoreIdx;
        if (aCoreIdx !== -1) return -1;
        if (bCoreIdx !== -1) return 1;
        if (a.owner === 'Unassigned') return 1;
        if (b.owner === 'Unassigned') return -1;
        return b.totalActual - a.totalActual || a.owner.localeCompare(b.owner);
      });

    const scopeTokens: string[] = [];
    scopeTokens.push(
      selectedFinancialYear === 'all' ? 'All FY (All-Time)' : `FY ${selectedFinancialYear} (Apr–Mar)`
    );
    if (selectedYear !== 'all') scopeTokens.push(selectedYear);
    if (selectedQuarters.length > 0 && selectedQuarters.length < QUARTER_OPTIONS.length) {
      scopeTokens.push(
        QUARTER_OPTIONS.filter((q) => selectedQuarters.includes(q.id))
          .map((q) => q.shortLabel)
          .join(', ')
      );
    }
    if (selectedSchedule !== 'all') {
      scopeTokens.push(selectedSchedule === 'weekend' ? 'Weekend Schedule' : 'Weekday Schedule');
    }
    if (selectedProgramCategory !== 'all') scopeTokens.push(selectedProgramCategory);
    if (selectedBatch !== 'all') {
      scopeTokens.push(
        selectedBatch.startsWith('adv-')
          ? `Adv Batch ${selectedBatch.slice(4)}`
          : `Batch ${selectedBatch}`
      );
    }

    const advCohortDetails = [...advCohorts]
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''))
      .map((c) => {
        const sched = getAdvancedBatchSchedule(c.batchId);
        const count = advCohortCounts[c.key] || 0;
        const target = getBatchCapacityTarget(c.batchId, 'TASC Advanced');
        return {
          key: c.key,
          batchId: c.batchId,
          displayName: c.displayName,
          periodLabel: sched ? `${sched.displayDate} (${sched.quarter.toUpperCase()})` : 'Not Configured',
          enrolled: count,
          target,
          pct: target > 0 ? Math.round((count / target) * 100) : 0,
        };
      });

    return {
      scopeLabel: scopeTokens.join(' · '),
      isFullFy2627Scope,
      showAddonsNote:
        isFullFy2627Scope && selectedProgramCategory === 'all' && selectedSchedule === 'all',
      cohortCount: targetCohorts.length,
      totalEnrolled,
      totalTarget,
      remainingSeats: Math.max(0, totalTarget - totalEnrolled),
      attainmentPct: totalTarget > 0 ? Math.round((totalEnrolled / totalTarget) * 100) : 0,
      actualRevenue: totalEnrolled * TICKET_VALUE_INR,
      targetRevenue: totalTarget * TICKET_VALUE_INR,
      marketingCount: totalMarketing,
      nonMarketingCount: totalNonMarketing,
      marketingPct,
      nonMarketingPct,
      avgPerCohort: targetCohorts.length > 0 ? totalEnrolled / targetCohorts.length : 0,
      essentials: {
        active:
          selectedProgramCategory === 'all' || selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY,
        cohortCount: essCohorts.length,
        plannedBatchCount: essPlannedBatchCount,
        enrolled: essEnrolled,
        weekdayEnrolled: essWeekdayEnrolled,
        weekendEnrolled: essWeekendEnrolled,
        target: essTarget,
        weekdayTarget: essWeekdayTarget,
        weekendTarget: essWeekendTarget,
        pct: essTarget > 0 ? Math.round((essEnrolled / essTarget) * 100) : 0,
        weekdayPct:
          essWeekdayTarget > 0 ? Math.round((essWeekdayEnrolled / essWeekdayTarget) * 100) : 0,
        weekendPct:
          essWeekendTarget > 0 ? Math.round((essWeekendEnrolled / essWeekendTarget) * 100) : 0,
        marketingCount: essMarketing,
        nonMarketingCount: essNonMarketing,
        marketingPct: essMarketingPct,
        nonMarketingPct: essEnrolled > 0 ? 100 - essMarketingPct : 0,
        actualRevenue: essEnrolled * TICKET_VALUE_INR,
        targetRevenue: essTarget * TICKET_VALUE_INR,
        ownerTarget: essOwnerTarget,
      },
      advanced: {
        active:
          (selectedProgramCategory === 'all' || isAdvancedProgram(selectedProgramCategory)) &&
          selectedSchedule !== 'weekend',
        cohortCount: advCohorts.length,
        plannedBatchCount: advPlannedBatchCount,
        enrolled: advEnrolled,
        target: advTarget,
        pct: advTarget > 0 ? Math.round((advEnrolled / advTarget) * 100) : 0,
        marketingCount: advMarketing,
        nonMarketingCount: advNonMarketing,
        marketingPct: advMarketingPct,
        nonMarketingPct: advEnrolled > 0 ? 100 - advMarketingPct : 0,
        actualRevenue: advEnrolled * TICKET_VALUE_INR,
        targetRevenue: advTarget * TICKET_VALUE_INR,
        ownerTarget: advOwnerTarget,
        cohorts: advCohortDetails,
      },
      ownerRows,
    };
  }, [
    filteredAvailableCohorts,
    selectedBatch,
    selectedFinancialYear,
    selectedYear,
    selectedQuarters,
    selectedSchedule,
    selectedProgramCategory,
    participants,
    isGlobalUser,
    currentUser,
  ]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-200px)]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
          <p className="text-slate-500 font-medium italic">Loading Summary Intelligence...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Unified Executive Filter Bar */}
      <div data-tour="si-header" className="bg-white/95 backdrop-blur-md px-5 py-4 rounded-2xl border border-slate-200/80 shadow-sm sticky top-2 z-40 flex flex-col gap-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-lg font-extrabold text-slate-950 tracking-tight whitespace-nowrap">
                Summary Intelligence
              </h2>
              <span className="text-xs font-medium text-slate-500 truncate">
                {globalIntelligence.scopeLabel} ·{' '}
                <span className="font-mono tabular-nums font-semibold text-slate-700">
                  {globalIntelligence.cohortCount}{' '}
                  {globalIntelligence.cohortCount === 1 ? 'cohort' : 'cohorts'}
                </span>
              </span>
            </div>
          </div>

          {hasCustomFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset filters</span>
            </button>
          )}
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-slate-100">
          {/* Financial Year Select (Apr - Mar) */}
          <div
            className={`flex items-center gap-2 border px-3 py-1.5 rounded-xl transition-colors ${
              selectedFinancialYear !== 'all'
                ? 'bg-blue-50/60 border-blue-200'
                : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
              Financial Year
            </span>
            <select
              value={selectedFinancialYear}
              onChange={(e) => setSelectedFinancialYear(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All FY (All-Time)</option>
              {availableFinancialYears.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy} (Apr-Mar)
                </option>
              ))}
            </select>
          </div>

          {/* Quarter Multi-Select */}
          <div ref={quarterDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setIsQuarterDropdownOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={isQuarterDropdownOpen}
              className={`flex items-center gap-2 border px-3 py-1.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                selectedQuarters.length > 0 && selectedQuarters.length < QUARTER_OPTIONS.length
                  ? 'bg-blue-50/60 border-blue-200'
                  : 'bg-slate-50 border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <span className="text-[11px] font-semibold text-slate-500">Quarter</span>
              <span className="text-xs font-bold text-slate-800 whitespace-nowrap">{quarterFilterLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-150 ${
                  isQuarterDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isQuarterDropdownOpen && (
              <div
                role="listbox"
                aria-multiselectable="true"
                aria-label="Filter by quarters"
                className="absolute left-0 top-full mt-2 w-56 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-50"
              >
                <div className="px-3 py-1.5 flex items-center justify-between border-b border-slate-100 mb-1">
                  <span className="text-[11px] font-semibold text-slate-500">Select Quarters</span>
                  {selectedQuarters.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedQuarters([])}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  role="option"
                  aria-selected={selectedQuarters.length === 0}
                  onClick={() => setSelectedQuarters([])}
                  className={`w-full px-3 py-2 flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    selectedQuarters.length === 0
                      ? 'bg-blue-50/80 text-blue-700'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      selectedQuarters.length === 0
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {selectedQuarters.length === 0 && <Check className="w-3 h-3" />}
                  </span>
                  <span>All Quarters</span>
                </button>

                <div className="my-1 border-t border-slate-100" />

                {QUARTER_OPTIONS.map((q) => {
                  const isChecked = selectedQuarters.includes(q.id);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      role="option"
                      aria-selected={isChecked}
                      onClick={() => toggleQuarterSelection(q.id)}
                      className={`w-full px-3 py-2 flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                        isChecked ? 'bg-blue-50/60 text-blue-700' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          isChecked
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3" />}
                      </span>
                      <span>{q.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Calendar Year Select */}
          <div
            className={`flex items-center gap-2 border px-3 py-1.5 rounded-xl transition-colors ${
              selectedYear !== 'all'
                ? 'bg-blue-50/60 border-blue-200'
                : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <span className="text-[11px] font-semibold text-slate-500">Year</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Years</option>
              {availableYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </div>

          {/* Program Category Select */}
          <div
            className={`flex items-center gap-2 border px-3 py-1.5 rounded-xl transition-colors ${
              selectedProgramCategory !== 'all'
                ? 'bg-blue-50/60 border-blue-200'
                : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <span className="text-[11px] font-semibold text-slate-500">Program</span>
            <select
              value={selectedProgramCategory}
              onChange={(e) => setSelectedProgramCategory(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Programs</option>
              {availableProgramCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Schedule Type Select */}
          <div
            className={`flex items-center gap-2 border px-3 py-1.5 rounded-xl transition-colors ${
              selectedSchedule !== 'all'
                ? 'bg-blue-50/60 border-blue-200'
                : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <span className="text-[11px] font-semibold text-slate-500">Schedule</span>
            <select
              value={selectedSchedule}
              onChange={(e) => setSelectedSchedule(e.target.value as 'all' | 'weekday' | 'weekend')}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Schedules</option>
              <option value="weekday">Weekday (36 / 21)</option>
              <option value="weekend">Weekend (18)</option>
            </select>
          </div>

          {/* Batch Select */}
          <div
            className={`flex items-center gap-2 border px-3 py-1.5 rounded-xl transition-colors ${
              selectedBatch !== 'all'
                ? 'bg-blue-50/60 border-blue-200'
                : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <span className="text-[11px] font-semibold text-slate-500">Batch</span>
            <select
              value={selectedBatch}
              onChange={(e) => setSelectedBatch(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Batches</option>
              {filteredAvailableCohorts.map((cohort) => (
                <option key={cohort.key} value={cohort.key}>
                  {cohort.isAdvanced
                    ? `Adv Batch ${cohort.batchId}${
                        cohort.displayStartDate !== 'Not Configured' ? ` (${cohort.displayStartDate})` : ''
                      }`
                    : `Batch ${cohort.batchId}${cohort.isWeekend ? ' (Weekend)' : ''}`}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Section 1: Global Filtered Executive Snapshot (Target + Both Programs + Lead Owner Look) */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden"
      >
        {/* Band A: 4-Column Visual Donut & Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 border-b border-slate-200/80">
          {/* Metric 1: Seat Target Attainment Donut */}
          {(() => {
            const seatPieData = [
              { name: 'Enrolled', value: globalIntelligence.totalEnrolled },
              { name: 'Remaining', value: globalIntelligence.remainingSeats },
            ];
            const seatAccent =
              globalIntelligence.attainmentPct >= 100
                ? '#10b981'
                : globalIntelligence.attainmentPct >= 75
                ? '#2563eb'
                : '#f59e0b';
            return (
              <div className="p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Seat Target</span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {globalIntelligence.totalEnrolled} / {globalIntelligence.totalTarget}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-24 h-24 shrink-0 relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={seatPieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={28}
                          outerRadius={42}
                          startAngle={90}
                          endAngle={-270}
                          dataKey="value"
                          stroke="none"
                        >
                          <Cell fill={seatAccent} />
                          <Cell fill="#e2e8f0" />
                        </Pie>
                        <Tooltip
                          formatter={(val: any, name: any) => [`${val} seats`, name]}
                          contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="text-sm font-black font-mono text-slate-900 tabular-nums">
                        {globalIntelligence.attainmentPct}%
                      </span>
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="text-lg font-black font-mono text-slate-950 tabular-nums leading-tight">
                      {globalIntelligence.totalEnrolled}{' '}
                      <span className="text-xs font-semibold text-slate-400">enrolled</span>
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {globalIntelligence.remainingSeats} seats left
                    </div>
                    <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] font-mono text-slate-500">
                      <span className="bg-slate-100 px-1.5 py-0.5 rounded">Ess {globalIntelligence.essentials.weekdayTarget}</span>
                      <span className="bg-slate-100 px-1.5 py-0.5 rounded">Adv {globalIntelligence.advanced.target}</span>
                      <span className="bg-slate-100 px-1.5 py-0.5 rounded">Wknd {globalIntelligence.essentials.weekendTarget}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Metric 2: Revenue Realized vs Target Donut */}
          {(() => {
            const revGap = Math.max(0, globalIntelligence.targetRevenue - globalIntelligence.actualRevenue);
            const revPct =
              globalIntelligence.targetRevenue > 0
                ? Math.round((globalIntelligence.actualRevenue / globalIntelligence.targetRevenue) * 100)
                : 0;
            const revPieData = [
              { name: 'Realized', value: globalIntelligence.actualRevenue },
              { name: 'Gap', value: revGap },
            ];
            return (
              <div className="p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Revenue (INR)</span>
                  <span className="font-mono tabular-nums text-slate-400">₹1.55L / seat</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-24 h-24 shrink-0 relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={revPieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={28}
                          outerRadius={42}
                          startAngle={90}
                          endAngle={-270}
                          dataKey="value"
                          stroke="none"
                        >
                          <Cell fill="#10b981" />
                          <Cell fill="#e2e8f0" />
                        </Pie>
                        <Tooltip
                          formatter={(val: any, name: any) => [formatINR(Number(val)), name]}
                          contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="text-sm font-black font-mono text-emerald-700 tabular-nums">
                        {revPct}%
                      </span>
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="text-base font-black text-slate-950 font-mono tabular-nums tracking-tight truncate">
                      {formatINR(globalIntelligence.actualRevenue)}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                      Goal: {formatINR(globalIntelligence.targetRevenue)}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                      Gap: {formatINR(revGap)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Metric 3: Lead Source Mix Pie */}
          {(() => {
            const sourcePieData = [
              { name: 'Marketing', value: globalIntelligence.marketingCount, color: '#10b981' },
              { name: 'Self & Non-Mktg', value: globalIntelligence.nonMarketingCount, color: '#64748b' },
            ];
            return (
              <div className="p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Lead Source Mix</span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {globalIntelligence.marketingPct}% / {globalIntelligence.nonMarketingPct}%
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-24 h-24 shrink-0 relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={sourcePieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={28}
                          outerRadius={42}
                          paddingAngle={3}
                          dataKey="value"
                          stroke="none"
                        >
                          {sourcePieData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val: any, name: any) => [`${val} leads`, name]}
                          contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="text-xs font-black font-mono text-emerald-700 tabular-nums">
                        {globalIntelligence.marketingPct}%
                      </span>
                    </div>
                  </div>
                  <div className="min-w-0 space-y-2 flex-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                        Marketing
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {globalIntelligence.marketingCount}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-500 shrink-0" />
                        Self / Direct
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {globalIntelligence.nonMarketingCount}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Metric 4: Program & Cohort Share Pie */}
          {(() => {
            const programPieData = [
              { name: 'Essentials', value: globalIntelligence.essentials.enrolled, color: '#2563eb' },
              { name: 'Advanced', value: globalIntelligence.advanced.enrolled, color: '#6366f1' },
            ];
            return (
              <div className="p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Program Share</span>
                  <span className="font-mono tabular-nums text-slate-700">
                    Avg {globalIntelligence.avgPerCohort.toFixed(1)} / cohort
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-24 h-24 shrink-0 relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={programPieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={28}
                          outerRadius={42}
                          paddingAngle={3}
                          dataKey="value"
                          stroke="none"
                        >
                          {programPieData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val: any, name: any) => [`${val} seats`, name]}
                          contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-sm font-black font-mono text-slate-900 leading-none tabular-nums">
                        {globalIntelligence.cohortCount}
                      </span>
                      <span className="text-[9px] text-slate-400">cohorts</span>
                    </div>
                  </div>
                  <div className="min-w-0 space-y-2 flex-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
                        Essentials ({globalIntelligence.essentials.cohortCount})
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {globalIntelligence.essentials.enrolled}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 shrink-0" />
                        Advanced ({globalIntelligence.advanced.cohortCount})
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {globalIntelligence.advanced.enrolled}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Band B: Both Programs Visual Charts (TASC Essentials vs TASC Advanced) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 border-b border-slate-200/80">
          {/* Program 1: TASC Essentials */}
          {(() => {
            const essRemaining = Math.max(0, globalIntelligence.essentials.target - globalIntelligence.essentials.enrolled);
            const essDonutData = [
              { name: 'Weekday', value: globalIntelligence.essentials.weekdayEnrolled, color: '#2563eb' },
              { name: 'Weekend', value: globalIntelligence.essentials.weekendEnrolled, color: '#0ea5e9' },
              { name: 'Remaining', value: essRemaining, color: '#e2e8f0' },
            ];
            const essOwnerChartData = globalIntelligence.ownerRows
              .filter((r) => r.isCore)
              .map((r) => ({
                owner: r.owner,
                Actual: r.essWeekdayActual + r.essWeekendActual,
                Target: (r.essWeekdayTarget ?? 0) + (r.essWeekendTarget ?? 0),
              }));

            return (
              <div
                className={`p-5 sm:p-6 flex flex-col justify-between gap-5 transition-opacity ${
                  globalIntelligence.essentials.active ? 'opacity-100' : 'opacity-45 bg-slate-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <h3 className="text-sm font-extrabold text-slate-950">TASC Essentials</h3>
                      <span className="text-xs font-medium text-slate-500">Part I–II</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      {globalIntelligence.essentials.cohortCount} / {globalIntelligence.essentials.plannedBatchCount} cohorts · {globalIntelligence.essentials.marketingPct}% Mktg
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setSelectedProgramCategory((prev) =>
                        prev === DEFAULT_PROGRAM_CATEGORY ? 'all' : DEFAULT_PROGRAM_CATEGORY
                      )
                    }
                    className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {selectedProgramCategory === DEFAULT_PROGRAM_CATEGORY ? 'Showing Only' : 'Focus Program'}
                  </button>
                </div>

                {/* Donut + Schedule Bars */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <div className="sm:col-span-5 flex items-center gap-3">
                    <div className="w-24 h-24 shrink-0 relative">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={essDonutData}
                            cx="50%"
                            cy="50%"
                            innerRadius={28}
                            outerRadius={42}
                            dataKey="value"
                            stroke="none"
                          >
                            {essDonutData.map((d) => (
                              <Cell key={d.name} fill={d.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(val: any, name: any) => [`${val} seats`, name]}
                            contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="text-sm font-black font-mono text-slate-900 tabular-nums">
                          {globalIntelligence.essentials.pct}%
                        </span>
                      </div>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="text-lg font-black font-mono text-slate-950 tabular-nums">
                        {globalIntelligence.essentials.enrolled}
                        <span className="text-xs font-semibold text-slate-400"> / {globalIntelligence.essentials.target}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 tabular-nums truncate">
                        {formatINR(globalIntelligence.essentials.actualRevenue)}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums truncate">
                        Goal {formatINR(globalIntelligence.essentials.targetRevenue)}
                      </div>
                    </div>
                  </div>

                  {/* Weekday vs Weekend visual bars */}
                  <div className="sm:col-span-7 space-y-3 bg-slate-50/70 rounded-xl p-3.5 border border-slate-100">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-600 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-600" />
                          Weekday (36/batch)
                        </span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {globalIntelligence.essentials.weekdayEnrolled}/{globalIntelligence.essentials.weekdayTarget} ({globalIntelligence.essentials.weekdayPct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${Math.min(100, globalIntelligence.essentials.weekdayPct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-600 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-sky-500" />
                          Weekend (18/batch)
                        </span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {globalIntelligence.essentials.weekendEnrolled}/{globalIntelligence.essentials.weekendTarget} ({globalIntelligence.essentials.weekendPct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-sky-500 rounded-full"
                          style={{ width: `${Math.min(100, globalIntelligence.essentials.weekendPct)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Essentials Lead Owners Bar Chart */}
                <div className="pt-3 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-slate-600">Lead Owners (Actual vs Target)</span>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-blue-600" /> Actual</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-slate-300" /> Target</span>
                    </div>
                  </div>
                  <div className="h-28 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={essOwnerChartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="owner" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0' }} />
                        <Bar dataKey="Actual" fill="#2563eb" radius={[4, 4, 0, 0]} barSize={18} />
                        <Bar dataKey="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} barSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Program 2: TASC Advanced */}
          {(() => {
            const advRemaining = Math.max(0, globalIntelligence.advanced.target - globalIntelligence.advanced.enrolled);
            const advDonutData = [
              { name: 'Enrolled', value: globalIntelligence.advanced.enrolled, color: '#6366f1' },
              { name: 'Remaining', value: advRemaining, color: '#e2e8f0' },
            ];
            const advOwnerChartData = globalIntelligence.ownerRows
              .filter((r) => r.isCore)
              .map((r) => ({
                owner: r.owner,
                Actual: r.advActual,
                Target: r.advTarget ?? 0,
              }));

            return (
              <div
                className={`p-5 sm:p-6 flex flex-col justify-between gap-5 transition-opacity ${
                  globalIntelligence.advanced.active ? 'opacity-100' : 'opacity-45 bg-slate-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <h3 className="text-sm font-extrabold text-slate-950">TASC Advanced</h3>
                      <span className="text-xs font-medium text-slate-500">Part III–IV (21 / batch)</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      {globalIntelligence.advanced.cohortCount} / {globalIntelligence.advanced.plannedBatchCount} cohorts · {globalIntelligence.advanced.marketingPct}% Mktg
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setSelectedProgramCategory((prev) =>
                        isAdvancedProgram(prev) ? 'all' : 'TASC Advanced'
                      )
                    }
                    className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isAdvancedProgram(selectedProgramCategory)
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {isAdvancedProgram(selectedProgramCategory) ? 'Showing Only' : 'Focus Program'}
                  </button>
                </div>

                {/* Donut + Cohort Progress Bars */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <div className="sm:col-span-5 flex items-center gap-3">
                    <div className="w-24 h-24 shrink-0 relative">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={advDonutData}
                            cx="50%"
                            cy="50%"
                            innerRadius={28}
                            outerRadius={42}
                            startAngle={90}
                            endAngle={-270}
                            dataKey="value"
                            stroke="none"
                          >
                            {advDonutData.map((d) => (
                              <Cell key={d.name} fill={d.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(val: any, name: any) => [`${val} seats`, name]}
                            contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="text-sm font-black font-mono text-slate-900 tabular-nums">
                          {globalIntelligence.advanced.pct}%
                        </span>
                      </div>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="text-lg font-black font-mono text-slate-950 tabular-nums">
                        {globalIntelligence.advanced.enrolled}
                        <span className="text-xs font-semibold text-slate-400"> / {globalIntelligence.advanced.target}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 tabular-nums truncate">
                        {formatINR(globalIntelligence.advanced.actualRevenue)}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums truncate">
                        Goal {formatINR(globalIntelligence.advanced.targetRevenue)}
                      </div>
                    </div>
                  </div>

                  {/* Cohort visual bars */}
                  <div className="sm:col-span-7 space-y-3 bg-slate-50/70 rounded-xl p-3.5 border border-slate-100">
                    {globalIntelligence.advanced.cohorts.length === 0 ? (
                      <div className="text-xs text-slate-400 py-2">
                        No TASC Advanced cohorts in active filter
                      </div>
                    ) : (
                      globalIntelligence.advanced.cohorts.map((advCohort) => (
                        <div key={advCohort.key} className="space-y-1">
                          <div className="flex justify-between text-xs gap-2">
                            <span className="font-medium text-slate-600 truncate">
                              {advCohort.displayName} ({advCohort.periodLabel})
                            </span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                              {advCohort.enrolled}/{advCohort.target} ({advCohort.pct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${advCohort.pct >= 100 ? 'bg-emerald-500' : 'bg-indigo-600'}`}
                              style={{ width: `${Math.min(100, advCohort.pct)}%` }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Advanced Lead Owners Bar Chart */}
                <div className="pt-3 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-slate-600">Lead Owners (Actual vs Target)</span>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-indigo-500" /> Actual</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-slate-300" /> Target</span>
                    </div>
                  </div>
                  <div className="h-28 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={advOwnerChartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="owner" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #e2e8f0' }} />
                        <Bar dataKey="Actual" fill="#6366f1" radius={[4, 4, 0, 0]} barSize={18} />
                        <Bar dataKey="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} barSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Band C: Lead Owner-Wise Global Performance (Charts + Drilldown Table) */}
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-950">
                Lead Owner-Wise Global Performance
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Visual comparison &amp; program breakdown for {globalIntelligence.scopeLabel}
              </p>
            </div>
            <span className="text-xs font-medium text-slate-500 font-mono tabular-nums">
              {globalIntelligence.totalEnrolled} / {globalIntelligence.totalTarget} seats
            </span>
          </div>

          {/* Visual Charts Row: Stacked Program BarChart + Enrollment Share Pie */}
          {(() => {
            const OWNER_PIE_COLORS = ['#2563eb', '#10b981', '#6366f1', '#f59e0b', '#64748b'];
            const ownerChartData = globalIntelligence.ownerRows.map((r) => ({
              owner: r.owner,
              Essentials: r.essWeekdayActual,
              Advanced: r.advActual,
              Weekend: r.essWeekendActual,
              Total: r.totalActual,
              Target: r.totalTarget ?? 0,
            }));
            const ownerShareData = globalIntelligence.ownerRows
              .filter((r) => r.totalActual > 0)
              .map((r, i) => ({
                name: r.owner,
                value: r.totalActual,
                color: OWNER_PIE_COLORS[i % OWNER_PIE_COLORS.length],
              }));

            return (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 bg-slate-50/60 border border-slate-200/70 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3 text-xs">
                    <span className="font-semibold text-slate-700">Enrollments by Program vs Target</span>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-blue-600" /> Essentials</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-indigo-500" /> Advanced</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-sky-400" /> Weekend</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-slate-300" /> Target</span>
                    </div>
                  </div>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={ownerChartData} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis dataKey="owner" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }} />
                        <Bar dataKey="Essentials" stackId="actual" fill="#2563eb" barSize={22} />
                        <Bar dataKey="Advanced" stackId="actual" fill="#6366f1" barSize={22} />
                        <Bar dataKey="Weekend" stackId="actual" fill="#38bdf8" radius={[4, 4, 0, 0]} barSize={22} />
                        <Bar dataKey="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} barSize={22} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-slate-50/60 border border-slate-200/70 rounded-xl p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-slate-700">Enrollment Share by Owner</span>
                    <span className="font-mono text-slate-500 tabular-nums">{globalIntelligence.totalEnrolled} total</span>
                  </div>
                  <div className="flex items-center gap-4 my-auto">
                    <div className="w-36 h-36 shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={ownerShareData}
                            cx="50%"
                            cy="50%"
                            innerRadius={38}
                            outerRadius={60}
                            paddingAngle={3}
                            dataKey="value"
                            stroke="none"
                          >
                            {ownerShareData.map((d) => (
                              <Cell key={d.name} fill={d.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(val: any, name: any) => [`${val} seats`, name]}
                            contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex-1 space-y-2 min-w-0 text-xs">
                      {ownerShareData.map((d) => {
                        const sharePct =
                          globalIntelligence.totalEnrolled > 0
                            ? Math.round((d.value / globalIntelligence.totalEnrolled) * 100)
                            : 0;
                        return (
                          <div key={d.name} className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 truncate text-slate-700 font-medium">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                              {d.name}
                            </span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                              {d.value} ({sharePct}%)
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500">
                  <th className="py-2.5 pr-4">Lead Owner</th>
                  <th className="py-2.5 px-3 text-right">Essentials (I–II)</th>
                  <th className="py-2.5 px-3 text-right">Advanced (III–IV)</th>
                  <th className="py-2.5 px-3 text-right">Weekend</th>
                  <th className="py-2.5 px-4 text-right">Filtered Total vs Target</th>
                  <th className="py-2.5 px-3 text-right">Mktg / Self</th>
                  <th className="py-2.5 px-3 text-right">Share</th>
                  <th className="py-2.5 pl-4 text-right">Revenue (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {globalIntelligence.ownerRows.map((row) => (
                  <tr
                    key={row.owner}
                    onClick={() =>
                      setExpandedOwnerNames((prev) =>
                        prev.includes(row.owner)
                          ? prev.filter((n) => n !== row.owner)
                          : [...prev, row.owner]
                      )
                    }
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5">
                        <span className="font-bold text-slate-900">{row.owner}</span>
                        <span className="text-[11px] text-slate-400 font-medium">
                          {row.isCore ? 'Core' : 'Support'}
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {row.isCore && row.essWeekdayTarget !== null ? (
                        <div>
                          <span className="font-bold text-slate-900">{row.essWeekdayActual}</span>
                          <span className="text-slate-400"> / {row.essWeekdayTarget}</span>
                          {row.essWeekdayTarget > 0 && (
                            <span className="ml-1.5 text-[11px] text-slate-500">({row.essWeekdayPct}%)</span>
                          )}
                        </div>
                      ) : (
                        <span className="font-semibold text-slate-700">{row.essWeekdayActual}</span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {row.isCore && row.advTarget !== null ? (
                        <div>
                          <span className="font-bold text-slate-900">{row.advActual}</span>
                          <span className="text-slate-400"> / {row.advTarget}</span>
                          {row.advTarget > 0 && (
                            <span className="ml-1.5 text-[11px] text-slate-500">({row.advPct}%)</span>
                          )}
                        </div>
                      ) : (
                        <span className="font-semibold text-slate-700">{row.advActual}</span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {row.isCore && row.essWeekendTarget !== null ? (
                        <div>
                          <span className="font-bold text-slate-900">{row.essWeekendActual}</span>
                          <span className="text-slate-400"> / {row.essWeekendTarget}</span>
                          {row.essWeekendTarget > 0 && (
                            <span className="ml-1.5 text-[11px] text-slate-500">({row.essWeekendPct}%)</span>
                          )}
                        </div>
                      ) : (
                        <span className="font-semibold text-slate-700">{row.essWeekendActual}</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      {row.isCore && row.totalTarget !== null ? (
                        <div className="inline-flex flex-col items-end gap-1 min-w-[130px]">
                          <div className="font-mono tabular-nums">
                            <span className="font-black text-slate-950">{row.totalActual}</span>
                            <span className="text-slate-400"> / {row.totalTarget}</span>
                            {row.totalTarget > 0 && (
                              <span
                                className={`ml-1.5 font-bold ${
                                  (row.totalPct ?? 0) >= 100
                                    ? 'text-emerald-700'
                                    : (row.totalPct ?? 0) >= 75
                                    ? 'text-blue-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {row.totalPct}%
                              </span>
                            )}
                          </div>
                          <div className="w-28 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                (row.totalPct ?? 0) >= 100
                                  ? 'bg-emerald-600'
                                  : (row.totalPct ?? 0) >= 75
                                  ? 'bg-blue-600'
                                  : 'bg-amber-500'
                              }`}
                              style={{ width: `${Math.min(100, row.totalPct ?? 0)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="font-mono tabular-nums font-bold text-slate-900">
                          {row.totalActual}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <span className="font-semibold text-emerald-700">{row.marketingCount}</span>
                      <span className="text-slate-400"> / </span>
                      <span className="font-semibold text-slate-700">{row.nonMarketingCount}</span>
                      <span className="ml-1.5 text-[11px] text-slate-400">
                        ({row.marketingPct}%)
                      </span>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-700">
                      {row.sharePct.toFixed(1)}%
                    </td>

                    <td className="py-3 pl-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatINR(row.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50/70 text-xs font-extrabold text-slate-950 font-mono tabular-nums">
                  <td className="py-3 pr-4 font-sans">Filtered Total</td>
                  <td className="py-3 px-3 text-right">
                    {globalIntelligence.essentials.weekdayEnrolled} / {globalIntelligence.essentials.weekdayTarget}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {globalIntelligence.advanced.enrolled} / {globalIntelligence.advanced.target}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {globalIntelligence.essentials.weekendEnrolled} / {globalIntelligence.essentials.weekendTarget}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {globalIntelligence.totalEnrolled} / {globalIntelligence.totalTarget} (
                    {globalIntelligence.attainmentPct}%)
                  </td>
                  <td className="py-3 px-3 text-right">
                    {globalIntelligence.marketingCount} / {globalIntelligence.nonMarketingCount} (
                    {globalIntelligence.marketingPct}%)
                  </td>
                  <td className="py-3 px-3 text-right">
                    {globalIntelligence.totalEnrolled > 0 ? '100.0%' : '0.0%'}
                  </td>
                  <td className="py-3 pl-4 text-right">
                    {formatINR(globalIntelligence.actualRevenue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </motion.section>

      {/* Section 2: Batch Summary Intelligence */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col justify-between transition-all duration-200"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-extrabold text-slate-950">Batch Capacity & Lead Acquisition</h3>
          </div>
          <div className="text-xs text-slate-500 font-medium">
            Marketing excludes Self Created & Referrals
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
                  const isExpanded = expandedBatchIds.includes(b.key);
                  const toggleRow = () => {
                    setExpandedBatchIds((prev) =>
                      prev.includes(b.key) ? prev.filter((id) => id !== b.key) : [...prev, b.key]
                    );
                  };

                  const todayStr = new Date().toISOString().split('T')[0];
                  const hasNotBegun = b.startDate && b.startDate !== 'Not Configured' && b.startDate > todayStr;
                  const capTarget = b.capacityTarget;
                  const healthyThreshold = Math.round(capTarget * 0.75);
                  const moderateThreshold = Math.round(capTarget * 0.5);

                  let healthBadgeBg = 'bg-rose-50 text-rose-700 border-rose-100';
                  let healthText = 'Underperforming (<50%)';
                  if (hasNotBegun) {
                    healthBadgeBg = 'bg-slate-50 text-slate-500 border-slate-200';
                    healthText = 'Upcoming (Not Begun)';
                  } else if (b.enrollmentCount >= capTarget) {
                    healthBadgeBg = 'bg-emerald-50 text-emerald-700 border-emerald-100';
                    healthText = 'Target Reached (100%+)';
                  } else if (b.enrollmentCount >= healthyThreshold) {
                    healthBadgeBg = 'bg-teal-50 text-teal-700 border-teal-100';
                    healthText = 'Healthy (75%+)';
                  } else if (b.enrollmentCount >= moderateThreshold) {
                    healthBadgeBg = 'bg-amber-50 text-amber-700 border-amber-100';
                    healthText = 'Moderate (50%+)';
                  }

                  return (
                    <React.Fragment key={b.key}>
                      <tr
                        onClick={toggleRow}
                        className="hover:bg-slate-50/70 transition-colors cursor-pointer group"
                      >
                        <td className="py-4 pr-4 font-mono font-bold text-slate-900 text-sm flex items-center gap-2">
                          <span className="p-1 rounded-md bg-slate-50 group-hover:bg-blue-50 text-slate-400 group-hover:text-blue-600 transition-colors">
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </span>
                          <span>{b.displayName}</span>
                          <span
                            className={`text-[9px] font-sans font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-md border ${
                              b.isAdvanced
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : b.isWeekend
                                ? 'bg-violet-50 text-violet-700 border-violet-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {b.isAdvanced ? 'TASC Advanced' : b.isWeekend ? 'Weekend' : 'Weekday'}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-slate-500 font-medium">{b.displayStartDate}</td>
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
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold border ${healthBadgeBg}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  hasNotBegun
                                    ? 'bg-slate-400'
                                    : b.enrollmentCount >= capTarget
                                    ? 'bg-emerald-500'
                                    : b.enrollmentCount >= healthyThreshold
                                    ? 'bg-teal-500'
                                    : b.enrollmentCount >= moderateThreshold
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                                }`}
                              />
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
                        <tr className="bg-slate-50/50">
                          <td colSpan={6} className="p-4 sm:p-6 border-t border-slate-200/80">
                            <motion.div
                              initial={{ opacity: 0, y: -5 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-6"
                            >
                              {/* Diagnostic Header */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                                <div>
                                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2 flex-wrap">
                                    <Activity className="w-4 h-4 text-blue-600" />
                                    <span>Diagnostic Health Report: {b.displayName}</span>
                                    <span className="text-xs font-medium text-slate-500">
                                      ·{' '}
                                      {b.isAdvanced
                                        ? 'TASC Advanced (21 Target)'
                                        : b.isWeekend
                                        ? 'Weekend (18 Target)'
                                        : 'Weekday (36 Target)'}
                                    </span>
                                  </h4>
                                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                                    Cohort capacity scorecard, lead pipelines & counselor attribution.
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="font-semibold text-slate-400">Status:</span>
                                  {hasNotBegun ? (
                                    <span className="font-bold text-slate-600">Upcoming Cohort</span>
                                  ) : b.enrollmentCount >= capTarget ? (
                                    <span className="font-bold text-emerald-700">Target Achieved</span>
                                  ) : b.enrollmentCount >= moderateThreshold ? (
                                    <span className="font-bold text-blue-700">Growing Margin</span>
                                  ) : (
                                    <span className="font-bold text-rose-700">Underperforming Spend</span>
                                  )}
                                </div>
                              </div>

                              {/* Bento Diagnostic Grid */}
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6 text-xs">
                                {/* Metric Block 1: Seat Capacity */}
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
                                          hasNotBegun
                                            ? 'bg-slate-300'
                                            : b.enrollmentCount >= capTarget
                                            ? 'bg-emerald-500'
                                            : b.enrollmentCount >= healthyThreshold
                                            ? 'bg-teal-500'
                                            : b.enrollmentCount >= moderateThreshold
                                            ? 'bg-amber-500'
                                            : 'bg-rose-500'
                                        }`}
                                        style={{ width: `${Math.min(100, Math.round((b.enrollmentCount / capTarget) * 100))}%` }}
                                      />
                                    </div>
                                    <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 mt-1.5">
                                      <span>{Math.round((b.enrollmentCount / capTarget) * 100)}% capacity</span>
                                      <span>
                                        {capTarget - b.enrollmentCount > 0 ? `${capTarget - b.enrollmentCount} seats left` : 'Fully Booked'}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Metric Block 2: Counselor Targets */}
                                <div className="lg:col-span-8 bg-slate-50/50 p-4 rounded-xl border border-slate-100 shadow-inner flex flex-col justify-between">
                                  <div className="flex justify-between items-center border-b border-slate-200/50 pb-2 mb-3">
                                    <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                                      Counselor Conversion Targets
                                    </span>
                                    <span className="text-[9px] text-slate-400 font-bold italic">
                                      Target: {b.ownerTarget} per lead owner
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    {/* Counselor Rejna */}
                                    <div className="bg-white p-3 rounded-xl border border-slate-100/80 shadow-sm flex flex-col justify-between">
                                      <div>
                                        <p className="text-[10px] text-slate-400 font-bold uppercase">Rejna</p>
                                        <p className="text-lg font-black text-slate-900 mt-1">
                                          {b.rejnaCount} / {b.ownerTarget}
                                        </p>
                                      </div>
                                      <div className="mt-2 space-y-1">
                                        <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                          <div
                                            className={`h-full rounded-full ${
                                              b.rejnaCount >= b.ownerTarget
                                                ? 'bg-emerald-500'
                                                : b.rejnaCount >= Math.ceil(b.ownerTarget * 0.66)
                                                ? 'bg-blue-500'
                                                : 'bg-amber-500'
                                            }`}
                                            style={{ width: `${Math.min(100, Math.round((b.rejnaCount / b.ownerTarget) * 100))}%` }}
                                          />
                                        </div>
                                        <span className="text-[9px] text-slate-400 font-bold">
                                          {Math.round((b.rejnaCount / b.ownerTarget) * 100)}% of Target
                                        </span>
                                      </div>
                                    </div>

                                    {/* Counselor Saurav */}
                                    <div className="bg-white p-3 rounded-xl border border-slate-100/80 shadow-sm flex flex-col justify-between">
                                      <div>
                                        <p className="text-[10px] text-slate-400 font-bold uppercase">Saurav</p>
                                        <p className="text-lg font-black text-slate-900 mt-1">
                                          {b.sauravCount} / {b.ownerTarget}
                                        </p>
                                      </div>
                                      <div className="mt-2 space-y-1">
                                        <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                          <div
                                            className={`h-full rounded-full ${
                                              b.sauravCount >= b.ownerTarget
                                                ? 'bg-emerald-500'
                                                : b.sauravCount >= Math.ceil(b.ownerTarget * 0.66)
                                                ? 'bg-blue-500'
                                                : b.sauravCount >= Math.ceil(b.ownerTarget * 0.33)
                                                ? 'bg-amber-500'
                                                : 'bg-slate-400'
                                            }`}
                                            style={{ width: `${Math.min(100, Math.round((b.sauravCount / b.ownerTarget) * 100))}%` }}
                                          />
                                        </div>
                                        <span className="text-[9px] text-slate-400 font-bold">
                                          {Math.round((b.sauravCount / b.ownerTarget) * 100)}% of Target
                                        </span>
                                      </div>
                                    </div>

                                    {/* Counselor Aakib */}
                                    <div className="bg-white p-3 rounded-xl border border-slate-100/80 shadow-sm flex flex-col justify-between">
                                      <div>
                                        <p className="text-[10px] text-slate-400 font-bold uppercase">Aakib</p>
                                        <p className="text-lg font-black text-slate-900 mt-1">
                                          {b.aakibCount} / {b.ownerTarget}
                                        </p>
                                      </div>
                                      <div className="mt-2 space-y-1">
                                        <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                          <div
                                            className={`h-full rounded-full ${
                                              b.aakibCount >= b.ownerTarget
                                                ? 'bg-emerald-500'
                                                : b.aakibCount >= Math.ceil(b.ownerTarget * 0.66)
                                                ? 'bg-blue-500'
                                                : b.aakibCount >= Math.ceil(b.ownerTarget * 0.33)
                                                ? 'bg-amber-500'
                                                : 'bg-slate-400'
                                            }`}
                                            style={{ width: `${Math.min(100, Math.round((b.aakibCount / b.ownerTarget) * 100))}%` }}
                                          />
                                        </div>
                                        <span className="text-[9px] text-slate-400 font-bold">
                                          {Math.round((b.aakibCount / b.ownerTarget) * 100)}% of Target
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Metric Block 3: Marketing vs Non-Marketing Pipelines */}
                                <div className="lg:col-span-12 bg-slate-50/50 p-4 rounded-xl border border-slate-100 shadow-inner flex flex-col justify-between">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/50 pb-2 mb-3">
                                    <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                                      Source Type Pipeline Distribution
                                    </span>
                                    <div className="flex flex-wrap items-center gap-3 text-[9px] font-bold">
                                      {b.enrollmentCount > 0 && (
                                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">
                                          Cohort Split:{' '}
                                          <span className="text-emerald-600">{b.marketingSharePct}% Marketing</span>
                                          {' · '}
                                          <span className="text-slate-600">{b.otherSharePct}% Self / Non-Mktg</span>
                                        </span>
                                      )}
                                      <span className="text-slate-400">
                                        Marketing Target: {b.pipelineTargets.marketing} | Self / Non-Marketing Target:{' '}
                                        {b.pipelineTargets.self}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {/* Marketing Pipeline */}
                                    <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                                      <div className="flex justify-between items-center mb-1 text-[10px] font-bold text-slate-500">
                                        <span>Marketing Leads</span>
                                        <span className="font-extrabold text-slate-900">
                                          {b.marketingCount} / {b.pipelineTargets.marketing}
                                        </span>
                                      </div>
                                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            b.marketingCount >= b.pipelineTargets.marketing
                                              ? 'bg-emerald-500'
                                              : b.marketingCount >= Math.round(b.pipelineTargets.marketing * 0.72)
                                              ? 'bg-blue-500'
                                              : 'bg-amber-500'
                                          }`}
                                          style={{
                                            width: `${Math.min(
                                              100,
                                              Math.round((b.marketingCount / b.pipelineTargets.marketing) * 100)
                                            )}%`,
                                          }}
                                        />
                                      </div>
                                      <div className="flex items-center justify-between text-[9px] font-extrabold mt-1.5">
                                        <span className="text-emerald-600">
                                          {b.marketingSharePct}% of total ({b.marketingCount}/{b.enrollmentCount})
                                        </span>
                                        <span className="text-slate-400">
                                          {Math.round((b.marketingCount / b.pipelineTargets.marketing) * 100)}% of target
                                        </span>
                                      </div>
                                    </div>

                                    {/* Non-Marketing Pipeline */}
                                    <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                                      <div className="flex justify-between items-center mb-1 text-[10px] font-bold text-slate-500">
                                        <span>Self / Non-Marketing</span>
                                        <span className="font-extrabold text-slate-900">
                                          {b.otherCount} / {b.pipelineTargets.self}
                                        </span>
                                      </div>
                                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            b.otherCount >= b.pipelineTargets.self
                                              ? 'bg-emerald-500'
                                              : b.otherCount >= Math.round(b.pipelineTargets.self * 0.72)
                                              ? 'bg-blue-500'
                                              : 'bg-amber-500'
                                          }`}
                                          style={{
                                            width: `${Math.min(
                                              100,
                                              Math.round((b.otherCount / b.pipelineTargets.self) * 100)
                                            )}%`,
                                          }}
                                        />
                                      </div>
                                      <div className="flex items-center justify-between text-[9px] font-extrabold mt-1.5">
                                        <span className="text-slate-600">
                                          {b.otherSharePct}% of total ({b.otherCount}/{b.enrollmentCount})
                                        </span>
                                        <span className="text-slate-400">
                                          {Math.round((b.otherCount / b.pipelineTargets.self) * 100)}% of target
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Metric Block 4: Marketing Lead Source Breakdown */}
                                <div className="lg:col-span-12 bg-slate-50/50 p-4 rounded-xl border border-slate-100 shadow-inner flex flex-col gap-3">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/50 pb-2">
                                    <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                                      Marketing Lead Source Breakdown
                                    </span>
                                    <span className="text-[10px] font-bold text-slate-500">
                                      {b.marketingCount} marketing enrollments across{' '}
                                      <span className="text-slate-900 font-extrabold">
                                        {b.marketingSources.length}{' '}
                                        {b.marketingSources.length === 1 ? 'source' : 'sources'}
                                      </span>
                                    </span>
                                  </div>

                                  {b.marketingSources.length === 0 ? (
                                    <p className="text-xs text-slate-400 italic py-2">
                                      No marketing lead source enrollments recorded for this batch.
                                    </p>
                                  ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                      {b.marketingSources.map((src) => (
                                        <div
                                          key={src.name}
                                          className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm flex flex-col justify-between gap-2"
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5 truncate">
                                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                              <span className="truncate" title={src.name}>
                                                {src.name}
                                              </span>
                                            </span>
                                            <span className="font-mono text-sm font-black text-slate-900 shrink-0">
                                              {src.count}
                                            </span>
                                          </div>
                                          <div className="space-y-1">
                                            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                                              <div
                                                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                                style={{ width: `${src.pctOfMarketing}%` }}
                                              />
                                            </div>
                                            <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
                                              <span>{src.pctOfMarketing}% of marketing</span>
                                              <span>{src.pctOfTotal}% of batch</span>
                                            </div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* Metric Block 5: Lead Owner-Wise Lead Sources */}
                                <div className="lg:col-span-12 bg-slate-50/50 p-4 rounded-xl border border-slate-100 shadow-inner flex flex-col gap-3">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/50 pb-2">
                                    <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                                      Lead Owner-Wise Lead Sources
                                    </span>
                                    <span className="text-[10px] font-bold text-slate-500">
                                      Channel attribution across {b.ownerLeadSources.length} lead{' '}
                                      {b.ownerLeadSources.length === 1 ? 'owner' : 'owners'}
                                    </span>
                                  </div>

                                  {b.ownerLeadSources.length === 0 ? (
                                    <p className="text-xs text-slate-400 italic py-2">
                                      No lead owner enrollments recorded for this batch.
                                    </p>
                                  ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                      {b.ownerLeadSources.map((ownerEntry) => (
                                        <div
                                          key={ownerEntry.owner}
                                          className="bg-white p-3.5 rounded-xl border border-slate-100 shadow-sm flex flex-col justify-between gap-3"
                                        >
                                          <div className="space-y-1.5 border-b border-slate-100 pb-2.5">
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                                                <span>{ownerEntry.owner}</span>
                                                {ownerEntry.isCore && (
                                                  <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-100">
                                                    Core
                                                  </span>
                                                )}
                                              </span>
                                              <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100">
                                                {ownerEntry.total} enrolled
                                              </span>
                                            </div>
                                            <div className="flex items-center justify-between text-[10px] font-bold">
                                              <span className="text-emerald-600">
                                                Mktg: {ownerEntry.marketingCount} ({ownerEntry.marketingPct}%)
                                              </span>
                                              <span className="text-slate-500">
                                                Self / Non-Mktg: {ownerEntry.nonMarketingCount} ({ownerEntry.nonMarketingPct}%)
                                              </span>
                                            </div>
                                          </div>

                                          {ownerEntry.sources.length === 0 ? (
                                            <p className="text-[11px] text-slate-400 italic py-1">
                                              No enrollments in Batch {b.id}
                                            </p>
                                          ) : (
                                            <div className="space-y-2">
                                              {ownerEntry.sources.map((src) => (
                                                <div key={src.name} className="space-y-1">
                                                  <div className="flex items-center justify-between text-[11px]">
                                                    <span className="font-semibold text-slate-700 flex items-center gap-1.5 truncate">
                                                      <span
                                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                                          src.isMarketing ? 'bg-emerald-500' : 'bg-slate-400'
                                                        }`}
                                                      />
                                                      <span className="truncate" title={src.name}>
                                                        {src.name}
                                                      </span>
                                                    </span>
                                                    <span className="font-mono font-bold text-slate-900 shrink-0 ml-2">
                                                      {src.count}{' '}
                                                      <span className="text-[10px] text-slate-400 font-semibold">
                                                        ({src.pctOfOwner}%)
                                                      </span>
                                                    </span>
                                                  </div>
                                                  <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                                    <div
                                                      className={`h-full rounded-full transition-all duration-300 ${
                                                        src.isMarketing ? 'bg-emerald-500' : 'bg-slate-400'
                                                      }`}
                                                      style={{ width: `${src.pctOfOwner}%` }}
                                                    />
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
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

      {/* Section 2: Lead Owner-Wise Yearly Report */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="bg-white p-8 rounded-3xl border border-slate-100 shadow-sm flex flex-col gap-6 hover:shadow-md transition-all duration-300"
      >
        {/* Header & Year Scope Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-950 tracking-tight">
                  Lead Owner-Wise Yearly Report ({activeReportPeriod.label})
                </h3>
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                  Annual counselor enrollment breakdown, target progress & batch-by-batch performance across{' '}
                  <span className="font-bold text-slate-700">
                    {leadOwnerYearlyReport.batchCount}{' '}
                    {leadOwnerYearlyReport.batchCount === 1 ? 'cohort' : 'cohorts'}
                  </span>
                  {selectedYear !== 'all' ? ` · ${selectedYear}` : ''}
                  {selectedFinancialYear !== 'all' ? ` · FY ${selectedFinancialYear}` : ''}
                  {selectedQuarters.length > 0 && selectedQuarters.length < QUARTER_OPTIONS.length
                    ? ` · ${QUARTER_OPTIONS.filter((q) => selectedQuarters.includes(q.id))
                        .map((q) => q.shortLabel)
                        .join(', ')}`
                    : ''}
                  {selectedSchedule !== 'all'
                    ? ` · ${selectedSchedule === 'weekend' ? 'Weekend' : 'Weekday'}`
                    : ''}
                  {selectedBatch !== 'all'
                    ? ` · ${
                        selectedBatch.startsWith('adv-')
                          ? `Adv Batch ${selectedBatch.slice(4)}`
                          : `Batch ${selectedBatch}`
                      }`
                    : ''}
                  {yearlyTrackFilter !== 'all'
                    ? ` · ${
                        yearlyTrackFilter === 'essentials'
                          ? 'Essentials Only'
                          : yearlyTrackFilter === 'advanced'
                          ? 'Advanced Only'
                          : 'Weekend Only'
                      }`
                    : ''}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Track Switcher: All / Essentials / Advanced / Weekend */}
            <div
              role="group"
              aria-label="Filter yearly report by program track"
              className="inline-flex items-center p-1 bg-slate-100/90 border border-slate-200/80 rounded-2xl"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'essentials', label: 'Essentials' },
                  { id: 'advanced', label: 'Advanced' },
                  { id: 'weekend', label: 'Weekend' },
                ] as const
              ).map((opt) => {
                const isActive = yearlyTrackFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setYearlyTrackFilter(opt.id)}
                    aria-pressed={isActive}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-slate-950 shadow-sm'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Report Period Selector (Financial Year Apr-Mar or Calendar Year) */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-2xl">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Report Period</span>
              <select
                value={activeReportPeriod.key}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setReportPeriod(nextVal);
                  if (nextVal.startsWith('fy:') && selectedFinancialYear !== 'all') {
                    setSelectedFinancialYear(nextVal.slice(3));
                  } else if (nextVal.startsWith('cal:') && selectedYear !== 'all') {
                    setSelectedYear(nextVal.slice(4));
                  }
                }}
                className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer pr-1"
              >
                <optgroup label="Financial Year (Apr-Mar)">
                  {availableFinancialYears.map((fy) => (
                    <option key={`fy:${fy}`} value={`fy:${fy}`}>
                      FY {fy} (Apr-Mar)
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Calendar Year (Jan-Dec)">
                  {availableYears.map((yr) => (
                    <option key={`cal:${yr}`} value={`cal:${yr}`}>
                      {yr}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <button
              onClick={handleExportLeadOwnerCsv}
              disabled={leadOwnerYearlyReport.batchCount === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold rounded-2xl transition-all shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Program Scorecards Strip: TASC Essentials & TASC Advanced Only */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Scorecard 1: TASC Essentials */}
          <div
            className={`p-5 rounded-2xl border border-slate-200/80 bg-slate-50/40 flex flex-col justify-between gap-3.5 transition-opacity ${
              leadOwnerYearlyReport.essentialsCard.active ? 'opacity-100' : 'opacity-45'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-baseline gap-2">
                  <h4 className="text-sm font-extrabold text-slate-950">TASC Essentials</h4>
                  <span className="text-xs font-medium text-slate-500">
                    Part I–II
                    {yearlyTrackFilter === 'essentials'
                      ? ' · Weekday'
                      : yearlyTrackFilter === 'weekend'
                      ? ' · Weekend'
                      : ''}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {leadOwnerYearlyReport.essentialsCard.cohortCount}{' '}
                  {leadOwnerYearlyReport.essentialsCard.cohortCount === 1 ? 'cohort' : 'cohorts'} ·{' '}
                  {activeReportPeriod.label}
                </p>
              </div>
              <span
                className={`text-sm font-extrabold font-mono tabular-nums ${
                  leadOwnerYearlyReport.essentialsCard.pct >= 100
                    ? 'text-emerald-600'
                    : leadOwnerYearlyReport.essentialsCard.pct >= 75
                    ? 'text-blue-600'
                    : 'text-amber-600'
                }`}
              >
                {leadOwnerYearlyReport.essentialsCard.pct}%
              </span>
            </div>

            <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-3xl font-black text-slate-950">
                <NumberTicker value={leadOwnerYearlyReport.essentialsCard.enrolled} className="text-slate-950 font-mono tracking-normal" />
              </span>
              <span className="text-xs font-bold text-slate-400">
                / {leadOwnerYearlyReport.essentialsCard.target} seats
              </span>
            </div>

            <div className="space-y-2">
              <div className="w-full bg-slate-200/70 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    leadOwnerYearlyReport.essentialsCard.pct >= 100
                      ? 'bg-emerald-500'
                      : leadOwnerYearlyReport.essentialsCard.pct >= 75
                      ? 'bg-blue-600'
                      : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, leadOwnerYearlyReport.essentialsCard.pct)}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600">
                <span>
                  <span className="font-semibold text-emerald-700">
                    Mktg: {leadOwnerYearlyReport.essentialsCard.marketing}
                  </span>{' '}
                  · Non-Mktg: {leadOwnerYearlyReport.essentialsCard.nonMarketing}
                </span>
                <span className="text-slate-500">
                  Wkdy: {leadOwnerYearlyReport.essentialsCard.weekdayEnrolled}/
                  {leadOwnerYearlyReport.essentialsCard.weekdayTarget} · Wknd:{' '}
                  {leadOwnerYearlyReport.essentialsCard.weekendEnrolled}/
                  {leadOwnerYearlyReport.essentialsCard.weekendTarget}
                </span>
              </div>

              {leadOwnerYearlyReport.coreRows.length > 0 && (
                <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-500">
                    Owners ({leadOwnerYearlyReport.essentialsCard.weekdayOwnerTarget} Ess ·{' '}
                    {leadOwnerYearlyReport.essentialsCard.weekendOwnerTarget} Wknd)
                  </span>
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono tabular-nums">
                    {leadOwnerYearlyReport.coreRows.map((r) => (
                      <span key={r.owner} className="text-slate-700">
                        <span className="font-sans font-semibold text-slate-500">{r.owner}:</span>{' '}
                        <strong className="text-slate-950">{r.essWeekdayTotal}</strong>
                        <span className="text-slate-400">/{r.essWeekdayTarget ?? 0}</span>
                        {(r.essWeekendTarget ?? 0) > 0 && (
                          <span className="text-slate-500">
                            {' '}
                            + {r.essWeekendTotal}
                            <span className="text-slate-400">/{r.essWeekendTarget}</span>
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Scorecard 2: TASC Advanced */}
          <div
            className={`p-5 rounded-2xl border border-slate-200/80 bg-slate-50/40 flex flex-col justify-between gap-3.5 transition-opacity ${
              leadOwnerYearlyReport.advancedCard.active ? 'opacity-100' : 'opacity-45'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-baseline gap-2">
                  <h4 className="text-sm font-extrabold text-slate-950">TASC Advanced</h4>
                  <span className="text-xs font-medium text-slate-500">
                    Part III–IV ({leadOwnerYearlyReport.advancedCard.ownerTarget}/owner)
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {leadOwnerYearlyReport.advancedCard.cohortCount}{' '}
                  {leadOwnerYearlyReport.advancedCard.cohortCount === 1 ? 'cohort' : 'cohorts'} ·{' '}
                  {activeReportPeriod.label}
                </p>
              </div>
              <span
                className={`text-sm font-extrabold font-mono tabular-nums ${
                  leadOwnerYearlyReport.advancedCard.pct >= 100
                    ? 'text-emerald-600'
                    : leadOwnerYearlyReport.advancedCard.pct >= 75
                    ? 'text-indigo-600'
                    : 'text-amber-600'
                }`}
              >
                {leadOwnerYearlyReport.advancedCard.pct}%
              </span>
            </div>

            <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-3xl font-black text-slate-950">
                <NumberTicker value={leadOwnerYearlyReport.advancedCard.enrolled} className="text-slate-950 font-mono tracking-normal" />
              </span>
              <span className="text-xs font-bold text-slate-400">
                / {leadOwnerYearlyReport.advancedCard.target} seats
              </span>
            </div>

            <div className="space-y-2">
              <div className="w-full bg-slate-200/70 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    leadOwnerYearlyReport.advancedCard.pct >= 100
                      ? 'bg-emerald-500'
                      : leadOwnerYearlyReport.advancedCard.pct >= 75
                      ? 'bg-indigo-600'
                      : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, leadOwnerYearlyReport.advancedCard.pct)}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600">
                <span>
                  <span className="font-semibold text-emerald-700">
                    Mktg: {leadOwnerYearlyReport.advancedCard.marketing}
                  </span>{' '}
                  · Non-Mktg: {leadOwnerYearlyReport.advancedCard.nonMarketing}
                </span>
                <span className="text-slate-500">
                  {leadOwnerYearlyReport.advancedCard.cohorts.length > 0
                    ? leadOwnerYearlyReport.advancedCard.cohorts
                        .map((c) => `${c.shortLabel}: ${c.enrolled}/${c.target}`)
                        .join(' · ')
                    : 'No cohorts in scope'}
                </span>
              </div>

              {leadOwnerYearlyReport.coreRows.length > 0 && (
                <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-500">Owners</span>
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono tabular-nums">
                    {leadOwnerYearlyReport.coreRows.map((r) => (
                      <span key={r.owner} className="text-slate-700">
                        <span className="font-sans font-semibold text-slate-500">{r.owner}:</span>{' '}
                        <strong className="text-slate-950">{r.advTotal}</strong>
                        <span className="text-slate-400">/{r.advTarget ?? 0}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Lead Owner × Batch Matrix Table */}
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                <th className="pb-3 pr-4">Lead Owner</th>
                <th className="pb-3 px-3 text-center">Marketing</th>
                <th className="pb-3 px-3 text-center">Non-Mktg</th>
                {yearlyReportBatches.map((batch) => {
                  const monthNum = parseInt(batch.startDate?.split('-')[1] || '0');
                  const monthLabel =
                    monthNum >= 1 && monthNum <= 12
                      ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
                          monthNum - 1
                        ]
                      : '';
                  return (
                    <th key={batch.key} className="pb-3 px-2.5 text-center">
                      <div className="text-slate-700 font-extrabold flex items-center justify-center gap-1">
                        <span>{batch.label}</span>
                        {batch.isWeekend && (
                          <span className="text-[8px] font-extrabold uppercase px-1 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200">
                            Wknd
                          </span>
                        )}
                        {batch.isAdvanced && (
                          <span className="text-[8px] font-extrabold uppercase px-1 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Adv
                          </span>
                        )}
                      </div>
                      {monthLabel && <div className="text-[9px] text-slate-400 font-semibold">{monthLabel}</div>}
                    </th>
                  );
                })}
                <th className="pb-3 px-3 text-center">Year Total</th>
                <th className="pb-3 px-3 text-center">Target Progress</th>
                <th className="pb-3 pl-3 text-right">Share / Avg</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700 font-semibold">
              {yearlyReportBatches.length === 0 ? (
                <tr>
                  <td
                    colSpan={6 + yearlyReportBatches.length}
                    className="py-10 text-center text-slate-400 italic font-normal"
                  >
                    No cohorts found for {activeReportPeriod.label} with the current filters
                  </td>
                </tr>
              ) : (
                leadOwnerYearlyReport.rows.map((row) => {
                  const isExpanded = expandedOwnerNames.includes(row.owner);
                  const toggleOwner = () => {
                    setExpandedOwnerNames((prev) =>
                      prev.includes(row.owner) ? prev.filter((n) => n !== row.owner) : [...prev, row.owner]
                    );
                  };

                  return (
                    <React.Fragment key={row.owner}>
                      <tr
                        onClick={toggleOwner}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                      >
                        <td className="py-3.5 pr-4">
                          <div className="flex items-center gap-2.5">
                            <span className="p-1 rounded-md bg-slate-50 group-hover:bg-blue-50 text-slate-400 group-hover:text-blue-600 transition-colors">
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </span>
                            <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-700 font-extrabold text-[11px] flex items-center justify-center">
                              {row.owner.charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                <span>{row.owner}</span>
                                {row.isCore && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-100">
                                    Core
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-center font-mono">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[11px] font-bold rounded-lg border border-emerald-100">
                            {row.marketingCount}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 text-center font-mono">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 bg-slate-100 text-slate-600 text-[11px] font-bold rounded-lg border border-slate-200">
                            {row.nonMarketingCount}
                          </span>
                        </td>

                        {yearlyReportBatches.map((batch) => {
                          const count = row.batchCounts[batch.key] || 0;
                          const batchTarget = row.isCore
                            ? getOwnerBatchTarget(batch.id, batch.programCategory)
                            : null;
                          const batchPct = batchTarget ? Math.round((count / batchTarget) * 100) : null;

                          if (!row.isCore || batchTarget === null) {
                            return (
                              <td key={batch.key} className="py-3.5 px-2.5 text-center font-mono">
                                {count === 0 ? (
                                  <span className="text-slate-300 font-normal">0</span>
                                ) : (
                                  <span className="text-slate-800 font-bold">{count}</span>
                                )}
                              </td>
                            );
                          }

                          return (
                            <td key={batch.key} className="py-3.5 px-2 text-center font-mono">
                              <div className="inline-flex flex-col items-center gap-0.5">
                                <span
                                  className={`inline-flex items-baseline justify-center px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                    count >= batchTarget
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : count >= Math.ceil(batchTarget * 0.66)
                                      ? 'bg-blue-50/70 text-blue-700 border-blue-100'
                                      : count > 0
                                      ? 'bg-amber-50/70 text-amber-700 border-amber-100'
                                      : 'bg-slate-50 text-slate-400 border-slate-100'
                                  }`}
                                >
                                  <span>{count}</span>
                                  <span className="text-[9px] font-semibold opacity-70 ml-0.5">/{batchTarget}</span>
                                </span>
                                <span
                                  className={`text-[9px] font-bold ${
                                    (batchPct ?? 0) >= 100
                                      ? 'text-emerald-600'
                                      : (batchPct ?? 0) >= 67
                                      ? 'text-blue-600'
                                      : count > 0
                                      ? 'text-amber-600'
                                      : 'text-slate-300'
                                  }`}
                                >
                                  {batchPct}%
                                </span>
                              </div>
                            </td>
                          );
                        })}

                        <td className="py-3.5 px-3 text-center font-mono">
                          <span className="inline-flex items-center justify-center px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-black rounded-lg border border-blue-100">
                            {row.total}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          {row.target !== null && row.targetPct !== null ? (
                            <div className="flex flex-col items-center gap-1 min-w-[140px]">
                              <span className="text-[11px] font-bold text-slate-800 font-mono tabular-nums">
                                {row.total} / {row.target}{' '}
                                <span
                                  className={
                                    row.targetPct >= 100
                                      ? 'text-emerald-600'
                                      : row.targetPct >= 75
                                      ? 'text-blue-600'
                                      : 'text-amber-600'
                                  }
                                >
                                  ({row.targetPct}%)
                                </span>
                              </span>
                              <div className="w-24 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    row.targetPct >= 100
                                      ? 'bg-emerald-500'
                                      : row.targetPct >= 75
                                      ? 'bg-blue-500'
                                      : 'bg-amber-500'
                                  }`}
                                  style={{ width: `${Math.min(100, row.targetPct)}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                {[
                                  (row.essWeekdayTarget ?? 0) > 0 || row.essWeekdayTotal > 0
                                    ? `Ess ${row.essWeekdayTotal}/${row.essWeekdayTarget ?? 0}`
                                    : null,
                                  (row.advTarget ?? 0) > 0 || row.advTotal > 0
                                    ? `Adv ${row.advTotal}/${row.advTarget ?? 0}`
                                    : null,
                                  (row.essWeekendTarget ?? 0) > 0 || row.essWeekendTotal > 0
                                    ? `Wknd ${row.essWeekendTotal}/${row.essWeekendTarget ?? 0}`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[10px] font-semibold text-slate-400">Support / Other</span>
                          )}
                        </td>

                        <td className="py-3.5 pl-3 text-right font-mono">
                          <div className="flex flex-col items-end">
                            <span className="font-bold text-slate-900">{row.sharePct.toFixed(1)}%</span>
                            <span className="text-[10px] text-slate-400 font-semibold">
                              {row.avgPerBatch.toFixed(1)} / batch
                            </span>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/50">
                          <td
                            colSpan={6 + yearlyReportBatches.length}
                            className="p-4 sm:p-5 border-t border-slate-200/80"
                          >
                            <motion.div
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="bg-white border border-slate-200/80 rounded-2xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5"
                            >
                              {/* Batch Trajectory with Target Comparison */}
                              <div className="lg:col-span-7 space-y-3">
                                <div className="flex items-center justify-between">
                                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                    <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                                    {row.owner} — {activeReportPeriod.label} Batch-Wise Target Comparison
                                  </h4>
                                  {row.isCore && (
                                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                                      {isAdvancedProgram(
                                        selectedProgramCategory !== 'all' ? selectedProgramCategory : undefined
                                      )
                                        ? 'TASC Advanced Target: 7 / batch'
                                        : selectedSchedule === 'weekend'
                                        ? 'Weekend Target: 6 / batch'
                                        : selectedSchedule === 'weekday'
                                        ? 'Weekday Target: 12 / batch'
                                        : 'Target: 12 (Wkdy) / 6 (Wknd) / 7 (Adv)'}
                                    </span>
                                  )}
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                  {yearlyReportBatches.map((batch) => {
                                    const done = row.batchCounts[batch.key] || 0;
                                    const weekend = batch.isWeekend;
                                    const target = row.isCore
                                      ? getOwnerBatchTarget(batch.id, batch.programCategory)
                                      : null;
                                    const pct = target ? Math.round((done / target) * 100) : null;
                                    const diff = target !== null ? done - target : null;
                                    const fillPct = target
                                      ? Math.min(100, pct ?? 0)
                                      : row.total > 0
                                      ? Math.min(100, Math.round((done / row.total) * 100))
                                      : 0;

                                    return (
                                      <div
                                        key={batch.key}
                                        className={`border rounded-xl p-3 flex flex-col justify-between transition-colors ${
                                          row.isCore && target !== null && done >= target
                                            ? 'bg-emerald-50/40 border-emerald-200/80'
                                            : batch.isAdvanced
                                            ? 'bg-indigo-50/30 border-indigo-200/70'
                                            : weekend
                                            ? 'bg-violet-50/30 border-violet-200/70'
                                            : 'bg-slate-50/80 border-slate-100'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1 flex-wrap">
                                            <span>{batch.displayName}</span>
                                            {batch.startDate && (
                                              <span className="text-[9px] font-semibold text-slate-400">
                                                (
                                                {
                                                  [
                                                    'Jan',
                                                    'Feb',
                                                    'Mar',
                                                    'Apr',
                                                    'May',
                                                    'Jun',
                                                    'Jul',
                                                    'Aug',
                                                    'Sep',
                                                    'Oct',
                                                    'Nov',
                                                    'Dec',
                                                  ][parseInt(batch.startDate.split('-')[1] || '0', 10) - 1]
                                                }
                                                )
                                              </span>
                                            )}
                                            {weekend && (
                                              <span className="text-[8px] uppercase font-extrabold px-1 py-0.5 rounded bg-violet-100 text-violet-700">
                                                Wknd
                                              </span>
                                            )}
                                            {batch.isAdvanced && (
                                              <span className="text-[8px] uppercase font-extrabold px-1 py-0.5 rounded bg-indigo-100 text-indigo-700">
                                                Adv
                                              </span>
                                            )}
                                          </span>
                                          {pct !== null ? (
                                            <span
                                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                                                pct >= 100
                                                  ? 'bg-emerald-100 text-emerald-700'
                                                  : pct >= 67
                                                  ? 'bg-blue-100 text-blue-700'
                                                  : done > 0
                                                  ? 'bg-amber-100 text-amber-700'
                                                  : 'bg-slate-200/70 text-slate-500'
                                              }`}
                                            >
                                              {pct}%
                                            </span>
                                          ) : null}
                                        </div>

                                        {target !== null ? (
                                          <div className="mt-2 space-y-1.5">
                                            <div className="flex items-center justify-between text-[11px]">
                                              <span className="text-slate-500 font-semibold">
                                                Done:{' '}
                                                <span className="font-mono font-black text-slate-900">{done}</span>
                                              </span>
                                              <span className="text-slate-500 font-semibold">
                                                Target:{' '}
                                                <span className="font-mono font-bold text-slate-700">{target}</span>
                                              </span>
                                            </div>
                                            <div className="w-full bg-slate-200/70 h-1.5 rounded-full overflow-hidden">
                                              <div
                                                className={`h-full rounded-full transition-all duration-300 ${
                                                  done >= target
                                                    ? 'bg-emerald-500'
                                                    : done >= Math.ceil(target * 0.66)
                                                    ? 'bg-blue-500'
                                                    : done > 0
                                                    ? 'bg-amber-500'
                                                    : 'bg-slate-300'
                                                }`}
                                                style={{ width: `${fillPct}%` }}
                                              />
                                            </div>
                                            <div className="text-[10px] font-bold text-right">
                                              {diff !== null && diff > 0 ? (
                                                <span className="text-emerald-600">+{diff} above target</span>
                                              ) : diff === 0 ? (
                                                <span className="text-emerald-600">Target met</span>
                                              ) : (
                                                <span className="text-slate-400">{Math.abs(diff ?? 0)} to target</span>
                                              )}
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="mt-2 space-y-1.5">
                                            <div className="flex items-center justify-between text-[11px]">
                                              <span className="text-slate-500 font-semibold">Done</span>
                                              <span className="font-mono font-black text-slate-900">{done}</span>
                                            </div>
                                            <div className="w-full bg-slate-200/70 h-1.5 rounded-full overflow-hidden">
                                              <div
                                                className="h-full rounded-full bg-blue-500"
                                                style={{ width: `${fillPct}%` }}
                                              />
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Lead Source Mix */}
                              <div className="lg:col-span-5 space-y-3 border-t lg:border-t-0 lg:border-l border-slate-100 pt-4 lg:pt-0 lg:pl-5">
                                <div className="flex items-center justify-between">
                                  <h4 className="text-xs font-black text-slate-900">Lead Source Mix</h4>
                                  <span className="text-[10px] font-bold text-slate-400">
                                    {row.total} total enrollments
                                  </span>
                                </div>

                                {row.sources.length === 0 ? (
                                  <p className="text-xs text-slate-400 italic">No enrollments recorded</p>
                                ) : (
                                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                                    {row.sources.map((src) => {
                                      const srcPct = row.total > 0 ? Math.round((src.count / row.total) * 100) : 0;
                                      return (
                                        <div key={src.name} className="space-y-1">
                                          <div className="flex items-center justify-between text-[11px]">
                                            <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                                              <span
                                                className={`w-1.5 h-1.5 rounded-full ${
                                                  src.isMarketing ? 'bg-emerald-500' : 'bg-slate-400'
                                                }`}
                                              />
                                              {src.name}
                                            </span>
                                            <span className="font-mono font-bold text-slate-900">
                                              {src.count}{' '}
                                              <span className="text-[10px] text-slate-400 font-semibold">
                                                ({srcPct}%)
                                              </span>
                                            </span>
                                          </div>
                                          <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                            <div
                                              className={`h-full rounded-full ${
                                                src.isMarketing ? 'bg-emerald-500' : 'bg-slate-400'
                                              }`}
                                              style={{ width: `${srcPct}%` }}
                                            />
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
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
            {yearlyReportBatches.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50/70 text-xs font-extrabold text-slate-900">
                  <td className="py-3.5 pr-4 rounded-bl-xl">Yearly Total ({activeReportPeriod.label})</td>
                  <td className="py-3.5 px-3 text-center font-mono text-emerald-700">
                    {leadOwnerYearlyReport.totalMarketing}
                  </td>
                  <td className="py-3.5 px-3 text-center font-mono text-slate-600">
                    {leadOwnerYearlyReport.totalNonMarketing}
                  </td>
                  {yearlyReportBatches.map((batch) => {
                    const batchTotal = leadOwnerYearlyReport.columnBatchTotals[batch.key] || 0;
                    const batchTarget = getBatchCapacityTarget(batch.id, batch.programCategory);
                    const batchPct = Math.round((batchTotal / batchTarget) * 100);
                    return (
                      <td key={batch.key} className="py-3.5 px-2 text-center font-mono">
                        <div className="text-slate-900 font-extrabold">
                          {batchTotal}
                          <span className="text-[10px] font-semibold text-slate-400">/{batchTarget}</span>
                        </div>
                        <div
                          className={`text-[9px] font-bold ${
                            batchPct >= 100
                              ? 'text-emerald-600'
                              : batchPct >= 75
                              ? 'text-blue-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {batchPct}%
                        </div>
                      </td>
                    );
                  })}
                  <td className="py-3.5 px-3 text-center font-mono text-blue-700">
                    {leadOwnerYearlyReport.yearlyTotal}
                  </td>
                  <td className="py-3.5 px-3 text-center font-mono tabular-nums text-slate-700">
                    <div>
                      {leadOwnerYearlyReport.yearlyTotal} / {leadOwnerYearlyReport.totalCoreTarget} (
                      {leadOwnerYearlyReport.totalCoreTarget > 0
                        ? Math.round((leadOwnerYearlyReport.yearlyTotal / leadOwnerYearlyReport.totalCoreTarget) * 100)
                        : 0}
                      %)
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 whitespace-nowrap mt-0.5">
                      {[
                        leadOwnerYearlyReport.essentialsCard.weekdayTarget > 0 ||
                        leadOwnerYearlyReport.essentialsCard.weekdayEnrolled > 0
                          ? `Ess ${leadOwnerYearlyReport.essentialsCard.weekdayEnrolled}/${leadOwnerYearlyReport.essentialsCard.weekdayTarget}`
                          : null,
                        leadOwnerYearlyReport.advancedCard.target > 0 ||
                        leadOwnerYearlyReport.advancedCard.enrolled > 0
                          ? `Adv ${leadOwnerYearlyReport.advancedCard.enrolled}/${leadOwnerYearlyReport.advancedCard.target}`
                          : null,
                        leadOwnerYearlyReport.essentialsCard.weekendTarget > 0 ||
                        leadOwnerYearlyReport.essentialsCard.weekendEnrolled > 0
                          ? `Wknd ${leadOwnerYearlyReport.essentialsCard.weekendEnrolled}/${leadOwnerYearlyReport.essentialsCard.weekendTarget}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </td>
                  <td className="py-3.5 pl-3 text-right font-mono rounded-br-xl">
                    <div>{leadOwnerYearlyReport.yearlyTotal > 0 ? '100.0%' : '0.0%'}</div>
                    <div className="text-[10px] text-slate-400 font-semibold">
                      {leadOwnerYearlyReport.batchCount > 0
                        ? (leadOwnerYearlyReport.yearlyTotal / leadOwnerYearlyReport.batchCount).toFixed(1)
                        : '0.0'}{' '}
                      / batch
                    </div>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </motion.div>

      {/* Section 3: FY 2026-27 TASC Team Target Dashboard & Individual Annual Targets */}
      <TeamTargetsDashboard currentUser={currentUser} compactHeader />
    </div>
  );
}
