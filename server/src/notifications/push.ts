import webpush from 'web-push';
import { config } from '../config.js';
import type { Repository } from '../db/queries.js';
import type { BallEvent } from '../../../shared/types.js';

let configured = false;

export function initWebPush(): boolean {
  if (config.vapidPublicKey && config.vapidPrivateKey) {
    try {
      webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
      configured = true;
      console.log('[WebPush] VAPID keys configured for wicket notifications.');
    } catch (err) {
      console.warn('[WebPush] Invalid VAPID keys, server-side web push disabled:', err);
    }
  }
  return configured;
}

export function isWebPushConfigured(): boolean {
  return configured;
}

export async function sendWicketPushNotifications(repo: Repository, ball: BallEvent): Promise<void> {
  if (!configured || !ball.isWicket) return;
  const subs = repo.getAllPushSubscriptions();
  if (subs.length === 0) return;

  const payload = JSON.stringify({
    title: `WICKET! ${ball.dismissedBatter || ball.batter} out`,
    body: `${ball.bowler} strikes (${ball.wicketType || 'wicket'}) · Score: ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs} ov)`,
    tag: `wicket-${ball.matchId}-${ball.seq}`,
    url: `/?match=${ball.matchId}`,
  });

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload
        );
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          repo.deletePushSubscription(sub.endpoint);
        }
      }
    })
  );
}
