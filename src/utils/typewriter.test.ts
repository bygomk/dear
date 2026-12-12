import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDirectThreadCode,
  buildPersonalNotesCode,
  computeCarriagePosition,
  computeCloudReadCount,
  computeInkImpression,
  computeKeyAcousticProfile,
  computeRoomUnreadInfo,
  computeSquareCropRect,
  computeTotalUnreadCount,
  computeTypewriterRevealCount,
  detectTextDirection,
  findLastReadMessageId,
  formatCharCounter,
  formatDayDividerLabel,
  formatStampTime,
  getMessageDayKey,
  getProfileInitial,
  getTimePeriod,
  isValidAvatarUrl,
  isValidHandleFormat,
  isValidInkColor,
  MAX_AVATAR_URL_CHARS,
  MAX_BIO_CHARS,
  normalizeHandle,
  normalizeRoomCode,
  pickWelcomeGreeting,
  resolveParticipantInk,
  resolvePartnerDisplay,
  resolveSoundKeySlot,
  sanitizeAvatarUrl,
  sanitizeBio,
  validateMessageText,
  buildUserInviteLink,
  extractInviteHandleFromSearch,
  computeRoomSummaryAfterMessageDelete,
  needsRecentAuthForAccountDelete,
  classifyAccountDeleteError,
  classifySignInError,
  isValidAccountDeleteConfirmation,
  shouldShowBetaNotice,
  shouldShowUpdateNotice,
  CURRENT_UPDATE_NOTICE_VERSION,
  buildRoomWatermarks,
  detectNewIncomingRooms,
  formatBrowserTabTitle,
  clampCaretPosition,
  getVisualCaretDelta,
  stepCaretByChar,
  stepCaretByWord,
  sanitizeLikedBy,
  computeToggledLikes,
  MAX_SEARCH_QUERY_CHARS,
  normalizeSearchQuery,
  doesMessageMatchSearch,
  findSearchMatchMessageIds,
  splitSearchHighlightParts,
  MAX_PINNED_TEXT_CHARS,
  TYPING_CURSOR_STALE_MS,
  buildPinnedMessageSnapshot,
  sanitizePinnedMessageSnapshot,
  isTypingCursorFresh,
  shouldDispatchOsNotification,
  getLiveTypingInkColors,
  buildHeartNotificationTitle,
  buildHeartNotificationBody,
  buildHeartNotificationTag,
  detectNewlyHeartedMessages,
} from './typewriter';
import { filterActivePushTokens } from './notifications';

test('detectTextDirection identifies Arabic vs English accurately', () => {
  assert.equal(detectTextDirection('Hey Farah'), 'ltr');
  assert.equal(detectTextDirection('مرحبا فرح'), 'rtl');
  assert.equal(detectTextDirection('10/11/2026 أهلاً بك'), 'rtl');
  assert.equal(detectTextDirection('2026 - Hello world'), 'ltr');
  assert.equal(detectTextDirection('   '), 'ltr');
});

test('computeCarriagePosition sweeps LTR left-to-right and resets on newline', () => {
  const start = computeCarriagePosition('', 34, 'ltr');
  assert.equal(start.col, 0);
  assert.equal(start.ratio, 0.14);

  const mid = computeCarriagePosition('Hello world!!!!!!', 34, 'ltr');
  assert.equal(mid.col, 17);
  assert.equal(mid.ratio, 0.5);
  assert.equal(mid.direction, 'ltr');

  const afterEnter = computeCarriagePosition('Hello world\nHi', 34, 'ltr');
  assert.equal(afterEnter.lineIndex, 1);
  assert.equal(afterEnter.col, 2);
  assert.ok(afterEnter.ratio < 0.25);
});

test('computeCarriagePosition sweeps RTL right-to-left for Arabic lines', () => {
  const startRtl = computeCarriagePosition('', 34, 'rtl');
  assert.equal(startRtl.ratio, 0.86);

  const midRtl = computeCarriagePosition('مرحبا بكم في التجربة', 34, 'rtl');
  assert.equal(midRtl.direction, 'rtl');
  assert.ok(midRtl.ratio < 0.86 && midRtl.ratio > 0.14);
});

test('computeInkImpression is deterministic for given charIndex and seed', () => {
  const a = computeInkImpression(4, 101);
  const b = computeInkImpression(4, 101);
  assert.deepEqual(a, b);
  assert.ok(a.opacity >= 0.82 && a.opacity <= 1);
});

test('formatCharCounter formats numbers with commas like Platen HUD', () => {
  assert.equal(formatCharCounter(228, 3000), '228 / 3,000');
  assert.equal(formatCharCounter(1250, 3000), '1,250 / 3,000');
  assert.equal(formatCharCounter(-5, 3000), '0 / 3,000');
});

test('normalizeRoomCode and normalizeHandle sanitize user input', () => {
  assert.equal(normalizeRoomCode(' plt-402! '), 'PLT-402');
  assert.equal(normalizeHandle(' @Mohammed_01 '), 'mohammed_01');
});

test('validateMessageText enforces non-empty and max char boundary', () => {
  assert.deepEqual(validateMessageText('   \n '), { ok: false, reason: 'empty' });
  assert.deepEqual(validateMessageText('a'.repeat(3001), 3000), { ok: false, reason: 'too_long' });
  assert.deepEqual(validateMessageText('Dear friend', 3000), { ok: true });
});

test('resolveParticipantInk prioritizes live participant ribbon color when valid', () => {
  assert.equal(isValidInkColor('crimson'), true);
  assert.equal(isValidInkColor('neon'), false);
  assert.equal(
    resolveParticipantInk('usr-farah', 'cobalt', { 'usr-farah': 'crimson' }),
    'crimson'
  );
  assert.equal(
    resolveParticipantInk('usr-farah', 'cobalt', { 'usr-mohammed': 'carbon' }),
    'cobalt'
  );
  assert.equal(resolveParticipantInk('usr-farah', 'cobalt', undefined), 'cobalt');
});

test('day divider helpers group messages by calendar day and format relative words vs date', () => {
  const now = new Date(2026, 10, 18, 16, 45).getTime();
  const sameDayEarlier = new Date(2026, 10, 18, 9, 5).getTime();
  const yesterdayMsg = new Date(2026, 10, 17, 23, 50).getTime();
  const twoDaysAgoMsg = new Date(2026, 10, 16, 10, 15).getTime();
  const olderMsg = new Date(2026, 10, 12, 14, 2).getTime();

  assert.equal(formatStampTime(sameDayEarlier), '09:05');
  assert.equal(getMessageDayKey(now), getMessageDayKey(sameDayEarlier));
  assert.notEqual(getMessageDayKey(now), getMessageDayKey(yesterdayMsg));

  assert.equal(formatDayDividerLabel(sameDayEarlier, 'ar', now), 'اليوم');
  assert.equal(formatDayDividerLabel(sameDayEarlier, 'en', now), 'Today');
  assert.equal(formatDayDividerLabel(yesterdayMsg, 'ar', now), 'أمس');
  assert.equal(formatDayDividerLabel(yesterdayMsg, 'en', now), 'Yesterday');
  assert.equal(formatDayDividerLabel(twoDaysAgoMsg, 'ar', now), 'قبل أمس');
  assert.equal(formatDayDividerLabel(twoDaysAgoMsg, 'en', now), '2 days ago');
  assert.equal(formatDayDividerLabel(olderMsg, 'ar', now), '12/11/2026');
  assert.equal(formatDayDividerLabel(olderMsg, 'en', now), '12/11/2026');
});

test('isValidHandleFormat and buildDirectThreadCode validate handles and pair thread IDs deterministically', () => {
  assert.equal(isValidHandleFormat('@mo'), true);
  assert.equal(isValidHandleFormat('a'), false);
  assert.equal(isValidHandleFormat('farah_99'), true);

  const c1 = buildDirectThreadCode('uidAlpha123456789', 'uidBeta987654321');
  const c2 = buildDirectThreadCode('uidBeta987654321', 'uidAlpha123456789');
  assert.equal(c1, c2);
  assert.equal(normalizeRoomCode(c1), c1);
  assert.match(c1, /^DM-[A-Z0-9]+-[A-Z0-9]+$/);

  const notesCode = buildPersonalNotesCode('uidAlpha123456789');
  assert.equal(notesCode, buildPersonalNotesCode('uidAlpha123456789'));
  assert.equal(normalizeRoomCode(notesCode), notesCode);
  assert.match(notesCode, /^NOTES-[A-Z0-9]+$/);
});

test('findLastReadMessageId returns only the latest own message read by partner and respects mutual disable', () => {
  const msgs = [
    { id: 'm1', senderId: 'me', createdAt: 1000 },
    { id: 'm2', senderId: 'partner', createdAt: 2000 },
    { id: 'm3', senderId: 'me', createdAt: 3000 },
    { id: 'm4', senderId: 'me', createdAt: 5000 },
  ];

  assert.equal(findLastReadMessageId(msgs, 'me', 4000, true), 'm3');
  assert.equal(findLastReadMessageId(msgs, 'me', 6000, true), 'm4');
  assert.equal(findLastReadMessageId(msgs, 'me', 500, true), null);
  assert.equal(findLastReadMessageId(msgs, 'me', 6000, false), null);
});

test('pickWelcomeGreeting formats personalized time-aware greetings and computeTypewriterRevealCount clamps cleanly', () => {
  assert.equal(getTimePeriod(8), 'morning');
  assert.equal(getTimePeriod(14), 'afternoon');
  assert.equal(getTimePeriod(19), 'evening');
  assert.equal(getTimePeriod(2), 'night');

  const morningAr = pickWelcomeGreeting('محمد علي', 'ar', new Date(2026, 10, 20, 9, 0).getTime(), 0);
  assert.ok(morningAr.headline.includes('محمد'));
  assert.ok(morningAr.headline.includes('صباح'));

  const nightEn = pickWelcomeGreeting('Farah', 'en', new Date(2026, 10, 20, 23, 30).getTime(), 0);
  assert.ok(nightEn.headline.includes('Farah'));
  assert.ok(nightEn.headline.includes('night'));

  const altAr = pickWelcomeGreeting('فرح', 'ar', new Date(2026, 10, 20, 15, 0).getTime(), 5);
  assert.ok(altAr.headline.includes('فرح'));
  assert.notEqual(altAr.headline, morningAr.headline);

  const fallback = pickWelcomeGreeting('   ', 'en', new Date(2026, 10, 20, 15, 0).getTime(), 1);
  assert.ok(fallback.headline.includes('friend'));

  assert.equal(computeTypewriterRevealCount(0, 20, 30), 0);
  assert.equal(computeTypewriterRevealCount(300, 20, 30), 10);
  assert.equal(computeTypewriterRevealCount(2000, 20, 30), 20);
});

test('computeKeyAcousticProfile varies resonance, stereo pan, and sample variant naturally by key position', () => {
  const left = computeKeyAcousticProfile('KeyQ', 17);
  const center = computeKeyAcousticProfile('KeyG', 17);
  const right = computeKeyAcousticProfile('KeyP', 17);

  assert.ok(left.pitch < center.pitch);
  assert.ok(center.pitch < right.pitch);
  assert.ok(right.pitch - left.pitch >= 0.12);
  assert.ok(left.pitch >= 0.88 && right.pitch <= 1.14);
  assert.ok(left.pan < 0);
  assert.ok(right.pan > 0);
  assert.ok(center.brightness >= left.brightness);

  const bottomLeft = computeKeyAcousticProfile('KeyZ', 17);
  const topRight = computeKeyAcousticProfile('Digit0', 17);
  assert.ok(topRight.pitch - bottomLeft.pitch >= 0.15);

  // Sample variants span 0..2 deterministically across keys
  const midLeft = computeKeyAcousticProfile('KeyW', 17);
  const variants = new Set([left.variant, midLeft.variant, center.variant, right.variant]);
  assert.equal(variants.size, 3);
  for (const v of [left.variant, midLeft.variant, center.variant, right.variant, bottomLeft.variant, topRight.variant]) {
    assert.ok(v === 0 || v === 1 || v === 2);
  }

  // Arabic character resolves to matching physical position
  const arabicLeft = computeKeyAcousticProfile('ض', 17);
  const arabicRight = computeKeyAcousticProfile('ح', 17);
  assert.equal(arabicLeft.pitch, left.pitch);
  assert.equal(arabicRight.pitch, right.pitch);
  assert.equal(arabicLeft.variant, left.variant);

  // Carriage edge slightly tightens platen resonance vs center
  const midCarriage = computeKeyAcousticProfile('KeyG', 17);
  const edgeCarriage = computeKeyAcousticProfile('KeyG', 33);
  assert.ok(edgeCarriage.pitch > midCarriage.pitch);
  assert.equal(left.slot, 16);
  assert.equal(center.slot, 6);
  assert.equal(right.slot, 15);
  assert.equal(arabicLeft.slot, 16);
  assert.equal(arabicRight.slot, 15);
});

test('resolveSoundKeySlot maps distinct English and Arabic keys to physical 0..28 studio sprite slots', () => {
  // All 26 English letters map uniquely to 0..25 (A=0..Z=25)
  const slots = new Set<number>();
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(65 + i);
    const sLower = resolveSoundKeySlot(ch.toLowerCase());
    const sCode = resolveSoundKeySlot(`Key${ch}`);
    assert.equal(sLower, i);
    assert.equal(sCode, i);
    slots.add(sCode);
  }
  assert.equal(slots.size, 26);

  // Arabic keys match their physical QWERTY key slots
  assert.equal(resolveSoundKeySlot('ض'), 16); // KeyQ
  assert.equal(resolveSoundKeySlot('ش'), 0);  // KeyA
  assert.equal(resolveSoundKeySlot('ل'), 6);  // KeyG
  assert.equal(resolveSoundKeySlot('و'), 12); // KeyM
  assert.equal(resolveSoundKeySlot('م'), 11); // KeyL

  // Space, Backspace, Enter map to dedicated slots 26, 27, 28
  assert.equal(resolveSoundKeySlot(' '), 26);
  assert.equal(resolveSoundKeySlot('Space'), 26);
  assert.equal(resolveSoundKeySlot('Backspace'), 27);
  assert.equal(resolveSoundKeySlot('Enter'), 28);
  assert.equal(resolveSoundKeySlot('\n'), 28);
});

test('profile customization helpers sanitize bio, avatar data URL, crop rect, and initials safely', () => {
  assert.equal(sanitizeBio('  يكتب   من زاوية   هادئة \n '), 'يكتب من زاوية هادئة');
  assert.equal(sanitizeBio('x'.repeat(120)).length, MAX_BIO_CHARS);

  const validJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQ';
  assert.equal(isValidAvatarUrl(''), true);
  assert.equal(isValidAvatarUrl(validJpeg), true);
  assert.equal(isValidAvatarUrl(validWebp), true);
  assert.equal(isValidAvatarUrl('javascript:alert(1)'), false);
  assert.equal(isValidAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isValidAvatarUrl('data:image/jpeg;base64,' + 'A'.repeat(MAX_AVATAR_URL_CHARS)), false);

  assert.equal(sanitizeAvatarUrl(`  ${validJpeg}  `), validJpeg);
  assert.equal(sanitizeAvatarUrl('https://evil.example/a.png'), '');

  assert.deepEqual(computeSquareCropRect(1200, 800), { sx: 200, sy: 0, size: 800 });
  assert.deepEqual(computeSquareCropRect(600, 1000), { sx: 0, sy: 200, size: 600 });
  assert.deepEqual(computeSquareCropRect(400, 400), { sx: 0, sy: 0, size: 400 });

  assert.equal(getProfileInitial('فرح', 'farah'), 'ف');
  assert.equal(getProfileInitial('   ', '@mohammed'), 'M');
  assert.equal(getProfileInitial('', ''), 'D');
});

test('resolvePartnerDisplay prioritizes live synced partner name, handle, and avatar over room snapshot', () => {
  const room = {
    kind: 'direct' as const,
    title: 'Old Me & Old Partner',
    participants: ['me', 'partner'],
    participantNames: { me: 'Me', partner: 'Old Partner Name' },
    participantHandles: { me: 'me_user', partner: 'old_partner' },
  };

  const fromSnapshot = resolvePartnerDisplay(room, 'me');
  assert.equal(fromSnapshot.partnerId, 'partner');
  assert.equal(fromSnapshot.displayName, 'Old Partner Name');
  assert.equal(fromSnapshot.handle, 'old_partner');
  assert.equal(fromSnapshot.avatarUrl, '');

  const avatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const fromLive = resolvePartnerDisplay(room, 'me', {
    partner: {
      id: 'partner',
      handle: 'new_partner',
      displayName: 'فرح الجديدة',
      bio: 'كاتبة مسائية',
      avatarUrl: avatar,
    },
  });
  assert.equal(fromLive.displayName, 'فرح الجديدة');
  assert.equal(fromLive.handle, 'new_partner');
  assert.equal(fromLive.avatarUrl, avatar);
  assert.equal(fromLive.bio, 'كاتبة مسائية');
});

test('computeRoomUnreadInfo and computeTotalUnreadCount calculate exact unread counts accurately', () => {
  const baseRoom = {
    code: 'DM-A-B',
    kind: 'direct' as const,
    messageCount: 5,
    lastSenderId: 'partner',
    lastMessageAt: 5000,
    readMessageCounts: { me: 3 },
    readCursors: { me: 3000 },
  };

  // Partner sent 2 new messages since readMessageCounts.me = 3
  assert.deepEqual(computeRoomUnreadInfo(baseRoom, 'me', null), {
    hasUnread: true,
    unreadCount: 2,
  });

  // Currently open room always clears unread indicator
  assert.deepEqual(computeRoomUnreadInfo(baseRoom, 'me', 'DM-A-B'), {
    hasUnread: false,
    unreadCount: 0,
  });

  // Own last message yields zero unread
  assert.deepEqual(
    computeRoomUnreadInfo({ ...baseRoom, lastSenderId: 'me' }, 'me', null),
    { hasUnread: false, unreadCount: 0 }
  );

  // Local read state clears unread even when cloud readReceipts are disabled
  assert.deepEqual(
    computeRoomUnreadInfo(
      { ...baseRoom, readMessageCounts: {}, readCursors: {} },
      'me',
      null,
      { 'DM-A-B': { readAt: 5000, readCount: 5 } }
    ),
    { hasUnread: false, unreadCount: 0 }
  );

  // Brand-new unread room never opened yet
  assert.deepEqual(
    computeRoomUnreadInfo(
      { code: 'DM-NEW', kind: 'direct', messageCount: 3, lastSenderId: 'partner', lastMessageAt: 9000 },
      'me',
      null
    ),
    { hasUnread: true, unreadCount: 3 }
  );

  // Legacy room without lastSenderId does not trigger false positives
  assert.deepEqual(
    computeRoomUnreadInfo({ code: 'DM-OLD', kind: 'direct', messageCount: 4 }, 'me', null),
    { hasUnread: false, unreadCount: 0 }
  );

  // Legacy room with previous readCursor timestamp and 1 new message after it
  assert.deepEqual(
    computeRoomUnreadInfo(
      {
        code: 'DM-MIG',
        kind: 'direct',
        messageCount: 10,
        lastSenderId: 'partner',
        lastMessageAt: 8000,
        readCursors: { me: 4000 },
      },
      'me',
      null
    ),
    { hasUnread: true, unreadCount: 1 }
  );

  // Personal notes never count as unread
  const total = computeTotalUnreadCount(
    [
      baseRoom,
      { code: 'NOTES-ME', kind: 'notes', messageCount: 9, lastSenderId: 'me', lastMessageAt: 9999 },
      { code: 'DM-NEW', kind: 'direct', messageCount: 3, lastSenderId: 'partner', lastMessageAt: 9000 },
    ],
    'me',
    null
  );
  assert.equal(total, 5);
});

test('buildUserInviteLink and extractInviteHandleFromSearch validate and normalize direct invite URLs', () => {
  assert.equal(
    buildUserInviteLink('https://dear.app/', ' @Farah_99 '),
    'https://dear.app/?invite=farah_99'
  );
  assert.equal(buildUserInviteLink('https://dear.app', 'a'), '');
  assert.equal(buildUserInviteLink('', 'farah'), '');

  assert.equal(extractInviteHandleFromSearch('?invite=%40Sarah.K&foo=1'), 'sarah.k');
  assert.equal(extractInviteHandleFromSearch('to=Tariq_1'), 'tariq_1');
  assert.equal(extractInviteHandleFromSearch('?invite=x'), '');
  assert.equal(extractInviteHandleFromSearch('?room=DM-1-2'), '');
});

test('computeRoomSummaryAfterMessageDelete rolls back preview, sender, and timestamp cleanly', () => {
  assert.deepEqual(computeRoomSummaryAfterMessageDelete([]), {
    messageCount: 0,
    lastMessagePreview: '',
    lastSenderId: null,
    lastMessageAt: null,
  });

  assert.deepEqual(
    computeRoomSummaryAfterMessageDelete([
      { senderId: 'u1', text: 'First line', createdAt: 1000 },
      { senderId: 'u2', text: 'Second   line\nhere', createdAt: 2500 },
    ]),
    {
      messageCount: 2,
      lastMessagePreview: 'Second line here',
      lastSenderId: 'u2',
      lastMessageAt: 2500,
    }
  );
});

test('account deletion helpers validate recent auth window, error codes, and confirmation phrases', () => {
  const now = Date.UTC(2026, 10, 23, 12, 0, 0);
  const twoMinsAgo = new Date(now - 2 * 60 * 1000).toUTCString();
  const tenMinsAgo = new Date(now - 10 * 60 * 1000).toUTCString();

  assert.equal(needsRecentAuthForAccountDelete(twoMinsAgo, now), false);
  assert.equal(needsRecentAuthForAccountDelete(tenMinsAgo, now), true);
  assert.equal(needsRecentAuthForAccountDelete(null, now), true);
  assert.equal(needsRecentAuthForAccountDelete('not-a-date', now), true);

  assert.equal(classifyAccountDeleteError({ code: 'auth/popup-closed-by-user' }), 'reauth_cancelled');
  assert.equal(classifyAccountDeleteError({ code: 'auth/popup-blocked' }), 'popup_blocked');
  assert.equal(classifyAccountDeleteError(new Error('Firebase: Error (auth/requires-recent-login).')), 'requires_recent_login');
  assert.equal(classifyAccountDeleteError(new Error('network timeout')), 'failed');

  assert.equal(isValidAccountDeleteConfirmation('DELETE'), true);
  assert.equal(isValidAccountDeleteConfirmation(' delete '), true);
  assert.equal(isValidAccountDeleteConfirmation('حذف'), true);
  assert.equal(isValidAccountDeleteConfirmation('cancel'), false);
  assert.equal(isValidAccountDeleteConfirmation(''), false);
});

test('classifySignInError distinguishes unauthorized domains from popup and cancelled flows', () => {
  assert.equal(classifySignInError({ code: 'auth/unauthorized-domain' }), 'unauthorized_domain');
  assert.equal(
    classifySignInError(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'unauthorized_domain'
  );
  assert.equal(classifySignInError({ code: 'auth/popup-blocked' }), 'popup_blocked');
  assert.equal(classifySignInError({ code: 'auth/popup-closed-by-user' }), 'cancelled');
  assert.equal(classifySignInError({ code: 'auth/cancelled-popup-request' }), 'cancelled');
  assert.equal(classifySignInError(new Error('network error')), 'failed');
});

test('shouldShowBetaNotice displays once per user across domains and suppresses after acknowledgment', () => {
  assert.equal(shouldShowBetaNotice(null, false), false);
  assert.equal(shouldShowBetaNotice({ id: 'u1' }, false), true);
  assert.equal(shouldShowBetaNotice({ id: 'u1', betaNoticeSeen: false }, false), true);
  assert.equal(shouldShowBetaNotice({ id: 'u1', betaNoticeSeen: true }, false), false);
  assert.equal(shouldShowBetaNotice({ id: 'u1', betaNoticeSeen: false }, true), false);
});

test('shouldShowUpdateNotice displays once per release version and suppresses once seen in cloud or locally', () => {
  assert.equal(CURRENT_UPDATE_NOTICE_VERSION, '0.5');
  assert.equal(shouldShowUpdateNotice(null, '0.5', null), false);
  assert.equal(shouldShowUpdateNotice({ id: 'u1' }, '0.5', null), true);
  assert.equal(shouldShowUpdateNotice({ id: 'u1', seenUpdateVersion: '0.4.2' }, '0.5', '0.4.2'), true);
  assert.equal(shouldShowUpdateNotice({ id: 'u1', seenUpdateVersion: '0.5' }, '0.5', null), false);
  assert.equal(shouldShowUpdateNotice({ id: 'u1', seenUpdateVersion: '0.4.2' }, '0.5', '0.5'), false);
});

test('detectNewIncomingRooms notifies only on genuinely new partner messages when not actively viewing that room', () => {
  const initialRooms = [
    {
      code: 'DM-1',
      kind: 'direct' as const,
      messageCount: 3,
      lastSenderId: 'partner-1',
      lastMessageAt: 1000,
      lastMessagePreview: 'Old msg',
    },
    {
      code: 'NOTES-ME',
      kind: 'notes' as const,
      messageCount: 2,
      lastSenderId: 'me',
      lastMessageAt: 1000,
      lastMessagePreview: 'Note',
    },
  ];

  // Initial snapshot must never trigger notifications
  assert.deepEqual(detectNewIncomingRooms(null, initialRooms, 'me', null, true), []);

  const marks = buildRoomWatermarks(initialRooms);

  // Self-sent message must never trigger
  assert.deepEqual(
    detectNewIncomingRooms(
      marks,
      [
        {
          ...initialRooms[0],
          messageCount: 4,
          lastSenderId: 'me',
          lastMessageAt: 2000,
        },
      ],
      'me',
      null,
      true
    ),
    []
  );

  // Incoming message while actively viewing that same visible room must suppress OS notification
  const updatedRoom = {
    ...initialRooms[0],
    messageCount: 4,
    lastSenderId: 'partner-1',
    lastMessageAt: 2500,
    lastMessagePreview: 'Hello there',
  };
  assert.deepEqual(detectNewIncomingRooms(marks, [updatedRoom], 'me', 'DM-1', true), []);

  // Incoming message in that room when tab/app is hidden must trigger
  assert.deepEqual(detectNewIncomingRooms(marks, [updatedRoom], 'me', 'DM-1', false), [
    updatedRoom,
  ]);

  // Incoming message in a different room while app is visible must trigger
  assert.deepEqual(detectNewIncomingRooms(marks, [updatedRoom], 'me', 'DM-OTHER', true), [
    updatedRoom,
  ]);

  // Brand-new incoming room arriving after load must trigger
  const newRoom = {
    code: 'DM-NEW',
    kind: 'direct' as const,
    messageCount: 1,
    lastSenderId: 'partner-2',
    lastMessageAt: 3000,
    lastMessagePreview: 'Dear friend',
  };
  assert.deepEqual(detectNewIncomingRooms(marks, [initialRooms[0], newRoom], 'me', null, true), [
    newRoom,
  ]);
});

test('formatBrowserTabTitle prefixes unread badge count up to 99+', () => {
  assert.equal(formatBrowserTabTitle('Dear', 0), 'Dear');
  assert.equal(formatBrowserTabTitle('Dear', 4), '(4) Dear');
  assert.equal(formatBrowserTabTitle('Dear', 120), '(99+) Dear');
});

test('soundEngine recovers synchronously when AudioContext enters interrupted state or resume hangs after background audio', async () => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevAudio = (globalThis as Record<string, unknown>).Audio;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  const createdContexts: Array<{
    state: string;
    currentTime: number;
    closed: boolean;
    resumeCalls: number;
    emitState: (s: string) => void;
  }> = [];
  const audioSessionLog: string[] = [];
  let htmlPlays = 0;

  class MockAudioNode {
    gain = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
    threshold = { setValueAtTime() {} };
    knee = { setValueAtTime() {} };
    ratio = { setValueAtTime() {} };
    attack = { setValueAtTime() {} };
    release = { setValueAtTime() {} };
    frequency = { setValueAtTime() {} };
    Q = { setValueAtTime() {} };
    playbackRate = { setValueAtTime() {} };
    buffer: unknown = null;
    connect() { return this; }
    start() {}
    stop() {}
  }

  class MockAudioContext {
    state = 'running';
    currentTime = 1.0;
    destination = new MockAudioNode();
    private listeners = new Map<string, Array<() => void>>();
    private record: {
      state: string;
      currentTime: number;
      closed: boolean;
      resumeCalls: number;
      emitState: (s: string) => void;
    };

    constructor() {
      const rec = {
        state: 'running',
        currentTime: 1.0,
        closed: false,
        resumeCalls: 0,
        emitState: (s: string) => {
          this.state = s;
          rec.state = s;
          for (const fn of this.listeners.get('statechange') ?? []) fn();
        },
      };
      this.record = rec;
      createdContexts.push(rec);
    }

    addEventListener(type: string, fn: () => void) {
      const arr = this.listeners.get(type) ?? [];
      arr.push(fn);
      this.listeners.set(type, arr);
    }

    createDynamicsCompressor() { return new MockAudioNode(); }
    createGain() { return new MockAudioNode(); }
    createBuffer() { return {}; }
    createBufferSource() { return new MockAudioNode(); }
    createBiquadFilter() { return new MockAudioNode(); }
    createStereoPanner() { return new MockAudioNode(); }
    createOscillator() { return new MockAudioNode(); }

    resume() {
      this.record.resumeCalls += 1;
      if (this.state === 'suspended') {
        return new Promise<void>(() => {});
      }
      return Promise.resolve();
    }

    close() {
      this.state = 'closed';
      this.record.state = 'closed';
      this.record.closed = true;
      return Promise.resolve();
    }
  }

  class MockHtmlAudio {
    volume = 1;
    currentTime = 0;
    preload = '';
    setAttribute() {}
    play() {
      htmlPlays += 1;
      return Promise.resolve();
    }
  }

  const fakeSession = {
    _type: 'auto',
    state: 'active',
    listeners: new Array<() => void>(),
    get type() {
      return this._type;
    },
    set type(v: string) {
      this._type = v;
      audioSessionLog.push(v);
    },
    addEventListener(_type: string, fn: () => void) {
      this.listeners.push(fn);
    },
  };

  try {
    (globalThis as Record<string, unknown>).window = {
      AudioContext: MockAudioContext,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    };
    (globalThis as Record<string, unknown>).Audio = MockHtmlAudio;
    (globalThis as Record<string, unknown>).document = { visibilityState: 'visible' };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { audioSession: fakeSession },
    });

    const { soundEngine } = await import('./soundEngine');

    soundEngine.unlock();
    assert.equal(createdContexts.length, 1);
    assert.equal(soundEngine.getEngineDiagnostics().ctxState, 'running');
    assert.ok(htmlPlays >= 1);

    soundEngine.handlePageHide();
    createdContexts[0].emitState('interrupted');
    assert.equal(soundEngine.getEngineDiagnostics().ctxState, 'interrupted');

    soundEngine.handlePageVisible();

    const playsBeforeRecovery = htmlPlays;
    soundEngine.unlock();
    assert.equal(createdContexts.length, 2);
    assert.equal(createdContexts[0].closed, true);
    assert.equal(soundEngine.getEngineDiagnostics().ctxState, 'running');
    assert.ok(htmlPlays > playsBeforeRecovery);
    assert.ok(audioSessionLog.includes('ambient'));
    assert.equal(audioSessionLog[audioSessionLog.length - 1], 'playback');

    soundEngine.handlePageHide();
    createdContexts[1].emitState('suspended');
    soundEngine.handlePageVisible();

    await new Promise((r) => setTimeout(r, 320));
    soundEngine.playKeyStrike(false);
    assert.equal(createdContexts.length >= 2, true);
    assert.notEqual(soundEngine.getEngineDiagnostics().ctxState, 'none');

    soundEngine.handlePageHide();
  } finally {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevAudio === undefined) delete (globalThis as Record<string, unknown>).Audio;
    else (globalThis as Record<string, unknown>).Audio = prevAudio;
    if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDocument;
    if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc);
  }
});

test('caret navigation helpers clamp cleanly and map RTL vs LTR visual left/right movement accurately', () => {
  const arSentence = 'مرحبا يا صديقي العزيز';
  assert.equal(clampCaretPosition(arSentence, -4), 0);
  assert.equal(clampCaretPosition(arSentence, 999), arSentence.length);

  // In RTL, visual right moves back toward index 0 (start of Arabic sentence)
  assert.equal(getVisualCaretDelta('rtl', 'right'), -1);
  assert.equal(getVisualCaretDelta('rtl', 'left'), 1);
  assert.equal(getVisualCaretDelta('ltr', 'left'), -1);
  assert.equal(getVisualCaretDelta('ltr', 'right'), 1);

  assert.equal(stepCaretByChar(arSentence, 5, -1), 4);
  assert.equal(stepCaretByChar(arSentence, 0, -1), 0);
  assert.equal(stepCaretByChar(arSentence, arSentence.length, 1), arSentence.length);

  // Jump word-by-word from end of Arabic sentence back to the first word
  let pos = arSentence.length;
  pos = stepCaretByWord(arSentence, pos, getVisualCaretDelta('rtl', 'right'));
  assert.equal(arSentence.slice(pos), 'العزيز');
  pos = stepCaretByWord(arSentence, pos, getVisualCaretDelta('rtl', 'right'));
  assert.equal(arSentence.slice(pos), 'صديقي العزيز');
  pos = stepCaretByWord(arSentence, pos, getVisualCaretDelta('rtl', 'right'));
  assert.equal(arSentence.slice(pos), 'يا صديقي العزيز');
  pos = stepCaretByWord(arSentence, pos, getVisualCaretDelta('rtl', 'right'));
  assert.equal(pos, 0);

  // Jump forward word-by-word in English LTR
  const enSentence = 'Hello dear friend';
  let enPos = 0;
  enPos = stepCaretByWord(enSentence, enPos, getVisualCaretDelta('ltr', 'right'));
  assert.equal(enPos, 5);
  enPos = stepCaretByWord(enSentence, enPos, getVisualCaretDelta('ltr', 'right'));
  assert.equal(enPos, 10);
  enPos = stepCaretByWord(enSentence, enPos, getVisualCaretDelta('ltr', 'right'));
  assert.equal(enPos, enSentence.length);
});

test('room draft helpers store, clear whitespace/sent drafts, clamp max chars, and format previews safely', async () => {
  const {
    formatDraftPreview,
    getRoomDraftStorageKey,
    parseRoomDraftMap,
    removeRoomDraft,
    upsertRoomDraft,
  } = await import('./typewriter');

  assert.equal(getRoomDraftStorageKey('u1'), 'platen_drafts_v1_u1');
  assert.deepEqual(parseRoomDraftMap(null), {});
  assert.deepEqual(parseRoomDraftMap('{bad json'), {});
  assert.deepEqual(
    parseRoomDraftMap(JSON.stringify({ 'DM-1': 'سلام', 'DM-2': '   ', 'DM-3': 123 })),
    { 'DM-1': 'سلام' }
  );

  let drafts = upsertRoomDraft({}, 'DM-1', 'مسودة أولى\nسطر ثاني');
  assert.equal(drafts['DM-1'], 'مسودة أولى\nسطر ثاني');
  assert.equal(formatDraftPreview(drafts['DM-1']), 'مسودة أولى سطر ثاني');

  // Referential stability when unchanged
  assert.equal(upsertRoomDraft(drafts, 'DM-1', 'مسودة أولى\nسطر ثاني'), drafts);

  // Clearing to whitespace or empty removes the room draft
  drafts = upsertRoomDraft(drafts, 'DM-1', '   ');
  assert.equal('DM-1' in drafts, false);

  drafts = upsertRoomDraft(drafts, 'NOTES-1', 'ملاحظة مهمة');
  drafts = removeRoomDraft(drafts, 'NOTES-1');
  assert.deepEqual(drafts, {});
});

test('reply quote helpers build, truncate, normalize, and sanitize message reply snapshots safely', async () => {
  const { buildReplySnapshot, MAX_REPLY_QUOTE_CHARS, sanitizeReplySnapshot } = await import(
    './typewriter'
  );

  assert.equal(buildReplySnapshot(null), undefined);
  assert.equal(
    buildReplySnapshot({ id: 'm1', senderId: 'u1', senderName: 'فرح', text: '   ' }),
    undefined
  );

  const short = buildReplySnapshot({
    id: 'msg-1',
    senderId: 'user-1',
    senderName: 'فرح',
    text: 'أهلاً بك\n  في رسالتك',
  });
  assert.deepEqual(short, {
    messageId: 'msg-1',
    senderId: 'user-1',
    senderName: 'فرح',
    text: 'أهلاً بك في رسالتك',
  });

  const longText = 'كلمة '.repeat(80);
  const truncated = buildReplySnapshot({
    id: 'msg-2',
    senderId: 'user-2',
    senderName: '   ',
    text: longText,
  });
  assert.ok(truncated);
  assert.equal(truncated.senderName, 'Writer');
  assert.ok(truncated.text.length <= MAX_REPLY_QUOTE_CHARS);
  assert.ok(truncated.text.endsWith('…'));

  assert.equal(sanitizeReplySnapshot({ messageId: 'm1' }), undefined);
  assert.equal(
    sanitizeReplySnapshot({
      messageId: 'bad id with spaces',
      senderId: 'u1',
      senderName: 'Ali',
      text: 'Hi',
    }),
    undefined
  );
  assert.deepEqual(
    sanitizeReplySnapshot({
      messageId: 'msg-3',
      senderId: 'u3',
      senderName: 'Ali',
      text: 'Hi there',
    }),
    {
      messageId: 'msg-3',
      senderId: 'u3',
      senderName: 'Ali',
      text: 'Hi there',
    }
  );

  // Photo-only message produces valid fallback quote text
  assert.deepEqual(
    buildReplySnapshot({
      id: 'msg-photo-1',
      senderId: 'u4',
      senderName: 'فرح',
      text: '',
      photo: { mediaId: 'pol-1', width: 800, height: 600 },
    }),
    {
      messageId: 'msg-photo-1',
      senderId: 'u4',
      senderName: 'فرح',
      text: '📷 صورة فورية',
    }
  );
});

test('Polaroid media helpers bound dimensions, validate photo refs, format previews, track shake progress, and persist developed IDs', async () => {
  const {
    advanceShakeProgress,
    computeContainedDimensions,
    formatPhotoLastPreview,
    markPhotoDeveloped,
    MAX_PHOTO_DIMENSION,
    MIN_PHOTO_DIMENSION,
    parseDevelopedPhotoIds,
    sanitizePhotoRef,
  } = await import('./typewriter');

  assert.deepEqual(computeContainedDimensions(2400, 1200), {
    width: MAX_PHOTO_DIMENSION,
    height: 540,
  });
  assert.deepEqual(computeContainedDimensions(800, 1600), {
    width: 540,
    height: MAX_PHOTO_DIMENSION,
  });
  assert.deepEqual(computeContainedDimensions(640, 480), { width: 640, height: 480 });
  assert.deepEqual(computeContainedDimensions(10, 10), {
    width: MIN_PHOTO_DIMENSION,
    height: MIN_PHOTO_DIMENSION,
  });

  assert.deepEqual(
    sanitizePhotoRef({ mediaId: 'pol-123_ab', width: 900.7, height: 600.2 }),
    { mediaId: 'pol-123_ab', width: 900, height: 600 }
  );
  assert.equal(sanitizePhotoRef({ mediaId: 'bad id!', width: 800, height: 600 }), undefined);
  assert.equal(sanitizePhotoRef({ mediaId: 'pol-1', width: 10, height: 600 }), undefined);
  assert.equal(sanitizePhotoRef({ mediaId: 'pol-1', width: 4000, height: 600 }), undefined);

  assert.equal(formatPhotoLastPreview('', true, 'ar'), '📷 صورة فورية');
  assert.equal(formatPhotoLastPreview('', true, 'en'), '📷 Polaroid photo');
  assert.equal(formatPhotoLastPreview('غروب جميل', true, 'ar'), '📷 غروب جميل');
  assert.equal(formatPhotoLastPreview('نص فقط', false, 'ar'), 'نص فقط');

  assert.deepEqual(
    computeRoomSummaryAfterMessageDelete([
      {
        senderId: 'u1',
        text: '',
        createdAt: 3100,
        photo: { mediaId: 'pol-99', width: 720, height: 960 },
      },
    ]),
    {
      messageCount: 1,
      lastMessagePreview: '📷 صورة فورية',
      lastSenderId: 'u1',
      lastMessageAt: 3100,
    }
  );

  assert.equal(advanceShakeProgress(0, 0.3), 0.3);
  assert.equal(advanceShakeProgress(0.8, 0.19), 1);
  assert.equal(advanceShakeProgress(0.4, -0.5), 0.4);

  assert.deepEqual(parseDevelopedPhotoIds(null), []);
  assert.deepEqual(
    parseDevelopedPhotoIds(JSON.stringify(['pol-1', 'bad id', 'pol-1', 'pol-2'])),
    ['pol-1', 'pol-2']
  );
  assert.deepEqual(markPhotoDeveloped(['pol-1', 'pol-2'], 'pol-1'), ['pol-2', 'pol-1']);
  assert.deepEqual(markPhotoDeveloped(['pol-1'], 'invalid id!'), ['pol-1']);
});

test('Web Push service enforces endpoint allowlist, UID-bound AES-GCM sealing, and Arabic sender-name notification payload', async () => {
  const {
    buildPushNotificationPayload,
    isAllowedPushEndpoint,
    sealPushSubscription,
    unsealPushSubscription,
    validateRawPushSubscription,
  } = await import('../../server/webPushService');

  assert.equal(
    isAllowedPushEndpoint('https://web.push.apple.com/QWerty1234567890'),
    true
  );
  assert.equal(
    isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abcDEF123456'),
    true
  );
  assert.equal(
    isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz'),
    true
  );
  assert.equal(
    isAllowedPushEndpoint('https://wns2-bl2p.notify.windows.com/?token=abc'),
    true
  );

  // SSRF & malformed endpoint rejections
  assert.equal(isAllowedPushEndpoint('http://web.push.apple.com/abc123456789'), false);
  assert.equal(isAllowedPushEndpoint('https://127.0.0.1/push/1234567890'), false);
  assert.equal(isAllowedPushEndpoint('https://localhost:3000/push/1234567890'), false);
  assert.equal(isAllowedPushEndpoint('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowedPushEndpoint('https://evil.example.com/steal'), false);
  assert.equal(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/fcm/send/x'), false);

  const sub = validateRawPushSubscription({
    endpoint: 'https://web.push.apple.com/QWerty1234567890abcdef',
    keys: {
      p256dh: 'B'.repeat(87),
      auth: 'A'.repeat(22),
    },
  });
  assert.ok(sub);

  const sealed = sealPushSubscription('user-alice', sub);
  assert.ok(sealed);
  assert.match(
    sealed.sealedToken,
    /^v1\.[a-f0-9]{12}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
  );

  // Unsealing succeeds only for the exact owner UID
  const unsealedForOwner = unsealPushSubscription(sealed.sealedToken, 'user-alice');
  assert.deepEqual(unsealedForOwner, sub);
  assert.equal(unsealPushSubscription(sealed.sealedToken, 'user-bob'), null);

  // Tampering with ciphertext or version fails authentication
  const tampered = sealed.sealedToken.slice(0, -4) + 'AAAA';
  assert.equal(unsealPushSubscription(tampered, 'user-alice'), null);

  const payloadWithText = JSON.parse(
    buildPushNotificationPayload({
      senderName: '  فرح  ',
      roomCode: 'dm-usera-userb',
      messagePreview: '  مرحبا\n\tكيف حالك؟  ',
    })
  ) as { title: string; body: string; roomCode: string; url: string; tag: string };
  assert.equal(payloadWithText.title, 'فرح');
  assert.equal(payloadWithText.body, 'مرحبا كيف حالك؟');
  assert.equal(payloadWithText.roomCode, 'DM-USERA-USERB');
  assert.equal(payloadWithText.url, '/?room=DM-USERA-USERB');
  assert.equal(payloadWithText.tag, 'dear-room-DM-USERA-USERB');

  const payloadFallback = JSON.parse(
    buildPushNotificationPayload({
      senderName: 'فرح',
      roomCode: 'dm-usera-userb',
      messagePreview: '   ',
    })
  ) as { body: string };
  assert.equal(payloadFallback.body, 'لديك رسالة جديدة');

  const longPayload = JSON.parse(
    buildPushNotificationPayload({
      senderName: 'فرح',
      roomCode: 'dm-usera-userb',
      messagePreview: 'أ'.repeat(200),
    })
  ) as { body: string };
  assert.equal(longPayload.body.length, 140);
  assert.ok(longPayload.body.endsWith('…'));
});

test('heart wax-seal helpers sanitize, self-toggle, enforce membership, and cap likes cleanly', () => {
  const members = ['u-alice', 'u-bob'];

  // Sanitizes non-strings, duplicates, spaces, and non-members, capping at 2
  assert.deepEqual(
    sanitizeLikedBy([' u-alice ', 'u-alice', 'intruder', 42, 'u-bob', 'extra-uid'], members),
    ['u-alice', 'u-bob']
  );
  assert.deepEqual(sanitizeLikedBy('not-an-array', members), []);

  // Adds own UID while preserving partner UID
  assert.deepEqual(computeToggledLikes(['u-bob'], 'u-alice', members), ['u-bob', 'u-alice']);

  // Removes own UID without disturbing partner UID
  assert.deepEqual(computeToggledLikes(['u-bob', 'u-alice'], 'u-alice', members), ['u-bob']);

  // Ignores non-member UID attempts
  assert.deepEqual(computeToggledLikes(['u-bob'], 'outsider-uid', members), ['u-bob']);

  // Deduplicates dirty existing arrays cleanly before toggling
  assert.deepEqual(computeToggledLikes(['u-alice', 'u-alice'], 'u-alice', members), []);
});

test('in-sheet search helpers normalize queries, match text/quotes safely, and split highlighted parts', () => {
  assert.equal(normalizeSearchQuery('  قهوة   الصباح \n '), 'قهوة الصباح');
  assert.equal(normalizeSearchQuery('x'.repeat(MAX_SEARCH_QUERY_CHARS + 30)).length, MAX_SEARCH_QUERY_CHARS);

  const msgs = [
    { id: 'm1', text: 'صباح الخير يا صديقي' },
    {
      id: 'm2',
      text: 'موعدنا غداً في المقهى',
      replyTo: { messageId: 'm1', senderId: 'u1', senderName: 'Ali', text: 'Let us meet at Café [2]' },
    },
    { id: 'm3', text: 'رسالة أخرى بدون تطابق' },
  ];

  // Matches both message body and quoted reply text case-insensitively
  assert.equal(doesMessageMatchSearch(msgs[0], 'الخير'), true);
  assert.equal(doesMessageMatchSearch(msgs[1], 'CAFÉ [2]'), true);
  assert.equal(doesMessageMatchSearch(msgs[2], 'الخير'), false);
  assert.equal(doesMessageMatchSearch(msgs[0], '   '), false);

  assert.deepEqual(findSearchMatchMessageIds(msgs, 'الخير'), ['m1']);
  assert.deepEqual(findSearchMatchMessageIds(msgs, 'café [2]'), ['m2']);
  assert.deepEqual(findSearchMatchMessageIds(msgs, ''), []);

  // Safely escapes regex metacharacters without throwing
  assert.deepEqual(splitSearchHighlightParts('See Café [2] today', 'café [2]'), [
    { text: 'See ', match: false },
    { text: 'Café [2]', match: true },
    { text: ' today', match: false },
  ]);

  assert.deepEqual(splitSearchHighlightParts('نص عربي واضح', 'عربي'), [
    { text: 'نص ', match: false },
    { text: 'عربي', match: true },
    { text: ' واضح', match: false },
  ]);

  assert.deepEqual(splitSearchHighlightParts('نص بدون بحث', ''), [
    { text: 'نص بدون بحث', match: false },
  ]);
});

test('filterActivePushTokens omits expired/dead and duplicate tokens cleanly', () => {
  const dead = new Set(['v1.dead1', 'v1.dead2']);
  const tokens = ['v1.live1', 'v1.dead1', 'v1.live1', '', 'v1.live2', 'v1.dead2'];
  assert.deepEqual(filterActivePushTokens(tokens, dead), ['v1.live1', 'v1.live2']);
});

test('pinned message snapshot helpers validate membership, truncate cleanly, and handle photo-only notes', () => {
  const members = ['u-alice', 'u-bob'];

  const built = buildPinnedMessageSnapshot(
    {
      id: 'msg-10',
      senderId: 'u-bob',
      senderName: 'فرح',
      text: '  تذكرة   مهمة\nلا تنساها  ',
      inkColor: 'cobalt',
    },
    'u-alice',
    members,
    'ar',
    5000
  );
  assert.deepEqual(built, {
    messageId: 'msg-10',
    senderId: 'u-bob',
    senderName: 'فرح',
    text: 'تذكرة مهمة لا تنساها',
    inkColor: 'cobalt',
    pinnedBy: 'u-alice',
    pinnedAt: 5000,
  });

  // Rejects non-member pinners or senders and malformed IDs
  assert.equal(
    buildPinnedMessageSnapshot(
      { id: 'msg-10', senderId: 'u-bob', senderName: 'Bob', text: 'hi', inkColor: 'carbon' },
      'outsider',
      members
    ),
    undefined
  );
  assert.equal(
    buildPinnedMessageSnapshot(
      { id: 'bad id!', senderId: 'u-bob', senderName: 'Bob', text: 'hi', inkColor: 'carbon' },
      'u-alice',
      members
    ),
    undefined
  );

  // Truncates overly long text cleanly
  const longBuilt = buildPinnedMessageSnapshot(
    {
      id: 'msg-long',
      senderId: 'u-alice',
      senderName: 'Ali',
      text: 'كلمة '.repeat(80),
      inkColor: 'crimson',
    },
    'u-alice',
    members
  );
  assert.ok(longBuilt);
  assert.ok(longBuilt.text.length <= MAX_PINNED_TEXT_CHARS);
  assert.ok(longBuilt.text.endsWith('…'));

  // Photo-only message falls back cleanly and preserves hasPhoto flag
  const photoBuilt = buildPinnedMessageSnapshot(
    {
      id: 'msg-photo',
      senderId: 'u-bob',
      senderName: 'فرح',
      text: '   ',
      inkColor: 'carbon',
      photo: { mediaId: 'pol-1', width: 640, height: 640 },
    },
    'u-alice',
    members,
    'ar',
    7777
  );
  assert.deepEqual(photoBuilt, {
    messageId: 'msg-photo',
    senderId: 'u-bob',
    senderName: 'فرح',
    text: '📷 صورة فورية',
    inkColor: 'carbon',
    hasPhoto: true,
    pinnedBy: 'u-alice',
    pinnedAt: 7777,
  });

  // Sanitization rejects malformed objects and coerces invalid ink to carbon
  assert.equal(sanitizePinnedMessageSnapshot(null, members), undefined);
  assert.equal(sanitizePinnedMessageSnapshot({ messageId: 'msg-1' }, members), undefined);
  assert.deepEqual(
    sanitizePinnedMessageSnapshot(
      {
        messageId: 'msg-9',
        senderId: 'u-bob',
        senderName: 'Bob',
        text: 'Pinned note',
        inkColor: 'invalid-ink',
        pinnedBy: 'u-alice',
      },
      members,
      9000
    ),
    {
      messageId: 'msg-9',
      senderId: 'u-bob',
      senderName: 'Bob',
      text: 'Pinned note',
      inkColor: 'carbon',
      pinnedBy: 'u-alice',
      pinnedAt: 9000,
    }
  );
});

test('isTypingCursorFresh respects TTL window without false positives on stale or missing timestamps', () => {
  const now = 1_000_000;
  assert.equal(isTypingCursorFresh(null, now), false);
  assert.equal(isTypingCursorFresh(0, now), false);
  assert.equal(isTypingCursorFresh(now - 500, now), true);
  assert.equal(isTypingCursorFresh(now - (TYPING_CURSOR_STALE_MS - 1), now), true);
  assert.equal(isTypingCursorFresh(now - TYPING_CURSOR_STALE_MS, now), false);
  assert.equal(isTypingCursorFresh(now - 20_000, now), false);
});

test('computeCloudReadCount clamps read receipts to authoritative room messageCount', () => {
  assert.equal(computeCloudReadCount(10, 8), 8);
  assert.equal(computeCloudReadCount(5, 8), 5);
  assert.equal(computeCloudReadCount(1, 0), undefined);
  assert.equal(computeCloudReadCount(0, 5), undefined);
  assert.equal(computeCloudReadCount(4.9, 3.7), 3);
});

test('buildPinnedMessageSnapshot clamps emoji-heavy text and senderName within UTF-16 limits', () => {
  const members = ['u-alice', 'u-bob'];
  const emojiText = '💌'.repeat(150);
  const emojiName = '🌸'.repeat(30);
  const built = buildPinnedMessageSnapshot(
    {
      id: 'msg-emoji',
      senderId: 'u-alice',
      senderName: emojiName,
      text: emojiText,
      inkColor: 'carbon',
    },
    'u-alice',
    members
  );
  assert.ok(built);
  assert.ok(built.text.length <= MAX_PINNED_TEXT_CHARS);
  assert.ok(built.senderName.length <= 40);
  assert.equal(built.text.endsWith('…'), true);
  // Ensure no broken surrogate halves exist at the end
  assert.doesNotThrow(() => encodeURIComponent(built.text));
  assert.doesNotThrow(() => encodeURIComponent(built.senderName));
});

test('shouldDispatchOsNotification suppresses notifications whenever app is visible', () => {
  assert.equal(shouldDispatchOsNotification(true), false);
  assert.equal(shouldDispatchOsNotification(false), true);
});

test('getLiveTypingInkColors returns translucent black on light papers and readable translucent light ink on obsidian', () => {
  const kraft = getLiveTypingInkColors('kraft', 'classic');
  assert.match(kraft.textColor, /^rgba\(18,\s*16,\s*14,\s*0\./);
  assert.match(kraft.nameColor, /^rgba\(18,\s*16,\s*14,\s*0\./);

  const pinkCream = getLiveTypingInkColors('cream', 'farah-pink-world');
  assert.match(pinkCream.textColor, /^rgba\(18,\s*16,\s*14,\s*0\./);

  const obsidianClassic = getLiveTypingInkColors('obsidian', 'classic');
  assert.match(obsidianClassic.textColor, /^rgba\(239,\s*228,\s*210,\s*0\./);

  const obsidianPink = getLiveTypingInkColors('obsidian', 'farah-pink-world');
  assert.match(obsidianPink.textColor, /^rgba\(255,\s*232,\s*240,\s*0\./);
});

test('resolveEffectivePinnedMessage preserves optimistic pin until server confirms, handles unpin and legacy fallback', async () => {
  const { resolveEffectivePinnedMessage } = await import('./typewriter');

  const pinA = {
    messageId: 'msg-1',
    senderId: 'u1',
    senderName: 'Ali',
    text: 'First pin',
    inkColor: 'carbon' as const,
    pinnedBy: 'u1',
    pinnedAt: 1000,
  };
  const pinB = {
    messageId: 'msg-2',
    senderId: 'u2',
    senderName: 'Farah',
    text: 'Second pin',
    inkColor: 'cobalt' as const,
    pinnedBy: 'u1',
    pinnedAt: 2000,
  };

  // While optimistic pin is in flight and subcollection snapshot is still null, keep optimistic pin
  const pendingInFlight = {
    roomCode: 'DM-1',
    expectedMessageId: 'msg-1',
    snapshot: pinA,
    expiresAt: 10_000,
    settled: false,
  };
  assert.deepEqual(
    resolveEffectivePinnedMessage({
      roomCode: 'DM-1',
      subcollectionPinned: null,
      pendingMutation: pendingInFlight,
      nowMs: 1_000,
    }),
    { pinnedMessage: pinA, clearPendingMutation: false }
  );

  // Once settled AND subcollection confirms msg-1, return subcollection pin and clear pending state
  assert.deepEqual(
    resolveEffectivePinnedMessage({
      roomCode: 'DM-1',
      subcollectionPinned: pinA,
      pendingMutation: { ...pendingInFlight, settled: true },
      nowMs: 2_000,
    }),
    { pinnedMessage: pinA, clearPendingMutation: true }
  );

  // Unpinning optimistically hides legacy pin even before legacy clear finishes, and dismisses after confirmation
  const pendingUnpin = {
    roomCode: 'DM-1',
    expectedMessageId: null,
    snapshot: undefined,
    expiresAt: 10_000,
    settled: true,
  };
  assert.deepEqual(
    resolveEffectivePinnedMessage({
      roomCode: 'DM-1',
      subcollectionPinned: null,
      legacyRoomPinned: pinB,
      pendingMutation: pendingUnpin,
      legacyDismissedRoomCode: 'DM-1',
      nowMs: 2_000,
    }),
    { pinnedMessage: undefined, clearPendingMutation: true }
  );

  // Without dismissal, legacy pin on parent room still displays if subcollection is empty
  assert.deepEqual(
    resolveEffectivePinnedMessage({
      roomCode: 'DM-1',
      subcollectionPinned: null,
      legacyRoomPinned: pinB,
      pendingMutation: null,
      legacyDismissedRoomCode: null,
    }),
    { pinnedMessage: pinB, clearPendingMutation: false }
  );

  // Subcollection pin overrides legacy pin cleanly
  assert.deepEqual(
    resolveEffectivePinnedMessage({
      roomCode: 'DM-1',
      subcollectionPinned: pinA,
      legacyRoomPinned: pinB,
      pendingMutation: null,
      legacyDismissedRoomCode: null,
    }),
    { pinnedMessage: pinA, clearPendingMutation: false }
  );
});

test('heart reaction notification helpers format Arabic/English copy and detect partner hearts without false positives', async () => {
  assert.equal(buildHeartNotificationTitle('  فرح  ', 'ar'), 'أُعجب فرح برسالتك');
  assert.equal(buildHeartNotificationTitle('', 'ar'), 'أُعجب أحدهم برسالتك');
  assert.equal(buildHeartNotificationTitle('Farah', 'en'), 'Farah liked your message');

  assert.equal(buildHeartNotificationBody('صباح الخير', false, 'ar'), 'صباح الخير');
  assert.equal(buildHeartNotificationBody('', true, 'ar'), '📷 صورة فورية');
  assert.equal(buildHeartNotificationBody('', false, 'ar'), 'وضع قلباً على رسالتك');
  assert.equal(buildHeartNotificationBody('', false, 'en'), 'Reacted with a heart');

  assert.equal(buildHeartNotificationTag('dm-u1-u2', 'msg-42'), 'dear-heart-DM-U1-U2-msg-42');

  const initialMsgs = [
    { id: 'm1', senderId: 'u-me', text: 'رسالتي الأولى', likedBy: ['u-partner'] },
    { id: 'm2', senderId: 'u-me', text: 'رسالتي الثانية', likedBy: [] },
    { id: 'm3', senderId: 'u-partner', text: 'رسالة الشريك', likedBy: [] },
  ];

  // Initial load never emits notifications even for previously liked messages
  const step1 = detectNewlyHeartedMessages(null, initialMsgs, 'u-me');
  assert.equal(step1.newlyLiked.length, 0);

  // Partner adds a heart to m2, while u-me adds a heart to m3 (and an older pre-liked m0 appears)
  const step2Msgs = [
    { id: 'm0', senderId: 'u-me', text: 'رسالة أقدم', likedBy: ['u-partner'] },
    { id: 'm1', senderId: 'u-me', text: 'رسالتي الأولى', likedBy: ['u-partner'] },
    { id: 'm2', senderId: 'u-me', text: 'رسالتي الثانية', likedBy: ['u-partner'] },
    { id: 'm3', senderId: 'u-partner', text: 'رسالة الشريك', likedBy: ['u-me'] },
  ];
  const step2 = detectNewlyHeartedMessages(step1.nextMap, step2Msgs, 'u-me');
  assert.equal(step2.newlyLiked.length, 1);
  assert.equal(step2.newlyLiked[0].message.id, 'm2');
  assert.equal(step2.newlyLiked[0].likerUid, 'u-partner');

  // Re-running with same state or removing a heart does not emit notifications
  const step3Msgs = [
    { id: 'm0', senderId: 'u-me', text: 'رسالة أقدم', likedBy: ['u-partner'] },
    { id: 'm1', senderId: 'u-me', text: 'رسالتي الأولى', likedBy: [] },
    { id: 'm2', senderId: 'u-me', text: 'رسالتي الثانية', likedBy: ['u-partner'] },
    { id: 'm3', senderId: 'u-partner', text: 'رسالة الشريك', likedBy: ['u-me'] },
  ];
  const step3 = detectNewlyHeartedMessages(step2.nextMap, step3Msgs, 'u-me');
  assert.equal(step3.newlyLiked.length, 0);

  // Server Web Push payload formatting for heart likes
  const { buildPushNotificationPayload } = await import('../../server/webPushService');
  const arPush = JSON.parse(
    buildPushNotificationPayload({
      senderName: 'فرح',
      roomCode: 'dm-usera-userb',
      messagePreview: 'تصبح على خير',
      kind: 'heart',
      messageId: 'msg-77',
      language: 'ar',
    })
  ) as { kind: string; title: string; body: string; roomCode: string; url: string; tag: string };
  assert.equal(arPush.kind, 'heart');
  assert.equal(arPush.title, 'أُعجب فرح برسالتك');
  assert.equal(arPush.body, 'تصبح على خير');
  assert.equal(arPush.url, '/?room=DM-USERA-USERB');
  assert.equal(arPush.tag, 'dear-heart-DM-USERA-USERB-msg-77');

  const enPush = JSON.parse(
    buildPushNotificationPayload({
      senderName: 'Farah',
      roomCode: 'dm-usera-userb',
      messagePreview: '',
      kind: 'heart',
      messageId: 'msg-78',
      language: 'en',
    })
  ) as { kind: string; title: string; body: string };
  assert.equal(enPush.kind, 'heart');
  assert.equal(enPush.title, 'Farah liked your message');
  assert.equal(enPush.body, 'Reacted with a heart');
});

