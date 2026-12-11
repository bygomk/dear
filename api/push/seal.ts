import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import net from 'net';

const FIREBASE_PROJECT_ID = (
  process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0036038284'
).trim();

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const P256DH_REGEX = /^[A-Za-z0-9_-]{40,200}=*$/;
const AUTH_KEY_REGEX = /^[A-Za-z0-9_-]{12,80}=*$/;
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
  const uid = authResult.uid;

  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (
    !/^[A-Za-z0-9_-]{60,140}$/.test(publicKey) ||
    !/^[A-Za-z0-9_-]{32,120}$/.test(privateKey)
  ) {
    sendJson(res, 503, { error: 'PUSH_NOT_CONFIGURED' });
    return;
  }

  const body = (await readJsonBody(req)) as Record<string, unknown> | null;
  const rawSub = body?.subscription;
  if (!rawSub || typeof rawSub !== 'object' || Array.isArray(rawSub)) {
    sendJson(res, 400, { error: 'INVALID_SUBSCRIPTION' });
    return;
  }

  const subObj = rawSub as Record<string, unknown>;
  if (!isAllowedPushEndpoint(subObj.endpoint)) {
    sendJson(res, 400, { error: 'INVALID_SUBSCRIPTION' });
    return;
  }
  const keys = subObj.keys as Record<string, unknown> | undefined;
  if (
    !keys ||
    typeof keys !== 'object' ||
    typeof keys.p256dh !== 'string' ||
    typeof keys.auth !== 'string'
  ) {
    sendJson(res, 400, { error: 'INVALID_SUBSCRIPTION' });
    return;
  }
  const endpoint = subObj.endpoint.trim();
  const p256dh = keys.p256dh.trim();
  const authKey = keys.auth.trim();
  if (!P256DH_REGEX.test(p256dh) || !AUTH_KEY_REGEX.test(authKey)) {
    sendJson(res, 400, { error: 'INVALID_SUBSCRIPTION' });
    return;
  }

  const sealSeed = (process.env.PUSH_ENCRYPTION_SECRET || '').trim() || privateKey;
  const aesKey = crypto
    .createHash('sha256')
    .update(`dear-push-seal-v1:${sealSeed}`)
    .digest();
  const hmacKey = crypto
    .createHash('sha256')
    .update(`dear-push-device-v1:${sealSeed}`)
    .digest();

  const deviceHash = crypto
    .createHmac('sha256', hmacKey)
    .update(`${uid}:${endpoint}`)
    .digest('hex')
    .slice(0, 12);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  cipher.setAAD(Buffer.from(`v1:${deviceHash}`, 'utf8'));

  const plaintext = JSON.stringify({
    v: 1,
    uid,
    endpoint,
    p256dh,
    auth: authKey,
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

  sendJson(res, 200, { sealedToken, deviceHash });
}
