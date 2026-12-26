import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config, projectRoot } from './config.js';
import type { Repository } from './db/queries.js';
import type { MatchSimulator } from './cricket/simulator.js';
import type { EventBus } from './bus/index.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { getActiveLLMProvider } from './ai/llm.js';

export function createApp(params: {
  repo: Repository;
  simulators: Map<string, MatchSimulator>;
  bus: EventBus;
  getConnectedClients?: () => number;
}) {
  const { repo, simulators, bus, getConnectedClients } = params;
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '256kb' }));

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health endpoint (exact required contract: { "status": "ok" })
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      instance: config.instanceId,
      bus: bus.mode,
      aiProvider: getActiveLLMProvider(),
      wsClients: getConnectedClients ? getConnectedClients() : 0,
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  // API Routes
  app.use('/api/auth', createAuthRouter(repo));
  app.use('/api/matches', createMatchesRouter(repo, simulators, bus));
  app.use('/api/notifications', createNotificationsRouter(repo));

  // Unknown API routes -> JSON 404
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built frontend static bundle if present
  const clientDist = path.resolve(projectRoot, 'client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { maxAge: '1h', index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'Krikbuzz Live API',
        status: 'ok',
        message: 'Frontend build not found. Run `npm run build` to serve the web client.',
      });
    });
  }

  // Global error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[ServerError]', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
