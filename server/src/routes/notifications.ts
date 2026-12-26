import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth } from '../auth/index.js';
import { config } from '../config.js';
import type { Repository } from '../db/queries.js';
import { isWebPushConfigured } from '../notifications/push.js';

const subSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export function createNotificationsRouter(repo: Repository): Router {
  const router = Router();

  router.get('/vapid-public-key', (_req, res) => {
    res.json({
      enabled: isWebPushConfigured(),
      publicKey: config.vapidPublicKey || null,
    });
  });

  router.post('/subscribe', optionalAuth, (req, res) => {
    const parsed = subSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid push subscription object.' });
      return;
    }
    repo.savePushSubscription(
      parsed.data.endpoint,
      parsed.data.keys.p256dh,
      parsed.data.keys.auth,
      req.user?.id
    );
    res.status(201).json({ ok: true, serverPushEnabled: isWebPushConfigured() });
  });

  return router;
}
