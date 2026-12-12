export type PaperStock = 'kraft' | 'cream' | 'obsidian';
export type LampMode = 'cozy' | 'desk' | 'daylight';
export type InkColor = 'carbon' | 'cobalt' | 'crimson';
export type AppLanguage = 'ar' | 'en';
export type AppTheme = 'classic' | 'farah-pink-world';
export type RoomKind = 'direct' | 'notes';
export type SoundProfile = 'olympia' | 'ivory' | 'brass';
export type PhotoRevealMode = 'shake' | 'print';

export interface UserProfile {
  id: string;
  handle: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  inkColor: InkColor;
  readReceiptsEnabled?: boolean;
  betaNoticeSeen?: boolean;
  seenUpdateVersion?: string;
  createdAt: number;
}

export interface MessageReplySnapshot {
  messageId: string;
  senderId: string;
  senderName: string;
  text: string;
}

export interface MessagePhotoRef {
  mediaId: string;
  width: number;
  height: number;
}

export interface StampedMessage {
  id: string;
  roomCode: string;
  senderId: string;
  senderName: string;
  senderHandle: string;
  text: string;
  inkColor: InkColor;
  replyTo?: MessageReplySnapshot;
  photo?: MessagePhotoRef;
  likedBy?: string[];
  createdAt: number;
}

export interface PartnerPublicProfile {
  id: string;
  handle: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  inkColor?: InkColor;
}

export interface LocalReadCursor {
  readAt: number;
  readCount: number;
}

export interface PinnedMessageSnapshot {
  messageId: string;
  senderId: string;
  senderName: string;
  text: string;
  inkColor: InkColor;
  hasPhoto?: boolean;
  pinnedBy: string;
  pinnedAt: number;
}

export interface RoomSummary {
  id: string;
  code: string;
  title: string;
  titleAr?: string;
  kind: RoomKind;
  participants: string[];
  participantNames?: Record<string, string>;
  participantHandles?: Record<string, string>;
  participantInks?: Record<string, InkColor>;
  readCursors?: Record<string, number>;
  readMessageCounts?: Record<string, number>;
  typingCursors?: Record<string, number>;
  pinnedMessage?: PinnedMessageSnapshot;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  lastMessagePreview?: string;
  lastSenderId?: string;
  lastMessageAt?: number;
  messageCount: number;
}

export interface RoomDetail extends RoomSummary {
  messages: StampedMessage[];
}

export interface RemoteTypingState {
  userId: string;
  displayName: string;
  handle: string;
  text: string;
  inkColor: InkColor;
  updatedAt: number;
}

export interface RoomPresenceUser {
  userId: string;
  displayName: string;
  handle: string;
  inkColor: InkColor;
}

export interface TypewriterSettings {
  theme: AppTheme;
  paper: PaperStock;
  lamp: LampMode;
  inkColor: InkColor;
  soundEnabled: boolean;
  soundProfile: SoundProfile;
  liveTypingBroadcast: boolean;
  readReceiptsEnabled: boolean;
  notificationsEnabled: boolean;
  photoRevealMode: PhotoRevealMode;
  language: AppLanguage;
}

export interface FeedbackEntry {
  id: string;
  userId: string;
  handle: string;
  displayName: string;
  text: string;
  language: AppLanguage;
  createdAt: number;
}
