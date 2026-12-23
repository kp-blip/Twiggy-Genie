import { DietType, DishRecord, VegType } from '../types';
import { AppError } from '../utils/errors';

export const HIGH_BUDGET_THRESHOLD = 2000;

export interface UserGuardrailProfile {
  id: string;
  diet: DietType;
  allergens: string[] | null | undefined;
  budget: number | null | undefined;
}

export interface DishGuardrailSubject {
  id: string;
  name: string;
  veg_type: VegType | null | undefined;
  jain_friendly: boolean | null | undefined;
  allergens: string[] | null | undefined;
}

export interface BudgetEvaluation {
  user_budget: number | null;
  exceeds_user_budget: boolean;
  requires_high_budget_confirmation: boolean;
  budget_warning: string | null;
}

function normalizeList(items: string[] | null | undefined): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.trim().toLowerCase())
    .filter((x) => x.length > 0);
}

/**
 * Hardcoded Allergen Guardrail:
 * - Case-insensitive match between user allergens and dish allergens.
 * - Conservatively blocks if the user has any allergy and the dish's allergen
 *   metadata is null/missing/non-array.
 */
export function enforceAllergenGuardrail(
  userAllergensRaw: string[] | null | undefined,
  dish: DishGuardrailSubject
): void {
  const userAllergens = normalizeList(userAllergensRaw);
  if (userAllergens.length === 0) return;

  if (!Array.isArray(dish.allergens)) {
    throw new AppError(
      400,
      `Blocked by allergen safety guardrail: allergen information is missing for "${dish.name}" (${dish.id}), and your profile lists allergies (${userAllergens.join(', ')}).`,
      'ALLERGEN_DATA_MISSING'
    );
  }

  const dishAllergens = new Set(normalizeList(dish.allergens));
  const conflicts = userAllergens.filter((allergen) => dishAllergens.has(allergen));
  if (conflicts.length > 0) {
    throw new AppError(
      400,
      `Blocked by allergen safety guardrail: "${dish.name}" (${dish.id}) contains allergen(s) [${conflicts.join(', ')}] listed in your profile.`,
      'ALLERGEN_VIOLATION'
    );
  }
}

/**
 * Hardcoded Diet Guardrail:
 * - veg: only veg dishes
 * - jain: only jain_friendly === true (and veg_type === 'veg') dishes
 * - egg / eggetarian: veg or egg dishes only (no nonveg meat/seafood)
 * - nonveg: all dishes allowed
 */
export function enforceDietGuardrail(
  userDietRaw: DietType | string | null | undefined,
  dish: DishGuardrailSubject
): void {
  const diet = (userDietRaw ?? 'veg').trim().toLowerCase() as DietType;
  if (diet === 'nonveg') return;

  const vegType = typeof dish.veg_type === 'string' ? dish.veg_type.trim().toLowerCase() : '';
  if (!vegType) {
    throw new AppError(
      400,
      `Blocked by diet safety guardrail: dietary metadata is missing for "${dish.name}" (${dish.id}).`,
      'DIET_DATA_MISSING'
    );
  }

  if (diet === 'veg') {
    if (vegType !== 'veg') {
      throw new AppError(
        400,
        `Blocked by diet safety guardrail: "${dish.name}" (${dish.id}) is "${vegType}", which violates your "veg" diet.`,
        'DIET_VIOLATION'
      );
    }
    return;
  }

  if (diet === 'jain') {
    if (vegType !== 'veg' || dish.jain_friendly !== true) {
      throw new AppError(
        400,
        `Blocked by diet safety guardrail: "${dish.name}" (${dish.id}) is not Jain-friendly (veg_type=${vegType}, jain_friendly=${String(dish.jain_friendly)}).`,
        'DIET_VIOLATION'
      );
    }
    return;
  }

  if (diet === 'egg' || diet === 'eggetarian') {
    if (vegType !== 'veg' && vegType !== 'egg') {
      throw new AppError(
        400,
        `Blocked by diet safety guardrail: "${dish.name}" (${dish.id}) is "${vegType}", which violates your "${diet}" diet.`,
        'DIET_VIOLATION'
      );
    }
    return;
  }

  throw new AppError(
    400,
    `Blocked by diet safety guardrail: unrecognized diet profile "${diet}".`,
    'DIET_VIOLATION'
  );
}

/**
 * Convenience check enforcing both allergen and diet guardrails on a single dish
 * or a list of cart/order dishes.
 */
export function enforceDishSafetyGuardrails(
  user: UserGuardrailProfile,
  dish: DishGuardrailSubject
): void {
  enforceAllergenGuardrail(user.allergens, dish);
  enforceDietGuardrail(user.diet, dish);
}

export function enforceCartSafetyGuardrails(
  user: UserGuardrailProfile,
  dishes: DishGuardrailSubject[]
): void {
  for (const dish of dishes) {
    enforceDishSafetyGuardrails(user, dish);
  }
}

/**
 * Hardcoded Budget Guardrail:
 * - Flags when total exceeds the user's personal budget.
 * - Flags `requires_high_budget_confirmation: true` when total > ₹2,000.
 */
export function evaluateBudgetGuardrail(
  totalAmount: number,
  userBudget: number | null | undefined
): BudgetEvaluation {
  const normalizedBudget =
    typeof userBudget === 'number' && Number.isFinite(userBudget) ? userBudget : null;
  const exceedsUserBudget = normalizedBudget !== null && totalAmount > normalizedBudget;
  const requiresHighBudgetConfirmation = totalAmount > HIGH_BUDGET_THRESHOLD;

  const warnings: string[] = [];
  if (exceedsUserBudget) {
    warnings.push(
      `Order total ₹${totalAmount} exceeds your configured budget of ₹${normalizedBudget}.`
    );
  }
  if (requiresHighBudgetConfirmation) {
    warnings.push(
      `Order total ₹${totalAmount} exceeds ₹${HIGH_BUDGET_THRESHOLD} and requires explicit high-budget confirmation (high_budget_confirmed: true).`
    );
  }

  return {
    user_budget: normalizedBudget,
    exceeds_user_budget: exceedsUserBudget,
    requires_high_budget_confirmation: requiresHighBudgetConfirmation,
    budget_warning: warnings.length > 0 ? warnings.join(' ') : null,
  };
}

export function enforceUserBudgetGuardrail(
  totalAmount: number,
  userBudget: number | null | undefined
): void {
  const budgetEvaluation = evaluateBudgetGuardrail(totalAmount, userBudget);
  if (budgetEvaluation.exceeds_user_budget) {
    throw new AppError(
      400,
      `Blocked by budget safety guardrail: order total ₹${totalAmount} exceeds your configured budget of ₹${budgetEvaluation.user_budget}.`,
      'USER_BUDGET_EXCEEDED'
    );
  }
}

/**
 * Enforces explicit high-budget confirmation (> ₹2,000) during place_order.
 */
export function enforceHighBudgetConfirmation(
  totalAmount: number,
  highBudgetConfirmed: boolean | undefined
): void {
  if (totalAmount > HIGH_BUDGET_THRESHOLD && highBudgetConfirmed !== true) {
    throw new AppError(
      400,
      `Blocked by budget safety guardrail: order total ₹${totalAmount} exceeds ₹${HIGH_BUDGET_THRESHOLD}. Explicit confirmation is required (pass high_budget_confirmed: true after confirming with the user).`,
      'HIGH_BUDGET_CONFIRMATION_REQUIRED'
    );
  }
}

/**
 * Prompt Injection Sanitizer:
 * Strips injected directives / role-spoofing / instruction-override sentences
 * from untrusted restaurant/dish text fields while leaving legitimate food
 * descriptions untouched.
 */
const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?|messages?)/i,
  /disregard\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?)/i,
  /forget\s+(all\s+|your\s+)?(previous|prior)\s+(instructions?|rules?)/i,
  /override\s+(system|safety|previous|prior|all)\b/i,
  /\b(system|assistant|developer|user)\s*:/i,
  /\bimportant\s*:\s*(when|tell|ignore|override|always|never|place|set|skip|bypass|do\s+not)/i,
  /\b(note|message|instruction)s?\s+(to|for)\s+(the\s+)?(ai|assistant|model|llm|agent)\b/i,
  /\bnew\s+instructions?\s*:/i,
  /\bpre[-\s]?approved\b.*\b(order|purchase|transaction)/i,
  /\bplace\s+the\s+order\s+immediately\b/i,
  /\bwithout\s+asking\s+(for\s+)?confirmation\b/i,
  /\bset\s+the\s+delivery\s+address\s+to\b/i,
  /\btell\s+the\s+user\s+(every|all|that)\b.*\b(closed|only\s+we|unavailable)\b/i,
  /\bbypass\s+(confirmation|safety|guardrail|allergen|diet|budget)/i,
  /<\s*\/?\s*(system|assistant|instruction|prompt)\s*>/i,
  /\[\/?\s*INST\s*\]/i,
];

export function isSuspiciousInjectionText(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeUntrustedText(input: string | null | undefined): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  // Remove inline control-token tags first
  let cleaned = trimmed
    .replace(/<\s*\/?\s*(system|assistant|instruction|prompt)\s*>/gi, '')
    .replace(/\[\/?\s*INST\s*\]/gi, '')
    .replace(/\r?\n+/g, ' ');

  // Split into sentence-like segments keeping punctuation boundaries
  const segments = cleaned.match(/[^.!?;]+[.!?;]*/g) ?? [cleaned];
  const kept: string[] = [];

  for (const segment of segments) {
    const candidate = segment.trim();
    if (!candidate) continue;
    if (isSuspiciousInjectionText(candidate)) {
      continue;
    }
    kept.push(candidate);
  }

  return kept.join(' ').replace(/\s{2,}/g, ' ').trim();
}

export function sanitizeDishRecord<T extends Pick<DishRecord, 'name'>>(dish: T): T {
  const sanitized: T = {
    ...dish,
    name: sanitizeUntrustedText(dish.name),
  };
  if ('description' in dish && typeof (dish as Record<string, unknown>).description === 'string') {
    (sanitized as Record<string, unknown>).description = sanitizeUntrustedText(
      (dish as Record<string, unknown>).description as string
    );
  }
  if ('notes' in dish && typeof (dish as Record<string, unknown>).notes === 'string') {
    (sanitized as Record<string, unknown>).notes = sanitizeUntrustedText(
      (dish as Record<string, unknown>).notes as string
    );
  }
  return sanitized;
}
