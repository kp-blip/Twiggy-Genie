import { DietType, UserProfile, UserRow } from '../types';

export const ALLOWED_DIETS: ReadonlySet<DietType> = new Set([
  'veg',
  'jain',
  'egg',
  'eggetarian',
  'nonveg',
]);

export function isValidEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= 254;
}

export function normalizeDiet(value: unknown): DietType | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase() as DietType;
  return ALLOWED_DIETS.has(normalized) ? normalized : null;
}

export function normalizeAllergens(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') return null;
    const normalized = item.trim().toLowerCase();
    if (normalized.length === 0) continue;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      cleaned.push(normalized);
    }
  }
  return cleaned;
}

export function normalizeOptionalString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeBudget(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0) {
    return undefined;
  }
  return parsed;
}

export function isValidBudgetInput(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && Number.isInteger(parsed) && parsed >= 0;
}

export function toPublicProfile(row: UserRow | UserProfile): UserProfile {
  return {
    id: row.id,
    email: row.email,
    city: row.city,
    address: row.address,
    diet: row.diet,
    allergens: Array.isArray(row.allergens) ? row.allergens : [],
    budget: row.budget,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
