import http from 'node:http';
import { config } from './config.js';
import { createDatabase } from './db/index.js';
import { Repository } from './db/queries.js';
import { createEventBus } from './bus/index.js';
import { MatchSimulator } from './cricket/simulator.js';
import { WebSocketHub } from './ws/hub.js';
import { createApp } from './app.js';
import { initWebPush } from './notifications/push.js';
import { getActiveLLMProvider } from './ai/llm.js';

async function main() {
  initWebPush();

  const db = createDatabase(config.sqlitePath);
  const repo = new Repository(db);
  const bus = await createEventBus();

  const simulators = new Map<string, MatchSimulator>();
  const demoSimulator = new MatchSimulator('demo', repo, bus);
  simulators.set('demo', demoSimulator);

  let hub: WebSocketHub;
  const app = createApp({
    repo,
    simulators,
    bus,
    getConnectedClients: () => (hub ? hub.getConnectedCount() : 0),
  });

  const server = http.createServer(app);
  hub = new WebSocketHub(server, repo, bus);

  if (config.enableSimulator) {
    demoSimulator.start();
  }

  server.listen(config.port, config.host, () => {
    console.log(
      `[Krikbuzz Live] Server listening on http://${config.host}:${config.port} | ws=/ws | bus=${bus.mode} | ai=${getActiveLLMProvider()} | simulator=${config.enableSimulator}`
    );
  });

  const shutdown = async () => {
    console.log('[Krikbuzz Live] Shutting down gracefully...');
    demoSimulator.stop();
    hub.close();
    await bus.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[Krikbuzz Live] Fatal startup error:', err);
  process.exit(1);
});
