import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole } from '../auth/index.js';
import type { Repository } from '../db/queries.js';
import type { MatchSimulator, SimulateAction } from '../cricket/simulator.js';
import type { EventBus } from '../bus/index.js';
import { moderateChatMessage } from '../ai/moderation.js';
import { answerMatchQuestion } from '../ai/qa.js';
import type { PredictionBucket } from '../../../shared/types.js';

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(300, 'Message max 300 characters'),
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Question is too short').max(300, 'Question is too long'),
});

const simulateSchema = z
  .object({
    action: z
      .enum(['ball', 'dot', 'four', 'six', 'wicket', 'wide', 'noball', 'pause', 'resume', 'reset'])
      .optional(),
  })
  .optional();

// Sliding-window rate limiter: 5 messages per 10 seconds per user
const CHAT_WINDOW_MS = 10_000;
const CHAT_MAX_MESSAGES = 5;

export function createMatchesRouter(
  repo: Repository,
  simulators: Map<string, MatchSimulator>,
  bus: EventBus
): Router {
  const router = Router();
  const chatTimestamps = new Map<string, number[]>();

  // GET /api/matches
  router.get('/', (_req, res) => {
    const rows = repo.listMatchRows();
    const matches = rows
      .map((r) => repo.getMatchSummary(r.id))
      .filter((m): m is NonNullable<typeof m> => m !== null);
    res.json({ matches });
  });

  // GET /api/matches/:id
  router.get('/:id', (req, res) => {
    const detail = repo.getMatchDetail(req.params.id);
    if (!detail) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ match: detail });
  });

  // GET /api/matches/:id/balls?since=<seq>
  router.get('/:id/balls', (req, res) => {
    const matchId = req.params.id;
    const match = repo.getMatchRow(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const sinceParam = req.query.since;
    let sinceSeq = 0;
    if (sinceParam !== undefined && sinceParam !== '') {
      const parsed = Number.parseInt(String(sinceParam), 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        res.status(400).json({ error: 'Query param "since" must be a non-negative integer.' });
        return;
      }
      sinceSeq = parsed;
    }
    const limitParam = req.query.limit;
    const limit =
      limitParam !== undefined
        ? Math.min(1000, Math.max(1, Number.parseInt(String(limitParam), 10) || 500))
        : 500;
    const balls = repo.getBallsSince(matchId, sinceSeq, limit);
    res.json({ balls, lastSeq: match.last_seq, since: sinceSeq });
  });

  // GET /api/matches/:id/summary (G2 innings summaries)
  router.get('/:id/summary', (req, res) => {
    const match = repo.getMatchRow(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ summaries: repo.getInningsSummaries(match.id) });
  });

  // POST /api/matches/:id/predictions
  router.post('/:id/predictions', requireAuth, async (req, res) => {
    const matchId = req.params.id;
    const match = repo.getMatchSummary(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const parsed = predictionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid prediction payload. Expected { innings, over, bucket: "0-5" | "6-10" | "11+" }.',
      });
      return;
    }
    const { innings, over, bucket } = parsed.data;
    if (over > match.oversPerInnings) {
      res.status(400).json({
        error: `Over must be between 1 and ${match.oversPerInnings} for this match.`,
      });
      return;
    }
    if (match.status === 'completed') {
      res.status(409).json({ error: 'Match is completed. Wait for the next round to start.' });
      return;
    }

    // Lock check: once an over has started (even 1 legal ball bowled in that over or innings moved past it), it is locked.
    if (innings < match.innings) {
      res.status(409).json({ error: `Innings ${innings} has already finished.` });
      return;
    }
    if (innings === match.innings) {
      const legalBallsBeforeOver = (over - 1) * 6;
      if (match.score.legalBalls > legalBallsBeforeOver) {
        res.status(409).json({
          error: `Predictions for innings ${innings}, over ${over} are locked because the over has already started.`,
        });
        return;
      }
    }

    try {
      const prediction = repo.createPrediction(
        matchId,
        match.round,
        req.user!.id,
        innings,
        over,
        bucket as PredictionBucket
      );
      const distribution = repo.getPredictionDistribution(matchId, match.round, innings, over);
      await bus.publish(matchId, { type: 'prediction_distribution', matchId, distribution });
      res.status(201).json({ prediction, distribution });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/UNIQUE constraint/i.test(msg)) {
        res.status(409).json({
          error: `You already submitted a prediction for innings ${innings}, over ${over}.`,
        });
        return;
      }
      console.error('[Predictions] Error creating prediction:', err);
      res.status(500).json({ error: 'Failed to save prediction.' });
    }
  });

  // GET /api/matches/:id/predictions/distribution?innings=<n>&over=<n>
  router.get('/:id/predictions/distribution', (req, res) => {
    const match = repo.getMatchSummary(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const innings = Number.parseInt(String(req.query.innings ?? match.innings), 10) || match.innings;
    const over =
      Number.parseInt(String(req.query.over ?? match.nextPredictableOver ?? match.currentOverInProgress), 10) ||
      match.currentOverInProgress;
    res.json({
      distribution: repo.getPredictionDistribution(match.id, match.round, innings, over),
    });
  });

  // GET /api/matches/:id/predictions/me
  router.get('/:id/predictions/me', requireAuth, (req, res) => {
    const match = repo.getMatchRow(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ predictions: repo.getUserPredictions(match.id, req.user!.id) });
  });

  // GET /api/matches/:id/leaderboard
  router.get('/:id/leaderboard', (req, res) => {
    const match = repo.getMatchRow(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ leaderboard: repo.getLeaderboard(match.id) });
  });

  // GET /api/matches/:id/chat
  router.get('/:id/chat', (req, res) => {
    const match = repo.getMatchRow(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ messages: repo.getRecentChatMessages(match.id, 50) });
  });

  // POST /api/matches/:id/chat
  router.post('/:id/chat', requireAuth, async (req, res) => {
    const matchId = req.params.id;
    const match = repo.getMatchRow(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
      return;
    }

    // 1. Rate limit: 5 messages per 10 seconds per user
    const userId = req.user!.id;
    const now = Date.now();
    const history = (chatTimestamps.get(userId) || []).filter((t) => now - t < CHAT_WINDOW_MS);
    if (history.length >= CHAT_MAX_MESSAGES) {
      const oldest = history[0];
      const retryAfterSec = Math.max(1, Math.ceil((CHAT_WINDOW_MS - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded: max ${CHAT_MAX_MESSAGES} messages per 10 seconds. Try again in ${retryAfterSec}s.`,
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    // 2. AI Moderation check (blocks abuse with HTTP 422)
    const mod = await moderateChatMessage(parsed.data.text);
    if (!mod.allowed) {
      res.status(422).json({
        error: 'Message blocked by moderation.',
        reason: mod.reason || 'Content violates community guidelines.',
        provider: mod.provider,
      });
      return;
    }

    // Record timestamp only after validation + moderation pass
    history.push(now);
    chatTimestamps.set(userId, history);

    // 3. Persist & broadcast in realtime
    const message = repo.insertChatMessage(matchId, req.user!, parsed.data.text);
    await bus.publish(matchId, { type: 'chat', matchId, message });

    res.status(201).json({ message });
  });

  // POST /api/matches/:id/ask
  router.post('/:id/ask', optionalAuth, async (req, res) => {
    const matchId = req.params.id;
    const summary = repo.getMatchSummary(matchId);
    if (!summary) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please provide a question.' });
      return;
    }

    const firstInningsBalls = repo.getBallsForRoundInnings(matchId, summary.round, 1);
    const secondInningsBalls =
      summary.innings === 2 ? repo.getBallsForRoundInnings(matchId, summary.round, 2) : [];

    const result = await answerMatchQuestion({
      question: parsed.data.question,
      summary,
      firstInningsBalls,
      secondInningsBalls,
    });

    res.json(result);
  });

  // POST /api/matches/:id/simulate (admin only)
  router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res) => {
    const matchId = req.params.id;
    const simulator = simulators.get(matchId);
    if (!simulator) {
      res.status(404).json({ error: `No simulator registered for match "${matchId}".` });
      return;
    }

    const parsed = simulateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid simulate action.' });
      return;
    }

    const action = parsed.data?.action || 'ball';
    if (action === 'pause') {
      simulator.pause();
      res.json({ ok: true, paused: true, match: repo.getMatchSummary(matchId) });
      return;
    }
    if (action === 'resume') {
      simulator.resume();
      res.json({ ok: true, paused: false, match: repo.getMatchSummary(matchId) });
      return;
    }
    if (action === 'reset') {
      simulator.resetRound();
      res.json({ ok: true, reset: true, match: repo.getMatchSummary(matchId) });
      return;
    }

    const ball = await simulator.simulateNextBall(action as SimulateAction);
    res.json({ ok: true, ball, match: repo.getMatchSummary(matchId) });
  });

  return router;
}
