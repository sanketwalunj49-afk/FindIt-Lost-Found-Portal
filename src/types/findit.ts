export type UserRole = 'member' | 'admin' | 'super_admin';

export type CommunityType = 'college' | 'company' | 'public';

export type ItemType = 'lost' | 'found';

export type ItemCategory =
  | 'Electronics & Audio'
  | 'Laptops & Tablets'
  | 'ID Cards & Badges'
  | 'Keys & Fobs'
  | 'Wallets & Payment Cards'
  | 'Bags & Apparel'
  | 'Water Bottles & Gear'
  | 'Books & Notes'
  | 'Other Valuables';

export type ItemStatus =
  | 'Reported'
  | 'Posted'
  | 'At Drop-off Point'
  | 'Claim Requested'
  | 'Claim Verified'
  | 'Handover Scheduled'
  | 'Awaiting Confirmation'
  | 'Returned'
  | 'Resolved'
  | 'Closed'
  | 'Under Review'
  | 'Expired'
  | 'Removed';

export type ClaimStatus =
  | 'Requested'
  | 'On Hold'
  | 'Verified'
  | 'Rejected'
  | 'Escalated'
  | 'Cancelled'
  | 'Completed';

export type ScreenId =
  | 'landing'
  | 'login'
  | 'user-panel'
  | 'feed'
  | 'map'
  | 'report'
  | 'detail'
  | 'messages'
  | 'my-items'
  | 'notifications'
  | 'profile'
  | 'admin';

export interface DropOffPoint {
  id: string;
  communityId: string;
  name: string;
  location: string;
  hours: string;
  active: boolean;
}

export interface CommunitySettings {
  expiryDays: number;
  maxPostsPerDay: number;
  maxOpenClaims: number;
  sensitiveCategories: ItemCategory[];
}

export interface Community {
  id: string;
  slug?: string;
  name: string;
  shortName: string;
  type: CommunityType;
  allowedDomains: string[];
  zones: string[];
  status: 'active' | 'suspended' | 'archived';
  memberCount: number;
  settings: CommunitySettings;
}

export interface CommunityMember {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  status: 'pending' | 'active' | 'suspended';
  trustScore: number;
  initials: string;
  titleOrUnit: string;
  joinedAt: string | null;
}

export interface MembershipRecord {
  id: string;
  communityId: string;
  role: UserRole;
  status: 'pending' | 'active' | 'suspended';
  verifiedEmail: string;
  joinedAt: string | null;
}

export interface NotificationPreferences {
  inAppMatches: boolean;
  inAppClaims: boolean;
  inAppMessages: boolean;
  emailMatches: boolean;
  emailClaims: boolean;
  emailMessages: boolean;
  dailyDigest: boolean;
}

export interface ConsentHistoryEntry {
  version: string;
  acceptedAt: string;
}

export interface PublicUser {
  id: string;
  displayName: string;
  initials: string;
  titleOrUnit: string;
  avatarUrl: string | null;
}

export interface DirectoryUser extends PublicUser {
  isBlocked: boolean;
}

export interface HistoryRecord {
  id: string;
  code?: string;
  type: 'lost' | 'found' | 'claim';
  title: string;
  category?: string;
  status: string;
  locationZone?: string;
  updatedAt: string;
}

export interface UserHistory {
  lostItems: HistoryRecord[];
  foundItems: HistoryRecord[];
  claims: HistoryRecord[];
  counts: {
    lost: number;
    found: number;
    claims: number;
    total: number;
  };
}

export interface User {
  id: string;
  displayName: string;
  email: string;
  secondaryCommunityEmails: string[];
  role: UserRole;
  communityIds: string[];
  activeCommunityId: string;
  status: 'active' | 'pending' | 'suspended';
  /** Admin-visible only (FR-TRUST-04). */
  trustScore?: number;
  initials: string;
  titleOrUnit: string;
  phoneNumber?: string | null;
  avatarUrl?: string | null;
  notificationPrefs: NotificationPreferences;
  blockedUserIds: string[];
  consentVersion: string;
  consentTimestamp: string;
  consentHistory?: ConsentHistoryEntry[];
  deletionRequestedAt?: string | null;
  deletionScheduledFor?: string | null;
  deletionReason?: string | null;
  mustChangePassword?: boolean;
}

export interface StatusHistoryEntry {
  status: ItemStatus;
  timestamp: string;
  actorName: string;
  note: string;
}

export interface ItemReport {
  id: string;
  code: string;
  communityId: string;
  type: ItemType;
  title: string;
  category: ItemCategory;
  isSensitive: boolean;
  publicDescription: string;
  privateIdentifyingDetail?: string;
  verificationQuestion?: string;
  dateOccurred: string;
  locationZone: string;
  approxDistanceKm: number;
  fuzzedCoords: { xPct: number; yPct: number };
  storageMethod?: 'with_finder' | 'drop_off';
  dropOffPointId?: string;
  photos: string[];
  exifStripped: boolean;
  reporterId: string;
  reporterDisplayName: string;
  status: ItemStatus;
  adminVerified: boolean;
  custodianName?: string;
  flagCount: number;
  flaggedBy: string[];
  hiddenReason?: string;
  version?: number;
  renewCount?: number;
  statusHistory: StatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  estimatedValue?: string;
}

export interface Claim {
  id: string;
  communityId: string;
  itemId: string;
  claimantId: string;
  claimantDisplayName: string;
  answerToQuestion: string;
  uniqueIdentifierDesc: string;
  proofFileName?: string;
  status: ClaimStatus;
  decisionReason?: string;
  resubmitCount: number;
  finderConfirmedHandover: boolean;
  ownerConfirmedHandover: boolean;
  scheduledHandover?: {
    place: string;
    dateTime: string;
    proposedBy: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderDisplayName: string;
  text: string;
  flaggedPattern?: 'phone' | 'link';
  reported?: boolean;
  createdAt: string;
}

export interface MessageThread {
  id: string;
  communityId: string;
  itemId: string;
  claimId: string;
  finderId: string;
  finderDisplayName: string;
  claimantId: string;
  claimantDisplayName: string;
  adminEscalated: boolean;
  closed: boolean;
  unreadCount: number;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  communityId: string;
  userId: string;
  category: 'matches' | 'claims' | 'messages' | 'status';
  title: string;
  body: string;
  itemId?: string;
  threadId?: string;
  read: boolean;
  createdAt: string;
}

export interface ModerationCase {
  id: string;
  communityId: string;
  targetType: 'item' | 'claim' | 'message' | 'user';
  targetId: string;
  targetTitle: string;
  reporterDisplayName: string;
  reason: string;
  status: 'Open' | 'In Review' | 'Actioned' | 'Dismissed';
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  communityId: string;
  actorName: string;
  actorRole: UserRole | 'system';
  action: string;
  targetEntity: string;
  targetId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  details: string;
  deviceClass?: 'mobile' | 'tablet' | 'desktop' | 'api' | 'unknown';
  timestamp: string;
}

export interface SavedSearch {
  id: string;
  communityId: string;
  query: string;
  typeFilter: 'all' | ItemType;
  categoryFilter: 'all' | ItemCategory;
  createdAt: string;
}

export interface MatchSuggestion {
  foundItem: ItemReport;
  lostItem: ItemReport;
  score: number;
  reasons: string[];
}
