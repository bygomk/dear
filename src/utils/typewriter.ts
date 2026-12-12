import type {
  AppLanguage,
  AppTheme,
  LocalReadCursor,
  MessagePhotoRef,
  MessageReplySnapshot,
  PaperStock,
  PartnerPublicProfile,
  PinnedMessageSnapshot,
  RoomSummary,
  StampedMessage,
} from '../types';

export const MAX_MESSAGE_CHARS = 3000;
export const CARRIAGE_COLUMNS = 34;

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_CHAR_REGEX = /[A-Za-z]/;

/**
 * Detects whether a line or message should render RTL (Arabic) or LTR (English).
 * Inspects the first strong directional character so leading digits/punctuation don't flip direction.
 */
export function detectTextDirection(text: string): 'rtl' | 'ltr' {
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ARABIC_CHAR_REGEX.test(ch)) {
      return 'rtl';
    }
    if (LATIN_CHAR_REGEX.test(ch)) {
      return 'ltr';
    }
  }
  return 'ltr';
}

export interface CarriagePosition {
  col: number;
  ratio: number; // 0.14 .. 0.86 horizontal position along the carriage rod
  lineIndex: number;
  currentLineText: string;
  direction: 'rtl' | 'ltr';
}

/**
 * Computes the horizontal position of the sliding carriage head and lamp cone
 * based on the current active line and text direction (LTR sweeps left->right,
 * RTL sweeps right->left).
 */
export function computeCarriagePosition(
  text: string,
  maxCols: number = CARRIAGE_COLUMNS,
  fallbackDirection: 'rtl' | 'ltr' = 'ltr'
): CarriagePosition {
  const lines = text.split('\n');
  const lineIndex = Math.max(0, lines.length - 1);
  const currentLineText = lines[lineIndex] ?? '';
  const direction = currentLineText.trim().length > 0
    ? detectTextDirection(currentLineText)
    : text.trim().length > 0
      ? detectTextDirection(text)
      : fallbackDirection;

  const col = currentLineText.length % (maxCols + 1);
  const progress = Math.min(1, col / maxCols);
  const minRatio = 0.14;
  const maxRatio = 0.86;
  const span = maxRatio - minRatio;

  const ratio = direction === 'rtl'
    ? maxRatio - progress * span
    : minRatio + progress * span;

  return {
    col,
    ratio: Number(ratio.toFixed(4)),
    lineIndex,
    currentLineText,
    direction,
  };
}

/**
 * Deterministic per-character ink impression variation so typed letters look
 * physically stamped through a worn ink ribbon without render flicker.
 */
export function computeInkImpression(charIndex: number, seed: number): {
  opacity: number;
  offsetY: number;
  blur: number;
} {
  const hash = Math.abs(Math.sin((charIndex + 1) * 12.9898 + (seed + 1) * 78.233) * 43758.5453);
  const frac = hash - Math.floor(hash);
  const opacity = 0.82 + frac * 0.18;
  const offsetY = (frac - 0.5) * 0.7;
  const blur = frac > 0.72 ? 0.35 : 0.12;
  return {
    opacity: Number(opacity.toFixed(3)),
    offsetY: Number(offsetY.toFixed(2)),
    blur: Number(blur.toFixed(2)),
  };
}

export function formatCharCounter(count: number, max: number = MAX_MESSAGE_CHARS): string {
  const clamped = Math.max(0, Math.min(count, max));
  return `${clamped.toLocaleString('en-US')} / ${max.toLocaleString('en-US')}`;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 64);
}

export function normalizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 24);
}

export function validateMessageText(
  text: string,
  maxChars: number = MAX_MESSAGE_CHARS
): { ok: boolean; reason?: 'empty' | 'too_long' } {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return { ok: false, reason: 'empty' };
  }
  if (text.length > maxChars) {
    return { ok: false, reason: 'too_long' };
  }
  return { ok: true };
}

export function formatStampDate(timestamp: number): string {
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} · ${hours}:${mins}`;
}

export function formatStampTime(timestamp: number): string {
  const d = new Date(timestamp);
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${mins}`;
}

export function getMessageDayKey(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDayDividerLabel(
  timestamp: number,
  language: 'ar' | 'en',
  now: number = Date.now()
): string {
  const msgDate = new Date(timestamp);
  const nowDate = new Date(now);
  const msgMidnight = new Date(
    msgDate.getFullYear(),
    msgDate.getMonth(),
    msgDate.getDate()
  ).getTime();
  const nowMidnight = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  const diffDays = Math.round((nowMidnight - msgMidnight) / 86400000);

  if (diffDays === 0) {
    return language === 'ar' ? 'اليوم' : 'Today';
  }
  if (diffDays === 1) {
    return language === 'ar' ? 'أمس' : 'Yesterday';
  }
  if (diffDays === 2) {
    return language === 'ar' ? 'قبل أمس' : '2 days ago';
  }

  const day = String(msgDate.getDate()).padStart(2, '0');
  const month = String(msgDate.getMonth() + 1).padStart(2, '0');
  const year = msgDate.getFullYear();
  return `${day}/${month}/${year}`;
}

export function isValidInkColor(val: unknown): val is 'carbon' | 'cobalt' | 'crimson' {
  return val === 'carbon' || val === 'cobalt' || val === 'crimson';
}

export function resolveParticipantInk(
  senderId: string,
  fallbackInk: 'carbon' | 'cobalt' | 'crimson',
  participantInks?: Record<string, 'carbon' | 'cobalt' | 'crimson'>
): 'carbon' | 'cobalt' | 'crimson' {
  const liveInk = participantInks?.[senderId];
  return isValidInkColor(liveInk) ? liveInk : fallbackInk;
}

export const MAX_BIO_CHARS = 80;
export const MAX_AVATAR_URL_CHARS = 65000;

const AVATAR_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeBio(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_BIO_CHARS);
}

export function isValidAvatarUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val === '') return true;
  return val.length <= MAX_AVATAR_URL_CHARS && AVATAR_DATA_URL_REGEX.test(val);
}

export function sanitizeAvatarUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.length <= MAX_AVATAR_URL_CHARS && AVATAR_DATA_URL_REGEX.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function computeSquareCropRect(
  srcWidth: number,
  srcHeight: number
): { sx: number; sy: number; size: number } {
  const safeW = Math.max(1, Math.floor(srcWidth));
  const safeH = Math.max(1, Math.floor(srcHeight));
  const size = Math.min(safeW, safeH);
  const sx = Math.floor((safeW - size) / 2);
  const sy = Math.floor((safeH - size) / 2);
  return { sx, sy, size };
}

export function getProfileInitial(displayName: string, handle?: string): string {
  const cleanName = displayName.trim();
  if (cleanName) {
    return Array.from(cleanName)[0].toUpperCase();
  }
  const cleanHandle = (handle || '').replace(/^@+/, '').trim();
  if (cleanHandle) {
    return Array.from(cleanHandle)[0].toUpperCase();
  }
  return 'D';
}

export function isValidHandleFormat(raw: string): boolean {
  const clean = normalizeHandle(raw);
  return clean.length >= 2 && clean.length <= 24 && /^[a-z0-9_.-]+$/.test(clean);
}

export function buildDirectThreadCode(uidA: string, uidB: string): string {
  const sanitize = (uid: string) =>
    uid
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 14) || 'USER';
  const [first, second] = [uidA, uidB].sort();
  return `DM-${sanitize(first)}-${sanitize(second)}`;
}

export function buildPersonalNotesCode(uid: string): string {
  const clean =
    uid
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 48) || 'USER';
  return `NOTES-${clean}`;
}

export function findLastReadMessageId(
  messages: ReadonlyArray<{ id: string; senderId: string; createdAt: number }>,
  currentUserId: string,
  partnerReadAt: number,
  readReceiptsEnabled: boolean
): string | null {
  if (!readReceiptsEnabled || !partnerReadAt || partnerReadAt <= 0) {
    return null;
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.senderId === currentUserId && m.createdAt <= partnerReadAt) {
      return m.id;
    }
  }
  return null;
}

export type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export function getTimePeriod(hour: number): DayPeriod {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

export function pickWelcomeGreeting(
  displayName: string,
  language: 'ar' | 'en',
  now: number = Date.now(),
  variantIndex: number = 0
): { headline: string; prompt: string } {
  const firstWord = displayName.trim().split(/\s+/)[0] || '';
  const name = firstWord || (language === 'ar' ? 'صديقي' : 'friend');
  const period = getTimePeriod(new Date(now).getHours());

  if (language === 'ar') {
    const timeGreetings: Record<DayPeriod, string> = {
      morning: `صباح الندى يا ${name}.. أول فكرة تكتبها الآن قد تصنع يومك كله.`,
      afternoon: `أهلاً بك يا ${name}؛ دع ضجيج اليوم جانباً واكتب على مهل.`,
      evening: `مساء السكينة يا ${name}.. المصباح مضاء، والورقة بانتظار حرفك الأول.`,
      night: `في سكون هذا الليل يا ${name}، للكلمات الصادقة على الورق وقعٌ لا يُنسى.`,
    };
    const pool = [
      timeGreetings[period],
      `مرحباً يا ${name}.. أحياناً رسالة واحدة صادقة تمنح يوماً كاملاً معنى آخر.`,
      `أهلاً بعودتك يا ${name}؛ كل فكرة لم تُكتب بعد تنتظر لمسة مفتاح.`,
      `طاب حضورك يا ${name}.. بين الورقة والحبر مساحة هادئة تشبهك.`,
      `سعداء بلقائك يا ${name}؛ اترك أثراً دافئاً في ملاحظاتك أو في قلب من تراسله.`,
      `يا أهلاً يا ${name}.. خذ نفساً عميقاً، فالورقة هنا تسمعك دون استعجال.`,
      `نورت مكتبك يا ${name}؛ هل ندوّن خاطرةً عابرة أم نبعث برسالة؟`,
      `أهلاً بك يا ${name}.. الحروف المطبوعة تبقى حين تمرّ كل الأحاديث السريعة.`,
    ];
    const safeIdx = Math.abs(Math.floor(variantIndex)) % pool.length;
    return {
      headline: pool[safeIdx],
      prompt: 'اختر وجهتك على الورق — خاطرة خاصة بك أو رسالة لمن تحب.',
    };
  }

  const timeGreetings: Record<DayPeriod, string> = {
    morning: `Good morning, ${name}. A fresh sheet and quiet morning light are yours.`,
    afternoon: `Welcome in, ${name}. Step away from the rush and leave a thoughtful line.`,
    evening: `Good evening, ${name}. The desk lamp is lit, and the platen awaits your voice.`,
    night: `Late-night stillness suits paper best, ${name}. Set down what matters before sleep.`,
  };
  const pool = [
    timeGreetings[period],
    `Welcome back, ${name}. One honest letter can warm an entire week.`,
    `Glad you're here, ${name}. Every quiet thought deserves to be stamped in ink.`,
    `Fresh paper loaded, ${name}. Write for yourself, or reach across the distance.`,
    `A calm corner awaits, ${name}. Let the keys carry what has been waiting to be said.`,
    `Take your time, ${name}. Printed words stay long after quick chats fade.`,
    `Good to see you at the desk, ${name}. Ready for a private note or a dear friend?`,
    `Ink ribbon set, ${name}. Begin with a single word and see where it leads.`,
  ];
  const safeIdx = Math.abs(Math.floor(variantIndex)) % pool.length;
  return {
    headline: pool[safeIdx],
    prompt: 'Choose where to begin — a private note on paper or a quiet letter.',
  };
}

export function computeTypewriterRevealCount(
  elapsedMs: number,
  totalLength: number,
  charIntervalMs: number = 32
): number {
  if (totalLength <= 0) return 0;
  if (elapsedMs <= 0) return 0;
  const safeInterval = Math.max(8, charIntervalMs);
  return Math.min(totalLength, Math.floor(elapsedMs / safeInterval));
}

export interface KeyAcousticProfile {
  pitch: number; // ~0.88 .. 1.14 natural mechanical resonance multiplier
  brightness: number; // ~0.86 .. 1.18 transient crispness filter tilt
  pan: number; // -0.22 .. +0.22 subtle stereo width
  variant: 0 | 1 | 2; // deterministic mechanical sample bank index (key1/key2/key3)
  slot: number; // 0..25 physical key slot (A..Z), 26 Space, 27 Backspace, 28 Enter
}

const KEY_TO_LETTER_SLOT: Record<string, number> = {
  // Top row digits & symbols -> spread cleanly across distinct physical key slots
  Digit1: 16, '1': 16, '١': 16,
  Digit2: 22, '2': 22, '٢': 22,
  Digit3: 4, '3': 4, '٣': 4,
  Digit4: 17, '4': 17, '٤': 17,
  Digit5: 19, '5': 19, '٥': 19,
  Digit6: 24, '6': 24, '٦': 24,
  Digit7: 20, '7': 20, '٧': 20,
  Digit8: 8, '8': 8, '٨': 8,
  Digit9: 14, '9': 14, '٩': 14,
  Digit0: 15, '0': 15, '٠': 15,
  Minus: 10, '-': 10,
  Equal: 11, '=': 11,

  // Row 1 alpha (QWERTY + standard Arabic PC layout -> exact alphabetical slot A=0..Z=25)
  KeyQ: 16, q: 16, 'ض': 16,
  KeyW: 22, w: 22, 'ص': 22,
  KeyE: 4, e: 4, 'ث': 4,
  KeyR: 17, r: 17, 'ق': 17,
  KeyT: 19, t: 19, 'ف': 19,
  KeyY: 24, y: 24, 'غ': 24,
  KeyU: 20, u: 20, 'ع': 20,
  KeyI: 8, i: 8, 'ه': 8,
  KeyO: 14, o: 14, 'خ': 14,
  KeyP: 15, p: 15, 'ح': 15,
  BracketLeft: 10, '[': 10, 'ج': 10,
  BracketRight: 11, ']': 11, 'د': 11,

  // Row 2 home row
  KeyA: 0, a: 0, 'ش': 0,
  KeyS: 18, s: 18, 'س': 18,
  KeyD: 3, d: 3, 'ي': 3,
  KeyF: 5, f: 5, 'ب': 5,
  KeyG: 6, g: 6, 'ل': 6,
  KeyH: 7, h: 7, 'ا': 7, 'أ': 7, 'إ': 7, 'آ': 7,
  KeyJ: 9, j: 9, 'ت': 9,
  KeyK: 10, k: 10, 'ن': 10,
  KeyL: 11, l: 11, 'م': 11,
  Semicolon: 14, ';': 14, '؛': 14, 'ك': 14,
  Quote: 15, "'": 15, 'ط': 15,

  // Row 3 bottom row
  KeyZ: 25, z: 25, 'ئ': 25,
  KeyX: 23, x: 23, 'ء': 23,
  KeyC: 2, c: 2, 'ؤ': 2,
  KeyV: 21, v: 21, 'ر': 21,
  KeyB: 1, b: 1, 'لا': 1, 'ى': 1,
  KeyN: 13, n: 13, 'ة': 13,
  KeyM: 12, m: 12, 'و': 12,
  Comma: 12, ',': 12, '،': 12, 'ز': 12,
  Period: 13, '.': 13, 'ظ': 13,
  Slash: 16, '/': 16, '؟': 16, 'ذ': 16,
};

/**
 * Resolves a pressed key/code or pasted character to a real per-key audio sprite slot:
 * - 0..25: physical KeyA..KeyZ (alphabetical order matching the 29-slot studio pack)
 * - 26: Space
 * - 27: Backspace
 * - 28: Enter / Return
 */
export function resolveSoundKeySlot(keyOrCode: string): number {
  if (keyOrCode === ' ' || keyOrCode === 'Space') return 26;
  if (keyOrCode === '\n' || keyOrCode === '\r' || keyOrCode === '\r\n') return 28;
  const trimmed = keyOrCode.trim();
  if (!trimmed) return 26;
  if (trimmed === 'Backspace') return 27;
  if (trimmed === 'Enter') return 28;

  const exact = KEY_TO_LETTER_SLOT[trimmed];
  if (typeof exact === 'number') return exact;

  const normalized = trimmed.length === 1 ? trimmed.toLowerCase() : trimmed;
  const lowerMatch = KEY_TO_LETTER_SLOT[normalized];
  if (typeof lowerMatch === 'number') return lowerMatch;

  if (/^Key[A-Z]$/i.test(trimmed)) {
    const code = trimmed.charAt(3).toUpperCase().charCodeAt(0) - 65;
    if (code >= 0 && code < 26) return code;
  }

  const cp = normalized.codePointAt(0) ?? 65;
  return (cp * 7) % 26;
}

const KEY_GRID_COORDS: Record<string, readonly [number, number]> = {
  // Row 0: Numbers & top symbols (physical QWERTY columns 0..11)
  Digit1: [0, 0], '1': [0, 0], '١': [0, 0],
  Digit2: [0, 1], '2': [0, 1], '٢': [0, 1],
  Digit3: [0, 2], '3': [0, 2], '٣': [0, 2],
  Digit4: [0, 3], '4': [0, 3], '٤': [0, 3],
  Digit5: [0, 4], '5': [0, 4], '٥': [0, 4],
  Digit6: [0, 5], '6': [0, 5], '٦': [0, 5],
  Digit7: [0, 6], '7': [0, 6], '٧': [0, 6],
  Digit8: [0, 7], '8': [0, 7], '٨': [0, 7],
  Digit9: [0, 8], '9': [0, 8], '٩': [0, 8],
  Digit0: [0, 9], '0': [0, 9], '٠': [0, 9],
  Minus: [0, 10], '-': [0, 10],
  Equal: [0, 11], '=': [0, 11],

  // Row 1: Top alpha row (QWERTY + standard Arabic PC layout)
  KeyQ: [1, 0], q: [1, 0], 'ض': [1, 0],
  KeyW: [1, 1], w: [1, 1], 'ص': [1, 1],
  KeyE: [1, 2], e: [1, 2], 'ث': [1, 2],
  KeyR: [1, 3], r: [1, 3], 'ق': [1, 3],
  KeyT: [1, 4], t: [1, 4], 'ف': [1, 4],
  KeyY: [1, 5], y: [1, 5], 'غ': [1, 5],
  KeyU: [1, 6], u: [1, 6], 'ع': [1, 6],
  KeyI: [1, 7], i: [1, 7], 'ه': [1, 7],
  KeyO: [1, 8], o: [1, 8], 'خ': [1, 8],
  KeyP: [1, 9], p: [1, 9], 'ح': [1, 9],
  BracketLeft: [1, 10], '[': [1, 10], 'ج': [1, 10],
  BracketRight: [1, 11], ']': [1, 11], 'د': [1, 11],

  // Row 2: Home row
  KeyA: [2, 0], a: [2, 0], 'ش': [2, 0],
  KeyS: [2, 1], s: [2, 1], 'س': [2, 1],
  KeyD: [2, 2], d: [2, 2], 'ي': [2, 2],
  KeyF: [2, 3], f: [2, 3], 'ب': [2, 3],
  KeyG: [2, 4], g: [2, 4], 'ل': [2, 4],
  KeyH: [2, 5], h: [2, 5], 'ا': [2, 5], 'أ': [2, 5], 'إ': [2, 5], 'آ': [2, 5],
  KeyJ: [2, 6], j: [2, 6], 'ت': [2, 6],
  KeyK: [2, 7], k: [2, 7], 'ن': [2, 7],
  KeyL: [2, 8], l: [2, 8], 'م': [2, 8],
  Semicolon: [2, 9], ';': [2, 9], '؛': [2, 9], 'ك': [2, 9],
  Quote: [2, 10], "'": [2, 10], 'ط': [2, 10],

  // Row 3: Bottom row
  KeyZ: [3, 0], z: [3, 0], 'ئ': [3, 0],
  KeyX: [3, 1], x: [3, 1], 'ء': [3, 1],
  KeyC: [3, 2], c: [3, 2], 'ؤ': [3, 2],
  KeyV: [3, 3], v: [3, 3], 'ر': [3, 3],
  KeyB: [3, 4], b: [3, 4], 'لا': [3, 4], 'ى': [3, 4],
  KeyN: [3, 5], n: [3, 5], 'ة': [3, 5],
  KeyM: [3, 6], m: [3, 6], 'و': [3, 6],
  Comma: [3, 7], ',': [3, 7], '،': [3, 7], 'ز': [3, 7],
  Period: [3, 8], '.': [3, 8], 'ظ': [3, 8],
  Slash: [3, 9], '/': [3, 9], '؟': [3, 9], 'ذ': [3, 9],
};

/**
 * Computes subtle mechanical pitch, brightness, stereo pan, and exact key audio slot
 * from the key's physical position on the keyboard and the platen carriage position.
 */
export function computeKeyAcousticProfile(
  keyOrCode: string,
  carriageCol: number = 17
): KeyAcousticProfile {
  const trimmed = keyOrCode.trim();
  const normalizedKey = trimmed.length === 1 ? trimmed.toLowerCase() : trimmed;
  let coords = KEY_GRID_COORDS[trimmed] ?? KEY_GRID_COORDS[normalizedKey];

  if (!coords) {
    const codePoint = (normalizedKey || ' ').charCodeAt(0);
    coords = [codePoint % 4, codePoint % 11];
  }

  const [row, col] = coords;
  const colRatio = Math.max(0, Math.min(1, col / 11)); // 0 (left) .. 1 (right)
  const rowShift = row === 0 ? 0.045 : row === 1 ? 0.02 : row === 2 ? 0 : -0.035;
  const clampedCol = Math.max(0, Math.min(CARRIAGE_COLUMNS, carriageCol));
  const distFromCenter = Math.abs(clampedCol - CARRIAGE_COLUMNS / 2) / (CARRIAGE_COLUMNS / 2);
  const carriageShift = (distFromCenter - 0.5) * 0.025;
  const keyDetune = (((row * 7 + col * 13) % 7) - 3) * 0.008;

  // Natural mechanical resonance spread (~0.88 bottom-left to ~1.14 top-right) — tactile, never melodic
  const basePitch = 0.92 + colRatio * 0.14 + rowShift + carriageShift + keyDetune;
  const pitch = Number(Math.max(0.88, Math.min(1.14, basePitch)).toFixed(3));

  // Center typebars hit shortest & crispest; outer levers are slightly warmer
  const centerFactor = 1 - Math.abs(colRatio - 0.5) * 2;
  const rowBrightness = row === 0 ? 0.05 : row === 1 ? 0.03 : row === 2 ? 0 : -0.04;
  const rawBrightness = 0.9 + centerFactor * 0.18 + rowBrightness;
  const brightness = Number(Math.max(0.86, Math.min(1.18, rawBrightness)).toFixed(3));

  const pan = Number(((colRatio - 0.5) * 0.44).toFixed(3));
  const variant = ((row + col) % 3) as 0 | 1 | 2;
  const slot = resolveSoundKeySlot(keyOrCode);

  return { pitch, brightness, pan, variant, slot };
}

export interface ResolvedPartnerDisplay {
  partnerId: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
  bio: string;
}

/**
 * Resolves the partner's display name, @handle, and avatar for a room,
 * prioritizing live synced profile metadata over stale room snapshots.
 */
export function resolvePartnerDisplay(
  room: Pick<
    RoomSummary,
    'kind' | 'title' | 'participants' | 'participantNames' | 'participantHandles'
  >,
  currentUserId: string,
  partnerProfiles?: Record<string, PartnerPublicProfile>
): ResolvedPartnerDisplay {
  const partnerId = room.participants.find((id) => id !== currentUserId) ?? '';
  if (!partnerId) {
    return {
      partnerId: '',
      displayName: room.title,
      handle: '',
      avatarUrl: '',
      bio: '',
    };
  }
  const live = partnerProfiles?.[partnerId];
  const snapshotName = room.participantNames?.[partnerId] || '';
  const snapshotHandle = room.participantHandles?.[partnerId] || '';
  const handle = live?.handle || snapshotHandle;
  const displayName = live?.displayName || snapshotName || handle || room.title;
  const avatarUrl = sanitizeAvatarUrl(live?.avatarUrl);
  const bio = live?.bio ? sanitizeBio(live.bio) : '';
  return {
    partnerId,
    displayName,
    handle,
    avatarUrl,
    bio,
  };
}

export interface RoomUnreadInfo {
  hasUnread: boolean;
  unreadCount: number;
}

/**
 * Computes unread message badge count for a direct correspondence room without
 * false positives on self-sent messages, active threads, or legacy pre-cursor rooms.
 */
export function computeRoomUnreadInfo(
  room: Pick<
    RoomSummary,
    | 'code'
    | 'kind'
    | 'messageCount'
    | 'lastSenderId'
    | 'lastMessageAt'
    | 'readMessageCounts'
    | 'readCursors'
  >,
  currentUserId: string,
  activeRoomCode: string | null,
  localReadState?: Record<string, LocalReadCursor>
): RoomUnreadInfo {
  if (!currentUserId || room.kind !== 'direct' || room.messageCount <= 0) {
    return { hasUnread: false, unreadCount: 0 };
  }
  if (activeRoomCode && activeRoomCode === room.code) {
    return { hasUnread: false, unreadCount: 0 };
  }
  if (!room.lastSenderId || room.lastSenderId === currentUserId) {
    return { hasUnread: false, unreadCount: 0 };
  }

  const cloudReadCount = room.readMessageCounts?.[currentUserId] ?? 0;
  const localReadCount = localReadState?.[room.code]?.readCount ?? 0;
  const knownReadCount = Math.max(cloudReadCount, localReadCount);

  const cloudReadAt = room.readCursors?.[currentUserId] ?? 0;
  const localReadAt = localReadState?.[room.code]?.readAt ?? 0;
  const knownReadAt = Math.max(cloudReadAt, localReadAt);

  if (knownReadCount > 0) {
    const unread = Math.max(0, room.messageCount - knownReadCount);
    return { hasUnread: unread > 0, unreadCount: unread };
  }

  if (knownReadAt > 0) {
    if (room.lastMessageAt && room.lastMessageAt <= knownReadAt) {
      return { hasUnread: false, unreadCount: 0 };
    }
    return { hasUnread: true, unreadCount: 1 };
  }

  return { hasUnread: true, unreadCount: room.messageCount };
}

export function computeTotalUnreadCount(
  rooms: readonly Pick<
    RoomSummary,
    | 'code'
    | 'kind'
    | 'messageCount'
    | 'lastSenderId'
    | 'lastMessageAt'
    | 'readMessageCounts'
    | 'readCursors'
  >[],
  currentUserId: string,
  activeRoomCode: string | null,
  localReadState?: Record<string, LocalReadCursor>
): number {
  let total = 0;
  for (const room of rooms) {
    total += computeRoomUnreadInfo(room, currentUserId, activeRoomCode, localReadState).unreadCount;
  }
  return total;
}

export function buildUserInviteLink(origin: string, handle: string): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  const cleanHandle = normalizeHandle(handle);
  if (!cleanOrigin || !isValidHandleFormat(cleanHandle)) {
    return '';
  }
  return `${cleanOrigin}/?invite=${encodeURIComponent(cleanHandle)}`;
}

export function extractInviteHandleFromSearch(search: string): string {
  if (!search) return '';
  const queryText = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(queryText);
  const raw = params.get('invite') || params.get('to') || '';
  const clean = normalizeHandle(raw);
  return isValidHandleFormat(clean) ? clean : '';
}

export interface RoomSummaryRollback {
  messageCount: number;
  lastMessagePreview: string;
  lastSenderId: string | null;
  lastMessageAt: number | null;
}

export function computeRoomSummaryAfterMessageDelete(
  remainingMessages: readonly Pick<StampedMessage, 'senderId' | 'text' | 'createdAt' | 'photo'>[]
): RoomSummaryRollback {
  if (remainingMessages.length === 0) {
    return {
      messageCount: 0,
      lastMessagePreview: '',
      lastSenderId: null,
      lastMessageAt: null,
    };
  }
  const last = remainingMessages[remainingMessages.length - 1];
  return {
    messageCount: remainingMessages.length,
    lastMessagePreview: formatPhotoLastPreview(last.text, Boolean(last.photo)),
    lastSenderId: last.senderId,
    lastMessageAt: last.createdAt > 0 ? last.createdAt : null,
  };
}

export const RECENT_AUTH_WINDOW_MS = 4 * 60 * 1000;

export function needsRecentAuthForAccountDelete(
  lastSignInTime?: string | null,
  nowMs: number = Date.now(),
  maxAgeMs: number = RECENT_AUTH_WINDOW_MS
): boolean {
  if (!lastSignInTime) return true;
  const signedInMs = Date.parse(lastSignInTime);
  if (!Number.isFinite(signedInMs)) return true;
  return nowMs - signedInMs > maxAgeMs;
}

export type AccountDeleteErrorReason =
  | 'reauth_cancelled'
  | 'popup_blocked'
  | 'requires_recent_login'
  | 'failed';

export function classifyAccountDeleteError(err: unknown): AccountDeleteErrorReason {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const combined = `${code} ${msg}`;

  if (
    combined.includes('auth/popup-closed-by-user') ||
    combined.includes('auth/cancelled-popup-request')
  ) {
    return 'reauth_cancelled';
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'popup_blocked';
  }
  if (combined.includes('auth/requires-recent-login')) {
    return 'requires_recent_login';
  }
  return 'failed';
}

export function isValidAccountDeleteConfirmation(raw: string): boolean {
  const clean = raw.trim();
  return clean.toUpperCase() === 'DELETE' || clean === 'حذف';
}

export type SignInErrorReason =
  | 'unauthorized_domain'
  | 'popup_blocked'
  | 'cancelled'
  | 'failed';

export function classifySignInError(err: unknown): SignInErrorReason {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const combined = `${code} ${msg}`;

  if (combined.includes('auth/unauthorized-domain')) {
    return 'unauthorized_domain';
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'popup_blocked';
  }
  if (
    combined.includes('auth/popup-closed-by-user') ||
    combined.includes('auth/cancelled-popup-request')
  ) {
    return 'cancelled';
  }
  return 'failed';
}

export function shouldShowBetaNotice(
  profile: { id: string; betaNoticeSeen?: boolean } | null | undefined,
  localAcknowledged: boolean
): boolean {
  if (!profile || !profile.id) return false;
  if (profile.betaNoticeSeen === true) return false;
  if (localAcknowledged) return false;
  return true;
}

export const CURRENT_UPDATE_NOTICE_VERSION = '0.5';

export function shouldShowUpdateNotice(
  profile: { id: string; seenUpdateVersion?: string } | null | undefined,
  currentVersion: string,
  localSeenVersion: string | null | undefined
): boolean {
  if (!profile || !profile.id || !currentVersion) return false;
  if (profile.seenUpdateVersion === currentVersion) return false;
  if (localSeenVersion === currentVersion) return false;
  return true;
}

export interface RoomNotificationWatermark {
  messageCount: number;
  lastMessageAt: number;
}

export function buildRoomWatermarks(
  rooms: readonly Pick<RoomSummary, 'code' | 'messageCount' | 'lastMessageAt'>[]
): Record<string, RoomNotificationWatermark> {
  const map: Record<string, RoomNotificationWatermark> = {};
  for (const r of rooms) {
    map[r.code] = {
      messageCount: r.messageCount,
      lastMessageAt: r.lastMessageAt ?? 0,
    };
  }
  return map;
}

export function detectNewIncomingRooms<
  T extends Pick<
    RoomSummary,
    'code' | 'kind' | 'messageCount' | 'lastSenderId' | 'lastMessageAt' | 'lastMessagePreview'
  >,
>(
  prevWatermarks: Record<string, RoomNotificationWatermark> | null,
  nextRooms: readonly T[],
  currentUserId: string,
  activeRoomCode: string | null,
  isDocumentVisible: boolean
): T[] {
  if (!prevWatermarks || !currentUserId) return [];
  const incoming: T[] = [];
  for (const room of nextRooms) {
    if (room.kind !== 'direct' || room.messageCount <= 0) continue;
    if (!room.lastSenderId || room.lastSenderId === currentUserId) continue;

    const prev = prevWatermarks[room.code];
    const nextAt = room.lastMessageAt ?? 0;
    const isStrictlyNewer = !prev
      ? true
      : room.messageCount > prev.messageCount || nextAt > prev.lastMessageAt;
    if (!isStrictlyNewer) continue;

    const isViewingSameThread = isDocumentVisible && activeRoomCode === room.code;
    if (isViewingSameThread) continue;

    incoming.push(room);
  }
  return incoming;
}

export function shouldDispatchOsNotification(isDocumentVisible: boolean): boolean {
  return !isDocumentVisible;
}

export function formatBrowserTabTitle(baseTitle: string, totalUnread: number): string {
  const count = Math.max(0, Math.floor(totalUnread));
  if (count <= 0) return baseTitle;
  const label = count > 99 ? '99+' : String(count);
  return `(${label}) ${baseTitle}`;
}

export function clampCaretPosition(text: string, pos: number): number {
  if (!Number.isFinite(pos)) return text.length;
  return Math.max(0, Math.min(text.length, Math.floor(pos)));
}

export function getVisualCaretDelta(
  direction: 'ltr' | 'rtl',
  visualMove: 'left' | 'right'
): -1 | 1 {
  if (direction === 'rtl') {
    return visualMove === 'left' ? 1 : -1;
  }
  return visualMove === 'left' ? -1 : 1;
}

export function stepCaretByChar(text: string, pos: number, delta: -1 | 1): number {
  const clamped = clampCaretPosition(text, pos);
  return clampCaretPosition(text, clamped + delta);
}

export function stepCaretByWord(text: string, pos: number, delta: -1 | 1): number {
  let i = clampCaretPosition(text, pos);
  if (delta < 0) {
    while (i > 0 && /\s/.test(text[i - 1])) {
      i -= 1;
    }
    while (i > 0 && !/\s/.test(text[i - 1])) {
      i -= 1;
    }
    return i;
  }
  while (i < text.length && /\s/.test(text[i])) {
    i += 1;
  }
  while (i < text.length && !/\s/.test(text[i])) {
    i += 1;
  }
  return i;
}

export type RoomDraftMap = Record<string, string>;

export function getRoomDraftStorageKey(uid: string): string {
  return `platen_drafts_v1_${uid}`;
}

export function parseRoomDraftMap(raw: string | null | undefined): RoomDraftMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: RoomDraftMap = {};
    for (const [roomCode, text] of Object.entries(parsed as Record<string, unknown>)) {
      if (!roomCode || typeof text !== 'string') continue;
      const bounded = text.length > MAX_MESSAGE_CHARS ? text.slice(0, MAX_MESSAGE_CHARS) : text;
      if (bounded.trim().length > 0) {
        clean[roomCode] = bounded;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function upsertRoomDraft(
  drafts: RoomDraftMap,
  roomCode: string,
  text: string
): RoomDraftMap {
  if (!roomCode) return drafts;
  const bounded = text.length > MAX_MESSAGE_CHARS ? text.slice(0, MAX_MESSAGE_CHARS) : text;
  if (bounded.trim().length === 0) {
    return removeRoomDraft(drafts, roomCode);
  }
  if (drafts[roomCode] === bounded) return drafts;
  return {
    ...drafts,
    [roomCode]: bounded,
  };
}

export function removeRoomDraft(drafts: RoomDraftMap, roomCode: string): RoomDraftMap {
  if (!roomCode || !(roomCode in drafts)) return drafts;
  const next = { ...drafts };
  delete next[roomCode];
  return next;
}

export function formatDraftPreview(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export const MAX_REPLY_QUOTE_CHARS = 240;

export function buildReplySnapshot(
  source:
    | (Pick<StampedMessage, 'id' | 'senderId' | 'senderName' | 'text'> & {
        photo?: MessagePhotoRef;
      })
    | null
    | undefined
): MessageReplySnapshot | undefined {
  if (!source) return undefined;
  const messageId = typeof source.id === 'string' ? source.id.trim() : '';
  const senderId = typeof source.senderId === 'string' ? source.senderId.trim() : '';
  if (!messageId || !senderId) return undefined;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(messageId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(senderId)) {
    return undefined;
  }

  const normalizedText = typeof source.text === 'string' ? source.text.replace(/\s+/g, ' ').trim() : '';
  const fallbackText = normalizedText || (source.photo ? '📷 صورة فورية' : '');
  if (!fallbackText) return undefined;

  const text =
    fallbackText.length > MAX_REPLY_QUOTE_CHARS
      ? `${fallbackText.slice(0, MAX_REPLY_QUOTE_CHARS - 1).trimEnd()}…`
      : fallbackText;

  const rawName = typeof source.senderName === 'string' ? source.senderName.trim() : '';
  const senderName = (rawName || 'Writer').slice(0, 40);

  return {
    messageId,
    senderId,
    senderName,
    text,
  };
}

export function sanitizeReplySnapshot(raw: unknown): MessageReplySnapshot | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.messageId !== 'string' ||
    typeof obj.senderId !== 'string' ||
    typeof obj.senderName !== 'string' ||
    typeof obj.text !== 'string'
  ) {
    return undefined;
  }
  return buildReplySnapshot({
    id: obj.messageId,
    senderId: obj.senderId,
    senderName: obj.senderName,
    text: obj.text,
  });
}

export const MAX_PHOTO_DIMENSION = 1080;
export const MIN_PHOTO_DIMENSION = 32;
export const MAX_PHOTO_BYTES = 240 * 1024;
export const MAX_PHOTO_CIPHERTEXT_CHARS = 360000;
export const DEVELOPED_PHOTOS_STORAGE_KEY = 'platen_developed_photos_v1';
const MAX_STORED_DEVELOPED_PHOTOS = 300;

export function computeContainedDimensions(
  srcWidth: number,
  srcHeight: number,
  maxDim: number = MAX_PHOTO_DIMENSION
): { width: number; height: number } {
  if (!Number.isFinite(srcWidth) || !Number.isFinite(srcHeight) || srcWidth <= 0 || srcHeight <= 0) {
    return { width: 480, height: 480 };
  }
  const safeMax = Math.max(MIN_PHOTO_DIMENSION, Math.floor(maxDim));
  const longest = Math.max(srcWidth, srcHeight);
  const scale = longest > safeMax ? safeMax / longest : 1;
  return {
    width: Math.max(MIN_PHOTO_DIMENSION, Math.round(srcWidth * scale)),
    height: Math.max(MIN_PHOTO_DIMENSION, Math.round(srcHeight * scale)),
  };
}

export function sanitizePhotoRef(raw: unknown): MessagePhotoRef | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const mediaId = typeof obj.mediaId === 'string' ? obj.mediaId.trim() : '';
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(mediaId)) {
    return undefined;
  }
  const w = Number(obj.width);
  const h = Number(obj.height);
  if (!Number.isFinite(w) || !Number.isFinite(h)) return undefined;
  const width = Math.floor(w);
  const height = Math.floor(h);
  if (
    width < MIN_PHOTO_DIMENSION ||
    width > 2048 ||
    height < MIN_PHOTO_DIMENSION ||
    height > 2048
  ) {
    return undefined;
  }
  return { mediaId, width, height };
}

export function formatPhotoLastPreview(
  text: string,
  hasPhoto: boolean,
  language: AppLanguage = 'ar'
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!hasPhoto) {
    return clean.slice(0, 120);
  }
  if (!clean) {
    return language === 'en' ? '📷 Polaroid photo' : '📷 صورة فورية';
  }
  return `📷 ${clean}`.slice(0, 120);
}

export function advanceShakeProgress(current: number, deltaAmount: number): number {
  const base = Number.isFinite(current) ? Math.max(0, Math.min(1, current)) : 0;
  if (!Number.isFinite(deltaAmount) || deltaAmount <= 0) {
    return base;
  }
  const next = Math.min(1, base + deltaAmount);
  return next >= 0.985 ? 1 : next;
}

export function parseDevelopedPhotoIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const clean = item.trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(clean) || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_STORED_DEVELOPED_PHOTOS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function markPhotoDeveloped(existingIds: readonly string[], mediaId: string): string[] {
  const clean = typeof mediaId === 'string' ? mediaId.trim() : '';
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(clean)) {
    return [...existingIds];
  }
  const filtered = existingIds.filter((id) => id !== clean);
  filtered.push(clean);
  if (filtered.length > MAX_STORED_DEVELOPED_PHOTOS) {
    return filtered.slice(filtered.length - MAX_STORED_DEVELOPED_PHOTOS);
  }
  return filtered;
}

const VALID_MEMBER_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function sanitizeLikedBy(
  raw: unknown,
  validMemberIds?: readonly string[]
): string[] {
  if (!Array.isArray(raw)) return [];
  const allowedSet = validMemberIds ? new Set(validMemberIds) : null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!VALID_MEMBER_ID_REGEX.test(clean) || seen.has(clean)) continue;
    if (allowedSet && !allowedSet.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 2) break;
  }
  return out;
}

export function computeToggledLikes(
  existing: readonly string[] | undefined,
  userId: string,
  validMemberIds?: readonly string[]
): string[] {
  const current = sanitizeLikedBy(existing ?? [], validMemberIds);
  const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
  if (!VALID_MEMBER_ID_REGEX.test(cleanUserId)) {
    return current;
  }
  if (validMemberIds && !validMemberIds.includes(cleanUserId)) {
    return current;
  }
  if (current.includes(cleanUserId)) {
    return current.filter((id) => id !== cleanUserId);
  }
  return [...current, cleanUserId].slice(0, 2);
}

export const MAX_SEARCH_QUERY_CHARS = 120;

export function normalizeSearchQuery(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_SEARCH_QUERY_CHARS);
}

export function doesMessageMatchSearch(
  msg: Pick<StampedMessage, 'text' | 'replyTo'>,
  rawQuery: string
): boolean {
  const q = normalizeSearchQuery(rawQuery).toLocaleLowerCase();
  if (!q) return false;
  if (msg.text.toLocaleLowerCase().includes(q)) return true;
  if (msg.replyTo?.text && msg.replyTo.text.toLocaleLowerCase().includes(q)) return true;
  return false;
}

export function findSearchMatchMessageIds(
  messages: readonly Pick<StampedMessage, 'id' | 'text' | 'replyTo'>[],
  rawQuery: string
): string[] {
  const q = normalizeSearchQuery(rawQuery);
  if (!q) return [];
  const matches: string[] = [];
  for (const msg of messages) {
    if (doesMessageMatchSearch(msg, q)) {
      matches.push(msg.id);
    }
  }
  return matches;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function splitSearchHighlightParts(
  text: string,
  rawQuery: string
): Array<{ text: string; match: boolean }> {
  const q = normalizeSearchQuery(rawQuery);
  if (!q || !text) {
    return text ? [{ text, match: false }] : [];
  }
  const regex = new RegExp(`(${escapeRegExp(q)})`, 'gi');
  const segments = text.split(regex);
  const parts: Array<{ text: string; match: boolean }> = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg) continue;
    parts.push({ text: seg, match: i % 2 === 1 });
  }
  return parts;
}

export const MAX_PINNED_TEXT_CHARS = 240;
export const TYPING_CURSOR_STALE_MS = 7500;

function truncateWithinUtf16Limit(
  value: string,
  maxUnits: number,
  ellipsis: boolean
): string {
  if (value.length <= maxUnits) return value;
  const budget = ellipsis ? Math.max(1, maxUnits - 1) : maxUnits;
  let out = '';
  for (const ch of Array.from(value)) {
    if (out.length + ch.length > budget) break;
    out += ch;
  }
  const trimmed = out.trimEnd();
  if (ellipsis) {
    return `${trimmed || out}…`;
  }
  return trimmed || out;
}

export function buildPinnedMessageSnapshot(
  msg: Pick<StampedMessage, 'id' | 'senderId' | 'senderName' | 'text' | 'inkColor' | 'photo'>,
  pinnedByUid: string,
  validMemberIds?: readonly string[],
  language: AppLanguage = 'ar',
  pinnedAtMs: number = Date.now()
): PinnedMessageSnapshot | undefined {
  const messageId = typeof msg.id === 'string' ? msg.id.trim() : '';
  const senderId = typeof msg.senderId === 'string' ? msg.senderId.trim() : '';
  const pinnedBy = typeof pinnedByUid === 'string' ? pinnedByUid.trim() : '';
  if (
    !VALID_MEMBER_ID_REGEX.test(messageId) ||
    !VALID_MEMBER_ID_REGEX.test(senderId) ||
    !VALID_MEMBER_ID_REGEX.test(pinnedBy)
  ) {
    return undefined;
  }
  if (validMemberIds && (!validMemberIds.includes(senderId) || !validMemberIds.includes(pinnedBy))) {
    return undefined;
  }

  const normalizedText = typeof msg.text === 'string' ? msg.text.replace(/\s+/g, ' ').trim() : '';
  const fallbackText =
    normalizedText || (msg.photo ? (language === 'en' ? '📷 Polaroid photo' : '📷 صورة فورية') : '');
  if (!fallbackText) return undefined;

  const text = truncateWithinUtf16Limit(fallbackText, MAX_PINNED_TEXT_CHARS, true);
  const rawSender = typeof msg.senderName === 'string' ? msg.senderName.trim() : '';
  const senderName = truncateWithinUtf16Limit(rawSender, 40, false).trim() || 'Writer';
  const inkColor = isValidInkColor(msg.inkColor) ? msg.inkColor : 'carbon';
  const safePinnedAt = Number.isFinite(pinnedAtMs) && pinnedAtMs > 0 ? Math.floor(pinnedAtMs) : Date.now();

  return {
    messageId,
    senderId,
    senderName,
    text,
    inkColor,
    ...(msg.photo ? { hasPhoto: true } : {}),
    pinnedBy,
    pinnedAt: safePinnedAt,
  };
}

export function sanitizePinnedMessageSnapshot(
  raw: unknown,
  validMemberIds?: readonly string[],
  tsMillis?: number
): PinnedMessageSnapshot | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.messageId !== 'string' ||
    typeof obj.senderId !== 'string' ||
    typeof obj.senderName !== 'string' ||
    typeof obj.text !== 'string' ||
    typeof obj.pinnedBy !== 'string'
  ) {
    return undefined;
  }
  const hasPhoto = obj.hasPhoto === true;
  const built = buildPinnedMessageSnapshot(
    {
      id: obj.messageId,
      senderId: obj.senderId,
      senderName: obj.senderName,
      text: obj.text,
      inkColor: isValidInkColor(obj.inkColor) ? obj.inkColor : 'carbon',
      ...(hasPhoto ? { photo: { mediaId: 'photo', width: 100, height: 100 } } : {}),
    },
    obj.pinnedBy,
    validMemberIds,
    'ar',
    tsMillis ?? (typeof obj.pinnedAt === 'number' ? obj.pinnedAt : Date.now())
  );
  if (!built) return undefined;
  if (!hasPhoto) {
    delete built.hasPhoto;
  }
  return built;
}

export function isTypingCursorFresh(
  localObservedAtMs: number | null | undefined,
  nowMs: number = Date.now(),
  ttlMs: number = TYPING_CURSOR_STALE_MS
): boolean {
  if (!localObservedAtMs || !Number.isFinite(localObservedAtMs) || localObservedAtMs <= 0) {
    return false;
  }
  return nowMs - localObservedAtMs >= -1000 && nowMs - localObservedAtMs < ttlMs;
}

/**
 * Clamps the read message count written to Firestore `rooms/{code}.readMessageCounts`
 * so it never exceeds the room document's authoritative `messageCount` (which
 * Firestore security rules enforce via `<= existing().messageCount`).
 */
export function computeCloudReadCount(
  seenCount: number,
  roomMessageCount: number
): number | undefined {
  if (!Number.isFinite(roomMessageCount) || roomMessageCount <= 0) {
    return undefined;
  }
  if (!Number.isFinite(seenCount) || seenCount <= 0) {
    return undefined;
  }
  const safeRoomCount = Math.floor(roomMessageCount);
  const safeSeen = Math.floor(seenCount);
  return Math.min(safeSeen, safeRoomCount);
}

export interface LiveTypingInkPalette {
  textColor: string;
  nameColor: string;
  statusColor: string;
  dotColor: string;
  borderColor: string;
}

/**
 * Renders live partner typing in a softer, translucent black ink lighter than
 * stamped correspondence on light papers, while keeping dark obsidian paper readable.
 */
export function getLiveTypingInkColors(
  paper: PaperStock,
  theme: AppTheme = 'classic'
): LiveTypingInkPalette {
  if (paper === 'obsidian') {
    return theme === 'farah-pink-world'
      ? {
          textColor: 'rgba(255, 232, 240, 0.46)',
          nameColor: 'rgba(255, 232, 240, 0.62)',
          statusColor: 'rgba(255, 224, 234, 0.48)',
          dotColor: 'rgba(255, 232, 240, 0.44)',
          borderColor: 'rgba(255, 232, 240, 0.22)',
        }
      : {
          textColor: 'rgba(239, 228, 210, 0.44)',
          nameColor: 'rgba(239, 228, 210, 0.6)',
          statusColor: 'rgba(225, 214, 195, 0.46)',
          dotColor: 'rgba(239, 228, 210, 0.42)',
          borderColor: 'rgba(239, 228, 210, 0.22)',
        };
  }
  return {
    textColor: 'rgba(18, 16, 14, 0.42)',
    nameColor: 'rgba(18, 16, 14, 0.56)',
    statusColor: 'rgba(18, 16, 14, 0.44)',
    dotColor: 'rgba(18, 16, 14, 0.4)',
    borderColor: 'rgba(18, 16, 14, 0.2)',
  };
}

export interface PendingPinMutationState {
  roomCode: string;
  expectedMessageId: string | null;
  snapshot?: PinnedMessageSnapshot;
  expiresAt: number;
  settled: boolean;
}

/**
 * Resolves the effective pinned message banner for an open room by combining:
 * 1) active optimistic pin/unpin mutation (until confirmed or expired),
 * 2) real-time subcollection doc `rooms/{code}/pinned/current` (`null` = explicitly unpinned/absent),
 * 3) legacy `rooms/{code}.pinnedMessage` fallback only before subcollection has settled or if never dismissed.
 */
export function resolveEffectivePinnedMessage(params: {
  roomCode: string;
  subcollectionPinned: PinnedMessageSnapshot | null | undefined;
  legacyRoomPinned?: PinnedMessageSnapshot;
  pendingMutation: PendingPinMutationState | null;
  legacyDismissedRoomCode?: string | null;
  nowMs?: number;
}): {
  pinnedMessage: PinnedMessageSnapshot | undefined;
  clearPendingMutation: boolean;
} {
  const {
    roomCode,
    subcollectionPinned,
    legacyRoomPinned,
    pendingMutation,
    legacyDismissedRoomCode,
    nowMs = Date.now(),
  } = params;

  if (pendingMutation && pendingMutation.roomCode === roomCode) {
    if (nowMs < pendingMutation.expiresAt) {
      if (subcollectionPinned !== undefined) {
        const subId = subcollectionPinned?.messageId ?? null;
        if (pendingMutation.settled && subId === pendingMutation.expectedMessageId) {
          if (subcollectionPinned) {
            return { pinnedMessage: subcollectionPinned, clearPendingMutation: true };
          }
          if (legacyRoomPinned && legacyDismissedRoomCode !== roomCode) {
            return { pinnedMessage: legacyRoomPinned, clearPendingMutation: true };
          }
          return { pinnedMessage: undefined, clearPendingMutation: true };
        }
      }
      return {
        pinnedMessage: pendingMutation.snapshot,
        clearPendingMutation: false,
      };
    }
    // Expired pending mutation
    const fallback =
      subcollectionPinned ??
      (legacyRoomPinned && legacyDismissedRoomCode !== roomCode ? legacyRoomPinned : undefined);
    return {
      pinnedMessage: fallback ?? undefined,
      clearPendingMutation: true,
    };
  }

  if (subcollectionPinned) {
    return { pinnedMessage: subcollectionPinned, clearPendingMutation: false };
  }

  if (legacyRoomPinned && legacyDismissedRoomCode !== roomCode) {
    return { pinnedMessage: legacyRoomPinned, clearPendingMutation: false };
  }

  return { pinnedMessage: undefined, clearPendingMutation: false };
}

export type PushNotificationKind = 'message' | 'heart';

export function buildHeartNotificationTitle(
  senderName: string,
  language: AppLanguage = 'ar'
): string {
  const cleanName =
    senderName.replace(/\s+/g, ' ').trim().slice(0, 40) ||
    (language === 'en' ? 'Someone' : 'أحدهم');
  return language === 'en'
    ? `${cleanName} liked your message`
    : `أُعجب ${cleanName} برسالتك`;
}

export function buildHeartNotificationBody(
  messageText: string,
  hasPhoto: boolean,
  language: AppLanguage = 'ar'
): string {
  const preview = formatPhotoLastPreview(messageText || '', hasPhoto, language);
  if (preview) return preview;
  return language === 'en' ? 'Reacted with a heart' : 'وضع قلباً على رسالتك';
}

export function buildHeartNotificationTag(roomCode: string, messageId: string): string {
  const cleanRoom = normalizeRoomCode(roomCode);
  const rawMsg = typeof messageId === 'string' ? messageId.trim() : '';
  const cleanMsg = /^[a-zA-Z0-9_-]{1,128}$/.test(rawMsg) ? rawMsg : '';
  if (cleanRoom && cleanMsg) {
    return `dear-heart-${cleanRoom}-${cleanMsg}`;
  }
  if (cleanRoom) {
    return `dear-heart-${cleanRoom}`;
  }
  return 'dear-incoming-heart';
}

export function detectNewlyHeartedMessages<
  T extends Pick<StampedMessage, 'id' | 'senderId' | 'text' | 'photo' | 'likedBy'>,
>(
  prevLikesByMsgId: ReadonlyMap<string, readonly string[]> | null,
  nextMessages: readonly T[],
  currentUserId: string
): {
  nextMap: Map<string, string[]>;
  newlyLiked: Array<{ message: T; likerUid: string }>;
} {
  const nextMap = new Map<string, string[]>();
  const newlyLiked: Array<{ message: T; likerUid: string }> = [];

  for (const msg of nextMessages) {
    const likes = Array.isArray(msg.likedBy)
      ? Array.from(
          new Set(
            msg.likedBy
              .filter((id): id is string => typeof id === 'string')
              .map((id) => id.trim())
              .filter(Boolean)
          )
        )
      : [];
    nextMap.set(msg.id, likes);

    if (!prevLikesByMsgId || !currentUserId) continue;
    if (msg.senderId !== currentUserId) continue;
    const prevLikes = prevLikesByMsgId.get(msg.id);
    if (prevLikes === undefined) continue;

    for (const uid of likes) {
      if (uid !== currentUserId && !prevLikes.includes(uid)) {
        newlyLiked.push({ message: msg, likerUid: uid });
      }
    }
  }

  return { nextMap, newlyLiked };
}

