import { NextFunction, Request, Response } from 'express';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { AuthTokenPayload, UserProfile } from '../types';

export function signAuthToken(user: Pick<UserProfile, 'id' | 'email' | 'diet' | 'allergens' | 'city' | 'budget'>): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    diet: user.diet,
    allergens: user.allergens ?? [],
    city: user.city ?? null,
    budget: user.budget ?? null,
  };

  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as SignOptions['expiresIn'],
  });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token' });
    return;
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthTokenPayload;
    if (!decoded || typeof decoded.sub !== 'string') {
      res.status(401).json({ error: 'Invalid token payload' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}
