import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { logger } from './logger.js';
import { MediaConnection, type MediaHandle } from './media/client.js';
import { ROOM_PLUGIN } from './media/wire.js';
import { MeetingRegistry } from './meetings/registry.js';
import { ClientConnection, serverState } from './signaling/client-connection.js';
import { closeValkey, record } from './valkey.js';
import { live, startMetricsServer } from './metrics.js';

/** Must match PROTOCOL in @dmeet/core/protocol. */
const PROTOCOL = 'dmeet.v1';
const PING_INTERVAL_MS = 20_000;

const mediaServer = new MediaConnection(config.mediaServerUrl, logger);
let control: MediaHandle | null = null;
const registry = new MeetingRegistry(
  mediaServer,
  () => {
    if (!control) throw new Error('media server not connected');
    return control;
  },
  logger,
);
const clients = new Set<ClientConnection>();

/** Connect to the media server and open the control handle; retries until it works. */
async function connectMediaServer(): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await mediaServer.connect();
      const session = await mediaServer.createSession();
      control = await session.attach(ROOM_PLUGIN);
      session.on('destroyed', () => (control = null));
      logger.info(`connected to media server at ${config.mediaServerUrl}`);
      return;
    } catch (err) {
      const delay = Math.min(attempt * 1000, 5000);
      logger.warn({ err: (err as Error).message }, `media server not reachable, retrying in ${delay / 1000}s`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

mediaServer.on('close', () => {
  logger.error('lost connection to the media server: closing all meetings');
  control = null;
  registry.resetAll();
  void connectMediaServer();
});

const server = createServer((req, res) => {
  if (req.url === '/health') {
    const healthy = mediaServer.isConnected && control !== null;
    res.writeHead(healthy ? 200 : 503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: healthy ? 'ok' : 'degraded', mediaServer: mediaServer.isConnected, clients: clients.size, meetings: registry.size }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({
  server,
  maxPayload: 512 * 1024,
  handleProtocols: (protocols) => (protocols.has(PROTOCOL) ? PROTOCOL : false),
});

wss.on('connection', (socket, req) => {
  if (socket.protocol !== PROTOCOL) {
    socket.close(1002, `use subprotocol ${PROTOCOL}`);
    return;
  }
  // Only a proxy on this machine (Caddy) may say who the client is; anyone else gets their socket address.
  const peer = req.socket.remoteAddress;
  const fromLocalProxy = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  const forwarded = req.headers['x-forwarded-for'];
  const ip = (fromLocalProxy ? (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() : undefined) || peer;
  const client = new ClientConnection(socket, registry, logger, ip, req.headers['user-agent']);
  clients.add(client);
  socket.on('close', () => clients.delete(client));
});

const pingTimer = setInterval(() => {
  for (const client of clients) client.ping();
}, PING_INTERVAL_MS);

live.connections = () => clients.size;
live.meetings = () => registry.size;
live.participants = () => registry.all.reduce((n, m) => n + m.participantCount, 0);
live.mediaServerUp = () => mediaServer.isConnected && control !== null;
const stopMetrics = startMetricsServer(config.metricsPort, logger);

server.listen(config.port, () => {
  logger.info(`DMeet server listening on ws://localhost:${config.port} (protocol ${PROTOCOL})`);
});
void connectMediaServer();
// Sessions this node had open before a crash or restart are closed by the worker when it sees this.
record({ type: 'realtime.node_started', sessionId: null, source: 'infra', data: { pid: process.pid } });

let stopping = false;
async function stop(): Promise<void> {
  if (stopping) return;
  stopping = true;
  serverState.stopping = true;
  logger.info('shutting down');
  clearInterval(pingTimer);
  stopMetrics();
  record({ type: 'realtime.node_stopping', sessionId: null, source: 'infra', severity: 'warning' });
  for (const meeting of registry.all) meeting.recordEnd('server_restart');
  for (const client of clients) client.close(1001, 'server shutting down');
  setTimeout(() => process.exit(0), 2000).unref();
  await closeValkey().catch(() => undefined);
  server.close(() => process.exit(0));
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
