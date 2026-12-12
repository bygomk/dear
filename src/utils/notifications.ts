export type BrowserNotificationPermission =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export interface PushConfigResponse {
  configured: boolean;
  persistent: boolean;
  publicKey: string | null;
}

export interface SealedDevicePushResult {
  ok: boolean;
  sealedToken?: string;
  deviceHash?: string;
  persistent?: boolean;
  reason?: 'unsupported' | 'not_configured' | 'no_sw' | 'denied' | 'failed';
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  const perm = Notification.permission;
  if (perm === 'granted' || perm === 'denied' || perm === 'default') {
    return perm;
  }
  return 'default';
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const navStandalone =
    typeof navigator !== 'undefined' &&
    'standalone' in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const displayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return navStandalone || displayStandalone;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iP(hone|ad|od)/i.test(ua);
}

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    typeof Notification !== 'undefined'
  );
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted' || result === 'denied' || result === 'default') {
      return result;
    }
    return getBrowserNotificationPermission();
  } catch {
    return getBrowserNotificationPermission();
  }
}

export function updateAppUnreadBadge(totalUnread: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (totalUnread > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(totalUnread).catch(() => {});
    } else if (totalUnread <= 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // Ignore browsers where Badging API is restricted
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function keysEqual(
  existingKey: ArrayBuffer | null | undefined,
  expectedKey: Uint8Array
): boolean {
  if (!existingKey) return true;
  const view = new Uint8Array(existingKey);
  if (view.length !== expectedKey.length) return false;
  for (let i = 0; i < view.length; i++) {
    if (view[i] !== expectedKey[i]) return false;
  }
  return true;
}

export async function getNotificationServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing && import.meta.env.DEV) {
      await navigator.serviceWorker.register('/sw-notifications.js', {
        scope: '/',
      });
    }
    const readyReg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 8000)),
    ]);
    if (readyReg?.active) {
      return readyReg;
    }
    const latest = await navigator.serviceWorker.getRegistration();
    return latest?.active ? latest : null;
  } catch {
    return null;
  }
}

export async function fetchPushConfig(): Promise<PushConfigResponse> {
  try {
    const res = await fetch('/api/push/config', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      return { configured: false, persistent: false, publicKey: null };
    }
    const data = (await res.json()) as Partial<PushConfigResponse>;
    return {
      configured: Boolean(data.configured && data.publicKey),
      persistent: Boolean(data.persistent),
      publicKey: typeof data.publicKey === 'string' ? data.publicKey : null,
    };
  } catch {
    return { configured: false, persistent: false, publicKey: null };
  }
}

export async function subscribeAndSealDevicePush(
  idToken: string
): Promise<SealedDevicePushResult> {
  if (!isWebPushSupported()) {
    return { ok: false, reason: 'unsupported' };
  }
  if (getBrowserNotificationPermission() !== 'granted') {
    return { ok: false, reason: 'denied' };
  }

  const config = await fetchPushConfig();
  if (!config.configured || !config.publicKey) {
    return { ok: false, reason: 'not_configured' };
  }

  const reg = await getNotificationServiceWorkerRegistration();
  if (!reg || !reg.pushManager) {
    return { ok: false, reason: 'no_sw' };
  }

  try {
    const expectedKey = urlBase64ToUint8Array(config.publicKey);
    let sub = await reg.pushManager.getSubscription();
    if (sub && !keysEqual(sub.options?.applicationServerKey, expectedKey)) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
    if (!sub) {
      try {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: expectedKey,
        });
      } catch {
        const stale = await reg.pushManager.getSubscription().catch(() => null);
        if (stale) {
          await stale.unsubscribe().catch(() => {});
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: expectedKey,
          });
        }
      }
    }

    if (!sub) {
      return { ok: false, reason: 'failed' };
    }

    const res = await fetch('/api/push/seal', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    if (!res.ok) {
      return { ok: false, reason: 'failed' };
    }
    const sealed = (await res.json()) as {
      sealedToken?: string;
      deviceHash?: string;
    };
    if (!sealed.sealedToken || !sealed.deviceHash) {
      return { ok: false, reason: 'failed' };
    }

    return {
      ok: true,
      sealedToken: sealed.sealedToken,
      deviceHash: sealed.deviceHash,
      persistent: config.persistent,
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

const deadSealedPushTokens = new Set<string>();

export function filterActivePushTokens(
  tokens: readonly string[],
  deadSet: ReadonlySet<string> = deadSealedPushTokens
): string[] {
  const seen = new Set<string>();
  const active: string[] = [];
  for (const token of tokens) {
    if (typeof token !== 'string' || !token) continue;
    if (deadSet.has(token) || seen.has(token)) continue;
    seen.add(token);
    active.push(token);
  }
  return active;
}

export async function getExistingDevicePushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await getNotificationServiceWorkerRegistration();
    if (!reg || !reg.pushManager) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function unsubscribeDevicePush(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  try {
    const reg = await getNotificationServiceWorkerRegistration();
    if (!reg || !reg.pushManager) return false;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return false;
    return await sub.unsubscribe();
  } catch {
    return false;
  }
}

export async function dispatchIncomingPushNotification(params: {
  idToken: string;
  roomCode: string;
  partnerUid: string;
  senderName: string;
  messagePreview?: string;
  sealedTokens: readonly string[];
  kind?: 'message' | 'heart';
  messageId?: string;
  language?: 'ar' | 'en';
}): Promise<string[]> {
  if (!params.idToken || !params.roomCode || !params.partnerUid) return [];
  const activeTokens = filterActivePushTokens(params.sealedTokens).slice(0, 5);
  if (activeTokens.length === 0) return [];

  try {
    const res = await fetch('/api/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({
        roomCode: params.roomCode,
        partnerUid: params.partnerUid,
        senderName: params.senderName,
        messagePreview: params.messagePreview || '',
        sealedTokens: activeTokens,
        ...(params.kind ? { kind: params.kind } : {}),
        ...(params.messageId ? { messageId: params.messageId } : {}),
        ...(params.language ? { language: params.language } : {}),
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => null)) as
      | { expiredTokens?: unknown }
      | null;
    const expired = Array.isArray(data?.expiredTokens)
      ? data.expiredTokens.filter((t): t is string => typeof t === 'string' && t.length > 0)
      : [];
    for (const token of expired) {
      deadSealedPushTokens.add(token);
    }
    return expired;
  } catch {
    // Push delivery failure must never disrupt letter stamping
    return [];
  }
}

export interface IncomingLetterNotificationParams {
  title: string;
  body: string;
  roomCode: string;
  tag: string;
  onFallbackClick?: (roomCode: string) => void;
}

export async function showIncomingLetterNotification({
  title,
  body,
  roomCode,
  tag,
  onFallbackClick,
}: IncomingLetterNotificationParams): Promise<boolean> {
  if (getBrowserNotificationPermission() !== 'granted') {
    return false;
  }

  const targetUrl = roomCode ? `/?room=${encodeURIComponent(roomCode)}` : '/';

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        if (typeof reg.getNotifications === 'function') {
          const existing = await reg.getNotifications({ tag }).catch(() => []);
          if (existing.length > 0) {
            return true;
          }
        }
        await reg.showNotification(title, {
          body,
          icon: '/favicon-192.png',
          badge: '/favicon-192.png',
          tag,
          renotify: true,
          data: {
            url: targetUrl,
            roomCode,
          },
        } as NotificationOptions & { renotify?: boolean });
        return true;
      }
    } catch {
      // Fall through to window Notification fallback on desktop dev sessions
    }
  }

  try {
    const n = new Notification(title, {
      body,
      icon: '/favicon-192.png',
      tag,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus errors
      }
      if (onFallbackClick && roomCode) {
        onFallbackClick(roomCode);
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
