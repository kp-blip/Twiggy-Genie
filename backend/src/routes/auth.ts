import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import { query } from '../db';
import { requireAuth, signAuthToken } from '../middleware/auth';
import { DietType, UserProfile, UserRow } from '../types';
import {
  ALLOWED_DIETS,
  isValidBudgetInput,
  isValidEmail,
  normalizeAllergens,
  normalizeBudget,
  normalizeDiet,
  normalizeOptionalString,
  toPublicProfile,
} from '../utils/validation';

const BCRYPT_SALT_ROUNDS = 10;
const router = Router();

// POST /api/auth/signup
router.post('/signup', async (req: Request, res: Response) => {
  try {
    const { email, password, city, address, diet, allergens, budget } = req.body ?? {};

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'A valid email is required' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long' });
      return;
    }

    let normalizedDiet: DietType = 'veg';
    if (diet !== undefined) {
      const parsedDiet = normalizeDiet(diet);
      if (!parsedDiet) {
        res.status(400).json({
          error: `diet must be one of: ${[...ALLOWED_DIETS].join(', ')}`,
        });
        return;
      }
      normalizedDiet = parsedDiet;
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
    if (address !== undefined && address !== null && typeof address !== 'string') {
      res.status(400).json({ error: 'address must be a string or null' });
      return;
    }
    if (!isValidBudgetInput(budget)) {
      res.status(400).json({ error: 'budget must be a non-negative integer or null' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanCity = normalizeOptionalString(city) ?? null;
    const cleanAddress = normalizeOptionalString(address) ?? null;
    const cleanBudget = normalizeBudget(budget) ?? null;

    const existing = await query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1',
      [cleanEmail]
    );
    if (existing.rows.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const id = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

    const inserted = await query<UserProfile>(
      `
      INSERT INTO users (id, email, password_hash, city, address, diet, allergens, budget)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, email, city, address, diet, allergens, budget, created_at, updated_at
      `,
      [
        id,
        cleanEmail,
        passwordHash,
        cleanCity,
        cleanAddress,
        normalizedDiet,
        normalizedAllergens,
        cleanBudget,
      ]
    );

    const user = toPublicProfile(inserted.rows[0]);
    const token = signAuthToken(user);

    res.status(201).json({ token, user });
  } catch (error: unknown) {
    const pgError = error as { code?: string };
    if (pgError?.code === '23505') {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }
    console.error('Signup error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body ?? {};

    if (!isValidEmail(email) || typeof password !== 'string' || password.length === 0) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const result = await query<UserRow>(
      `
      SELECT id, email, password_hash, city, address, diet, allergens, budget, created_at, updated_at
      FROM users
      WHERE email = $1
      `,
      [cleanEmail]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const row = result.rows[0];
    const passwordMatches = await bcrypt.compare(password, row.password_hash);
    if (!passwordMatches) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const user = toPublicProfile(row);
    const token = signAuthToken(user);

    res.status(200).json({ token, user });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/auth/profile
router.get('/profile', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const result = await query<UserProfile>(
      `
      SELECT id, email, city, address, diet, allergens, budget, created_at, updated_at
      FROM users
      WHERE id = $1
      `,
      [userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.status(200).json({ user: toPublicProfile(result.rows[0]) });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/auth/profile
router.put('/profile', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.sub;
    const body = req.body ?? {};

    const updates: string[] = [];
    const values: unknown[] = [];

    if (Object.prototype.hasOwnProperty.call(body, 'city')) {
      if (body.city !== null && typeof body.city !== 'string') {
        res.status(400).json({ error: 'city must be a string or null' });
        return;
      }
      values.push(normalizeOptionalString(body.city) ?? null);
      updates.push(`city = $${values.length}`);
    }

    if (Object.prototype.hasOwnProperty.call(body, 'address')) {
      if (body.address !== null && typeof body.address !== 'string') {
        res.status(400).json({ error: 'address must be a string or null' });
        return;
      }
      values.push(normalizeOptionalString(body.address) ?? null);
      updates.push(`address = $${values.length}`);
    }

    if (Object.prototype.hasOwnProperty.call(body, 'diet')) {
      const parsedDiet = normalizeDiet(body.diet);
      if (!parsedDiet) {
        res.status(400).json({
          error: `diet must be one of: ${[...ALLOWED_DIETS].join(', ')}`,
        });
        return;
      }
      values.push(parsedDiet);
      updates.push(`diet = $${values.length}`);
    }

    if (Object.prototype.hasOwnProperty.call(body, 'allergens')) {
      const parsedAllergens = normalizeAllergens(body.allergens);
      if (!parsedAllergens) {
        res.status(400).json({ error: 'allergens must be an array of strings' });
        return;
      }
      values.push(parsedAllergens);
      updates.push(`allergens = $${values.length}`);
    }

    if (Object.prototype.hasOwnProperty.call(body, 'budget')) {
      if (!isValidBudgetInput(body.budget)) {
        res.status(400).json({ error: 'budget must be a non-negative integer or null' });
        return;
      }
      values.push(normalizeBudget(body.budget) ?? null);
      updates.push(`budget = $${values.length}`);
    }

    if (updates.length === 0) {
      res.status(400).json({ error: 'No valid profile fields provided to update' });
      return;
    }

    updates.push('updated_at = NOW()');
    values.push(userId);

    const updated = await query<UserProfile>(
      `
      UPDATE users
      SET ${updates.join(', ')}
      WHERE id = $${values.length}
      RETURNING id, email, city, address, diet, allergens, budget, created_at, updated_at
      `,
      values
    );

    if (updated.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const user = toPublicProfile(updated.rows[0]);
    const token = signAuthToken(user);

    res.status(200).json({ user, token });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
