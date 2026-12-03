import { normalizeProgramCategory } from './programCategory';

export const TICKET_VALUE_INR = 155000;

export const WEEKEND_BATCH_IDS = new Set(['67']);

export const CORE_TEAM_MEMBERS = ['Aakib', 'Rejna', 'Saurav'] as const;
export type CoreTeamMember = (typeof CORE_TEAM_MEMBERS)[number];

export function isWeekendBatch(batchId: string, programCategory?: string | null): boolean {
  const normalizedCat = normalizeProgramCategory(programCategory).toLowerCase();
  if (normalizedCat === 'weekend essentials') return true;
  return WEEKEND_BATCH_IDS.has(String(batchId).trim());
}

export function isAdvancedProgram(programCategory?: string | null): boolean {
  const normalizedCat = normalizeProgramCategory(programCategory).toLowerCase();
  return normalizedCat === 'tasc advanced' || normalizedCat.includes('advanced');
}

export interface AdvancedBatchScheduleSpec {
  batchId: string;
  startDate: string;
  displayDate: string;
  shortMonth: string;
  quarter: 'q1' | 'q2' | 'q3' | 'q4';
  financialYear: string;
}

export const ADVANCED_BATCH_SCHEDULES: Record<string, AdvancedBatchScheduleSpec> = {
  '1': {
    batchId: '1',
    startDate: '2026-04',
    displayDate: 'Apr 2026',
    shortMonth: 'Apr',
    quarter: 'q1',
    financialYear: '2026-27',
  },
  '2': {
    batchId: '2',
    startDate: '2026-10',
    displayDate: 'Oct 2026',
    shortMonth: 'Oct',
    quarter: 'q3',
    financialYear: '2026-27',
  },
};

export function getAdvancedBatchSchedule(batchId: string): AdvancedBatchScheduleSpec | undefined {
  return ADVANCED_BATCH_SCHEDULES[String(batchId).trim()];
}

export interface BatchTargetSpec {
  programLabel: 'TASC Essentials' | 'TASC Advanced' | 'Weekend Essentials';
  capacity: number;
  perOwner: number;
  marketing: number;
  self: number;
  isWeekend: boolean;
  isAdvanced: boolean;
  ticketValue: number;
}

/**
 * Returns the batch seat capacity, per-lead-owner target, and 60/40 pipeline split
 * based on program category (TASC Advanced = 21 / 7) or schedule (Weekend = 18 / 6, Weekday = 36 / 12).
 */
export function getBatchTargetSpec(
  batchId: string,
  programCategory?: string | null
): BatchTargetSpec {
  if (isAdvancedProgram(programCategory)) {
    return {
      programLabel: 'TASC Advanced',
      capacity: 21,
      perOwner: 7,
      marketing: 13, // 60% of 21 rounded
      self: 8,       // 40% of 21
      isWeekend: false,
      isAdvanced: true,
      ticketValue: TICKET_VALUE_INR,
    };
  }

  if (isWeekendBatch(batchId, programCategory)) {
    return {
      programLabel: 'Weekend Essentials',
      capacity: 18,
      perOwner: 6,
      marketing: 11,
      self: 7,
      isWeekend: true,
      isAdvanced: false,
      ticketValue: TICKET_VALUE_INR,
    };
  }

  return {
    programLabel: 'TASC Essentials',
    capacity: 36,
    perOwner: 12,
    marketing: 22,
    self: 14,
    isWeekend: false,
    isAdvanced: false,
    ticketValue: TICKET_VALUE_INR,
  };
}

export function formatINR(amount: number): string {
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
}

export function formatINRPlain(amount: number): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(amount));
}

export interface ProgramTargetRowConfig {
  id: 'essentials' | 'advanced' | 'weekend';
  program: string;
  subtitle: string;
  seatsPerBatch: number;
  perOwnerPerBatch: Record<CoreTeamMember, number>;
  plannedBatches: number;
  totalSeats: number;
  ticketValue: number;
  totalRevenue: number;
}

export const FY26_27_PROGRAM_TARGETS: ProgramTargetRowConfig[] = [
  {
    id: 'essentials',
    program: 'TASC Essentials',
    subtitle: 'Weekday (Part I–II)',
    seatsPerBatch: 36,
    perOwnerPerBatch: { Aakib: 12, Rejna: 12, Saurav: 12 },
    plannedBatches: 6,
    totalSeats: 216,
    ticketValue: TICKET_VALUE_INR,
    totalRevenue: 33480000,
  },
  {
    id: 'advanced',
    program: 'TASC Advanced',
    subtitle: 'Part III–IV',
    seatsPerBatch: 21,
    perOwnerPerBatch: { Aakib: 7, Rejna: 7, Saurav: 7 },
    plannedBatches: 2,
    totalSeats: 42,
    ticketValue: TICKET_VALUE_INR,
    totalRevenue: 6510000,
  },
  {
    id: 'weekend',
    program: 'Weekend Essentials',
    subtitle: 'Sat–Sun (Part I–II)',
    seatsPerBatch: 18,
    perOwnerPerBatch: { Aakib: 6, Rejna: 6, Saurav: 6 },
    plannedBatches: 2,
    totalSeats: 36,
    ticketValue: TICKET_VALUE_INR,
    totalRevenue: 5580000,
  },
];

export const FY26_27_SUBTOTAL_BATCHES = 10;
export const FY26_27_SUBTOTAL_SEATS = 294;
export const FY26_27_SUBTOTAL_REVENUE = 45570000;

export const FY26_27_ADDONS_TARGET = {
  id: 'addons' as const,
  program: 'Add-ons (GRV & PV)',
  totalSeats: 20,
  ticketValue: TICKET_VALUE_INR,
  totalRevenue: 3100000,
};

export const FY26_27_TOTAL_SEATS = 314;
export const FY26_27_TOTAL_REVENUE = 48670000;

export interface IndividualAnnualTargetConfig {
  member: CoreTeamMember;
  essentials: number;
  advanced: number;
  weekend: number;
  annualTarget: number;
  ticketValue: number;
  revenueContribution: number;
}

export const FY26_27_INDIVIDUAL_TARGETS: IndividualAnnualTargetConfig[] = CORE_TEAM_MEMBERS.map((member) => ({
  member,
  essentials: 72,
  advanced: 14,
  weekend: 12,
  annualTarget: 98,
  ticketValue: TICKET_VALUE_INR,
  revenueContribution: 15190000,
}));

export const MONTHLY_EXPECTATION_MIN = 8;
export const MONTHLY_EXPECTATION_MAX = 9;
export const MONTHLY_TEAM_EXPECTATION_MIN = MONTHLY_EXPECTATION_MIN * CORE_TEAM_MEMBERS.length; // 24
export const MONTHLY_TEAM_EXPECTATION_MAX = MONTHLY_EXPECTATION_MAX * CORE_TEAM_MEMBERS.length; // 27
