import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { WebSocketServer, WebSocket } from 'ws';
import firebaseConfig from './firebase-applet-config.json';
import type { InkColor, RoomPresenceUser } from './src/types';
import {
  buildDirectThreadCode,
  isValidInkColor,
  normalizeHandle,
  normalizeRoomCode,
} from './src/utils/typewriter';
import {
  handlePushConfigRequest,
  handlePushSealRequest,
  handlePushSendRequest,
} from './server/webPushService';

interface ClientMeta {
  ws: WebSocket;
  isAlive: boolean;
  roomCode: string | null;
  user: RoomPresenceUser | null;
}

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const clients = new Set<ClientMeta>();

  server.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  function getRoomPresence(roomCode: string): RoomPresenceUser[] {
    const map = new Map<string, RoomPresenceUser>();
    for (const c of clients) {
      if (c.roomCode === roomCode && c.user && c.ws.readyState === WebSocket.OPEN) {
        map.set(c.user.userId, c.user);
      }
    }
    return Array.from(map.values());
  }

  function broadcastToRoom(roomCode: string, payload: unknown, exclude?: WebSocket) {
    const data = JSON.stringify(payload);
    for (const c of clients) {
      if (
        c.roomCode === roomCode &&
        c.ws.readyState === WebSocket.OPEN &&
        c.ws !== exclude
      ) {
        c.ws.send(data);
      }
    }
  }

  function broadcastPresence(roomCode: string) {
    const users = getRoomPresence(roomCode);
    broadcastToRoom(roomCode, {
      type: 'room:presence',
      roomCode,
      users,
    });
  }

  const heartbeatInterval = setInterval(() => {
    for (const c of clients) {
      if (!c.isAlive) {
        c.ws.terminate();
        continue;
      }
      c.isAlive = false;
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.ping();
      }
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws) => {
    const meta: ClientMeta = { ws, isAlive: true, roomCode: null, user: null };
    clients.add(meta);

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          idToken?: string;
          roomCode?: string;
          partnerUid?: string;
          displayName?: string;
          handle?: string;
          inkColor?: InkColor;
          text?: string;
        };

        if (msg.type === 'join') {
          if (
            typeof msg.idToken !== 'string' ||
            msg.idToken.length < 20 ||
            typeof msg.roomCode !== 'string' ||
            typeof msg.partnerUid !== 'string' ||
            !UID_REGEX.test(msg.partnerUid)
          ) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'auth:error', reason: 'INVALID_JOIN' }));
            }
            return;
          }

          let verifiedUid: string;
          try {
            const decoded = await adminAuth.verifyIdToken(msg.idToken);
            if (!decoded.email_verified) {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'auth:error', reason: 'EMAIL_UNVERIFIED' }));
              }
              return;
            }
            verifiedUid = decoded.uid;
          } catch {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'auth:error', reason: 'UNAUTHORIZED' }));
            }
            return;
          }

          if (msg.partnerUid === verifiedUid) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'auth:error', reason: 'INVALID_ROOM' }));
            }
            return;
          }

          const requestedRoom = normalizeRoomCode(msg.roomCode);
          const expectedRoom = buildDirectThreadCode(verifiedUid, msg.partnerUid);
          if (requestedRoom !== expectedRoom) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'auth:error', reason: 'FORBIDDEN_ROOM' }));
            }
            return;
          }

          if (ws.readyState !== WebSocket.OPEN) return;

          const prevRoom = meta.roomCode;
          const safeInk: InkColor = isValidInkColor(msg.inkColor) ? msg.inkColor : 'carbon';
          const safeHandle = normalizeHandle(msg.handle || 'writer') || 'writer';
          meta.roomCode = expectedRoom;
          meta.user = {
            userId: verifiedUid,
            displayName: (typeof msg.displayName === 'string' && msg.displayName.trim()
              ? msg.displayName.trim()
              : safeHandle
            ).slice(0, 40),
            handle: safeHandle,
            inkColor: safeInk,
          };

          if (prevRoom && prevRoom !== expectedRoom) {
            broadcastToRoom(prevRoom, {
              type: 'remote:typing:stop',
              roomCode: prevRoom,
              userId: verifiedUid,
            });
            broadcastPresence(prevRoom);
          }
          broadcastPresence(expectedRoom);
          return;
        }

        if (!meta.roomCode || !meta.user) return;

        if (msg.type === 'user:ink' && isValidInkColor(msg.inkColor)) {
          meta.user.inkColor = msg.inkColor;
          broadcastToRoom(meta.roomCode, {
            type: 'user:ink',
            roomCode: meta.roomCode,
            userId: meta.user.userId,
            handle: meta.user.handle,
            inkColor: msg.inkColor,
          });
          broadcastPresence(meta.roomCode);
          return;
        }

        if (msg.type === 'typing:live') {
          const text = typeof msg.text === 'string' ? msg.text.slice(0, 3000) : '';
          broadcastToRoom(
            meta.roomCode,
            {
              type: 'remote:typing',
              roomCode: meta.roomCode,
              userId: meta.user.userId,
              displayName: meta.user.displayName,
              handle: meta.user.handle,
              inkColor: meta.user.inkColor,
              text,
              updatedAt: Date.now(),
            },
            ws
          );
          return;
        }

        if (msg.type === 'typing:stop') {
          broadcastToRoom(
            meta.roomCode,
            {
              type: 'remote:typing:stop',
              roomCode: meta.roomCode,
              userId: meta.user.userId,
            },
            ws
          );
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      const roomCode = meta.roomCode;
      const userId = meta.user?.userId;
      clients.delete(meta);
      if (roomCode) {
        if (userId) {
          broadcastToRoom(roomCode, {
            type: 'remote:typing:stop',
            roomCode,
            userId,
          });
        }
        broadcastPresence(roomCode);
      }
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get('/api/push/config', (req, res) => {
    void handlePushConfigRequest(req, res);
  });

  app.post('/api/push/seal', (req, res) => {
    void handlePushSealRequest(req, res);
  });

  app.post('/api/push/send', (req, res) => {
    void handlePushSendRequest(req, res);
  });

  if (!IS_PROD) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
class ErrorOverlay extends HTMLElement {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server, path: '/vite-hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distPath, 'index.html');
    const rawHtml = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : '';
    const HOST_REGEX = /^[a-z0-9.-]+(:\d{1,5})?$/i;

    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === 'sw.js' || base === 'registerSW.js' || base === 'index.html') {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/assets/') ||
        Boolean(path.extname(req.path))
      ) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      if (!rawHtml) {
        res.sendFile(indexPath);
        return;
      }
      const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
      let origin = /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(envUrl) ? envUrl : '';
      if (!origin) {
        const rawHost = String(req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
        const proto = String(req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
        if (HOST_REGEX.test(rawHost) && (proto === 'https' || proto === 'http')) {
          origin = `${proto}://${rawHost}`;
        }
      }
      if (!origin) {
        res.type('text/html; charset=utf-8').send(rawHtml);
        return;
      }
      const hydrated = rawHtml
        .replace(/content="\/og-preview\.jpg"/g, `content="${origin}/og-preview.jpg"`)
        .replace(
          '</head>',
          `    <link rel="canonical" href="${origin}/" />\n    <meta property="og:url" content="${origin}/" />\n  </head>`
        );
      res.type('text/html; charset=utf-8').send(hydrated);
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Dear correspondence server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
