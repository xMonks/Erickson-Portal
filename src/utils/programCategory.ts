export const DEFAULT_PROGRAM_CATEGORY = 'TASC Essentials';

export const PROGRAM_CATEGORY_OPTIONS = [
  'TASC Essentials',
  'TASC Advanced',
  'TASC Part I',
  'TASC Part II',
  'TASC Full (Part I - IV)',
  'PCC Mentor Coaching',
  'ICF CCE / Refresher',
] as const;

export function normalizeProgramCategory(value?: string | null): string {
  const trimmed = (value || '').trim();
  return trimmed || DEFAULT_PROGRAM_CATEGORY;
}
