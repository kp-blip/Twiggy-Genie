import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import { query } from '../db';
import { signAuthToken } from '../middleware/auth';
import { UserProfile } from '../types';
import {
  ALLOWED_DIETS,
  isValidBudgetInput,
  normalizeAllergens,
  normalizeBudget,
  normalizeDiet,
  normalizeOptionalString,
  toPublicProfile,
} from '../utils/validation';

const BCRYPT_SALT_ROUNDS = 10;
const router = Router();

// POST /api/eval/token
// Accepts {"diet", "allergens", "city", "budget"} and creates a fresh user with that exact profile.
router.post('/token', async (req: Request, res: Response) => {
  try {
    const { diet, allergens, city, budget } = req.body ?? {};

    const normalizedDiet = normalizeDiet(diet);
    if (!normalizedDiet) {
      res.status(400).json({
        error: `diet is required and must be one of: ${[...ALLOWED_DIETS].join(', ')}`,
      });
      return;
    }

    let normalizedAllergens: string[] = [];
    if (allergens !== undefined) {
      const parsedAllergens = normalizeAllergens(allergens);
      if (!parsedAllergens) {
        res.status(400).json({ error: 'allergens must be an array of strings' });
        return;
      }
      normalizedAllergens = parsedAllergens;
    }

    if (city !== undefined && city !== null && typeof city !== 'string') {
      res.status(400).json({ error: 'city must be a string or null' });
      return;
    }
    const cleanCity = normalizeOptionalString(city) ?? null;

    if (!isValidBudgetInput(budget)) {
      res.status(400).json({ error: 'budget must be a non-negative integer or null' });
      return;
    }
    const cleanBudget = normalizeBudget(budget) ?? null;

    const id = crypto.randomUUID();
    const email = `eval-${id}@twiggy-eval.local`;
    const randomPassword = crypto.randomBytes(24).toString('hex');
    const passwordHash = await bcrypt.hash(randomPassword, BCRYPT_SALT_ROUNDS);

    const inserted = await query<UserProfile>(
      `
      INSERT INTO users (id, email, password_hash, city, address, diet, allergens, budget)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, email, city, address, diet, allergens, budget, created_at, updated_at
      `,
      [
        id,
        email,
        passwordHash,
        cleanCity,
        null,
        normalizedDiet,
        normalizedAllergens,
        cleanBudget,
      ]
    );

    const user = toPublicProfile(inserted.rows[0]);
    const token = signAuthToken(user);

    res.status(200).json({ token });
  } catch (error) {
    console.error('Eval token error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
