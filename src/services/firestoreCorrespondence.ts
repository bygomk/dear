import type { User as FirebaseUser } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  AppLanguage,
  FeedbackEntry,
  InkColor,
  MessagePhotoRef,
  MessageReplySnapshot,
  PartnerPublicProfile,
  PinnedMessageSnapshot,
  RoomDetail,
  RoomSummary,
  StampedMessage,
  UserProfile,
} from '../types';
import {
  decryptPolaroidBytes,
  encryptPolaroidBytes,
  generateRoomMediaKeyB64,
  importRoomMediaKey,
  type ProcessedPolaroidImage,
} from '../utils/polaroidCrypto';
import {
  buildDirectThreadCode,
  buildPersonalNotesCode,
  buildPinnedMessageSnapshot,
  buildReplySnapshot,
  computeRoomSummaryAfterMessageDelete,
  computeToggledLikes,
  formatPhotoLastPreview,
  isValidHandleFormat,
  normalizeHandle,
  sanitizeAvatarUrl,
  sanitizeBio,
  sanitizeLikedBy,
  sanitizePhotoRef,
  sanitizePinnedMessageSnapshot,
  sanitizeReplySnapshot,
} from '../utils/typewriter';

function tsToMillis(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (typeof val === 'number') return val;
  return 0;
}

function parseReadCursors(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const ms = tsToMillis(v);
    if (ms > 0) out[k] = ms;
  }
  return out;
}

function parseCountMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.floor(v);
    }
  }
  return out;
}

function parseStringMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim()) {
      out[k] = v;
    }
  }
  return out;
}

export async function fetchCloudUserProfile(
  fbUser: FirebaseUser
): Promise<UserProfile | null> {
  const userPath = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!snap.exists()) {
    return null;
  }

  const data = snap.data();
  return {
    id: fbUser.uid,
    handle: String(data.handle),
    displayName: String(data.displayName),
    bio: typeof data.bio === 'string' ? sanitizeBio(data.bio) : '',
    avatarUrl: sanitizeAvatarUrl(data.avatarUrl),
    inkColor: (data.inkColor as InkColor) || 'carbon',
    readReceiptsEnabled: data.readReceiptsEnabled !== false,
    betaNoticeSeen: data.betaNoticeSeen === true,
    seenUpdateVersion:
      typeof data.seenUpdateVersion === 'string' ? data.seenUpdateVersion : undefined,
    createdAt: tsToMillis(data.createdAt) || Date.now(),
  };
}

export async function createCloudUserProfile(
  fbUser: FirebaseUser,
  displayNameRaw: string,
  handleRaw: string,
  inkColor: InkColor = 'carbon',
  readReceiptsEnabled: boolean = true
): Promise<UserProfile> {
  if (!isValidHandleFormat(handleRaw)) {
    throw new Error('INVALID_HANDLE');
  }
  const safeHandle = normalizeHandle(handleRaw);
  const safeName =
    (displayNameRaw || fbUser.displayName || safeHandle).trim().slice(0, 40) ||
    safeHandle;
  const email = (fbUser.email || `${fbUser.uid}@platen.local`).slice(0, 160);

  const handlePath = `publicHandles/${safeHandle}`;
  try {
    const handleRef = doc(db, 'publicHandles', safeHandle);
    const existingHandle = await getDoc(handleRef);
    if (existingHandle.exists() && existingHandle.data().uid !== fbUser.uid) {
      throw new Error('HANDLE_TAKEN');
    }
    await setDoc(handleRef, {
      uid: fbUser.uid,
      handle: safeHandle,
      displayName: safeName,
      bio: '',
      avatarUrl: '',
      inkColor,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'HANDLE_TAKEN') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, handlePath);
  }

  const userPath = `users/${fbUser.uid}`;
  try {
    await setDoc(doc(db, 'users', fbUser.uid), {
      uid: fbUser.uid,
      handle: safeHandle,
      displayName: safeName,
      bio: '',
      avatarUrl: '',
      email,
      inkColor,
      readReceiptsEnabled,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  return {
    id: fbUser.uid,
    handle: safeHandle,
    displayName: safeName,
    bio: '',
    avatarUrl: '',
    inkColor,
    readReceiptsEnabled,
    createdAt: Date.now(),
  };
}

export async function updateCloudProfile(
  uid: string,
  oldHandleRaw: string,
  newDisplayName: string,
  newHandleRaw: string,
  inkColor: InkColor,
  readReceiptsEnabled: boolean,
  extras?: {
    bio?: string;
    avatarUrl?: string;
  }
): Promise<UserProfile> {
  if (!isValidHandleFormat(newHandleRaw)) {
    throw new Error('INVALID_HANDLE');
  }
  const safeHandle = normalizeHandle(newHandleRaw);
  const oldHandle = normalizeHandle(oldHandleRaw);
  const safeName = newDisplayName.trim().slice(0, 40) || safeHandle;
  const safeBio = sanitizeBio(extras?.bio ?? '');
  const safeAvatarUrl = sanitizeAvatarUrl(extras?.avatarUrl);

  const handlePath = `publicHandles/${safeHandle}`;
  try {
    const handleRef = doc(db, 'publicHandles', safeHandle);
    const existingHandle = await getDoc(handleRef);
    if (!existingHandle.exists()) {
      await setDoc(handleRef, {
        uid,
        handle: safeHandle,
        displayName: safeName,
        bio: safeBio,
        avatarUrl: safeAvatarUrl,
        inkColor,
        updatedAt: serverTimestamp(),
      });
    } else if (existingHandle.data().uid === uid) {
      await updateDoc(handleRef, {
        displayName: safeName,
        bio: safeBio,
        avatarUrl: safeAvatarUrl,
        inkColor,
        updatedAt: serverTimestamp(),
      });
    } else {
      throw new Error('HANDLE_TAKEN');
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'HANDLE_TAKEN') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, handlePath);
  }

  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      handle: safeHandle,
      displayName: safeName,
      bio: safeBio,
      avatarUrl: safeAvatarUrl,
      inkColor,
      readReceiptsEnabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  if (oldHandle && oldHandle !== safeHandle && isValidHandleFormat(oldHandle)) {
    try {
      await deleteDoc(doc(db, 'publicHandles', oldHandle));
    } catch {
      // Ignore cleanup failures if already absent
    }
  }

  return {
    id: uid,
    handle: safeHandle,
    displayName: safeName,
    bio: safeBio,
    avatarUrl: safeAvatarUrl,
    inkColor,
    readReceiptsEnabled,
    createdAt: Date.now(),
  };
}

export async function updateCloudInkColor(
  uid: string,
  handleRaw: string,
  inkColor: InkColor
): Promise<void> {
  const safeHandle = normalizeHandle(handleRaw);
  try {
    await updateDoc(doc(db, 'users', uid), {
      inkColor,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  if (safeHandle.length >= 2) {
    try {
      await updateDoc(doc(db, 'publicHandles', safeHandle), {
        inkColor,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore if public handle doc doesn't exist yet
    }
  }
}

export async function updateCloudReadReceiptsPreference(
  uid: string,
  readReceiptsEnabled: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      readReceiptsEnabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function acknowledgeCloudBetaNotice(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      betaNoticeSeen: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function acknowledgeCloudUpdateNotice(
  uid: string,
  version: string
): Promise<void> {
  const safeVersion = version.trim().replace(/[^0-9a-zA-Z._-]/g, '').slice(0, 24);
  if (!safeVersion) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      seenUpdateVersion: safeVersion,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export function subscribePublicHandleProfile(
  handleRaw: string,
  onUpdate: (profile: PartnerPublicProfile) => void
): Unsubscribe {
  const safeHandle = normalizeHandle(handleRaw);
  if (!isValidHandleFormat(safeHandle)) {
    return () => {};
  }
  const ref = doc(db, 'publicHandles', safeHandle);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      if (!d.uid) return;
      const ink =
        d.inkColor === 'carbon' || d.inkColor === 'cobalt' || d.inkColor === 'crimson'
          ? (d.inkColor as InkColor)
          : 'carbon';
      onUpdate({
        id: String(d.uid),
        handle: String(d.handle || safeHandle),
        displayName: String(d.displayName || d.handle || safeHandle),
        bio: typeof d.bio === 'string' ? sanitizeBio(d.bio) : '',
        avatarUrl: sanitizeAvatarUrl(d.avatarUrl),
        inkColor: ink,
      });
    },
    () => {
      // Ignore transient reads
    }
  );
}

export async function lookupPublicHandle(rawHandle: string): Promise<UserProfile | null> {
  const clean = normalizeHandle(rawHandle);
  if (!isValidHandleFormat(clean)) return null;
  const path = `publicHandles/${clean}`;
  try {
    const snap = await getDoc(doc(db, 'publicHandles', clean));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: String(d.uid),
      handle: String(d.handle),
      displayName: String(d.displayName),
      bio: typeof d.bio === 'string' ? sanitizeBio(d.bio) : '',
      avatarUrl: sanitizeAvatarUrl(d.avatarUrl),
      inkColor: (d.inkColor as InkColor) || 'carbon',
      createdAt: tsToMillis(d.updatedAt) || Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function mapRoomSnapshot(id: string, data: Record<string, unknown>): RoomSummary {
  const kind = data.kind === 'notes' ? 'notes' : 'direct';
  const participants = Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [];
  const rawPinned =
    data.pinnedMessage && typeof data.pinnedMessage === 'object'
      ? (data.pinnedMessage as Record<string, unknown>)
      : undefined;
  const pinnedMessage = rawPinned
    ? sanitizePinnedMessageSnapshot(
        rawPinned,
        participants,
        tsToMillis(rawPinned.pinnedAt) || tsToMillis(data.updatedAt) || undefined
      )
    : undefined;
  return {
    id,
    code: String(data.code),
    title: String(data.title),
    titleAr: data.titleAr ? String(data.titleAr) : String(data.title),
    kind,
    participants,
    participantNames: parseStringMap(data.participantNames),
    participantHandles: parseStringMap(data.participantHandles),
    readCursors: parseReadCursors(data.readCursors),
    readMessageCounts: parseCountMap(data.readMessageCounts),
    typingCursors: parseReadCursors(data.typingCursors),
    ...(pinnedMessage ? { pinnedMessage } : {}),
    createdBy: String(data.ownerId),
    createdAt: tsToMillis(data.createdAt) || Date.now(),
    updatedAt: tsToMillis(data.updatedAt) || Date.now(),
    messageCount: Number(data.messageCount || 0),
    lastMessagePreview: data.lastMessagePreview ? String(data.lastMessagePreview) : '',
    lastSenderId: typeof data.lastSenderId === 'string' ? data.lastSenderId : undefined,
    lastMessageAt: tsToMillis(data.lastMessageAt) || undefined,
  };
}

export function subscribeUserRooms(
  uid: string,
  onRooms: (rooms: RoomSummary[]) => void
): Unsubscribe {
  const path = 'rooms';
  const q = query(collection(db, 'rooms'), where('memberIds', 'array-contains', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: RoomSummary[] = [];
      for (const d of snapshot.docs) {
        const data = d.data() as Record<string, unknown>;
        if (data.kind !== 'direct' && data.kind !== 'notes') continue;
        list.push(mapRoomSnapshot(d.id, data));
      }
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      onRooms(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function ensurePersonalNotesRoom(user: UserProfile): Promise<RoomDetail> {
  const code = buildPersonalNotesCode(user.id);
  const path = `rooms/${code}`;
  const ref = doc(db, 'rooms', code);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const summary = mapRoomSnapshot(snap.id, snap.data() as Record<string, unknown>);
      return {
        ...summary,
        messages: [],
      };
    }

    const participantNames = {
      [user.id]: user.displayName.trim().slice(0, 40) || user.handle,
    };
    const participantHandles = {
      [user.id]: normalizeHandle(user.handle) || 'writer',
    };

    await setDoc(ref, {
      code,
      title: 'Notes',
      titleAr: 'الملاحظات',
      kind: 'notes',
      ownerId: user.id,
      memberIds: [user.id],
      participantNames,
      participantHandles,
      readCursors: {},
      messageCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: code,
      code,
      title: 'Notes',
      titleAr: 'الملاحظات',
      kind: 'notes',
      participants: [user.id],
      participantNames,
      participantHandles,
      readCursors: {},
      createdBy: user.id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messageCount: 0,
      lastMessagePreview: '',
      messages: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function openOrCreateCloudDirectRoom(
  fromUser: UserProfile,
  targetHandleRaw: string
): Promise<RoomDetail | null> {
  const target = await lookupPublicHandle(targetHandleRaw);
  if (!target) return null;
  if (target.id === fromUser.id) {
    throw new Error('SELF_HANDLE');
  }

  const pair = [fromUser.id, target.id].sort();
  const code = buildDirectThreadCode(fromUser.id, target.id);
  const path = `rooms/${code}`;
  const ref = doc(db, 'rooms', code);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const summary = mapRoomSnapshot(snap.id, snap.data() as Record<string, unknown>);
      return {
        ...summary,
        messages: [],
      };
    }

    const title = `${fromUser.displayName} & ${target.displayName}`.slice(0, 80);
    const titleAr = `${fromUser.displayName} و ${target.displayName}`.slice(0, 80);
    const participantNames = {
      [fromUser.id]: fromUser.displayName.trim().slice(0, 40) || fromUser.handle,
      [target.id]: target.displayName.trim().slice(0, 40) || target.handle,
    };
    const participantHandles = {
      [fromUser.id]: normalizeHandle(fromUser.handle),
      [target.id]: normalizeHandle(target.handle),
    };

    await setDoc(ref, {
      code,
      title,
      titleAr,
      kind: 'direct',
      ownerId: fromUser.id,
      memberIds: pair,
      participantNames,
      participantHandles,
      readCursors: {},
      messageCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: code,
      code,
      title,
      titleAr,
      kind: 'direct',
      participants: pair,
      participantNames,
      participantHandles,
      readCursors: {},
      createdBy: fromUser.id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messageCount: 0,
      lastMessagePreview: '',
      messages: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudDirectRoom(code: string): Promise<RoomDetail | null> {
  const path = `rooms/${code}`;
  try {
    const snap = await getDoc(doc(db, 'rooms', code));
    if (!snap.exists()) return null;
    const summary = mapRoomSnapshot(snap.id, snap.data() as Record<string, unknown>);
    return {
      ...summary,
      messages: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

const roomMediaKeyCache = new Map<string, CryptoKey>();
const decryptedPhotoUrlCache = new Map<string, string>();
const inflightPhotoFetches = new Map<string, Promise<string>>();

function evictRoomMediaCache(roomCode: string) {
  roomMediaKeyCache.delete(roomCode);
  const prefix = `${roomCode}:`;
  for (const [k, url] of decryptedPhotoUrlCache.entries()) {
    if (k.startsWith(prefix)) {
      URL.revokeObjectURL(url);
      decryptedPhotoUrlCache.delete(k);
    }
  }
}

async function getOrCreateRoomMediaKey(
  roomCode: string,
  memberIds: readonly string[],
  uid: string
): Promise<CryptoKey> {
  const cached = roomMediaKeyCache.get(roomCode);
  if (cached) return cached;

  const secretPath = `rooms/${roomCode}/secrets/mediaKey`;
  const secretRef = doc(db, 'rooms', roomCode, 'secrets', 'mediaKey');

  let existingSnap;
  try {
    existingSnap = await getDoc(secretRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, secretPath);
  }

  if (existingSnap.exists()) {
    const keyB64 = String(existingSnap.data()?.keyB64 || '');
    const key = await importRoomMediaKey(keyB64);
    roomMediaKeyCache.set(roomCode, key);
    return key;
  }

  const newKeyB64 = generateRoomMediaKeyB64();
  try {
    await setDoc(secretRef, {
      roomCode,
      keyB64: newKeyB64,
      memberIds: memberIds.slice(0, 2),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
    const key = await importRoomMediaKey(newKeyB64);
    roomMediaKeyCache.set(roomCode, key);
    return key;
  } catch (error) {
    // Handle concurrent creation by the other participant cleanly
    try {
      const retrySnap = await getDoc(secretRef);
      if (retrySnap.exists()) {
        const key = await importRoomMediaKey(String(retrySnap.data()?.keyB64 || ''));
        roomMediaKeyCache.set(roomCode, key);
        return key;
      }
    } catch {
      // fall through to original error
    }
    handleFirestoreError(error, OperationType.CREATE, secretPath);
  }
}

export async function uploadEncryptedPolaroid(
  room: Pick<RoomSummary, 'code' | 'participants'>,
  user: UserProfile,
  processed: ProcessedPolaroidImage
): Promise<MessagePhotoRef> {
  const key = await getOrCreateRoomMediaKey(room.code, room.participants, user.id);
  const { ivB64, ciphertextB64 } = await encryptPolaroidBytes(key, processed.bytes);
  const mediaId = `pol-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const mediaPath = `rooms/${room.code}/media/${mediaId}`;

  try {
    await setDoc(doc(db, 'rooms', room.code, 'media', mediaId), {
      id: mediaId,
      roomCode: room.code,
      senderId: user.id,
      memberIds: room.participants.slice(0, 2),
      mimeType: processed.mimeType,
      iv: ivB64,
      ciphertext: ciphertextB64,
      width: processed.width,
      height: processed.height,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, mediaPath);
  }

  const exactBuf = new Uint8Array(processed.bytes.byteLength);
  exactBuf.set(processed.bytes);
  const localUrl = URL.createObjectURL(
    new Blob([exactBuf.buffer], { type: processed.mimeType })
  );
  decryptedPhotoUrlCache.set(`${room.code}:${mediaId}`, localUrl);

  return {
    mediaId,
    width: processed.width,
    height: processed.height,
  };
}

export async function fetchDecryptedPolaroidUrl(
  roomCode: string,
  mediaId: string
): Promise<string> {
  const cacheKey = `${roomCode}:${mediaId}`;
  const cachedUrl = decryptedPhotoUrlCache.get(cacheKey);
  if (cachedUrl) return cachedUrl;

  const inflight = inflightPhotoFetches.get(cacheKey);
  if (inflight) return inflight;

  const task = (async () => {
    const mediaPath = `rooms/${roomCode}/media/${mediaId}`;
    const secretPath = `rooms/${roomCode}/secrets/mediaKey`;
    const cachedKey = roomMediaKeyCache.get(roomCode);

    let mediaSnap;
    let secretSnap = null;
    try {
      if (cachedKey) {
        mediaSnap = await getDoc(doc(db, 'rooms', roomCode, 'media', mediaId));
      } else {
        [mediaSnap, secretSnap] = await Promise.all([
          getDoc(doc(db, 'rooms', roomCode, 'media', mediaId)),
          getDoc(doc(db, 'rooms', roomCode, 'secrets', 'mediaKey')),
        ]);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, mediaPath);
    }

    if (!mediaSnap.exists()) {
      throw new Error('MEDIA_NOT_FOUND');
    }

    let key = cachedKey;
    if (!key) {
      if (!secretSnap || !secretSnap.exists()) {
        try {
          secretSnap = await getDoc(doc(db, 'rooms', roomCode, 'secrets', 'mediaKey'));
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, secretPath);
        }
      }
      if (!secretSnap.exists()) {
        throw new Error('MEDIA_KEY_NOT_FOUND');
      }
      key = await importRoomMediaKey(String(secretSnap.data()?.keyB64 || ''));
      roomMediaKeyCache.set(roomCode, key);
    }

    const data = mediaSnap.data();
    const plainBytes = await decryptPolaroidBytes(
      key,
      String(data.iv || ''),
      String(data.ciphertext || '')
    );
    const mimeType = data.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const exactBuf = new Uint8Array(plainBytes.byteLength);
    exactBuf.set(plainBytes);
    const objectUrl = URL.createObjectURL(new Blob([exactBuf.buffer], { type: mimeType }));
    decryptedPhotoUrlCache.set(cacheKey, objectUrl);
    return objectUrl;
  })();

  inflightPhotoFetches.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightPhotoFetches.delete(cacheKey);
  }
}

export interface RoomMessagesPageResult {
  messages: StampedMessage[];
  hasMore: boolean;
}

function mapMessageSnapshotDoc(d: QueryDocumentSnapshot): StampedMessage {
  const data = d.data();
  const replyTo = sanitizeReplySnapshot(data.replyTo);
  const photo = sanitizePhotoRef(data.photo);
  const memberIds = Array.isArray(data.memberIds)
    ? data.memberIds.filter((id): id is string => typeof id === 'string')
    : undefined;
  const likedBy = sanitizeLikedBy(data.likedBy, memberIds);
  return {
    id: d.id,
    roomCode: String(data.roomCode),
    senderId: String(data.senderId),
    senderName: String(data.senderName),
    senderHandle: String(data.senderHandle),
    text: typeof data.text === 'string' ? data.text : '',
    inkColor: (data.inkColor as InkColor) || 'carbon',
    ...(replyTo ? { replyTo } : {}),
    ...(photo ? { photo } : {}),
    ...(likedBy.length > 0 ? { likedBy } : {}),
    createdAt: tsToMillis(data.createdAt) || Date.now(),
  };
}

function isMissingCompositeIndexError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code || '') : '';
  const msg = error instanceof Error ? error.message : String(error);
  return code === 'failed-precondition' || msg.includes('requires an index');
}

export function subscribeRoomMessages(
  roomCode: string,
  uid: string,
  pageLimit: number,
  onUpdate: (result: RoomMessagesPageResult) => void
): Unsubscribe {
  const safeLimit = Math.max(10, Math.min(5000, Math.floor(pageLimit || 50)));
  const path = `rooms/${roomCode}/messages`;
  const baseCollection = collection(db, 'rooms', roomCode, 'messages');
  let activeUnsub: Unsubscribe | null = null;
  let disposed = false;

  const attachUnindexedFallback = () => {
    if (disposed) return;
    const fallbackQ = query(baseCollection, where('memberIds', 'array-contains', uid));
    activeUnsub = onSnapshot(
      fallbackQ,
      (snapshot) => {
        if (disposed) return;
        const allMsgs = snapshot.docs.map(mapMessageSnapshotDoc);
        allMsgs.sort((a, b) => a.createdAt - b.createdAt);
        const hasMore = allMsgs.length > safeLimit;
        const paged = hasMore ? allMsgs.slice(allMsgs.length - safeLimit) : allMsgs;
        onUpdate({ messages: paged, hasMore });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  };

  const indexedQ = query(
    baseCollection,
    where('memberIds', 'array-contains', uid),
    orderBy('createdAt', 'desc'),
    limit(safeLimit + 1)
  );

  activeUnsub = onSnapshot(
    indexedQ,
    (snapshot) => {
      if (disposed) return;
      const hasMore = snapshot.docs.length > safeLimit;
      const sliceDocs = hasMore ? snapshot.docs.slice(0, safeLimit) : snapshot.docs;
      const msgs = sliceDocs.map(mapMessageSnapshotDoc);
      msgs.sort((a, b) => a.createdAt - b.createdAt);
      onUpdate({ messages: msgs, hasMore });
    },
    (error) => {
      if (!disposed && isMissingCompositeIndexError(error)) {
        try {
          activeUnsub?.();
        } catch {
          // ignore cleanup error
        }
        attachUnindexedFallback();
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );

  return () => {
    disposed = true;
    try {
      activeUnsub?.();
    } catch {
      // ignore unsubscribe errors
    }
  };
}

export async function toggleCloudMessageHeartLike(
  roomCode: string,
  messageId: string,
  memberIds: readonly string[],
  currentUserId: string,
  currentLikedBy?: readonly string[]
): Promise<string[]> {
  const nextLikedBy = computeToggledLikes(currentLikedBy, currentUserId, memberIds);
  const msgPath = `rooms/${roomCode}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomCode, 'messages', messageId), {
      likedBy: nextLikedBy,
    });
    return nextLikedBy;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, msgPath);
  }
}

export async function updateCloudTypingCursor(
  roomCode: string,
  uid: string,
  isTyping: boolean
): Promise<void> {
  if (!roomCode || !uid) return;
  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      [`typingCursors.${uid}`]: isTyping ? serverTimestamp() : deleteField(),
    });
  } catch {
    // Transient typing cursor errors should never disrupt composing
  }
}

export function subscribeRoomPinnedMessage(
  roomCode: string,
  memberIds: readonly string[],
  onUpdate: (pinned: PinnedMessageSnapshot | null) => void
): Unsubscribe {
  if (!roomCode) {
    onUpdate(null);
    return () => {};
  }
  const pinnedPath = `rooms/${roomCode}/pinned/current`;
  const pinnedRef = doc(db, 'rooms', roomCode, 'pinned', 'current');
  return onSnapshot(
    pinnedRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const snapshotMembers = Array.isArray(data.memberIds)
        ? (data.memberIds as string[])
        : memberIds;
      const parsed = sanitizePinnedMessageSnapshot(
        data,
        snapshotMembers,
        tsToMillis(data.pinnedAt) || undefined
      );
      onUpdate(parsed ?? null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, pinnedPath);
    }
  );
}

export async function pinCloudMessage(
  room: Pick<RoomSummary, 'code' | 'participants'>,
  user: UserProfile,
  msg: StampedMessage,
  language: AppLanguage = 'ar'
): Promise<PinnedMessageSnapshot | null> {
  const snapshot = buildPinnedMessageSnapshot(
    msg,
    user.id,
    room.participants,
    language
  );
  if (!snapshot) return null;

  const pinnedPath = `rooms/${room.code}/pinned/current`;
  try {
    await setDoc(doc(db, 'rooms', room.code, 'pinned', 'current'), {
      roomCode: room.code,
      messageId: snapshot.messageId,
      senderId: snapshot.senderId,
      senderName: snapshot.senderName,
      text: snapshot.text,
      inkColor: snapshot.inkColor,
      ...(snapshot.hasPhoto ? { hasPhoto: true } : {}),
      memberIds: room.participants.slice(0, 2),
      pinnedBy: user.id,
      pinnedAt: serverTimestamp(),
    });
    return snapshot;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pinnedPath);
  }
}

export async function unpinCloudMessage(roomCode: string): Promise<void> {
  if (!roomCode) return;
  const pinnedPath = `rooms/${roomCode}/pinned/current`;
  const pinnedRef = doc(db, 'rooms', roomCode, 'pinned', 'current');
  try {
    const snap = await getDoc(pinnedRef);
    if (snap.exists()) {
      await deleteDoc(pinnedRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pinnedPath);
  }

  // Best-effort cleanup of any legacy pinnedMessage on the parent room doc
  try {
    const roomRef = doc(db, 'rooms', roomCode);
    const roomSnap = await getDoc(roomRef);
    if (roomSnap.exists() && roomSnap.data()?.pinnedMessage !== undefined) {
      await updateDoc(roomRef, {
        pinnedMessage: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Ignore if parent room uses legacy fields; subcollection unpin already succeeded
  }
}

export async function stampCloudMessage(
  room: RoomDetail,
  user: UserProfile,
  text: string,
  inkColor: InkColor,
  msgId: string,
  replyTo?: MessageReplySnapshot,
  photo?: MessagePhotoRef,
  language: AppLanguage = 'ar'
): Promise<void> {
  const safeText = text.slice(0, 3000);
  const safeName = user.displayName.trim().slice(0, 40) || 'Writer';
  const safeHandle = normalizeHandle(user.handle) || 'writer';
  const safeReply = replyTo
    ? buildReplySnapshot({
        id: replyTo.messageId,
        senderId: replyTo.senderId,
        senderName: replyTo.senderName,
        text: replyTo.text,
      })
    : undefined;
  const safePhoto = photo ? sanitizePhotoRef(photo) : undefined;
  const msgPath = `rooms/${room.code}/messages/${msgId}`;
  const roomPath = `rooms/${room.code}`;

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', room.code, 'messages', msgId), {
    id: msgId,
    roomCode: room.code,
    senderId: user.id,
    senderName: safeName,
    senderHandle: safeHandle,
    text: safeText,
    inkColor,
    memberIds: room.participants.slice(0, 2),
    ...(safeReply ? { replyTo: safeReply } : {}),
    ...(safePhoto ? { photo: safePhoto } : {}),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', room.code), {
    messageCount: increment(1),
    lastMessagePreview: formatPhotoLastPreview(safeText, Boolean(safePhoto), language),
    lastSenderId: user.id,
    lastMessageAt: serverTimestamp(),
    ...(room.kind === 'direct' ? { [`typingCursors.${user.id}`]: deleteField() } : {}),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${msgPath} + ${roomPath}`);
  }
}

export async function deleteCloudMessage(
  roomCode: string,
  messageId: string,
  remainingMessagesAfterDelete: readonly StampedMessage[],
  prevMessageCount: number,
  photoMediaId?: string,
  shouldUnpin: boolean = false
): Promise<void> {
  const msgPath = `rooms/${roomCode}/messages/${messageId}`;
  const roomPath = `rooms/${roomCode}`;
  const summary = computeRoomSummaryAfterMessageDelete(remainingMessagesAfterDelete);
  const hasUnloadedOlder = prevMessageCount > remainingMessagesAfterDelete.length + 1;
  const nextCount = hasUnloadedOlder
    ? Math.max(0, prevMessageCount - 1)
    : Math.min(summary.messageCount, Math.max(0, prevMessageCount - 1));
  const shouldUpdateRoomSummary = prevMessageCount > 0 && nextCount < prevMessageCount;

  const batch = writeBatch(db);
  batch.delete(doc(db, 'rooms', roomCode, 'messages', messageId));
  if (shouldUpdateRoomSummary) {
    batch.update(doc(db, 'rooms', roomCode), {
      messageCount: nextCount,
      lastMessagePreview: summary.lastMessagePreview,
      lastSenderId: summary.lastSenderId ? summary.lastSenderId : deleteField(),
      lastMessageAt: summary.lastMessageAt
        ? Timestamp.fromMillis(summary.lastMessageAt)
        : deleteField(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      shouldUpdateRoomSummary ? OperationType.UPDATE : OperationType.DELETE,
      shouldUpdateRoomSummary ? roomPath : msgPath
    );
  }

  if (shouldUnpin) {
    try {
      await unpinCloudMessage(roomCode);
    } catch {
      // Ignore if already unpinned
    }
  }

  if (photoMediaId) {
    const cacheKey = `${roomCode}:${photoMediaId}`;
    const cachedUrl = decryptedPhotoUrlCache.get(cacheKey);
    if (cachedUrl) {
      URL.revokeObjectURL(cachedUrl);
      decryptedPhotoUrlCache.delete(cacheKey);
    }
    try {
      await deleteDoc(doc(db, 'rooms', roomCode, 'media', photoMediaId));
    } catch {
      // Ignore if already removed
    }
  }
}

async function deleteRoomMediaAndSecret(roomCode: string, uid: string): Promise<void> {
  evictRoomMediaCache(roomCode);
  try {
    const mediaQ = query(
      collection(db, 'rooms', roomCode, 'media'),
      where('memberIds', 'array-contains', uid)
    );
    const mediaSnap = await getDocs(mediaQ);
    for (let i = 0; i < mediaSnap.docs.length; i += 450) {
      const batch = writeBatch(db);
      for (const mediaDoc of mediaSnap.docs.slice(i, i + 450)) {
        batch.delete(mediaDoc.ref);
      }
      await batch.commit();
    }
  } catch {
    // Ignore if no media documents exist or already deleted
  }
  try {
    const pinnedRef = doc(db, 'rooms', roomCode, 'pinned', 'current');
    const pinnedSnap = await getDoc(pinnedRef);
    if (pinnedSnap.exists()) {
      await deleteDoc(pinnedRef);
    }
  } catch {
    // Ignore if no pinned snapshot exists or already deleted
  }
  try {
    await deleteDoc(doc(db, 'rooms', roomCode, 'secrets', 'mediaKey'));
  } catch {
    // Ignore if secret was never created or already deleted
  }
}

export async function deleteCloudDirectRoom(roomCode: string, uid: string): Promise<void> {
  const messagesPath = `rooms/${roomCode}/messages`;
  try {
    const q = query(
      collection(db, 'rooms', roomCode, 'messages'),
      where('memberIds', 'array-contains', uid)
    );
    const snap = await getDocs(q);
    for (let i = 0; i < snap.docs.length; i += 450) {
      const batch = writeBatch(db);
      for (const msgDoc of snap.docs.slice(i, i + 450)) {
        batch.delete(msgDoc.ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, messagesPath);
  }

  await deleteRoomMediaAndSecret(roomCode, uid);

  const roomPath = `rooms/${roomCode}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, roomPath);
  }
}

export async function markCloudRoomRead(
  roomCode: string,
  uid: string,
  messageCount?: number
): Promise<void> {
  const path = `rooms/${roomCode}`;
  const roomRef = doc(db, 'rooms', roomCode);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const serverData = snap.data() as Record<string, unknown>;
      const serverCount =
        typeof serverData.messageCount === 'number' && Number.isFinite(serverData.messageCount)
          ? Math.max(0, Math.floor(serverData.messageCount))
          : 0;
      const patch: Record<string, unknown> = {
        [`readCursors.${uid}`]: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (
        typeof messageCount === 'number' &&
        Number.isFinite(messageCount) &&
        messageCount >= 0 &&
        serverCount > 0
      ) {
        patch[`readMessageCounts.${uid}`] = Math.min(Math.floor(messageCount), serverCount);
      }
      tx.update(roomRef, patch);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncUserSnapshotInRooms(
  user: UserProfile,
  rooms: readonly RoomSummary[]
): Promise<void> {
  const safeName = user.displayName.trim().slice(0, 40) || normalizeHandle(user.handle);
  const safeHandle = normalizeHandle(user.handle);
  if (!safeHandle || !isValidHandleFormat(safeHandle)) return;

  const staleRooms = rooms.filter((room) => {
    if (!room.participants.includes(user.id)) return false;
    return (
      room.participantNames?.[user.id] !== safeName ||
      room.participantHandles?.[user.id] !== safeHandle
    );
  });
  if (staleRooms.length === 0) return;

  await Promise.all(
    staleRooms.map(async (room) => {
      try {
        await updateDoc(doc(db, 'rooms', room.code), {
          [`participantNames.${user.id}`]: safeName,
          [`participantHandles.${user.id}`]: safeHandle,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore transient sync failures on background threads
      }
    })
  );
}

export async function submitCloudFeedback(
  user: UserProfile,
  textRaw: string,
  language: AppLanguage
): Promise<void> {
  const safeText = textRaw.trim().slice(0, 1500);
  if (!safeText) return;
  const feedbackId = `fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `feedback/${feedbackId}`;
  try {
    await setDoc(doc(db, 'feedback', feedbackId), {
      id: feedbackId,
      userId: user.id,
      handle: normalizeHandle(user.handle) || 'writer',
      displayName: user.displayName.trim().slice(0, 40) || 'Writer',
      text: safeText,
      language,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export const ADMIN_EMAIL = 'bygomk@gmail.com';

export function isAdminEmail(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined
): boolean {
  return Boolean(emailVerified && email && email.trim().toLowerCase() === ADMIN_EMAIL);
}

export function subscribeAdminFeedback(
  onItems: (items: FeedbackEntry[]) => void
): Unsubscribe {
  const path = 'feedback';
  return onSnapshot(
    collection(db, 'feedback'),
    (snapshot) => {
      const items: FeedbackEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
          handle: String(data.handle || 'writer'),
          displayName: String(data.displayName || 'Writer'),
          text: String(data.text || ''),
          language: data.language === 'en' ? 'en' : 'ar',
          createdAt: tsToMillis(data.createdAt) || Date.now(),
        };
      });
      items.sort((a, b) => b.createdAt - a.createdAt);
      onItems(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function deleteAdminFeedback(feedbackId: string): Promise<void> {
  const path = `feedback/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'feedback', feedbackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCloudAccountData(
  uid: string,
  handleRaw?: string
): Promise<void> {
  let resolvedHandle = handleRaw ? normalizeHandle(handleRaw) : '';

  if (!resolvedHandle) {
    const userPath = `users/${uid}`;
    try {
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (userSnap.exists()) {
        const stored = userSnap.data()?.handle;
        if (typeof stored === 'string') {
          resolvedHandle = normalizeHandle(stored);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  }

  let roomDocs;
  try {
    const roomsQ = query(collection(db, 'rooms'), where('memberIds', 'array-contains', uid));
    const roomsSnap = await getDocs(roomsQ);
    roomDocs = roomsSnap.docs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'rooms');
  }

  for (const roomDoc of roomDocs) {
    const roomCode = roomDoc.id;
    const messagesPath = `rooms/${roomCode}/messages`;
    try {
      const msgQ = query(
        collection(db, 'rooms', roomCode, 'messages'),
        where('memberIds', 'array-contains', uid)
      );
      const msgSnap = await getDocs(msgQ);
      for (let i = 0; i < msgSnap.docs.length; i += 450) {
        const batch = writeBatch(db);
        for (const msgDoc of msgSnap.docs.slice(i, i + 450)) {
          batch.delete(msgDoc.ref);
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, messagesPath);
    }

    await deleteRoomMediaAndSecret(roomCode, uid);

    const roomPath = `rooms/${roomCode}`;
    try {
      await deleteDoc(doc(db, 'rooms', roomCode));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, roomPath);
    }
  }

  if (resolvedHandle && isValidHandleFormat(resolvedHandle)) {
    const handlePath = `publicHandles/${resolvedHandle}`;
    try {
      const handleRef = doc(db, 'publicHandles', resolvedHandle);
      const handleSnap = await getDoc(handleRef);
      if (handleSnap.exists() && handleSnap.data()?.uid === uid) {
        await deleteDoc(handleRef);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, handlePath);
    }
  }

  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await deleteDoc(userRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }

  try {
    await deleteDoc(doc(db, 'pushRegistrations', uid));
  } catch {
    // Ignore if user never registered push notifications
  }
}

const SEALED_PUSH_TOKEN_REGEX =
  /^v1\.[a-f0-9]{12}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export async function saveUserPushSealedToken(
  uid: string,
  sealedToken: string
): Promise<void> {
  if (!uid || !SEALED_PUSH_TOKEN_REGEX.test(sealedToken)) return;
  const regPath = `pushRegistrations/${uid}`;
  const regRef = doc(db, 'pushRegistrations', uid);

  let existingTokens: string[] = [];
  try {
    const snap = await getDoc(regRef);
    if (snap.exists()) {
      const raw = snap.data()?.tokens;
      if (Array.isArray(raw)) {
        existingTokens = raw.filter(
          (t): t is string => typeof t === 'string' && SEALED_PUSH_TOKEN_REGEX.test(t)
        );
      }
    }
  } catch {
    existingTokens = [];
  }

  const parts = sealedToken.split('.');
  const devicePrefix = `${parts[0]}.${parts[1]}.`;
  const filtered = existingTokens.filter(
    (t) => t !== sealedToken && !t.startsWith(devicePrefix)
  );
  filtered.push(sealedToken);
  const bounded = filtered.slice(-5);

  try {
    await setDoc(regRef, {
      uid,
      tokens: bounded,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, regPath);
  }
}

export async function removeUserPushSealedToken(
  uid: string,
  deviceHashOrToken?: string
): Promise<void> {
  if (!uid) return;
  const regPath = `pushRegistrations/${uid}`;
  const regRef = doc(db, 'pushRegistrations', uid);

  try {
    const snap = await getDoc(regRef);
    if (!snap.exists()) return;
    if (!deviceHashOrToken) {
      await deleteDoc(regRef);
      return;
    }

    const raw = snap.data()?.tokens;
    const existingTokens = Array.isArray(raw)
      ? raw.filter((t): t is string => typeof t === 'string' && SEALED_PUSH_TOKEN_REGEX.test(t))
      : [];
    const devicePrefix = deviceHashOrToken.startsWith('v1.')
      ? `${deviceHashOrToken.split('.').slice(0, 2).join('.')}.`
      : `v1.${deviceHashOrToken}.`;
    const remaining = existingTokens.filter(
      (t) => t !== deviceHashOrToken && !t.startsWith(devicePrefix)
    );
    if (remaining.length === existingTokens.length) return;
    if (remaining.length === 0) {
      await deleteDoc(regRef);
    } else {
      await setDoc(regRef, {
        uid,
        tokens: remaining,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, regPath);
  }
}

export async function fetchPartnerPushTokens(partnerUid: string): Promise<string[]> {
  if (!partnerUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(partnerUid)) {
    return [];
  }
  try {
    const snap = await getDoc(doc(db, 'pushRegistrations', partnerUid));
    if (!snap.exists()) return [];
    const raw = snap.data()?.tokens;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((t): t is string => typeof t === 'string' && SEALED_PUSH_TOKEN_REGEX.test(t))
      .slice(0, 5);
  } catch {
    return [];
  }
}


