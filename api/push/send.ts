import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import net from 'net';
import * as webPushNs from 'web-push';

const webPush = ((webPushNs as unknown as { default?: typeof webPushNs }).default ??
  webPushNs) as typeof webPushNs;

const FIREBASE_PROJECT_ID = (
  process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0036038284'
).trim();

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const P256DH_REGEX = /^[A-Za-z0-9_-]{40,200}=*$/;
const AUTH_KEY_REGEX = /^[A-Za-z0-9_-]{12,80}=*$/;
const SEALED_TOKEN_REGEX =
  /^v1\.[a-f0-9]{12}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const ALLOWED_PUSH_HOST_SUFFIXES = [
  'web.push.apple.com',
  '.push.apple.com',
  'fcm.googleapis.com',
  'android.googleapis.com',
  '.push.googleapis.com',
  'updates.push.services.mozilla.com',
  '.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.opera.com',
];

const SEND_RATE_LIMIT_WINDOW_MS = 60_000;
const SEND_RATE_LIMIT_MAX = 40;
const sendRateMap = new Map<string, { count: number; resetAt: number }>();

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL, {
    method: 'GET',
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) {
    throw new Error('CERTS_FETCH_FAILED');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedCerts = { certs, expiresAt: now + maxAgeSec * 1000 };
  return certs;
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string } | { errorStatus: number; errorCode: string }> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: unknown; kid?: unknown };
  let payload: {
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    email_verified?: unknown;
  };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
    typeof payload.sub !== 'string' ||
    !UID_REGEX.test(payload.sub) ||
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    !Number.isFinite(payload.iat) ||
    payload.iat > nowSec + 300 ||
    (payload.auth_time !== undefined &&
      (typeof payload.auth_time !== 'number' ||
        !Number.isFinite(payload.auth_time) ||
        payload.auth_time > nowSec + 300))
  ) {
    return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
  }

  if (payload.email_verified !== true) {
    return { errorStatus: 403, errorCode: 'EMAIL_UNVERIFIED' };
  }

  try {
    let certs = await getGooglePublicCerts(false);
    let cert = certs[header.kid];
    if (!cert) {
      certs = await getGooglePublicCerts(true);
      cert = certs[header.kid];
    }
    if (!cert) {
      return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
    }
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    const valid = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
    if (!valid) {
      return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
    }
    return { uid: payload.sub };
  } catch {
    return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 64);
}

function buildDirectThreadCode(uidA: string, uidB: string): string {
  const sanitize = (uid: string) =>
    uid
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 14) || 'USER';
  const [first, second] = [uidA, uidB].sort();
  return `DM-${sanitize(first)}-${sanitize(second)}`;
}

function resolveVapidSubject(): string {
  const raw = (process.env.VAPID_SUBJECT || '').trim();
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(raw)) return raw;
  if (/^https:\/\/[a-z0-9.-]+/i.test(raw)) return raw;
  return 'mailto:notifications@dear-app.local';
}

function isAllowedPushEndpoint(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.length < 16 || trimmed.length > 512) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || net.isIP(host) !== 0) return false;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }
  return ALLOWED_PUSH_HOST_SUFFIXES.some((rule) =>
    rule.startsWith('.') ? host.endsWith(rule) && host.length > rule.length : host === rule
  );
}

function checkSendRateLimit(uid: string): boolean {
  const now = Date.now();
  if (sendRateMap.size > 1000) {
    for (const [k, v] of sendRateMap) {
      if (now >= v.resetAt) sendRateMap.delete(k);
    }
  }
  const entry = sendRateMap.get(uid);
  if (!entry || now >= entry.resetAt) {
    sendRateMap.set(uid, { count: 1, resetAt: now + SEND_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= SEND_RATE_LIMIT_MAX) return false;
  entry.count += 1;
  return true;
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) {
      try {
        return JSON.parse(req.body.toString('utf8'));
      } catch {
        return null;
      }
    }
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return null;
      }
    }
    return req.body;
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > 32 * 1024) {
        settled = true;
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    });
  });
}

function unsealSubscription(
  sealedToken: unknown,
  expectedUid: string,
  aesKey: Buffer
): { endpoint: string; keys: { p256dh: string; auth: string } } | null {
  if (typeof sealedToken !== 'string' || !SEALED_TOKEN_REGEX.test(sealedToken)) {
    return null;
  }
  const parts = sealedToken.split('.');
  if (parts.length !== 5) return null;
  const [version, deviceHash, ivB64, tagB64, ctB64] = parts;
  if (version !== 'v1') return null;

  try {
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ct = Buffer.from(ctB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ct.length < 16) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
    decipher.setAAD(Buffer.from(`v1:${deviceHash}`, 'utf8'));
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as {
      v?: unknown;
      uid?: unknown;
      endpoint?: unknown;
      p256dh?: unknown;
      auth?: unknown;
    };
    if (parsed.v !== 1 || parsed.uid !== expectedUid) return null;
    if (!isAllowedPushEndpoint(parsed.endpoint)) return null;
    if (typeof parsed.p256dh !== 'string' || typeof parsed.auth !== 'string') return null;
    const p256dh = parsed.p256dh.trim();
    const auth = parsed.auth.trim();
    if (!P256DH_REGEX.test(p256dh) || !AUTH_KEY_REGEX.test(auth)) return null;

    return {
      endpoint: parsed.endpoint.trim(),
      keys: { p256dh, auth },
    };
  } catch {
    return null;
  }
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const authHeader = String(req.headers.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const idToken = match?.[1]?.trim() || '';
  if (!idToken || idToken.length < 20 || idToken.length > 8192) {
    sendJson(res, 401, { error: 'UNAUTHORIZED' });
    return;
  }

  const authResult = await verifyFirebaseIdToken(idToken);
  if ('errorStatus' in authResult) {
    sendJson(res, authResult.errorStatus, { error: authResult.errorCode });
    return;
  }
  const senderUid = authResult.uid;

  if (!checkSendRateLimit(senderUid)) {
    sendJson(res, 429, { error: 'RATE_LIMITED' });
    return;
  }

  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (
    !/^[A-Za-z0-9_-]{60,140}$/.test(publicKey) ||
    !/^[A-Za-z0-9_-]{32,120}$/.test(privateKey)
  ) {
    sendJson(res, 200, { ok: false, configured: false, sent: 0 });
    return;
  }

  webPush.setVapidDetails(resolveVapidSubject(), publicKey, privateKey);

  const sealSeed = (process.env.PUSH_ENCRYPTION_SECRET || '').trim() || privateKey;
  const aesKey = crypto
    .createHash('sha256')
    .update(`dear-push-seal-v1:${sealSeed}`)
    .digest();

  const body = (await readJsonBody(req)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    sendJson(res, 400, { error: 'INVALID_BODY' });
    return;
  }

  const partnerUid = typeof body.partnerUid === 'string' ? body.partnerUid.trim() : '';
  const rawRoomCode = typeof body.roomCode === 'string' ? body.roomCode : '';
  const senderName = typeof body.senderName === 'string' ? body.senderName : '';
  const rawPreview = typeof body.messagePreview === 'string' ? body.messagePreview : '';
  const rawTokens = Array.isArray(body.sealedTokens) ? body.sealedTokens : [];

  if (!UID_REGEX.test(partnerUid) || partnerUid === senderUid) {
    sendJson(res, 400, { error: 'INVALID_RECIPIENT' });
    return;
  }

  const expectedRoom = buildDirectThreadCode(senderUid, partnerUid);
  if (normalizeRoomCode(rawRoomCode) !== expectedRoom) {
    sendJson(res, 403, { error: 'FORBIDDEN_ROOM' });
    return;
  }

  const uniqueTokens = Array.from(
    new Set(
      rawTokens
        .filter((t): t is string => typeof t === 'string' && SEALED_TOKEN_REGEX.test(t))
        .slice(0, 5)
    )
  );

  if (uniqueTokens.length === 0) {
    sendJson(res, 200, { ok: true, sent: 0, expiredCount: 0, expiredTokens: [] });
    return;
  }

  const cleanName = senderName.replace(/\s+/g, ' ').trim().slice(0, 40) || 'Dear';
  const collapsedPreview = rawPreview
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const boundedPreview =
    collapsedPreview.length > 140
      ? `${collapsedPreview.slice(0, 139).trimEnd()}…`
      : collapsedPreview;
  const payloadStr = JSON.stringify({
    title: cleanName,
    body: boundedPreview || 'لديك رسالة جديدة',
    roomCode: expectedRoom,
    url: `/?room=${encodeURIComponent(expectedRoom)}`,
    tag: `dear-room-${expectedRoom}`,
  });

  const results = await Promise.allSettled(
    uniqueTokens.map(async (token) => {
      const sub = unsealSubscription(token, partnerUid, aesKey);
      if (!sub) return { status: 'invalid' as const };
      try {
        await webPush.sendNotification(sub, payloadStr, {
          TTL: 60 * 60 * 24,
          urgency: 'high',
        });
        return { status: 'sent' as const };
      } catch (err) {
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          return { status: 'expired' as const, token };
        }
        return { status: 'failed' as const };
      }
    })
  );

  let sent = 0;
  const expiredTokens: string[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled') {
      if (r.value.status === 'sent') sent += 1;
      if (r.value.status === 'expired') expiredTokens.push(r.value.token);
    }
  }

  sendJson(res, 200, {
    ok: true,
    sent,
    expiredCount: expiredTokens.length,
    expiredTokens,
  });
}
