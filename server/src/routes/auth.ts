import { Router } from 'express';
import { z } from 'zod';
import { hashPassword, requireAuth, signToken, verifyPassword } from '../auth/index.js';
import type { Repository } from '../db/queries.js';

const signupSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters').max(60),
});

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export function createAuthRouter(repo: Repository): Router {
  const router = Router();

  router.post('/signup', (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
      return;
    }
    const { email, password, name } = parsed.data;
    const existing = repo.findUserByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    // Security: role is ALWAYS 'fan' on self-signup, ignoring any client-supplied role
    const user = repo.createUser(email, hashPassword(password), name, 'fan');
    const token = signToken(user);
    res.status(201).json({ token, user });
  });

  router.post('/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
      return;
    }
    const { email, password } = parsed.data;
    const row = repo.findUserByEmail(email);
    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const user = { id: row.id, email: row.email, name: row.name, role: row.role };
    const token = signToken(user);
    res.status(200).json({ token, user });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
