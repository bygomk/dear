import crypto from 'crypto';
import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import net from 'net';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import * as webPushNs from 'web-push';
import {
  buildDirectThreadCode,
  buildHeartNotificationTag,
  buildHeartNotificationTitle,
  normalizeRoomCode,
  type PushNotificationKind,
} from '../src/utils/typewriter';

const webPush = ((webPushNs as unknown as { default?: typeof webPushNs }).default ??
  webPushNs) as typeof webPushNs;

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

interface VapidRuntimeState {
  configured: boolean;
  persistent: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string;
  aesKey: Buffer | null;
  hmacKey: Buffer | null;
}

let cachedVapidState: VapidRuntimeState | null = null;

function readFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      return parsed.projectId.trim();
    }
  } catch {
    // Fall back to env vars if present
  }
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
}

function getAdminAuth() {
  const projectId = readFirebaseProjectId();
  const app = getApps().length
    ? getApp()
    : initializeApp(projectId ? { projectId } : undefined);
  return getAuth(app);
}

function resolveVapidSubject(): string {
  const raw = (process.env.VAPID_SUBJECT || '').trim();
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(raw)) {
    return raw;
  }
  if (/^https:\/\/[a-z0-9.-]+/i.test(raw)) {
    return raw;
  }
  return 'mailto:notifications@dear-app.local';
}

function getVapidState(): VapidRuntimeState {
  if (cachedVapidState) return cachedVapidState;

  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = resolveVapidSubject();

  let publicKey = envPub;
  let privateKey = envPriv;
  let persistent = false;

  if (
    /^[A-Za-z0-9_-]{60,140}$/.test(envPub) &&
    /^[A-Za-z0-9_-]{32,120}$/.test(envPriv)
  ) {
    persistent = true;
  } else if (!process.env.VERCEL) {
    const generated = webPush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    persistent = false;
  } else {
    cachedVapidState = {
      configured: false,
      persistent: false,
      publicKey: null,
      privateKey: null,
      subject,
      aesKey: null,
      hmacKey: null,
    };
    return cachedVapidState;
  }

  webPush.setVapidDetails(subject, publicKey, privateKey);

  const sealSeed = (process.env.PUSH_ENCRYPTION_SECRET || '').trim() || privateKey;
  const aesKey = crypto
    .createHash('sha256')
    .update(`dear-push-seal-v1:${sealSeed}`)
    .digest();
  const hmacKey = crypto
    .createHash('sha256')
    .update(`dear-push-device-v1:${sealSeed}`)
    .digest();

  cachedVapidState = {
    configured: true,
    persistent,
    publicKey,
    privateKey,
    subject,
    aesKey,
    hmacKey,
  };
  return cachedVapidState;
}

export function isAllowedPushEndpoint(rawUrl: unknown): rawUrl is string {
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

export interface RawPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export function validateRawPushSubscription(raw: unknown): RawPushSubscription | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isAllowedPushEndpoint(obj.endpoint)) return null;
  if (!obj.keys || typeof obj.keys !== 'object' || Array.isArray(obj.keys)) return null;
  const keys = obj.keys as Record<string, unknown>;
  if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') return null;
  const p256dh = keys.p256dh.trim();
  const auth = keys.auth.trim();
  if (!P256DH_REGEX.test(p256dh) || !AUTH_KEY_REGEX.test(auth)) return null;

  return {
    endpoint: obj.endpoint.trim(),
    keys: { p256dh, auth },
  };
}

export function sealPushSubscription(
  uid: string,
  sub: RawPushSubscription,
  state: VapidRuntimeState = getVapidState()
): { sealedToken: string; deviceHash: string } | null {
  if (!state.configured || !state.aesKey || !state.hmacKey) return null;
  const deviceHash = crypto
    .createHmac('sha256', state.hmacKey)
    .update(`${uid}:${sub.endpoint}`)
    .digest('hex')
    .slice(0, 12);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', state.aesKey, iv);
  cipher.setAAD(Buffer.from(`v1:${deviceHash}`, 'utf8'));

  const plaintext = JSON.stringify({
    v: 1,
    uid,
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
  });
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const sealedToken = [
    'v1',
    deviceHash,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');

  return { sealedToken, deviceHash };
}

export function unsealPushSubscription(
  sealedToken: unknown,
  expectedUid: string,
  state: VapidRuntimeState = getVapidState()
): RawPushSubscription | null {
  if (typeof sealedToken !== 'string' || !SEALED_TOKEN_REGEX.test(sealedToken)) {
    return null;
  }
  if (!state.configured || !state.aesKey) return null;
  const parts = sealedToken.split('.');
  if (parts.length !== 5) return null;
  const [version, deviceHash, ivB64, tagB64, ctB64] = parts;
  if (version !== 'v1') return null;

  try {
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ct = Buffer.from(ctB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ct.length < 16) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', state.aesKey, iv);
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
    return validateRawPushSubscription({
      endpoint: parsed.endpoint,
      keys: {
        p256dh: parsed.p256dh,
        auth: parsed.auth,
      },
    });
  } catch {
    return null;
  }
}

export function buildPushNotificationPayload(params: {
  senderName: string;
  roomCode: string;
  messagePreview?: string;
  kind?: PushNotificationKind;
  messageId?: string;
  language?: 'ar' | 'en';
}): string {
  const kind: PushNotificationKind = params.kind === 'heart' ? 'heart' : 'message';
  const language: 'ar' | 'en' = params.language === 'en' ? 'en' : 'ar';
  const cleanName = params.senderName.replace(/\s+/g, ' ').trim().slice(0, 40) || 'Dear';
  const collapsedPreview = (params.messagePreview || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const boundedPreview =
    collapsedPreview.length > 140
      ? `${collapsedPreview.slice(0, 139).trimEnd()}…`
      : collapsedPreview;
  const cleanRoom = normalizeRoomCode(params.roomCode);

  if (kind === 'heart') {
    const heartTitle = buildHeartNotificationTitle(cleanName, language);
    const heartBody =
      boundedPreview || (language === 'en' ? 'Reacted with a heart' : 'وضع قلباً على رسالتك');
    return JSON.stringify({
      kind: 'heart',
      title: heartTitle,
      body: heartBody,
      roomCode: cleanRoom,
      url: cleanRoom ? `/?room=${encodeURIComponent(cleanRoom)}` : '/',
      tag: buildHeartNotificationTag(cleanRoom, params.messageId || ''),
    });
  }

  return JSON.stringify({
    kind: 'message',
    title: cleanName,
    body: boundedPreview || 'لديك رسالة جديدة',
    roomCode: cleanRoom,
    url: cleanRoom ? `/?room=${encodeURIComponent(cleanRoom)}` : '/',
    tag: cleanRoom ? `dear-room-${cleanRoom}` : 'dear-incoming-letter',
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined) {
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

async function authenticateBearerRequest(
  req: IncomingMessage
): Promise<{ uid: string } | { errorStatus: number; errorCode: string }> {
  const authHeader = String(req.headers.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const idToken = match?.[1]?.trim() || '';
  if (!idToken || idToken.length < 20 || idToken.length > 8192) {
    return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    if (!decoded.email_verified) {
      return { errorStatus: 403, errorCode: 'EMAIL_UNVERIFIED' };
    }
    if (!UID_REGEX.test(decoded.uid)) {
      return { errorStatus: 401, errorCode: 'INVALID_UID' };
    }
    return { uid: decoded.uid };
  } catch {
    return { errorStatus: 401, errorCode: 'UNAUTHORIZED' };
  }
}

function checkSendRateLimit(uid: string): boolean {
  const now = Date.now();
  const entry = sendRateMap.get(uid);
  if (!entry || now >= entry.resetAt) {
    sendRateMap.set(uid, { count: 1, resetAt: now + SEND_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= SEND_RATE_LIMIT_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

export async function handlePushConfigRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const state = getVapidState();
  sendJson(res, 200, {
    configured: state.configured,
    persistent: state.persistent,
    publicKey: state.publicKey,
  });
}

export async function handlePushSealRequest(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const authResult = await authenticateBearerRequest(req);
  if ('errorStatus' in authResult) {
    sendJson(res, authResult.errorStatus, { error: authResult.errorCode });
    return;
  }

  const state = getVapidState();
  if (!state.configured) {
    sendJson(res, 503, { error: 'PUSH_NOT_CONFIGURED' });
    return;
  }

  const body = (await readJsonBody(req)) as Record<string, unknown> | null;
  const sub = validateRawPushSubscription(body?.subscription);
  if (!sub) {
    sendJson(res, 400, { error: 'INVALID_SUBSCRIPTION' });
    return;
  }

  const sealed = sealPushSubscription(authResult.uid, sub, state);
  if (!sealed) {
    sendJson(res, 500, { error: 'SEAL_FAILED' });
    return;
  }

  sendJson(res, 200, {
    sealedToken: sealed.sealedToken,
    deviceHash: sealed.deviceHash,
  });
}

export async function handlePushSendRequest(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  const authResult = await authenticateBearerRequest(req);
  if ('errorStatus' in authResult) {
    sendJson(res, authResult.errorStatus, { error: authResult.errorCode });
    return;
  }
  if (!checkSendRateLimit(authResult.uid)) {
    sendJson(res, 429, { error: 'RATE_LIMITED' });
    return;
  }

  const state = getVapidState();
  if (!state.configured) {
    sendJson(res, 200, { ok: false, configured: false, sent: 0 });
    return;
  }

  const body = (await readJsonBody(req)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    sendJson(res, 400, { error: 'INVALID_BODY' });
    return;
  }

  const partnerUid = typeof body.partnerUid === 'string' ? body.partnerUid.trim() : '';
  const rawRoomCode = typeof body.roomCode === 'string' ? body.roomCode : '';
  const senderName = typeof body.senderName === 'string' ? body.senderName : '';
  const messagePreview = typeof body.messagePreview === 'string' ? body.messagePreview : '';
  const kind: PushNotificationKind = body.kind === 'heart' ? 'heart' : 'message';
  const language: 'ar' | 'en' = body.language === 'en' ? 'en' : 'ar';
  const messageId =
    typeof body.messageId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(body.messageId.trim())
      ? body.messageId.trim()
      : '';
  const rawTokens = Array.isArray(body.sealedTokens) ? body.sealedTokens : [];

  if (!UID_REGEX.test(partnerUid) || partnerUid === authResult.uid) {
    sendJson(res, 400, { error: 'INVALID_RECIPIENT' });
    return;
  }

  const expectedRoom = buildDirectThreadCode(authResult.uid, partnerUid);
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

  const payloadStr = buildPushNotificationPayload({
    senderName,
    roomCode: expectedRoom,
    messagePreview,
    kind,
    messageId,
    language,
  });

  const results = await Promise.allSettled(
    uniqueTokens.map(async (token) => {
      const sub = unsealPushSubscription(token, partnerUid, state);
      if (!sub) {
        return { status: 'invalid' as const };
      }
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
