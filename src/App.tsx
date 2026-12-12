import {
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthOnboardingGate } from './components/AuthOnboardingGate';
import { CorrespondenceSidebar } from './components/CorrespondenceSidebar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OptionsSheet, type ProfileSavePayload } from './components/OptionsSheet';
import { PlatenPaperSheet } from './components/PlatenPaperSheet';
import { WelcomeDeskView } from './components/WelcomeDeskView';
import { auth, googleProvider } from './firebase';
import { useVisualViewport } from './hooks/useVisualViewport';
import {
  AlertTriangle,
  Heart,
  Keyboard,
  MessageSquarePlus,
  Paperclip,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  acknowledgeCloudBetaNotice,
  acknowledgeCloudUpdateNotice,
  createCloudUserProfile,
  deleteAdminFeedback,
  deleteCloudAccountData,
  deleteCloudDirectRoom,
  deleteCloudMessage,
  ensurePersonalNotesRoom,
  fetchCloudUserProfile,
  fetchDecryptedPolaroidUrl,
  fetchPartnerPushTokens,
  isAdminEmail,
  loadCloudDirectRoom,
  lookupPublicHandle,
  markCloudRoomRead,
  openOrCreateCloudDirectRoom,
  pinCloudMessage,
  removeUserPushSealedToken,
  saveUserPushSealedToken,
  stampCloudMessage,
  submitCloudFeedback,
  subscribeAdminFeedback,
  subscribePublicHandleProfile,
  subscribeRoomMessages,
  subscribeRoomPinnedMessage,
  subscribeUserRooms,
  syncUserSnapshotInRooms,
  toggleCloudMessageHeartLike,
  unpinCloudMessage,
  updateCloudInkColor,
  updateCloudProfile,
  updateCloudReadReceiptsPreference,
  updateCloudTypingCursor,
  uploadEncryptedPolaroid,
} from './services/firestoreCorrespondence';
import type {
  AppTheme,
  FeedbackEntry,
  InkColor,
  LocalReadCursor,
  MessageReplySnapshot,
  PartnerPublicProfile,
  PinnedMessageSnapshot,
  RemoteTypingState,
  RoomDetail,
  RoomPresenceUser,
  RoomSummary,
  StampedMessage,
  TypewriterSettings,
  UserProfile,
} from './types';
import { COPY } from './utils/i18n';
import {
  dispatchIncomingPushNotification,
  getBrowserNotificationPermission,
  getExistingDevicePushSubscription,
  showIncomingLetterNotification,
  subscribeAndSealDevicePush,
  unsubscribeDevicePush,
  updateAppUnreadBadge,
} from './utils/notifications';
import type { ProcessedPolaroidImage } from './utils/polaroidCrypto';
import { soundEngine } from './utils/soundEngine';
import {
  buildHeartNotificationBody,
  buildHeartNotificationTag,
  buildHeartNotificationTitle,
  buildPinnedMessageSnapshot,
  buildRoomWatermarks,
  classifyAccountDeleteError,
  computeCloudReadCount,
  computeToggledLikes,
  computeTotalUnreadCount,
  detectNewIncomingRooms,
  detectNewlyHeartedMessages,
  extractInviteHandleFromSearch,
  formatBrowserTabTitle,
  formatPhotoLastPreview,
  getRoomDraftStorageKey,
  isValidAccountDeleteConfirmation,
  MAX_MESSAGE_CHARS,
  needsRecentAuthForAccountDelete,
  normalizeHandle,
  normalizeRoomCode,
  parseRoomDraftMap,
  removeRoomDraft,
  CURRENT_UPDATE_NOTICE_VERSION,
  resolveEffectivePinnedMessage,
  resolvePartnerDisplay,
  shouldDispatchOsNotification,
  shouldShowBetaNotice,
  shouldShowUpdateNotice,
  upsertRoomDraft,
  validateMessageText,
  type PendingPinMutationState,
  type RoomDraftMap,
  type RoomNotificationWatermark,
} from './utils/typewriter';

const MESSAGE_PAGE_SIZE = 50;

const DEFAULT_SETTINGS: TypewriterSettings = {
  paper: 'kraft',
  lamp: 'cozy',
  inkColor: 'carbon',
  theme: 'classic',
  soundEnabled: true,
  soundProfile: 'olympia',
  liveTypingBroadcast: false,
  readReceiptsEnabled: true,
  notificationsEnabled: true,
  photoRevealMode: 'shake',
  language: 'ar',
};

function loadSavedSettings(): TypewriterSettings {
  try {
    const raw = localStorage.getItem('platen_settings');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TypewriterSettings>;
      const sanitizedTheme: AppTheme =
        parsed.theme === 'farah-pink-world' ? 'farah-pink-world' : 'classic';
      if (
        localStorage.getItem('platen_live_default_v2') === '1' &&
        localStorage.getItem('platen_live_silent_v3') !== '1'
      ) {
        localStorage.removeItem('platen_live_default_v2');
        localStorage.setItem('platen_live_silent_v3', '1');
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          theme: sanitizedTheme,
          liveTypingBroadcast: false,
        };
      }
      return { ...DEFAULT_SETTINGS, ...parsed, theme: sanitizedTheme };
    }
    localStorage.setItem('platen_live_silent_v3', '1');
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SETTINGS;
}

export default function App() {
  const [settings, setSettings] = useState<TypewriterSettings>(loadSavedSettings);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [cloudProfile, setCloudProfile] = useState<UserProfile | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<RoomDetail | null>(null);
  const [cloudPinnedState, setCloudPinnedState] = useState<{
    roomCode: string;
    pinned: PinnedMessageSnapshot | null;
  } | null>(null);
  const [pendingPinMutation, setPendingPinMutation] = useState<PendingPinMutationState | null>(null);
  const [legacyDismissedPinRoom, setLegacyDismissedPinRoom] = useState<string | null>(null);
  const [roomMessageLimit, setRoomMessageLimit] = useState<number>(MESSAGE_PAGE_SIZE);
  const [roomHasMoreMessages, setRoomHasMoreMessages] = useState<boolean>(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState<boolean>(false);
  const [remoteTypings, setRemoteTypings] = useState<RemoteTypingState[]>([]);
  const [presenceUsers, setPresenceUsers] = useState<RoomPresenceUser[]>([]);
  const [participantInks, setParticipantInks] = useState<Record<string, InkColor>>({});
  const [partnerProfiles, setPartnerProfiles] = useState<Record<string, PartnerPublicProfile>>({});
  const [localReadState, setLocalReadState] = useState<Record<string, LocalReadCursor>>({});
  const [roomDrafts, setRoomDrafts] = useState<RoomDraftMap>({});
  const [isConnected, setIsConnected] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optionsFocusSection, setOptionsFocusSection] = useState<'feedback' | null>(null);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adminFeedback, setAdminFeedback] = useState<FeedbackEntry[]>([]);
  const [welcomeSessionKey, setWelcomeSessionKey] = useState(1);
  const [pendingInviteHandle, setPendingInviteHandle] = useState<string>(() => {
    try {
      const fromUrl = extractInviteHandleFromSearch(window.location.search);
      if (fromUrl) {
        sessionStorage.setItem('platen_pending_invite_handle', fromUrl);
        return fromUrl;
      }
      return sessionStorage.getItem('platen_pending_invite_handle') || '';
    } catch {
      return '';
    }
  });
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [pendingDeleteMessage, setPendingDeleteMessage] = useState<StampedMessage | null>(null);
  const [deletingMessageBusy, setDeletingMessageBusy] = useState(false);
  const [pendingDeleteRoom, setPendingDeleteRoom] = useState<RoomSummary | null>(null);
  const [deletingRoomBusy, setDeletingRoomBusy] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deleteAccountConfirmText, setDeleteAccountConfirmText] = useState('');
  const [deletingAccountBusy, setDeletingAccountBusy] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const viewport = useVisualViewport();

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const liveThrottleRef = useRef<number>(0);
  const liveTrailingTimerRef = useRef<number | null>(null);
  const pendingLiveTextRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(settings.soundEnabled);
  const notificationsEnabledRef = useRef(settings.notificationsEnabled);
  const languageRef = useRef(settings.language);
  const inkColorRef = useRef(settings.inkColor);
  const activeRoomCodeRef = useRef<string | null>(null);
  const activeRoomRef = useRef<RoomDetail | null>(null);
  const activePartnerIdRef = useRef<string | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  const firebaseUserRef = useRef<FirebaseUser | null>(null);
  const partnerProfilesRef = useRef<Record<string, PartnerPublicProfile>>({});
  const lastMarkedMsgIdRef = useRef<string>('');
  const seenRoomCodesRef = useRef<Set<string>>(new Set());
  const roomWatermarksRef = useRef<Record<string, RoomNotificationWatermark> | null>(null);
  const processingInviteRef = useRef<string>('');
  const pushSyncInFlightRef = useRef<string | null>(null);
  const cloudTypingLastSentAtRef = useRef<number>(0);
  const cloudTypingIdleTimerRef = useRef<number | null>(null);
  const cloudTypingActiveRoomRef = useRef<string | null>(null);
  const pinInFlightRef = useRef<string | null>(null);

  soundEnabledRef.current = settings.soundEnabled;
  notificationsEnabledRef.current = settings.notificationsEnabled;
  languageRef.current = settings.language;
  inkColorRef.current = settings.inkColor;
  activeRoomCodeRef.current = activeRoom?.code ?? null;
  activeRoomRef.current = activeRoom;
  activePartnerIdRef.current = activeRoom
    ? (activeRoom.participants.find((id) => id !== cloudProfile?.id) ?? null)
    : null;
  userRef.current = cloudProfile;
  firebaseUserRef.current = firebaseUser;
  partnerProfilesRef.current = partnerProfiles;

  const isAdmin = isAdminEmail(firebaseUser?.email, firebaseUser?.emailVerified);

  useEffect(() => {
    soundEngine.setProfile(settings.soundProfile);
    try {
      localStorage.setItem('platen_settings', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = settings.theme;
    const themeColor =
      settings.theme === 'farah-pink-world'
        ? '#b97789'
        : '#1c1a17';
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = themeColor;
    document.body.style.backgroundColor =
      settings.theme === 'farah-pink-world'
        ? '#b97789'
        : '#141210';
  }, [settings.theme]);

  // Keep Web Audio unlocked across iframe reloads, iOS Safari background/audio interruptions, and tab switches
  useEffect(() => {
    void soundEngine.preloadBuffers();
    if (!settings.soundEnabled) return;
    const handleUnlockGesture = () => {
      soundEngine.unlock();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        soundEngine.handlePageHide();
      } else if (document.visibilityState === 'visible') {
        soundEngine.handlePageVisible();
      }
    };
    const handlePageHide = () => {
      soundEngine.handlePageHide();
    };
    const handlePageShow = () => {
      soundEngine.handlePageVisible();
    };
    window.addEventListener('pointerdown', handleUnlockGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', handleUnlockGesture, { capture: true, passive: true });
    window.addEventListener('touchend', handleUnlockGesture, { capture: true, passive: true });
    window.addEventListener('click', handleUnlockGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleUnlockGesture, { capture: true, passive: true });
    window.addEventListener('input', handleUnlockGesture, { capture: true, passive: true });
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointerdown', handleUnlockGesture, { capture: true });
      window.removeEventListener('touchstart', handleUnlockGesture, { capture: true });
      window.removeEventListener('touchend', handleUnlockGesture, { capture: true });
      window.removeEventListener('click', handleUnlockGesture, { capture: true });
      window.removeEventListener('keydown', handleUnlockGesture, { capture: true });
      window.removeEventListener('input', handleUnlockGesture, { capture: true });
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [settings.soundEnabled]);

  // Listen to Firebase Authentication state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        setWelcomeSessionKey((k) => k + 1 + Math.floor(Math.random() * 7));
      } else {
        setCloudProfile(null);
        setRooms([]);
        setActiveRoom(null);
        setPartnerProfiles({});
        setLocalReadState({});
        setRoomDrafts({});
        setRemoteTypings([]);
        setPresenceUsers([]);
        setAdminFeedback([]);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const uid = cloudProfile?.id;
    if (!uid) {
      setLocalReadState({});
      return;
    }
    try {
      const raw = localStorage.getItem(`platen_read_state_v1_${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, LocalReadCursor>;
        if (parsed && typeof parsed === 'object') {
          setLocalReadState(parsed);
          return;
        }
      }
    } catch {
      // ignore storage read errors
    }
    setLocalReadState({});
  }, [cloudProfile?.id]);

  useEffect(() => {
    const uid = cloudProfile?.id;
    if (!uid) {
      setRoomDrafts({});
      return;
    }
    try {
      const raw = localStorage.getItem(getRoomDraftStorageKey(uid));
      setRoomDrafts(parseRoomDraftMap(raw));
    } catch {
      setRoomDrafts({});
    }
  }, [cloudProfile?.id]);

  const handleSaveRoomDraft = useCallback((roomCode: string, text: string) => {
    const uid = userRef.current?.id;
    if (!uid || !roomCode) return;
    setRoomDrafts((prev) => {
      const next = upsertRoomDraft(prev, roomCode, text);
      if (next === prev) return prev;
      try {
        if (Object.keys(next).length === 0) {
          localStorage.removeItem(getRoomDraftStorageKey(uid));
        } else {
          localStorage.setItem(getRoomDraftStorageKey(uid), JSON.stringify(next));
        }
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const markLocalRoomSeen = useCallback(
    (roomCode: string, readCount: number, readAt: number) => {
      const uid = userRef.current?.id;
      if (!uid || !roomCode) return;
      setLocalReadState((prev) => {
        const cur = prev[roomCode];
        const nextCount = Math.max(cur?.readCount ?? 0, readCount);
        const nextAt = Math.max(cur?.readAt ?? 0, readAt);
        if (cur && cur.readCount === nextCount && cur.readAt === nextAt) {
          return prev;
        }
        const next = {
          ...prev,
          [roomCode]: { readCount: nextCount, readAt: nextAt },
        };
        try {
          localStorage.setItem(`platen_read_state_v1_${uid}`, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    },
    []
  );

  const clearCloudTypingCursor = useCallback((targetRoomCode?: string | null) => {
    if (cloudTypingIdleTimerRef.current !== null) {
      clearTimeout(cloudTypingIdleTimerRef.current);
      cloudTypingIdleTimerRef.current = null;
    }
    const activeTypedRoom = cloudTypingActiveRoomRef.current;
    const roomToClear = targetRoomCode ?? activeTypedRoom;
    if (activeTypedRoom && (!targetRoomCode || activeTypedRoom === targetRoomCode)) {
      cloudTypingActiveRoomRef.current = null;
      cloudTypingLastSentAtRef.current = 0;
    }
    const uid = userRef.current?.id;
    if (roomToClear && activeTypedRoom === roomToClear && uid) {
      void updateCloudTypingCursor(roomToClear, uid, false);
    }
  }, []);

  const clearPendingLiveTyping = useCallback(() => {
    if (liveTrailingTimerRef.current) {
      clearTimeout(liveTrailingTimerRef.current);
      liveTrailingTimerRef.current = null;
    }
    pendingLiveTextRef.current = null;
  }, []);

  const joinSocketRoom = useCallback(
    async (
      code: string | null,
      partnerUid: string | null,
      user: UserProfile | null,
      ink: InkColor,
      fbUser?: FirebaseUser | null
    ) => {
      activeRoomCodeRef.current = code;
      activePartnerIdRef.current = partnerUid;
      const authUser = fbUser ?? firebaseUserRef.current;
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
      if (!code || !partnerUid || !user || !authUser) {
        wsRef.current.send(JSON.stringify({ type: 'typing:stop' }));
        return;
      }
      try {
        const idToken = await authUser.getIdToken();
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        if (activeRoomCodeRef.current !== code) return;
        wsRef.current.send(
          JSON.stringify({
            type: 'join',
            idToken,
            roomCode: code,
            partnerUid,
            displayName: user.displayName,
            handle: user.handle,
            inkColor: ink,
          })
        );
      } catch {
        // Reconnect handles transient token failures
      }
    },
    []
  );

  const openCloudRoomByCode = useCallback(
    async (code: string, user: UserProfile) => {
      const clean = normalizeRoomCode(code);
      if (!clean) return false;
      const room = await loadCloudDirectRoom(clean);
      if (!room) return false;
      const partnerUid =
        room.kind === 'direct'
          ? (room.participants.find((id) => id !== user.id) ?? null)
          : null;
      if (cloudTypingActiveRoomRef.current && cloudTypingActiveRoomRef.current !== clean) {
        clearCloudTypingCursor(cloudTypingActiveRoomRef.current);
      }
      clearPendingLiveTyping();
      setLoadError(null);
      setRoomMessageLimit(MESSAGE_PAGE_SIZE);
      setRoomHasMoreMessages(false);
      setLoadingOlderMessages(false);
      setActiveRoom(room);
      setParticipantInks(room.participantInks ?? {});
      setRemoteTypings([]);
      lastMarkedMsgIdRef.current = '';
      void joinSocketRoom(
        room.kind === 'direct' ? room.code : null,
        partnerUid,
        user,
        inkColorRef.current
      );

      const url = new URL(window.location.href);
      url.searchParams.set('room', room.code);
      window.history.replaceState({}, '', url.toString());
      return true;
    },
    [clearCloudTypingCursor, clearPendingLiveTyping, joinSocketRoom]
  );

  // Load user's Firestore profile once signed in
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let cancelled = false;

    async function loadProfile() {
      setProfileLoading(true);
      setLoadError(null);
      try {
        const profile = await fetchCloudUserProfile(firebaseUser!);
        if (cancelled) return;
        setCloudProfile(profile);
        if (profile) {
          setSettings((prev) => ({
            ...prev,
            inkColor: profile.inkColor,
            readReceiptsEnabled: profile.readReceiptsEnabled !== false,
          }));
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            settings.language === 'ar'
              ? 'تعذر تحميل بيانات الحساب السحابي.'
              : 'Unable to load cloud profile.'
          );
        }
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
        }
      }
    }

    void loadProfile();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, firebaseUser?.uid]);

  // Subscribe to correspondence threads & ensure personal Notes sheet exists
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !cloudProfile) {
      roomWatermarksRef.current = null;
      return;
    }
    let cancelled = false;
    let autoOpened = false;
    roomWatermarksRef.current = null;

    void ensurePersonalNotesRoom(cloudProfile).catch(() => {});

    const unsub = subscribeUserRooms(cloudProfile.id, (cloudRooms) => {
      if (cancelled) return;

      const isVisible =
        typeof document === 'undefined' ? true : document.visibilityState === 'visible';
      const incomingRooms = detectNewIncomingRooms(
        roomWatermarksRef.current,
        cloudRooms,
        cloudProfile.id,
        activeRoomCodeRef.current,
        isVisible
      );
      roomWatermarksRef.current = buildRoomWatermarks(cloudRooms);

      if (incomingRooms.length > 0) {
        if (soundEnabledRef.current) {
          soundEngine.playArrivalChime();
        }
        if (notificationsEnabledRef.current && shouldDispatchOsNotification(isVisible)) {
          const dict = COPY[languageRef.current];
          for (const incomingRoom of incomingRooms) {
            const partner = resolvePartnerDisplay(
              incomingRoom,
              cloudProfile.id,
              partnerProfilesRef.current
            );
            const title = partner.displayName || partner.handle || 'Dear';
            const rawPreview = (incomingRoom.lastMessagePreview || '')
              .replace(/\s+/g, ' ')
              .trim();
            const body =
              (rawPreview.length > 140
                ? `${rawPreview.slice(0, 139).trimEnd()}…`
                : rawPreview) || dict.notificationsNewLetterBodyFallback;
            void showIncomingLetterNotification({
              title,
              body,
              roomCode: incomingRoom.code,
              tag: `dear-room-${incomingRoom.code}`,
              onFallbackClick: (roomCode) => {
                if (userRef.current) {
                  void openCloudRoomByCode(roomCode, userRef.current);
                  setSidebarMobileOpen(false);
                }
              },
            });
          }
        }
      }

      setRooms(cloudRooms);
      void syncUserSnapshotInRooms(cloudProfile, cloudRooms);

      const liveCodes = new Set(cloudRooms.map((r) => r.code));
      let closedDeletedRoom = false;

      // Keep activeRoom readCursors / metadata synced in real time, or close if deleted
      setActiveRoom((prev) => {
        if (!prev) return prev;
        const fresh = cloudRooms.find((r) => r.code === prev.code);
        if (!fresh) {
          if (prev.kind === 'direct' && seenRoomCodesRef.current.has(prev.code)) {
            closedDeletedRoom = true;
            return null;
          }
          return prev;
        }
        return {
          ...prev,
          title: fresh.title,
          titleAr: fresh.titleAr,
          participantNames: fresh.participantNames,
          participantHandles: fresh.participantHandles,
          readCursors: fresh.readCursors,
          readMessageCounts: fresh.readMessageCounts,
          typingCursors: fresh.typingCursors,
          pinnedMessage: fresh.pinnedMessage,
          messageCount: fresh.messageCount,
          lastMessagePreview: fresh.lastMessagePreview,
          lastSenderId: fresh.lastSenderId,
          lastMessageAt: fresh.lastMessageAt,
          updatedAt: fresh.updatedAt,
        };
      });

      seenRoomCodesRef.current = liveCodes;

      if (closedDeletedRoom) {
        clearPendingLiveTyping();
        setRemoteTypings([]);
        setPresenceUsers([]);
        void joinSocketRoom(null, null, cloudProfile, inkColorRef.current);
        const url = new URL(window.location.href);
        if (url.searchParams.has('room')) {
          url.searchParams.delete('room');
          window.history.replaceState({}, '', url.toString());
        }
      }

      if (!autoOpened && !activeRoomCodeRef.current && cloudRooms.length > 0) {
        autoOpened = true;
        const params = new URLSearchParams(window.location.search);
        const requestedCode = normalizeRoomCode(params.get('room') || '');
        const target = requestedCode
          ? cloudRooms.find((r) => r.code === requestedCode)
          : undefined;
        if (target) {
          void openCloudRoomByCode(target.code, cloudProfile);
        }
      }
    });

    return () => {
      cancelled = true;
      roomWatermarksRef.current = null;
      unsub();
    };
  }, [firebaseUser, cloudProfile, openCloudRoomByCode, clearPendingLiveTyping, joinSocketRoom]);

  // Sync installed app icon badge & browser tab title with unread count
  const liveUnreadCount = cloudProfile
    ? computeTotalUnreadCount(rooms, cloudProfile.id, activeRoom?.code ?? null, localReadState)
    : 0;

  useEffect(() => {
    updateAppUnreadBadge(liveUnreadCount);
    if (typeof document !== 'undefined') {
      document.title = formatBrowserTabTitle(
        'Dear — Typewriter Correspondence & Notes',
        liveUnreadCount
      );
    }
  }, [liveUnreadCount]);

  // Sync this device's Web Push subscription with Firestore for closed-app notifications
  const syncDevicePushRegistration = useCallback(
    async (enabled: boolean) => {
      const fbUser = firebaseUserRef.current || auth.currentUser;
      const profile = userRef.current;
      if (!fbUser || !fbUser.emailVerified || !profile) return;

      const uid = profile.id;
      const syncMode = `${uid}:${enabled ? 'on' : 'off'}`;
      if (pushSyncInFlightRef.current === syncMode) return;
      pushSyncInFlightRef.current = syncMode;

      const deviceHashKey = `platen_push_device_hash_${uid}`;
      let previousHash = '';
      try {
        previousHash = localStorage.getItem(deviceHashKey) || '';
      } catch {
        previousHash = '';
      }

      try {
        if (!enabled || getBrowserNotificationPermission() !== 'granted') {
          try {
            localStorage.removeItem(deviceHashKey);
          } catch {
            // ignore storage errors
          }
          if (!enabled) {
            await unsubscribeDevicePush();
          }
          if (previousHash) {
            await removeUserPushSealedToken(uid, previousHash);
          }
          return;
        }

        const idToken = await fbUser.getIdToken();
        if (!idToken) return;

        const result = await subscribeAndSealDevicePush(idToken);
        if (result.ok && result.sealedToken && result.deviceHash) {
          if (previousHash && previousHash !== result.deviceHash) {
            await removeUserPushSealedToken(uid, previousHash);
          }
          await saveUserPushSealedToken(uid, result.sealedToken);
          try {
            localStorage.setItem(deviceHashKey, result.deviceHash);
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // Ignore transient push registration failures
      } finally {
        if (pushSyncInFlightRef.current === syncMode) {
          pushSyncInFlightRef.current = null;
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!authReady || !firebaseUser?.emailVerified || !cloudProfile?.id) return;
    if (!settings.notificationsEnabled) return;

    const uid = cloudProfile.id;
    if (getBrowserNotificationPermission() !== 'granted') {
      void syncDevicePushRegistration(false);
      return;
    }

    void syncDevicePushRegistration(true);

    const handleVisibilityRetry = () => {
      if (document.visibilityState !== 'visible') return;
      if (getBrowserNotificationPermission() !== 'granted') {
        void syncDevicePushRegistration(false);
        return;
      }
      void (async () => {
        let hasStoredHash = false;
        try {
          hasStoredHash = Boolean(localStorage.getItem(`platen_push_device_hash_${uid}`));
        } catch {
          hasStoredHash = false;
        }
        const existingSub = await getExistingDevicePushSubscription();
        if (!hasStoredHash || !existingSub) {
          await syncDevicePushRegistration(true);
        }
      })();
    };
    document.addEventListener('visibilitychange', handleVisibilityRetry);
    return () => document.removeEventListener('visibilitychange', handleVisibilityRetry);
  }, [
    authReady,
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    cloudProfile?.id,
    settings.notificationsEnabled,
    syncDevicePushRegistration,
  ]);

  // Route clicks on Service Worker notifications directly to the target room
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; roomCode?: string } | null;
      if (payload?.type === 'DEAR_OPEN_ROOM' && payload.roomCode && userRef.current) {
        void openCloudRoomByCode(payload.roomCode, userRef.current);
        setSidebarMobileOpen(false);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [openCloudRoomByCode]);

  // Automatically resolve a direct invite link once authenticated & onboarded
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !cloudProfile || !pendingInviteHandle) {
      return;
    }
    const targetHandle = pendingInviteHandle;
    if (processingInviteRef.current === targetHandle) return;
    processingInviteRef.current = targetHandle;

    let cancelled = false;

    const consumeInvite = async () => {
      try {
        sessionStorage.removeItem('platen_pending_invite_handle');
      } catch {
        // ignore storage errors
      }
      const url = new URL(window.location.href);
      if (url.searchParams.has('invite') || url.searchParams.has('to')) {
        url.searchParams.delete('invite');
        url.searchParams.delete('to');
        window.history.replaceState({}, '', url.toString());
      }
      setPendingInviteHandle('');

      if (targetHandle === normalizeHandle(cloudProfile.handle)) {
        if (!cancelled) {
          setStatusNotice(COPY[settings.language].inviteSelfNotice);
        }
        return;
      }

      try {
        const direct = await openOrCreateCloudDirectRoom(cloudProfile, targetHandle);
        if (cancelled) return;
        if (direct) {
          await openCloudRoomByCode(direct.code, cloudProfile);
          setSidebarMobileOpen(false);
        } else {
          setStatusNotice(COPY[settings.language].inviteNotFoundNotice);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof Error && err.message === 'SELF_HANDLE') {
          setStatusNotice(COPY[settings.language].inviteSelfNotice);
        } else {
          setStatusNotice(COPY[settings.language].inviteNotFoundNotice);
        }
      }
    };

    void consumeInvite();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, cloudProfile, pendingInviteHandle, openCloudRoomByCode, settings.language]);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [statusNotice]);

  // Admin-only real-time listener for user feedback inbox
  useEffect(() => {
    if (!isAdmin || !cloudProfile) {
      setAdminFeedback([]);
      return;
    }
    const unsub = subscribeAdminFeedback(setAdminFeedback);
    return () => unsub();
  }, [isAdmin, cloudProfile]);

  // Real-time Firestore listener for batched messages in the open thread
  useEffect(() => {
    if (!firebaseUser || !activeRoom?.code) return;
    const targetRoomCode = activeRoom.code;
    const currentUid = firebaseUser.uid;
    let prevLikesByMsgId: Map<string, string[]> | null = null;
    const unsub = subscribeRoomMessages(
      targetRoomCode,
      currentUid,
      roomMessageLimit,
      ({ messages: msgs, hasMore }) => {
        const heartDiff = detectNewlyHeartedMessages(prevLikesByMsgId, msgs, currentUid);
        prevLikesByMsgId = heartDiff.nextMap;

        if (heartDiff.newlyLiked.length > 0 && notificationsEnabledRef.current) {
          const isVisible =
            typeof document === 'undefined' ? true : document.visibilityState === 'visible';
          if (shouldDispatchOsNotification(isVisible)) {
            const lang = languageRef.current;
            const roomSnapshot = activeRoomRef.current;
            for (const { message: likedMsg, likerUid } of heartDiff.newlyLiked) {
              const partnerProfile = partnerProfilesRef.current[likerUid];
              const likerName =
                partnerProfile?.displayName ||
                roomSnapshot?.participantNames?.[likerUid] ||
                partnerProfile?.handle ||
                roomSnapshot?.participantHandles?.[likerUid] ||
                (lang === 'en' ? 'Someone' : 'أحدهم');
              void showIncomingLetterNotification({
                title: buildHeartNotificationTitle(likerName, lang),
                body: buildHeartNotificationBody(likedMsg.text, Boolean(likedMsg.photo), lang),
                roomCode: targetRoomCode,
                tag: buildHeartNotificationTag(targetRoomCode, likedMsg.id),
                onFallbackClick: (roomCode) => {
                  if (userRef.current) {
                    void openCloudRoomByCode(roomCode, userRef.current);
                    setSidebarMobileOpen(false);
                  }
                },
              });
            }
          }
        }

        setRoomHasMoreMessages(hasMore);
        setLoadingOlderMessages(false);
        setActiveRoom((prev) => {
          if (!prev || prev.code !== targetRoomCode) return prev;
          return {
            ...prev,
            messages: msgs,
          };
        });
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid, activeRoom?.code, roomMessageLimit, openCloudRoomByCode]);

  // Real-time Firestore listener for dedicated paperclip-pinned message subcollection doc
  useEffect(() => {
    if (!firebaseUser || !activeRoom?.code) {
      setCloudPinnedState(null);
      return;
    }
    const targetRoomCode = activeRoom.code;
    const members = activeRoom.participants;
    const unsub = subscribeRoomPinnedMessage(targetRoomCode, members, (pinned) => {
      setCloudPinnedState({ roomCode: targetRoomCode, pinned });
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid, activeRoom?.code]);

  // Mark thread read locally & in cloud (when read receipts enabled)
  useEffect(() => {
    if (!firebaseUser || !cloudProfile || !activeRoom) return;

    const tryMarkRead = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const msgs = activeRoom.messages;
      const authoritativeRoomCount =
        rooms.find((r) => r.code === activeRoom.code)?.messageCount ?? activeRoom.messageCount;
      const seenCount = Math.max(msgs.length, authoritativeRoomCount);
      const lastMsg = msgs[msgs.length - 1];
      const latestAt = Math.max(lastMsg?.createdAt ?? 0, activeRoom.lastMessageAt ?? 0);
      if (seenCount > 0 || latestAt > 0) {
        markLocalRoomSeen(activeRoom.code, seenCount, latestAt || Date.now());
      }

      if (activeRoom.kind !== 'direct') return;
      if (!settings.readReceiptsEnabled || msgs.length === 0 || !lastMsg) return;
      if (lastMsg.senderId === cloudProfile.id) return;

      const cloudReadCount = computeCloudReadCount(seenCount, authoritativeRoomCount);
      const myLastRead = activeRoom.readCursors?.[cloudProfile.id] ?? 0;
      const myCloudReadCount = activeRoom.readMessageCounts?.[cloudProfile.id] ?? 0;
      const hasUpToDateReadCount =
        cloudReadCount === undefined || myCloudReadCount >= cloudReadCount;
      if (myLastRead >= lastMsg.createdAt && hasUpToDateReadCount) return;

      const syncKey = `${lastMsg.id}:${cloudReadCount ?? 'ts'}`;
      if (lastMarkedMsgIdRef.current === syncKey) return;

      lastMarkedMsgIdRef.current = syncKey;
      void markCloudRoomRead(activeRoom.code, cloudProfile.id, cloudReadCount).catch(() => {
        if (lastMarkedMsgIdRef.current === syncKey) {
          lastMarkedMsgIdRef.current = '';
        }
      });
    };

    tryMarkRead();
    window.addEventListener('focus', tryMarkRead);
    document.addEventListener('visibilitychange', tryMarkRead);
    return () => {
      window.removeEventListener('focus', tryMarkRead);
      document.removeEventListener('visibilitychange', tryMarkRead);
    };
  }, [
    firebaseUser,
    cloudProfile,
    activeRoom,
    rooms,
    settings.readReceiptsEnabled,
    markLocalRoomSeen,
  ]);

  // Real-time listener for all partners' live displayName, avatarUrl, handle & ink color across all direct rooms
  const allPartnerHandlesKey = (() => {
    const myHandle = normalizeHandle(cloudProfile?.handle || '');
    const set = new Set<string>();
    const scanRoom = (r: RoomSummary | null) => {
      if (!r || r.kind !== 'direct') return;
      for (const [uid, rawHandle] of Object.entries(r.participantHandles ?? {})) {
        if (uid === cloudProfile?.id) continue;
        const clean = normalizeHandle(rawHandle);
        if (clean && clean !== myHandle) set.add(clean);
      }
    };
    rooms.forEach(scanRoom);
    scanRoom(activeRoom);
    return Array.from(set).sort().join(',');
  })();

  useEffect(() => {
    if (!firebaseUser || !allPartnerHandlesKey) return;
    const handles = allPartnerHandlesKey.split(',').filter(Boolean);
    const unsubs = handles.map((h) =>
      subscribePublicHandleProfile(h, (profile) => {
        setPartnerProfiles((prev) => {
          const cur = prev[profile.id];
          if (
            cur &&
            cur.handle === profile.handle &&
            cur.displayName === profile.displayName &&
            cur.avatarUrl === profile.avatarUrl &&
            cur.bio === profile.bio &&
            cur.inkColor === profile.inkColor
          ) {
            return prev;
          }
          return { ...prev, [profile.id]: profile };
        });
        if (profile.inkColor) {
          const ink = profile.inkColor;
          setParticipantInks((prev) =>
            prev[profile.id] === ink ? prev : { ...prev, [profile.id]: ink }
          );
        }
      })
    );
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [firebaseUser, allPartnerHandlesKey]);

  // WebSocket real-time live keystroke stream & presence (verified Firebase Auth users only)
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !cloudProfile) return;
    let unmounted = false;
    let authRetryAttempted = false;

    function connect() {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
        authRetryAttempted = false;
        if (activeRoomCodeRef.current && activePartnerIdRef.current && userRef.current) {
          void joinSocketRoom(
            activeRoomCodeRef.current,
            activePartnerIdRef.current,
            userRef.current,
            inkColorRef.current
          );
        }
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            type: string;
            reason?: string;
            roomCode?: string;
            users?: RoomPresenceUser[];
            userId?: string;
            displayName?: string;
            handle?: string;
            inkColor?: InkColor;
            text?: string;
            updatedAt?: number;
          };

          if (payload.type === 'auth:error') {
            if (
              payload.reason === 'UNAUTHORIZED' &&
              !authRetryAttempted &&
              firebaseUserRef.current &&
              activeRoomCodeRef.current &&
              activePartnerIdRef.current &&
              userRef.current
            ) {
              authRetryAttempted = true;
              void firebaseUserRef.current
                .getIdToken(true)
                .then((freshToken) => {
                  if (ws.readyState === WebSocket.OPEN && activeRoomCodeRef.current && activePartnerIdRef.current && userRef.current) {
                    ws.send(
                      JSON.stringify({
                        type: 'join',
                        idToken: freshToken,
                        roomCode: activeRoomCodeRef.current,
                        partnerUid: activePartnerIdRef.current,
                        displayName: userRef.current.displayName,
                        handle: userRef.current.handle,
                        inkColor: inkColorRef.current,
                      })
                    );
                  }
                })
                .catch(() => {});
            }
            return;
          }

          if (payload.roomCode && payload.roomCode !== activeRoomCodeRef.current) {
            return;
          }

          if (payload.type === 'room:presence' && payload.users) {
            setPresenceUsers(payload.users);
            setParticipantInks((prev) => {
              let changed = false;
              const next = { ...prev };
              for (const u of payload.users!) {
                if (next[u.userId] !== u.inkColor) {
                  next[u.userId] = u.inkColor;
                  changed = true;
                }
              }
              return changed ? next : prev;
            });
            return;
          }

          if (payload.type === 'user:ink' && payload.userId && payload.inkColor) {
            const nextInk = payload.inkColor;
            const targetUserId = payload.userId;
            setParticipantInks((prev) =>
              prev[targetUserId] === nextInk ? prev : { ...prev, [targetUserId]: nextInk }
            );
            setRemoteTypings((prev) =>
              prev.map((r) => (r.userId === targetUserId ? { ...r, inkColor: nextInk } : r))
            );
            return;
          }

          if (payload.type === 'remote:typing' && payload.userId) {
            if (payload.userId === userRef.current?.id) return;
            const incomingText = payload.text || '';
            if (!incomingText) {
              setRemoteTypings((prev) => prev.filter((r) => r.userId !== payload.userId));
              return;
            }
            if (soundEnabledRef.current) {
              soundEngine.playRemoteTick();
            }
            setRemoteTypings((prev) => {
              const nextItem: RemoteTypingState = {
                userId: payload.userId!,
                displayName: payload.displayName || 'Writer',
                handle: payload.handle || 'writer',
                inkColor: payload.inkColor || 'cobalt',
                text: incomingText,
                updatedAt: payload.updatedAt || Date.now(),
              };
              const exists = prev.some((r) => r.userId === payload.userId);
              return exists
                ? prev.map((r) => (r.userId === payload.userId ? nextItem : r))
                : [...prev, nextItem];
            });
            return;
          }

          if (payload.type === 'remote:typing:stop' && payload.userId) {
            setRemoteTypings((prev) => prev.filter((r) => r.userId !== payload.userId));
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        if (!unmounted) {
          reconnectTimerRef.current = window.setTimeout(connect, 1800);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();
    return () => {
      unmounted = true;
      clearPendingLiveTyping();
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [firebaseUser, cloudProfile?.id, joinSocketRoom, clearPendingLiveTyping]);

  const sendLiveFrame = useCallback((text: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: text.length > 0 ? 'typing:live' : 'typing:stop',
        text,
      })
    );
  }, []);

  useEffect(() => {
    const handleHideClearTyping = () => {
      if (document.visibilityState === 'hidden') {
        clearCloudTypingCursor();
      }
    };
    const handlePageHideClearTyping = () => {
      clearCloudTypingCursor();
    };
    document.addEventListener('visibilitychange', handleHideClearTyping);
    window.addEventListener('pagehide', handlePageHideClearTyping);
    return () => {
      document.removeEventListener('visibilitychange', handleHideClearTyping);
      window.removeEventListener('pagehide', handlePageHideClearTyping);
      clearCloudTypingCursor();
    };
  }, [clearCloudTypingCursor]);

  const emitLiveTyping = useCallback(
    (nextText: string) => {
      if (activeRoom?.kind === 'direct' && cloudProfile?.id) {
        const targetRoomCode = activeRoom.code;
        const uid = cloudProfile.id;
        if (nextText.trim().length === 0) {
          clearCloudTypingCursor(targetRoomCode);
        } else {
          if (cloudTypingIdleTimerRef.current !== null) {
            clearTimeout(cloudTypingIdleTimerRef.current);
          }
          cloudTypingIdleTimerRef.current = window.setTimeout(() => {
            clearCloudTypingCursor(targetRoomCode);
          }, 4500);

          const now = Date.now();
          if (
            cloudTypingActiveRoomRef.current !== targetRoomCode ||
            now - cloudTypingLastSentAtRef.current >= 3200
          ) {
            cloudTypingActiveRoomRef.current = targetRoomCode;
            cloudTypingLastSentAtRef.current = now;
            void updateCloudTypingCursor(targetRoomCode, uid, true);
          }
        }
      }

      if (!settings.liveTypingBroadcast || activeRoom?.kind === 'notes') return;
      if (nextText.length === 0) {
        clearPendingLiveTyping();
        liveThrottleRef.current = Date.now();
        sendLiveFrame('');
        return;
      }
      const now = Date.now();
      const elapsed = now - liveThrottleRef.current;
      if (elapsed >= 45) {
        clearPendingLiveTyping();
        liveThrottleRef.current = now;
        sendLiveFrame(nextText);
      } else {
        pendingLiveTextRef.current = nextText;
        if (!liveTrailingTimerRef.current) {
          liveTrailingTimerRef.current = window.setTimeout(() => {
            liveTrailingTimerRef.current = null;
            const pending = pendingLiveTextRef.current;
            pendingLiveTextRef.current = null;
            if (pending !== null) {
              liveThrottleRef.current = Date.now();
              sendLiveFrame(pending);
            }
          }, 45 - elapsed);
        }
      }
    },
    [
      settings.liveTypingBroadcast,
      activeRoom?.kind,
      activeRoom?.code,
      cloudProfile?.id,
      clearCloudTypingCursor,
      clearPendingLiveTyping,
      sendLiveFrame,
    ]
  );

  const handleSend = useCallback(
    async (
      rawText: string,
      replyTo?: MessageReplySnapshot,
      pendingPhoto?: ProcessedPolaroidImage
    ) => {
      if (!activeRoom || !cloudProfile) return;
      if (pendingPhoto) {
        if (rawText.length > MAX_MESSAGE_CHARS) return;
      } else {
        const valid = validateMessageText(rawText);
        if (!valid.ok) return;
      }

      const clientMsgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      if (cloudTypingIdleTimerRef.current !== null) {
        clearTimeout(cloudTypingIdleTimerRef.current);
        cloudTypingIdleTimerRef.current = null;
      }
      if (cloudTypingActiveRoomRef.current === activeRoom.code) {
        cloudTypingActiveRoomRef.current = null;
        cloudTypingLastSentAtRef.current = 0;
      }

      clearPendingLiveTyping();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && settings.liveTypingBroadcast) {
        wsRef.current.send(JSON.stringify({ type: 'typing:stop' }));
      }

      const photoRef = pendingPhoto
        ? await uploadEncryptedPolaroid(activeRoom, cloudProfile, pendingPhoto)
        : undefined;

      await stampCloudMessage(
        activeRoom,
        cloudProfile,
        rawText,
        settings.inkColor,
        clientMsgId,
        replyTo,
        photoRef,
        settings.language
      );
      handleSaveRoomDraft(activeRoom.code, '');
      markLocalRoomSeen(
        activeRoom.code,
        Math.max(activeRoom.messages.length + 1, activeRoom.messageCount + 1),
        Date.now()
      );

      if (activeRoom.kind === 'direct') {
        const partnerUid = activeRoom.participants.find((id) => id !== cloudProfile.id);
        const activeFbUser = firebaseUserRef.current || auth.currentUser;
        if (partnerUid && activeFbUser) {
          const senderDisplay =
            cloudProfile.displayName.trim() || cloudProfile.handle || 'Dear';
          const targetRoomCode = activeRoom.code;
          const messagePreview = formatPhotoLastPreview(
            rawText,
            Boolean(photoRef),
            settings.language
          );
          void (async () => {
            try {
              const [sealedTokens, idToken] = await Promise.all([
                fetchPartnerPushTokens(partnerUid),
                activeFbUser.getIdToken(),
              ]);
              if (sealedTokens.length > 0 && idToken) {
                await dispatchIncomingPushNotification({
                  idToken,
                  roomCode: targetRoomCode,
                  partnerUid,
                  senderName: senderDisplay,
                  messagePreview,
                  sealedTokens,
                });
              }
            } catch {
              // Push delivery failure never blocks stamped correspondence
            }
          })();
        }
      }
    },
    [
      activeRoom,
      cloudProfile,
      settings.inkColor,
      settings.language,
      settings.liveTypingBroadcast,
      clearPendingLiveTyping,
      handleSaveRoomDraft,
      markLocalRoomSeen,
    ]
  );

  const handleChangeSettings = (patch: Partial<TypewriterSettings>) => {
    if (patch.soundProfile) {
      soundEngine.setProfile(patch.soundProfile);
    }
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.liveTypingBroadcast === false) {
        clearPendingLiveTyping();
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'typing:stop' }));
        }
      }
      return next;
    });

    if (patch.inkColor && firebaseUser && cloudProfile) {
      const nextInk = patch.inkColor;
      const uid = cloudProfile.id;
      setCloudProfile((prev) => (prev ? { ...prev, inkColor: nextInk } : prev));
      setParticipantInks((prev) => ({ ...prev, [uid]: nextInk }));
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'user:ink', inkColor: nextInk }));
      }
      void updateCloudInkColor(firebaseUser.uid, cloudProfile.handle, nextInk);
    }

    if (typeof patch.readReceiptsEnabled === 'boolean' && firebaseUser && cloudProfile) {
      const enabled = patch.readReceiptsEnabled;
      setCloudProfile((prev) => (prev ? { ...prev, readReceiptsEnabled: enabled } : prev));
      void updateCloudReadReceiptsPreference(firebaseUser.uid, enabled);
    }

    if (typeof patch.notificationsEnabled === 'boolean' && firebaseUser && cloudProfile) {
      void syncDevicePushRegistration(patch.notificationsEnabled);
    }
  };

  const handleExportTxt = () => {
    if (!activeRoom) return;
    const lines = activeRoom.messages.map((m) => {
      const photoMarker = m.photo ? '[📷 Polaroid]' : '';
      const body = [photoMarker, m.text.trim()].filter(Boolean).join('\n');
      return `[${new Date(m.createdAt).toLocaleString()}] ${m.senderName}:\n${body}\n`;
    });
    const content = `${activeRoom.title}\n${'='.repeat(40)}\n\n${lines.join('\n')}`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `dear-${activeRoom.code.toLowerCase()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
  };

  const handleGoHome = useCallback(() => {
    soundEngine.unlock();
    clearCloudTypingCursor();
    clearPendingLiveTyping();
    setActiveRoom(null);
    setRoomMessageLimit(MESSAGE_PAGE_SIZE);
    setRoomHasMoreMessages(false);
    setLoadingOlderMessages(false);
    setRemoteTypings([]);
    setPresenceUsers([]);
    setWelcomeSessionKey((k) => k + 1);
    void joinSocketRoom(null, null, cloudProfile, inkColorRef.current);
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  }, [clearCloudTypingCursor, clearPendingLiveTyping, cloudProfile, joinSocketRoom]);

  const handleLoadOlderMessages = useCallback(() => {
    if (!activeRoom || loadingOlderMessages || !roomHasMoreMessages) return;
    setLoadingOlderMessages(true);
    setRoomMessageLimit((prev) => prev + MESSAGE_PAGE_SIZE);
  }, [activeRoom, loadingOlderMessages, roomHasMoreMessages]);

  const handleLoadAllMessages = useCallback(() => {
    if (!activeRoom || loadingOlderMessages || !roomHasMoreMessages) return;
    setLoadingOlderMessages(true);
    setRoomMessageLimit((prev) =>
      Math.max(prev + 500, activeRoom.messageCount + MESSAGE_PAGE_SIZE)
    );
  }, [activeRoom, loadingOlderMessages, roomHasMoreMessages]);

  const handleToggleHeartLike = useCallback(
    async (msg: StampedMessage) => {
      if (!activeRoom || !cloudProfile) return;
      const roomCode = activeRoom.code;
      const roomKind = activeRoom.kind;
      const memberIds = activeRoom.participants;
      const prevLikedBy = msg.likedBy ?? [];
      const nextLikedBy = computeToggledLikes(prevLikedBy, cloudProfile.id, memberIds);
      if (
        nextLikedBy.length === prevLikedBy.length &&
        nextLikedBy.every((id, idx) => id === prevLikedBy[idx])
      ) {
        return;
      }

      const didAddHeart =
        !prevLikedBy.includes(cloudProfile.id) && nextLikedBy.includes(cloudProfile.id);

      setActiveRoom((prev) => {
        if (!prev || prev.code !== roomCode) return prev;
        return {
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === msg.id ? { ...m, likedBy: nextLikedBy } : m
          ),
        };
      });

      try {
        await toggleCloudMessageHeartLike(
          roomCode,
          msg.id,
          memberIds,
          cloudProfile.id,
          prevLikedBy
        );

        if (
          didAddHeart &&
          roomKind === 'direct' &&
          msg.senderId !== cloudProfile.id &&
          memberIds.includes(msg.senderId)
        ) {
          const partnerUid = msg.senderId;
          const activeFbUser = firebaseUserRef.current || auth.currentUser;
          if (partnerUid && activeFbUser) {
            const senderDisplay =
              cloudProfile.displayName.trim() || cloudProfile.handle || 'Dear';
            const messagePreview = formatPhotoLastPreview(
              msg.text,
              Boolean(msg.photo),
              settings.language
            );
            const targetLanguage = settings.language;
            void (async () => {
              try {
                const [sealedTokens, idToken] = await Promise.all([
                  fetchPartnerPushTokens(partnerUid),
                  activeFbUser.getIdToken(),
                ]);
                if (sealedTokens.length > 0 && idToken) {
                  await dispatchIncomingPushNotification({
                    idToken,
                    roomCode,
                    partnerUid,
                    senderName: senderDisplay,
                    messagePreview,
                    sealedTokens,
                    kind: 'heart',
                    messageId: msg.id,
                    language: targetLanguage,
                  });
                }
              } catch {
                // Push delivery failure never blocks heart wax-seal feedback
              }
            })();
          }
        }
      } catch {
        setActiveRoom((prev) => {
          if (!prev || prev.code !== roomCode) return prev;
          return {
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === msg.id ? { ...m, likedBy: prevLikedBy } : m
            ),
          };
        });
      }
    },
    [activeRoom, cloudProfile, settings.language]
  );

  const handleOpenNotes = useCallback(async () => {
    if (!cloudProfile) return;
    const existingNotes = rooms.find((r) => r.kind === 'notes');
    if (existingNotes) {
      await openCloudRoomByCode(existingNotes.code, cloudProfile);
    } else {
      const notes = await ensurePersonalNotesRoom(cloudProfile);
      await openCloudRoomByCode(notes.code, cloudProfile);
    }
    setSidebarMobileOpen(false);
  }, [cloudProfile, rooms, openCloudRoomByCode]);

  const handleStartDirect = useCallback(
    async (targetHandle: string) => {
      if (!cloudProfile) return;
      const direct = await openOrCreateCloudDirectRoom(cloudProfile, targetHandle);
      if (!direct) return;
      await openCloudRoomByCode(direct.code, cloudProfile);
      setSidebarMobileOpen(false);
    },
    [cloudProfile, openCloudRoomByCode]
  );

  const subcollectionPinnedForActive =
    activeRoom && cloudPinnedState?.roomCode === activeRoom.code
      ? cloudPinnedState.pinned
      : undefined;

  const resolvedPinState = activeRoom
    ? resolveEffectivePinnedMessage({
        roomCode: activeRoom.code,
        subcollectionPinned: subcollectionPinnedForActive,
        legacyRoomPinned: activeRoom.pinnedMessage,
        pendingMutation: pendingPinMutation,
        legacyDismissedRoomCode: legacyDismissedPinRoom,
      })
    : { pinnedMessage: undefined, clearPendingMutation: false };

  useEffect(() => {
    if (resolvedPinState.clearPendingMutation && pendingPinMutation) {
      setPendingPinMutation(null);
    }
  }, [resolvedPinState.clearPendingMutation, pendingPinMutation]);

  const effectiveActiveRoom: RoomDetail | null = activeRoom
    ? { ...activeRoom, pinnedMessage: resolvedPinState.pinnedMessage }
    : null;

  const handleUnpinMessage = useCallback(async () => {
    if (!effectiveActiveRoom || !cloudProfile || !effectiveActiveRoom.pinnedMessage) return;
    const roomCode = effectiveActiveRoom.code;
    if (pinInFlightRef.current === roomCode) return;
    pinInFlightRef.current = roomCode;
    const prevLegacyDismissed = legacyDismissedPinRoom;
    setLegacyDismissedPinRoom(roomCode);
    setPendingPinMutation({
      roomCode,
      expectedMessageId: null,
      snapshot: undefined,
      expiresAt: Date.now() + 15_000,
      settled: false,
    });
    try {
      await unpinCloudMessage(roomCode);
      setCloudPinnedState({ roomCode, pinned: null });
      setPendingPinMutation((cur) =>
        cur && cur.roomCode === roomCode && cur.expectedMessageId === null
          ? { ...cur, settled: true }
          : cur
      );
    } catch (err) {
      console.warn('Unpin update failed:', err);
      setPendingPinMutation(null);
      setLegacyDismissedPinRoom(prevLegacyDismissed);
      setStatusNotice(COPY[settings.language].pinFailedNotice);
    } finally {
      if (pinInFlightRef.current === roomCode) {
        pinInFlightRef.current = null;
      }
    }
  }, [effectiveActiveRoom, cloudProfile, legacyDismissedPinRoom, settings.language]);

  const handleTogglePinMessage = useCallback(
    async (msg: StampedMessage) => {
      if (!effectiveActiveRoom || !cloudProfile) return;
      if (effectiveActiveRoom.pinnedMessage?.messageId === msg.id) {
        await handleUnpinMessage();
        return;
      }
      const roomCode = effectiveActiveRoom.code;
      if (pinInFlightRef.current === roomCode) return;
      const optimisticPinned = buildPinnedMessageSnapshot(
        msg,
        cloudProfile.id,
        effectiveActiveRoom.participants,
        settings.language
      );
      if (!optimisticPinned) return;

      pinInFlightRef.current = roomCode;
      setPendingPinMutation({
        roomCode,
        expectedMessageId: optimisticPinned.messageId,
        snapshot: optimisticPinned,
        expiresAt: Date.now() + 15_000,
        settled: false,
      });

      try {
        await pinCloudMessage(effectiveActiveRoom, cloudProfile, msg, settings.language);
        setCloudPinnedState({ roomCode, pinned: optimisticPinned });
        setPendingPinMutation((cur) =>
          cur && cur.roomCode === roomCode && cur.expectedMessageId === optimisticPinned.messageId
            ? { ...cur, settled: true }
            : cur
        );
      } catch (err) {
        console.warn('Pin update failed:', err);
        setPendingPinMutation(null);
        setStatusNotice(COPY[settings.language].pinFailedNotice);
      } finally {
        if (pinInFlightRef.current === roomCode) {
          pinInFlightRef.current = null;
        }
      }
    },
    [effectiveActiveRoom, cloudProfile, handleUnpinMessage, settings.language]
  );

  const executeDeleteMessage = useCallback(
    async (msg: StampedMessage) => {
      if (!effectiveActiveRoom || !cloudProfile || deletingMessageBusy) return;
      setDeletingMessageBusy(true);
      const isPinned = effectiveActiveRoom.pinnedMessage?.messageId === msg.id;
      const authoritativeRoomCount =
        rooms.find((r) => r.code === effectiveActiveRoom.code)?.messageCount ??
        effectiveActiveRoom.messageCount;
      try {
        const remaining = effectiveActiveRoom.messages.filter((m) => m.id !== msg.id);
        await deleteCloudMessage(
          effectiveActiveRoom.code,
          msg.id,
          remaining,
          authoritativeRoomCount,
          msg.photo?.mediaId,
          isPinned
        );
        if (isPinned) {
          setLegacyDismissedPinRoom(effectiveActiveRoom.code);
          setCloudPinnedState({ roomCode: effectiveActiveRoom.code, pinned: null });
          setActiveRoom((prev) =>
            prev && prev.code === effectiveActiveRoom.code
              ? { ...prev, pinnedMessage: undefined }
              : prev
          );
        }
      } finally {
        setDeletingMessageBusy(false);
      }
    },
    [effectiveActiveRoom, cloudProfile, deletingMessageBusy, rooms]
  );

  const handleRequestDeleteMessage = useCallback(
    (msg: StampedMessage) => {
      if (!activeRoom || !cloudProfile || deletingMessageBusy) return;
      if (activeRoom.kind !== 'direct') {
        void executeDeleteMessage(msg);
        return;
      }
      const ackKey = `platen_delete_both_notice_v1_${cloudProfile.id}`;
      let acknowledged = false;
      try {
        acknowledged = localStorage.getItem(ackKey) === '1';
      } catch {
        acknowledged = false;
      }
      if (acknowledged) {
        void executeDeleteMessage(msg);
        return;
      }
      setPendingDeleteMessage(msg);
    },
    [activeRoom, cloudProfile, deletingMessageBusy, executeDeleteMessage]
  );

  const handleConfirmOneTimeDeleteMessage = async () => {
    if (!pendingDeleteMessage || !cloudProfile || deletingMessageBusy) return;
    const ackKey = `platen_delete_both_notice_v1_${cloudProfile.id}`;
    try {
      localStorage.setItem(ackKey, '1');
    } catch {
      // ignore storage errors
    }
    const targetMsg = pendingDeleteMessage;
    setPendingDeleteMessage(null);
    await executeDeleteMessage(targetMsg);
  };

  const handleConfirmDeleteRoom = async () => {
    if (!pendingDeleteRoom || !cloudProfile || deletingRoomBusy) return;
    const targetRoom = pendingDeleteRoom;
    setDeletingRoomBusy(true);
    try {
      await deleteCloudDirectRoom(targetRoom.code, cloudProfile.id);
      setLocalReadState((prev) => {
        if (!prev[targetRoom.code]) return prev;
        const next = { ...prev };
        delete next[targetRoom.code];
        try {
          localStorage.setItem(`platen_read_state_v1_${cloudProfile.id}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setRoomDrafts((prev) => {
        const next = removeRoomDraft(prev, targetRoom.code);
        if (next === prev) return prev;
        try {
          if (Object.keys(next).length === 0) {
            localStorage.removeItem(getRoomDraftStorageKey(cloudProfile.id));
          } else {
            localStorage.setItem(getRoomDraftStorageKey(cloudProfile.id), JSON.stringify(next));
          }
        } catch {
          // ignore
        }
        return next;
      });
      setPendingDeleteRoom(null);
      if (activeRoom?.code === targetRoom.code) {
        handleGoHome();
      }
    } finally {
      setDeletingRoomBusy(false);
    }
  };

  const handleSaveProfile = async (payload: ProfileSavePayload) => {
    if (!firebaseUser || !cloudProfile) return;
    const updated = await updateCloudProfile(
      firebaseUser.uid,
      cloudProfile.handle,
      payload.displayName,
      payload.handle,
      settings.inkColor,
      settings.readReceiptsEnabled,
      {
        bio: payload.bio,
        avatarUrl: payload.avatarUrl,
      }
    );
    setCloudProfile((prev) => ({
      ...updated,
      betaNoticeSeen: prev?.betaNoticeSeen ?? updated.betaNoticeSeen,
      seenUpdateVersion: prev?.seenUpdateVersion ?? updated.seenUpdateVersion,
    }));
    void syncUserSnapshotInRooms(updated, rooms);
    if (activeRoom) {
      const partnerUid = activeRoom.participants.find((id) => id !== updated.id) ?? null;
      void joinSocketRoom(activeRoom.code, partnerUid, updated, settings.inkColor);
    }
  };

  const handleCompleteOnboarding = async (displayName: string, handle: string) => {
    if (!firebaseUser) return;
    const created = await createCloudUserProfile(
      firebaseUser,
      displayName,
      handle,
      settings.inkColor,
      settings.readReceiptsEnabled
    );
    setCloudProfile(created);
  };

  const handleGoogleSignIn = async () => {
    soundEngine.unlock();
    await signInWithPopup(auth, googleProvider);
  };

  const handleGoogleSignOut = async () => {
    await signOut(auth);
  };

  const handleConfirmDeleteAccount = async () => {
    const activeFbUser = firebaseUserRef.current || auth.currentUser;
    if (!activeFbUser || deletingAccountBusy) return;
    if (!isValidAccountDeleteConfirmation(deleteAccountConfirmText)) return;

    setDeletingAccountBusy(true);
    setDeleteAccountError(null);
    const uid = activeFbUser.uid;
    const handle = cloudProfile?.handle;

    try {
      if (needsRecentAuthForAccountDelete(activeFbUser.metadata?.lastSignInTime)) {
        await reauthenticateWithPopup(activeFbUser, googleProvider);
      }

      await deleteCloudAccountData(uid, handle);

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore close errors
        }
        wsRef.current = null;
      }

      try {
        await deleteUser(activeFbUser);
      } catch (err) {
        if (classifyAccountDeleteError(err) === 'requires_recent_login') {
          await reauthenticateWithPopup(activeFbUser, googleProvider);
          await deleteUser(activeFbUser);
        } else {
          throw err;
        }
      }

      void unsubscribeDevicePush();

      try {
        localStorage.removeItem(`platen_read_state_v1_${uid}`);
        localStorage.removeItem(getRoomDraftStorageKey(uid));
        localStorage.removeItem(`platen_delete_both_notice_v1_${uid}`);
        localStorage.removeItem(`platen_beta_notice_v1_${uid}`);
        localStorage.removeItem(`platen_update_notice_v1_${uid}`);
        localStorage.removeItem(`platen_push_device_hash_${uid}`);
        sessionStorage.removeItem('platen_pending_invite_handle');
      } catch {
        // ignore storage errors
      }

      const url = new URL(window.location.href);
      if (url.searchParams.has('room') || url.searchParams.has('invite')) {
        url.searchParams.delete('room');
        url.searchParams.delete('invite');
        window.history.replaceState({}, '', url.toString());
      }

      setDeleteAccountOpen(false);
      setDeleteAccountConfirmText('');
      setActiveRoom(null);
      setRooms([]);
      setCloudProfile(null);
      setStatusNotice(COPY[settings.language].deleteAccountSuccessNotice);
    } catch (err) {
      const reason = classifyAccountDeleteError(err);
      const copy = COPY[settings.language];
      if (reason === 'reauth_cancelled') {
        setDeleteAccountError(copy.deleteAccountReauthCancelled);
      } else if (reason === 'popup_blocked') {
        setDeleteAccountError(copy.deleteAccountPopupBlocked);
      } else {
        setDeleteAccountError(copy.deleteAccountFailed);
      }
    } finally {
      setDeletingAccountBusy(false);
    }
  };

  const handleSubmitFeedback = useCallback(
    async (message: string): Promise<boolean> => {
      if (!cloudProfile) return false;
      try {
        await submitCloudFeedback(cloudProfile, message, settings.language);
        return true;
      } catch {
        return false;
      }
    },
    [cloudProfile, settings.language]
  );

  const handleDeleteAdminFeedback = useCallback(
    async (feedbackId: string) => {
      if (!isAdmin) return;
      try {
        await deleteAdminFeedback(feedbackId);
      } catch {
        // Ignore transient delete errors
      }
    },
    [isAdmin]
  );

  const t = COPY[settings.language];
  const isPink = settings.theme === 'farah-pink-world';

  if (!authReady || (firebaseUser && profileLoading)) {
    return (
      <main
        className={`h-full w-full flex items-center justify-center font-typewriter-en text-sm ${
          isPink
            ? 'farah-watercolor-bg text-[#fff8fa]'
            : 'bg-[#23201b] text-[#efe5d1]'
        }`}
      >
        Dear...
      </main>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthOnboardingGate
        mode="signin"
        language={settings.language}
        theme={settings.theme}
        onChangeLanguage={(language) => handleChangeSettings({ language })}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        inviteHandle={pendingInviteHandle}
        notice={statusNotice}
        onDismissNotice={() => setStatusNotice(null)}
        onCompleteOnboarding={handleCompleteOnboarding}
      />
    );
  }

  if (!firebaseUser.emailVerified) {
    return (
      <main
        dir={settings.language === 'ar' ? 'rtl' : 'ltr'}
        className={`h-full w-full flex items-center justify-center p-6 ${
          isPink
            ? 'farah-watercolor-bg text-[#fff8fa]'
            : 'bg-[#23201b] text-[#efe5d1]'
        }`}
      >
        <div
          className={`max-w-sm text-center space-y-4 ${
            isPink
              ? 'farah-glass-panel border rounded-3xl p-6'
              : ''
          }`}
        >
          <p className="text-sm leading-relaxed">{t.unverifiedEmailNotice}</p>
          <button
            type="button"
            onClick={() => void handleGoogleSignOut()}
            className={`min-h-[44px] px-5 rounded-2xl text-sm font-semibold transition-colors ${
              isPink
                ? 'farah-glass-btn-active'
                : 'bg-[#d7b679] text-[#1d1b18]'
            }`}
          >
            {t.googleSignOut}
          </button>
        </div>
      </main>
    );
  }

  if (!cloudProfile) {
    if (loadError) {
      return (
        <main
          className={`h-full w-full flex items-center justify-center p-6 ${
            isPink
              ? 'farah-watercolor-bg text-[#fff8fa]'
              : 'bg-[#23201b] text-[#efe5d1]'
          }`}
        >
          <div
            className={`max-w-sm text-center space-y-3 ${
              isPink
                ? 'farah-glass-panel border rounded-3xl p-6'
                : ''
            }`}
          >
            <p className="text-sm">{loadError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={`min-h-[44px] px-5 rounded-2xl text-sm font-semibold transition-colors ${
                isPink
                  ? 'farah-glass-btn-active'
                  : 'bg-[#d7b679] text-[#1d1b18]'
              }`}
            >
              {settings.language === 'ar' ? 'إعادة المحاولة' : 'Retry'}
            </button>
          </div>
        </main>
      );
    }

    return (
      <AuthOnboardingGate
        mode="onboarding"
        language={settings.language}
        theme={settings.theme}
        onChangeLanguage={(language) => handleChangeSettings({ language })}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        defaultDisplayName={firebaseUser.displayName || ''}
        inviteHandle={pendingInviteHandle}
        onCompleteOnboarding={handleCompleteOnboarding}
      />
    );
  }

  const totalUnread = computeTotalUnreadCount(
    rooms,
    cloudProfile.id,
    activeRoom?.code ?? null,
    localReadState
  );

  const isBetaNoticeVisible = (() => {
    let localAck = false;
    try {
      localAck = localStorage.getItem(`platen_beta_notice_v1_${cloudProfile.id}`) === '1';
    } catch {
      localAck = false;
    }
    return shouldShowBetaNotice(cloudProfile, localAck);
  })();

  const handleDismissBetaNotice = (openFeedback: boolean) => {
    const uid = cloudProfile.id;
    try {
      localStorage.setItem(`platen_beta_notice_v1_${uid}`, '1');
    } catch {
      // ignore storage errors
    }
    setCloudProfile((prev) => (prev ? { ...prev, betaNoticeSeen: true } : prev));
    void acknowledgeCloudBetaNotice(uid).catch(() => {
      // keep local acknowledgment if offline transiently
    });
    if (openFeedback) {
      setOptionsFocusSection('feedback');
      setOptionsOpen(true);
    }
  };

  const isUpdateNoticeVisible = (() => {
    if (isBetaNoticeVisible) return false;
    let localSeenVersion: string | null = null;
    try {
      localSeenVersion = localStorage.getItem(`platen_update_notice_v1_${cloudProfile.id}`);
    } catch {
      localSeenVersion = null;
    }
    return shouldShowUpdateNotice(
      cloudProfile,
      CURRENT_UPDATE_NOTICE_VERSION,
      localSeenVersion
    );
  })();

  const handleDismissUpdateNotice = (openSettings: boolean) => {
    const uid = cloudProfile.id;
    try {
      localStorage.setItem(
        `platen_update_notice_v1_${uid}`,
        CURRENT_UPDATE_NOTICE_VERSION
      );
    } catch {
      // ignore storage errors
    }
    setCloudProfile((prev) =>
      prev ? { ...prev, seenUpdateVersion: CURRENT_UPDATE_NOTICE_VERSION } : prev
    );
    void acknowledgeCloudUpdateNotice(uid, CURRENT_UPDATE_NOTICE_VERSION).catch(() => {
      // keep local acknowledgment if offline transiently
    });
    if (openSettings) {
      setOptionsFocusSection(null);
      setOptionsOpen(true);
    }
  };

  return (
    <main
      dir={settings.language === 'ar' ? 'rtl' : 'ltr'}
      className={`fixed inset-x-0 w-full flex overflow-hidden ${
        isPink
          ? 'farah-watercolor-bg'
          : 'bg-[#26231e]'
      }`}
      style={
        viewport.isKeyboardOpen && viewport.height
          ? {
              top: viewport.offsetTop ? `${viewport.offsetTop}px` : '0px',
              bottom: 'auto',
              height: `${viewport.height}px`,
            }
          : viewport.fullCoverHeight
            ? {
                top: '0px',
                bottom: 'auto',
                height: `${viewport.fullCoverHeight}px`,
              }
            : {
                top: '0px',
                bottom: '0px',
              }
      }
    >
      <CorrespondenceSidebar
        openMobile={sidebarMobileOpen}
        onCloseMobile={() => setSidebarMobileOpen(false)}
        language={settings.language}
        theme={settings.theme}
        currentUser={cloudProfile}
        onGoogleSignOut={handleGoogleSignOut}
        rooms={rooms}
        partnerProfiles={partnerProfiles}
        localReadState={localReadState}
        roomDrafts={roomDrafts}
        totalUnread={totalUnread}
        activeRoomCode={activeRoom?.code ?? null}
        onSelectRoom={(code) => {
          void openCloudRoomByCode(code, cloudProfile);
        }}
        onDeleteRoom={(room) => setPendingDeleteRoom(room)}
        onOpenNotes={() => {
          void handleOpenNotes();
        }}
        onGoHome={handleGoHome}
        onSearchByHandle={lookupPublicHandle}
        onStartDirect={handleStartDirect}
        onOpenProfileSettings={() => setOptionsOpen(true)}
      />

      {effectiveActiveRoom ? (
        <PlatenPaperSheet
          room={effectiveActiveRoom}
          currentUser={cloudProfile}
          partnerProfiles={partnerProfiles}
          totalUnread={totalUnread}
          onSendMessage={(text, replyTo, photo) => handleSend(text, replyTo, photo)}
          onDraftBroadcast={emitLiveTyping}
          savedDraft={roomDrafts[effectiveActiveRoom.code] ?? ''}
          onSaveDraft={handleSaveRoomDraft}
          remoteTypings={remoteTypings}
          presenceUsers={presenceUsers}
          participantInks={participantInks}
          paper={settings.paper}
          lamp={settings.lamp}
          inkColor={settings.inkColor}
          theme={settings.theme}
          soundEnabled={settings.soundEnabled}
          liveBroadcast={settings.liveTypingBroadcast}
          readReceiptsEnabled={settings.readReceiptsEnabled}
          photoRevealMode={settings.photoRevealMode}
          onLoadPhoto={fetchDecryptedPolaroidUrl}
          language={settings.language}
          isConnected={isConnected}
          onOpenOptions={() => setOptionsOpen(true)}
          onOpenSidebar={() => setSidebarMobileOpen(true)}
          onGoHome={handleGoHome}
          onDeleteMessage={handleRequestDeleteMessage}
          onToggleHeartLike={handleToggleHeartLike}
          onTogglePinMessage={handleTogglePinMessage}
          onUnpinMessage={handleUnpinMessage}
          hasMoreMessages={roomHasMoreMessages}
          loadingOlderMessages={loadingOlderMessages}
          onLoadOlderMessages={handleLoadOlderMessages}
          onLoadAllMessages={handleLoadAllMessages}
          isKeyboardOpen={viewport.isKeyboardOpen}
        />
      ) : (
        <WelcomeDeskView
          currentUser={cloudProfile}
          rooms={rooms}
          partnerProfiles={partnerProfiles}
          localReadState={localReadState}
          roomDrafts={roomDrafts}
          totalUnread={totalUnread}
          language={settings.language}
          paper={settings.paper}
          lamp={settings.lamp}
          inkColor={settings.inkColor}
          theme={settings.theme}
          soundEnabled={settings.soundEnabled}
          isConnected={isConnected}
          sessionKey={welcomeSessionKey}
          isKeyboardOpen={viewport.isKeyboardOpen}
          onOpenNotes={() => void handleOpenNotes()}
          onSelectRoom={(code) => void openCloudRoomByCode(code, cloudProfile)}
          onSearchByHandle={lookupPublicHandle}
          onStartDirect={handleStartDirect}
          onOpenOptions={() => setOptionsOpen(true)}
          onOpenSidebar={() => setSidebarMobileOpen(true)}
        />
      )}

      <OptionsSheet
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        currentUser={cloudProfile}
        onSaveProfile={handleSaveProfile}
        settings={settings}
        onChangeSettings={handleChangeSettings}
        hasActiveThread={!!activeRoom}
        canDeleteThread={activeRoom?.kind === 'direct'}
        onDeleteThread={() => {
          if (activeRoom && activeRoom.kind === 'direct') {
            setOptionsOpen(false);
            setPendingDeleteRoom(activeRoom);
          }
        }}
        onExportTxt={handleExportTxt}
        onSubmitFeedback={handleSubmitFeedback}
        onRequestDeleteAccount={() => {
          setDeleteAccountConfirmText('');
          setDeleteAccountError(null);
          setDeleteAccountOpen(true);
        }}
        isAdmin={isAdmin}
        adminFeedback={adminFeedback}
        onDeleteFeedback={handleDeleteAdminFeedback}
        focusSection={optionsFocusSection}
        onConsumedFocusSection={() => setOptionsFocusSection(null)}
      />

      {isBetaNoticeVisible && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="early-beta-notice-modal"
          className={`fixed inset-0 z-[72] flex items-center justify-center p-4 ${
            isPink
              ? 'bg-[#5c2638]/45 backdrop-blur-md'
              : 'bg-black/70 backdrop-blur-[2px]'
          }`}
        >
          <div
            dir={settings.language === 'ar' ? 'rtl' : 'ltr'}
            className={`w-full max-w-md rounded-3xl border p-5 sm:p-6 shadow-2xl space-y-4 ${
              isPink
                ? 'farah-glass-panel text-[#fff8fa]'
                : 'bg-[#27231d] border-[#d7b679]/35 text-[#efe6d5]'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isPink
                    ? 'bg-white/20 border-white/35 text-white'
                    : 'bg-[#d7b679]/15 border-[#d7b679]/35 text-[#e4c385]'
                }`}
              >
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2
                  className={`text-sm sm:text-base font-semibold ${
                    isPink ? 'text-white' : 'text-[#f5ecdc]'
                  }`}
                >
                  {t.betaNoticeTitle}
                </h2>
                <p
                  className={`text-xs sm:text-[13px] leading-relaxed ${
                    isPink
                      ? 'text-[#ffeaf0]/90'
                      : 'text-[#d3c7b4]'
                  }`}
                >
                  {t.betaNoticeBody}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                data-testid="beta-notice-feedback-btn"
                onClick={() => handleDismissBetaNotice(true)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'border border-[#d7b679]/35 bg-[#1e1b17] text-[#e4c385] hover:bg-[#312c24]'
                }`}
              >
                <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                <span>{t.betaNoticeFeedbackBtn}</span>
              </button>
              <button
                type="button"
                data-testid="beta-notice-ack-btn"
                onClick={() => handleDismissBetaNotice(false)}
                className={`min-h-[40px] px-5 rounded-xl text-xs font-semibold transition-colors ${
                  isPink
                    ? 'farah-glass-btn-active'
                    : 'bg-[#d7b679] hover:bg-[#e3c78f] text-[#1d1b18]'
                }`}
              >
                {t.betaNoticeAckBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {isUpdateNoticeVisible && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="update-notice-modal"
          className={`fixed inset-0 z-[72] flex items-center justify-center p-4 ${
            isPink
              ? 'bg-[#5c2638]/45 backdrop-blur-md'
              : 'bg-black/70 backdrop-blur-[2px]'
          }`}
        >
          <div
            dir={settings.language === 'ar' ? 'rtl' : 'ltr'}
            className={`w-full max-w-md rounded-3xl border p-5 sm:p-6 shadow-2xl space-y-4 ${
              isPink
                ? 'farah-glass-panel text-[#fff8fa]'
                : 'bg-[#27231d] border-[#d7b679]/35 text-[#efe6d5]'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isPink
                    ? 'bg-white/20 border-white/35 text-white'
                    : 'bg-[#d7b679]/15 border-[#d7b679]/35 text-[#e4c385]'
                }`}
              >
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <span
                  className={`inline-block text-[10px] font-semibold tracking-wide px-2 py-0.5 rounded-full ${
                    isPink
                      ? 'bg-white/20 text-white border border-white/30'
                      : 'bg-[#d7b679]/15 text-[#e4c385] border border-[#d7b679]/30'
                  }`}
                >
                  {t.updateNoticeBadge}
                </span>
                <h2
                  className={`text-base sm:text-lg font-semibold ${
                    isPink ? 'text-white' : 'text-[#f5ecdc]'
                  }`}
                >
                  {t.updateNoticeTitle}
                </h2>
                <p
                  className={`text-xs ${
                    isPink ? 'text-[#ffeaf0]/85' : 'text-[#cbbda4]'
                  }`}
                >
                  {t.updateNoticeSubtitle}
                </p>
              </div>
            </div>

            <ul className="space-y-2.5">
              {t.updateNoticeItems.map((item, idx) => {
                const ItemIcon =
                  [Keyboard, Paperclip, Heart, Search, Zap][idx] ?? Sparkles;
                return (
                  <li
                    key={idx}
                    className={`flex items-start gap-2.5 rounded-2xl p-3 border text-xs leading-relaxed ${
                      isPink
                        ? 'farah-glass-card text-[#fff7fa]'
                        : 'bg-[#1f1c18] border-white/[0.07] text-[#e8decb]'
                    }`}
                  >
                    <ItemIcon
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isPink ? 'text-[#ffe6ef]' : 'text-[#d7b679]'
                      }`}
                    />
                    <span>{item}</span>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                data-testid="update-notice-ack-btn"
                onClick={() => handleDismissUpdateNotice(false)}
                className={`min-h-[40px] px-5 rounded-xl text-xs font-semibold transition-colors ${
                  isPink
                    ? 'farah-glass-btn-active'
                    : 'bg-[#d7b679] hover:bg-[#e3c78f] text-[#1d1b18]'
                }`}
              >
                {t.updateNoticeAckBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {statusNotice && (
        <div
          role="status"
          data-testid="status-notice-banner"
          className={`fixed top-[max(1rem,calc(env(safe-area-inset-top)+0.5rem))] left-1/2 -translate-x-1/2 z-[65] max-w-[calc(100vw-2rem)] sm:max-w-md flex items-center gap-3 px-4 py-2.5 rounded-2xl border shadow-2xl text-xs ${
            isPink
              ? 'farah-glass-panel text-[#fff8fa]'
              : 'bg-[#2c2720]/95 border-[#d7b679]/40 text-[#efe6d5]'
          }`}
        >
          <span className="leading-relaxed">{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label={t.close}
            className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
              isPink
                ? 'text-white/85 hover:text-white hover:bg-white/15'
                : 'text-[#b7aa96] hover:text-[#efe6d5] hover:bg-white/10'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pendingDeleteMessage && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="delete-both-notice-modal"
          className={`fixed inset-0 z-[70] flex items-center justify-center p-4 ${
            isPink
              ? 'bg-[#5c2638]/45 backdrop-blur-md'
              : 'bg-black/65 backdrop-blur-[2px]'
          }`}
        >
          <div
            className={`w-full max-w-sm rounded-3xl border p-5 shadow-2xl space-y-4 ${
              isPink
                ? 'farah-glass-panel text-[#fff8fa]'
                : 'bg-[#27231d] border-[#b49b72]/30 text-[#efe6d5]'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isPink
                    ? 'bg-rose-900/30 border-rose-200/40 text-rose-100'
                    : 'bg-[#9e222b]/20 border-[#9e222b]/35 text-[#ea8b8f]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2
                  className={`text-sm font-semibold ${
                    isPink ? 'text-white' : 'text-[#f3ead8]'
                  }`}
                >
                  {t.deleteBothNoticeTitle}
                </h2>
                <p
                  className={`text-xs leading-relaxed ${
                    isPink
                      ? 'text-[#ffeaf0]/90'
                      : 'text-[#cabda8]'
                  }`}
                >
                  {t.deleteBothNoticeBody}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteMessage(null)}
                disabled={deletingMessageBusy}
                className={`min-h-[40px] px-4 rounded-xl text-xs transition-colors ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'border border-white/15 text-[#d6cab7] hover:bg-white/5'
                }`}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-delete-message-btn"
                onClick={() => void handleConfirmOneTimeDeleteMessage()}
                disabled={deletingMessageBusy}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors disabled:opacity-60 ${
                  isPink
                    ? 'bg-[#b7284a]/85 hover:bg-[#c83055] border border-white/40 text-white backdrop-blur-md'
                    : 'bg-[#9e222b] hover:bg-[#b52a34] text-[#fff4f2]'
                }`}
              >
                {t.deleteBothConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDeleteRoom && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="delete-room-confirm-modal"
          className={`fixed inset-0 z-[70] flex items-center justify-center p-4 ${
            isPink
              ? 'bg-[#5c2638]/45 backdrop-blur-md'
              : 'bg-black/65 backdrop-blur-[2px]'
          }`}
        >
          <div
            className={`w-full max-w-sm rounded-3xl border p-5 shadow-2xl space-y-4 ${
              isPink
                ? 'farah-glass-panel text-[#fff8fa]'
                : 'bg-[#27231d] border-[#b49b72]/30 text-[#efe6d5]'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isPink
                    ? 'bg-rose-900/30 border-rose-200/40 text-rose-100'
                    : 'bg-[#9e222b]/20 border-[#9e222b]/35 text-[#ea8b8f]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2
                  className={`text-sm font-semibold ${
                    isPink ? 'text-white' : 'text-[#f3ead8]'
                  }`}
                >
                  {t.deleteConversationTitle} —{' '}
                  {
                    resolvePartnerDisplay(
                      pendingDeleteRoom,
                      cloudProfile.id,
                      partnerProfiles
                    ).displayName
                  }
                </h2>
                <p
                  className={`text-xs leading-relaxed ${
                    isPink
                      ? 'text-[#ffeaf0]/90'
                      : 'text-[#cabda8]'
                  }`}
                >
                  {t.deleteConversationBody}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteRoom(null)}
                disabled={deletingRoomBusy}
                className={`min-h-[40px] px-4 rounded-xl text-xs transition-colors ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'border border-white/15 text-[#d6cab7] hover:bg-white/5'
                }`}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-delete-room-btn"
                onClick={() => void handleConfirmDeleteRoom()}
                disabled={deletingRoomBusy}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors disabled:opacity-60 ${
                  isPink
                    ? 'bg-[#b7284a]/85 hover:bg-[#c83055] border border-white/40 text-white backdrop-blur-md'
                    : 'bg-[#9e222b] hover:bg-[#b52a34] text-[#fff4f2]'
                }`}
              >
                {t.deleteConversationConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteAccountOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="delete-account-confirm-modal"
          className={`fixed inset-0 z-[75] flex items-center justify-center p-4 ${
            isPink
              ? 'bg-[#5c2638]/50 backdrop-blur-md'
              : 'bg-black/70 backdrop-blur-[2px]'
          }`}
        >
          <div
            dir={settings.language === 'ar' ? 'rtl' : 'ltr'}
            className={`w-full max-w-sm rounded-3xl border p-5 shadow-2xl space-y-4 ${
              isPink
                ? 'farah-glass-panel border-rose-200/45 text-[#fff8fa]'
                : 'bg-[#27231d] border-rose-400/30 text-[#efe6d5]'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isPink
                    ? 'bg-rose-900/35 border-rose-200/40 text-rose-100'
                    : 'bg-[#9e222b]/25 border-[#9e222b]/40 text-[#ea8b8f]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2
                  className={`text-sm font-semibold ${
                    isPink ? 'text-white' : 'text-[#f3ead8]'
                  }`}
                >
                  {t.deleteAccountTitle}
                </h2>
                <p
                  className={`text-xs leading-relaxed ${
                    isPink
                      ? 'text-[#ffeaf0]/90'
                      : 'text-[#cabda8]'
                  }`}
                >
                  {t.deleteAccountBody}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="delete-account-confirm-input"
                className={`block text-[11px] font-medium ${
                  isPink ? 'text-[#fff2f6]' : 'text-[#d8cbb8]'
                }`}
              >
                {t.deleteAccountConfirmWordLabel}
              </label>
              <input
                id="delete-account-confirm-input"
                data-testid="delete-account-confirm-input"
                type="text"
                value={deleteAccountConfirmText}
                onChange={(e) => {
                  setDeleteAccountConfirmText(e.target.value);
                  if (deleteAccountError) setDeleteAccountError(null);
                }}
                placeholder="DELETE"
                autoComplete="off"
                disabled={deletingAccountBusy}
                className={`w-full h-10 px-3 rounded-xl text-xs font-typewriter-mono ${
                  isPink
                    ? 'farah-glass-input'
                    : 'bg-[#161411] border border-white/15 text-[#f5ecdc] placeholder:text-[#cbbda4]/40 focus:outline-none focus:border-rose-400/60'
                }`}
              />
            </div>

            {deleteAccountError && (
              <p
                data-testid="delete-account-error"
                className={`rounded-xl border px-3 py-2 text-[11px] leading-relaxed ${
                  isPink
                    ? 'bg-rose-900/40 border-rose-200/40 text-rose-50'
                    : 'bg-[#8c2118]/25 border-[#d66a5f]/35 text-[#f5b4ad]'
                }`}
              >
                {deleteAccountError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (deletingAccountBusy) return;
                  setDeleteAccountOpen(false);
                  setDeleteAccountConfirmText('');
                  setDeleteAccountError(null);
                }}
                disabled={deletingAccountBusy}
                className={`min-h-[40px] px-4 rounded-xl text-xs transition-colors disabled:opacity-50 ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'border border-white/15 text-[#d6cab7] hover:bg-white/5'
                }`}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-delete-account-btn"
                onClick={() => void handleConfirmDeleteAccount()}
                disabled={
                  deletingAccountBusy ||
                  !isValidAccountDeleteConfirmation(deleteAccountConfirmText)
                }
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                  isPink
                    ? 'bg-[#b7284a]/85 hover:bg-[#c83055] border border-white/40 text-white backdrop-blur-md'
                    : 'bg-[#9e222b] hover:bg-[#b52a34] text-[#fff4f2]'
                }`}
              >
                {deletingAccountBusy ? t.deletingAccountBtn : t.deleteAccountConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator language={settings.language} theme={settings.theme} />
    </main>
  );
}
