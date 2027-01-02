import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/authApi';
import {
  ApiClientError,
  extractFieldErrors,
  setAccessToken,
  setUnauthorizedHandler,
} from '../api/client';
import { communitiesApi } from '../api/communitiesApi';
import { dropOffPointsApi, itemsApi, type ApiItemDTO } from '../api/itemsApi';
import {
  claimsApi,
  discoveryApi,
  messagesApi,
  moderationApi,
  notificationsApi,
} from '../api/module4Api';
import { usersApi } from '../api/usersApi';
import {
  ASSET_IMAGES,
  INITIAL_CLAIMS,
  INITIAL_DROPOFF_POINTS,
  INITIAL_ITEMS,
  INITIAL_MESSAGES,
  INITIAL_MODERATION_CASES,
  INITIAL_NOTIFICATIONS,
  INITIAL_SAVED_SEARCHES,
  INITIAL_THREADS,
  INITIAL_USERS,
} from '../data/seedData';
import {
  AuditLogEntry,
  ChatMessage,
  Claim,
  ClaimStatus,
  Community,
  CommunityMember,
  CommunityType,
  DropOffPoint,
  ItemCategory,
  ItemReport,
  ItemStatus,
  ItemType,
  MatchSuggestion,
  MembershipRecord,
  MessageThread,
  ModerationCase,
  NotificationItem,
  NotificationPreferences,
  PublicUser,
  SavedSearch,
  ScreenId,
  User,
  UserHistory,
  UserRole,
} from '../types/findit';
import {
  detectUnsafeMessagePattern,
  findCandidateMatches,
  isSensitiveCategory,
} from '../utils/matching';

const MONGO_ID_RE = /^[0-9a-f]{24}$/i;

function computeFuzzedMapCoords(seed: string): { xPct: number; yPct: number } {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return {
    xPct: 16 + (hash % 68),
    yPct: 20 + ((hash >> 8) % 60),
  };
}

function mapApiItemToItemReport(dto: ApiItemDTO): ItemReport {
  const mediaUrls = dto.media.map((m) => m.url).filter((u): u is string => Boolean(u));
  return {
    id: dto.id,
    code: dto.code,
    communityId: dto.communityId,
    type: dto.type,
    title: dto.title,
    category: dto.category,
    isSensitive: dto.isSensitive,
    publicDescription: dto.publicDescription,
    privateIdentifyingDetail: dto.privateIdentifyingDetail ?? undefined,
    verificationQuestion: dto.verificationQuestion ?? undefined,
    dateOccurred: dto.dateOccurred,
    locationZone: dto.locationZone,
    approxDistanceKm: 0.4,
    fuzzedCoords: computeFuzzedMapCoords(dto.code || dto.id),
    storageMethod: dto.storageMethod ?? undefined,
    dropOffPointId: dto.dropOffPointId ?? undefined,
    photos: mediaUrls.length > 0 ? mediaUrls : [ASSET_IMAGES.bottle],
    exifStripped: dto.exifStripped,
    reporterId: dto.reporterId,
    reporterDisplayName: dto.reporterDisplayName,
    status: dto.status,
    adminVerified: dto.adminVerified,
    custodianName: dto.custodianName ?? undefined,
    flagCount: dto.flagCount,
    flaggedBy: [],
    estimatedValue: dto.estimatedValue ?? undefined,
    version: dto.version,
    renewCount: dto.renewCount,
    statusHistory: dto.statusHistory,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    expiresAt: dto.expiresAt,
  };
}

const STORAGE_KEY = 'findit_portal_state_v1';
const RETURN_SCREEN_KEY = 'findit_return_to_screen';

const EMPTY_COMMUNITY: Community = {
  id: '',
  slug: '',
  name: 'Loading Community...',
  shortName: 'Community',
  type: 'college',
  allowedDomains: [],
  zones: ['Main Campus'],
  status: 'active',
  memberCount: 0,
  settings: {
    expiryDays: 90,
    maxPostsPerDay: 10,
    maxOpenClaims: 5,
    sensitiveCategories: ['ID Cards & Badges', 'Keys & Fobs', 'Wallets & Payment Cards'],
  },
};

export interface PendingUrlAction {
  type: 'verify-email' | 'reset-password';
  token: string;
}

interface PersistedState {
  communities: Community[];
  dropOffPoints: DropOffPoint[];
  users: User[];
  currentUserId: string | null;
  items: ItemReport[];
  claims: Claim[];
  threads: MessageThread[];
  messages: ChatMessage[];
  notifications: NotificationItem[];
  moderationCases: ModerationCase[];
  auditLogs: AuditLogEntry[];
  savedSearches: SavedSearch[];
  dismissedMatchKeys: string[];
}

export interface CreateItemPayload {
  type: ItemType;
  title: string;
  category: ItemCategory;
  publicDescription: string;
  privateIdentifyingDetail?: string;
  verificationQuestion?: string;
  dateOccurred: string;
  locationZone: string;
  storageMethod?: 'with_finder' | 'drop_off';
  dropOffPointId?: string;
  photos: string[];
  estimatedValue?: string;
}

interface FindItContextValue {
  screen: ScreenId;
  setScreen: (screen: ScreenId) => void;
  selectedItemId: string | null;
  openItemDetail: (itemId: string) => void;
  selectedThreadId: string | null;
  openMessageThread: (threadId: string) => void;

  // Multi-tenant & Auth (Module 1 — Real API-backed)
  communities: Community[];
  allCommunities: Community[];
  accessibleCommunities: Community[];
  memberships: MembershipRecord[];
  activeCommunity: Community;
  communityMembers: CommunityMember[];
  authLoading: boolean;
  communitiesLoading: boolean;
  backendError: string | null;
  adminError: string | null;
  pendingUrlAction: PendingUrlAction | null;
  clearPendingUrlAction: () => void;
  retryLoadCommunities: () => Promise<void>;
  switchCommunity: (communityId: string) => Promise<{ ok: boolean; error?: string }>;
  users: User[];
  currentUser: User | null;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  registerVisitor: (payload: {
    fullName: string;
    email: string;
    phoneNumber?: string;
    password: string;
    confirmPassword?: string;
    communityId?: string;
    consentAccepted: boolean;
    honeypot?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    fieldErrors?: Record<string, string>;
    pendingVerificationEmail?: string;
    emailQueued?: boolean;
    devVerificationToken?: string;
    autoActivated?: boolean;
  }>;
  completeEmailVerification: (
    token: string
  ) => Promise<{ ok: boolean; error?: string; code?: string; purpose?: string }>;
  resendVerificationEmail: (
    email: string,
    purpose?: 'verify_email' | 'join_community'
  ) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    emailQueued?: boolean;
    devVerificationToken?: string;
  }>;
  loginVisitor: (
    email: string,
    password: string,
    honeypot?: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    fieldErrors?: Record<string, string>;
  }>;
  adminLoginVisitor: (
    email: string,
    password: string,
    honeypot?: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    fieldErrors?: Record<string, string>;
  }>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
  }>;
  forgotPassword: (email: string) => Promise<{
    ok: boolean;
    error?: string;
    message?: string;
    emailQueued?: boolean;
    devResetToken?: string;
  }>;
  resetPassword: (
    token: string,
    newPassword: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    fieldErrors?: Record<string, string>;
  }>;
  refreshAdminData: () => Promise<void>;
  refreshCommunityData: () => Promise<void>;

  // Community-scoped collections
  communityItems: ItemReport[];
  communityDropOffPoints: DropOffPoint[];
  communityClaims: Claim[];
  communityThreads: MessageThread[];
  communityNotifications: NotificationItem[];
  communityModerationCases: ModerationCase[];
  communityAuditLogs: AuditLogEntry[];
  communitySavedSearches: SavedSearch[];
  allMatchesForUser: MatchSuggestion[];
  unreadNotificationCount: number;
  unreadMessageCount: number;
  allMessages: ChatMessage[];
  allDropOffPoints: DropOffPoint[];

  // Core workflows
  createItemReport: (payload: CreateItemPayload) => {
    ok: boolean;
    error?: string;
    item?: ItemReport;
    matches: MatchSuggestion[];
  };
  updateItemStatus: (itemId: string, status: ItemStatus, note?: string) => void;
  deleteItemReport: (itemId: string) => { ok: boolean; error?: string };
  renewItemReport: (itemId: string) => void;
  dismissMatch: (lostId: string, foundId: string) => void;
  addSavedSearch: (query: string, typeFilter: 'all' | ItemType, categoryFilter: 'all' | ItemCategory) => void;
  removeSavedSearch: (id: string) => void;

  // Claims & Handover
  submitClaim: (payload: {
    itemId: string;
    answerToQuestion: string;
    uniqueIdentifierDesc: string;
    proofFileName?: string;
  }) => { ok: boolean; error?: string; claim?: Claim; threadId?: string };
  decideClaim: (
    claimId: string,
    decision: 'approve' | 'reject' | 'escalate' | 'request_more',
    reason?: string
  ) => { ok: boolean; error?: string };
  cancelClaim: (claimId: string) => void;
  scheduleHandover: (claimId: string, place: string, dateTime: string) => void;
  confirmHandover: (claimId: string) => void;
  disputeHandover: (itemId: string, reason: string) => void;

  // Messaging
  sendMessage: (threadId: string, text: string) => { ok: boolean; error?: string; warning?: string };
  reportMessage: (messageId: string, reason: string) => void;
  toggleBlockUser: (targetUserId: string) => Promise<{ ok: boolean; error?: string }>;

  // Trust & Flagging
  flagObject: (
    targetType: 'item' | 'claim' | 'user',
    targetId: string,
    targetTitle: string,
    reason: string
  ) => { ok: boolean; error?: string };

  // Notifications & Profile (Module 2 — Real API-backed)
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  blockedUsers: PublicUser[];
  userHistory: UserHistory | null;
  updateProfile: (payload: {
    displayName?: string;
    titleOrUnit?: string;
    avatarUrl?: string | null;
  }) => Promise<{ ok: boolean; error?: string; fieldErrors?: Record<string, string> }>;
  updateNotificationPrefs: (
    prefs: NotificationPreferences
  ) => Promise<{ ok: boolean; error?: string }>;
  recordConsent: (version: string) => Promise<{ ok: boolean; error?: string }>;
  loadBlockedUsers: () => Promise<void>;
  loadUserHistory: () => Promise<void>;
  exportPersonalData: () => Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }>;
  cancelAccountDeletion: () => Promise<{ ok: boolean; error?: string }>;
  addSecondaryCommunityEmail: (
    email: string,
    communityId?: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    pendingEmail?: string;
    devVerificationToken?: string;
  }>;
  requestAccountDeletion: (reason?: string) => Promise<{
    ok: boolean;
    message: string;
    deletionScheduledFor?: string;
  }>;

  // Admin & Super Admin
  confirmDropOffCustody: (itemId: string) => void;
  verifyIdAtDeskAndReturn: (itemId: string, reason: string) => void;
  adminHideOrRemoveItem: (itemId: string, action: 'hide' | 'remove' | 'reopen', reason: string) => void;
  adminResolveModerationCase: (caseId: string, action: 'actioned' | 'dismissed', note: string) => void;
  adminToggleUserSuspension: (userId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  adminApproveUser: (userId: string) => Promise<{ ok: boolean; error?: string }>;
  adminWarnUser: (userId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  superAdminLockAccount: (userId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  adminChangeUserRole: (
    userId: string,
    role: 'member' | 'admin',
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
  adminSaveDropOffPoint: (point: Omit<DropOffPoint, 'id' | 'communityId'> & { id?: string }) => void;
  adminToggleDropOffActive: (pointId: string) => void;
  adminUpdateCommunitySettings: (
    settings: Community['settings'],
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
  superAdminCreateCommunity: (payload: {
    name: string;
    shortName: string;
    type: CommunityType;
    allowedDomains: string[];
    zones: string[];
    initialAdminEmail?: string;
    initialAdminName?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    community?: Community;
    invitedAdminEmail?: string;
    devInviteToken?: string;
  }>;
  superAdminUpdateCommunity: (
    communityId: string,
    payload: {
      name?: string;
      shortName?: string;
      status?: 'active' | 'suspended' | 'archived';
      allowedDomains?: string[];
      zones?: string[];
      reason?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;

  toast: string | null;
  showToast: (msg: string) => void;
}

const FindItContext = createContext<FindItContextValue | null>(null);

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      return {
        ...parsed,
        // Always start unauthenticated on fresh project open so the Login Page is the first page
        currentUserId: null,
      };
    }
  } catch {
    // Ignore parse error and reset to seed data
  }
  return {
    communities: [],
    dropOffPoints: INITIAL_DROPOFF_POINTS,
    users: INITIAL_USERS,
    currentUserId: null,
    items: INITIAL_ITEMS,
    claims: INITIAL_CLAIMS,
    threads: INITIAL_THREADS,
    messages: INITIAL_MESSAGES,
    notifications: INITIAL_NOTIFICATIONS,
    moderationCases: INITIAL_MODERATION_CASES,
    auditLogs: [],
    savedSearches: INITIAL_SAVED_SEARCHES,
    dismissedMatchKeys: [],
  };
}

export const FindItProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [screen, setScreenState] = useState<ScreenId>('landing');
  const [selectedItemId, setSelectedItemId] = useState<string | null>('item-101');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>('thread-1');
  const [toast, setToast] = useState<string | null>(null);

  // Module 1 backend-sourced state (strictly authenticated via HttpOnly refresh cookie + JWT)
  const [communities, setCommunities] = useState<Community[]>([]);
  const [allCommunities, setAllCommunities] = useState<Community[]>([]);
  const [accessibleCommunities, setAccessibleCommunities] = useState<Community[]>([]);
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [activeCommunityState, setActiveCommunityState] = useState<Community | null>(null);
  const [communityMembers, setCommunityMembers] = useState<CommunityMember[]>([]);
  const [backendAuditLogs, setBackendAuditLogs] = useState<AuditLogEntry[]>([]);
  const [backendItems, setBackendItems] = useState<ItemReport[] | null>(null);
  const [backendDropOffPoints, setBackendDropOffPoints] = useState<DropOffPoint[] | null>(null);
  const [backendClaims, setBackendClaims] = useState<Claim[] | null>(null);
  const [backendThreads, setBackendThreads] = useState<MessageThread[] | null>(null);
  const [backendNotifications, setBackendNotifications] = useState<NotificationItem[] | null>(null);
  const [backendModerationCases, setBackendModerationCases] = useState<ModerationCase[] | null>(
    null
  );
  const [backendSavedSearches, setBackendSavedSearches] = useState<SavedSearch[] | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [communitiesLoading, setCommunitiesLoading] = useState<boolean>(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [pendingUrlAction, setPendingUrlAction] = useState<PendingUrlAction | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<PublicUser[]>([]);
  const [userHistory, setUserHistory] = useState<UserHistory | null>(null);

  const clearPendingUrlAction = useCallback(() => {
    setPendingUrlAction(null);
  }, []);

  const resolvePostAuthScreen = useCallback((user: User): ScreenId => {
    const isAdmin = user.role === 'admin' || user.role === 'super_admin';
    try {
      const saved = sessionStorage.getItem(RETURN_SCREEN_KEY) as ScreenId | null;
      sessionStorage.removeItem(RETURN_SCREEN_KEY);
      const allowed: ScreenId[] = [
        'user-panel',
        'feed',
        'map',
        'report',
        'detail',
        'messages',
        'my-items',
        'notifications',
        'profile',
        ...(isAdmin ? (['admin'] as ScreenId[]) : []),
      ];
      if (saved && allowed.includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore sessionStorage errors
    }
    return isAdmin ? 'admin' : 'user-panel';
  }, []);

  const setScreen = useCallback((nextScreen: ScreenId) => {
    setScreenState(nextScreen);
    if (typeof window !== 'undefined') {
      const targetHash = `#/${nextScreen}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const parseHash = (hash: string) => {
      const cleaned = hash.replace(/^#\/?/, '');
      const [rawRoute, rawQuery] = cleaned.split('?');
      const params = new URLSearchParams(rawQuery || '');
      const token = params.get('token')?.trim() || '';

      if (rawRoute === 'verify-email' && token) {
        setPendingUrlAction({ type: 'verify-email', token });
        setScreenState('login');
        return;
      }
      if (rawRoute === 'reset-password' && token) {
        setPendingUrlAction({ type: 'reset-password', token });
        setScreenState('login');
        return;
      }

      const validScreens: ScreenId[] = [
        'landing',
        'login',
        'user-panel',
        'feed',
        'map',
        'report',
        'detail',
        'messages',
        'my-items',
        'notifications',
        'profile',
        'admin',
      ];
      if (validScreens.includes(rawRoute as ScreenId)) {
        setScreenState(rawRoute as ScreenId);
      }
    };

    if (!window.location.hash || window.location.hash === '#/' || window.location.hash === '#') {
      window.history.replaceState(null, '', '#/landing');
    } else {
      parseHash(window.location.hash);
    }

    const handleHashChange = () => parseHash(window.location.hash);
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      try {
        const currentHash = window.location.hash.replace(/^#\/?/, '').split('?')[0];
        if (currentHash && currentHash !== 'login' && currentHash !== 'landing') {
          sessionStorage.setItem(RETURN_SCREEN_KEY, currentHash);
        }
      } catch {
        // Ignore sessionStorage errors
      }
      setAccessToken(null);
      setCurrentUser(null);
      setAccessibleCommunities([]);
      setMemberships([]);
      setAllCommunities([]);
      setCommunityMembers([]);
      setBackendAuditLogs([]);
      setBlockedUsers([]);
      setUserHistory(null);
      clearBackendCommunityData();
      setScreenState('login');
      showToast('Your session expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [showToast]);

  const loadCommunities = useCallback(async () => {
    setCommunitiesLoading(true);
    try {
      const list = await communitiesApi.listPublic();
      setCommunities(list);
      setActiveCommunityState((prev) => {
        if (prev && list.some((c) => c.id === prev.id)) {
          return list.find((c) => c.id === prev.id) ?? prev;
        }
        return list[0] ?? null;
      });
      setBackendError(null);
    } catch (err) {
      setBackendError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach FindIt backend service. Ensure the API server is running.'
      );
    } finally {
      setCommunitiesLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await loadCommunities();
      try {
        const res = await authApi.refresh();
        if (!active) return;
        setCurrentUser(res.data.user);
        setActiveCommunityState(res.data.activeCommunity);
        setAccessibleCommunities(res.data.accessibleCommunities);
        setMemberships(res.data.memberships);
        setBackendError(null);
      } catch {
        if (!active) return;
        setAccessToken(null);
        setCurrentUser(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadCommunities]);

  const activeCommunity = activeCommunityState || communities[0] || EMPTY_COMMUNITY;

  const clearBackendCommunityData = useCallback(() => {
    setBackendItems(null);
    setBackendDropOffPoints(null);
    setBackendClaims(null);
    setBackendThreads(null);
    setBackendNotifications(null);
    setBackendModerationCases(null);
    setBackendSavedSearches(null);
  }, []);

  const refreshCommunityData = useCallback(async () => {
    if (!currentUser || !activeCommunity.id || !MONGO_ID_RE.test(activeCommunity.id)) {
      clearBackendCommunityData();
      return;
    }

    const isAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';
    const [
      feedItemsRes,
      myItemsRes,
      dropOffRes,
      claimsRes,
      threadsRes,
      notifsRes,
      savedRes,
      modRes,
    ] = await Promise.allSettled([
      itemsApi.list({ limit: 50 }),
      itemsApi.list({ mine: true, limit: 50 }),
      dropOffPointsApi.list(false),
      claimsApi.list(),
      messagesApi.listThreads(),
      notificationsApi.list(50),
      discoveryApi.listSavedSearches(),
      isAdmin ? moderationApi.listCases() : Promise.resolve([]),
    ]);

    if (feedItemsRes.status === 'fulfilled' || myItemsRes.status === 'fulfilled') {
      const merged = new Map<string, ItemReport>();
      for (const res of [feedItemsRes, myItemsRes]) {
        if (res.status === 'fulfilled') {
          for (const dto of res.value.items) {
            merged.set(dto.id, mapApiItemToItemReport(dto));
          }
        }
      }
      setBackendItems(
        Array.from(merged.values()).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        )
      );
    }

    if (dropOffRes.status === 'fulfilled') {
      setBackendDropOffPoints(dropOffRes.value);
    }

    if (claimsRes.status === 'fulfilled') {
      setBackendClaims(
        claimsRes.value.map((c) => ({
          id: c.id,
          communityId: c.communityId,
          itemId: c.itemId,
          finderId: c.finderId,
          claimantId: c.claimantId,
          claimantDisplayName: c.claimantDisplayName,
          answerToQuestion: c.answerToQuestion ?? '',
          uniqueIdentifierDesc: c.uniqueIdentifierDesc ?? '',
          status: (c.status === 'Needs More Proof' ? 'Requested' : c.status) as ClaimStatus,
          resubmitCount: c.resubmissionCount,
          decisionReason: c.decisionReason ?? undefined,
          scheduledHandover:
            c.handoverPlace && c.handoverTime
              ? {
                  place: c.handoverPlace,
                  dateTime: c.handoverTime,
                  proposedBy: '',
                }
              : undefined,
          finderConfirmedHandover: c.finderConfirmedHandover,
          ownerConfirmedHandover: c.ownerConfirmedHandover,
          threadId: c.threadId ?? undefined,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        }))
      );
    }

    if (threadsRes.status === 'fulfilled') {
      setBackendThreads(
        threadsRes.value.map((t) => ({
          id: t.id,
          communityId: t.communityId,
          itemId: t.itemId,
          itemCode: t.itemCode,
          itemTitle: t.itemTitle,
          claimId: t.claimId,
          finderId: t.finderId,
          finderDisplayName: t.finderDisplayName,
          claimantId: t.claimantId,
          claimantDisplayName: t.claimantDisplayName,
          adminEscalated: t.adminEscalated,
          closed: t.closed,
          unreadCount: 0,
          lastMessageAt: t.lastMessageAt,
          updatedAt: t.lastMessageAt,
        }))
      );
    }

    if (notifsRes.status === 'fulfilled') {
      setBackendNotifications(
        notifsRes.value.notifications.map((n) => ({
          id: n.id,
          communityId: n.communityId,
          userId: currentUser.id,
          category: n.category === 'moderation' ? 'status' : n.category,
          title: n.title,
          body: n.body,
          itemId: n.itemId ?? undefined,
          threadId: n.threadId ?? undefined,
          read: n.read,
          createdAt: n.createdAt,
        }))
      );
    }

    if (savedRes.status === 'fulfilled') {
      setBackendSavedSearches(savedRes.value);
    }

    if (isAdmin && modRes.status === 'fulfilled') {
      setBackendModerationCases(
        modRes.value.map((m) => ({
          id: m.id,
          communityId: activeCommunity.id,
          targetType: m.targetType as ModerationCase['targetType'],
          targetId: m.targetId,
          targetTitle: m.targetTitle,
          reporterDisplayName: m.reporterDisplayName,
          reason: m.reason,
          status: m.status as ModerationCase['status'],
          resolutionNote: m.resolutionNote ?? undefined,
          createdAt: m.createdAt,
        }))
      );
    }
  }, [currentUser, activeCommunity.id, clearBackendCommunityData]);

  useEffect(() => {
    void refreshCommunityData();
  }, [refreshCommunityData]);

  const refreshAdminData = useCallback(async () => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'super_admin')) {
      setCommunityMembers([]);
      setBackendAuditLogs([]);
      setAllCommunities([]);
      setBlockedUsers([]);
      setUserHistory(null);
      setAdminError(null);
      return;
    }
    if (!activeCommunity.id) return;
    try {
      const requests: [
        Promise<CommunityMember[]>,
        Promise<AuditLogEntry[]>,
        Promise<Community[]> | null,
      ] = [
        communitiesApi.listMembers(activeCommunity.id),
        communitiesApi.listAuditLogs(activeCommunity.id, 50),
        currentUser.role === 'super_admin' ? communitiesApi.listAll(true) : null,
      ];
      const [members, logs, superAll] = await Promise.all([
        requests[0],
        requests[1],
        requests[2] ?? Promise.resolve([]),
      ]);
      setCommunityMembers(members);
      setBackendAuditLogs(logs);
      if (currentUser.role === 'super_admin') {
        setAllCommunities(superAll);
      }
      setAdminError(null);
    } catch (err) {
      setAdminError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load administrator data from backend.'
      );
    }
  }, [currentUser, activeCommunity.id]);

  useEffect(() => {
    void refreshAdminData();
  }, [refreshAdminData]);

  const appendAudit = (
    draft: PersistedState,
    entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
  ): AuditLogEntry[] => {
    const newLog: AuditLogEntry = {
      ...entry,
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    return [newLog, ...draft.auditLogs];
  };

  const openItemDetail = (itemId: string) => {
    setSelectedItemId(itemId);
    setScreen('detail');
  };

  const openMessageThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t)),
    }));
    setScreen('messages');
  };

  const switchCommunity: FindItContextValue['switchCommunity'] = async (communityId) => {
    if (!currentUser) return { ok: false, error: 'Authentication required.' };
    try {
      const res = await authApi.switchCommunity(communityId);
      setCurrentUser(res.data.user);
      setActiveCommunityState(res.data.activeCommunity);
      setAccessibleCommunities(res.data.accessibleCommunities);
      setMemberships(res.data.memberships);
      showToast(`Switched workspace to ${res.data.activeCommunity.shortName}`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to switch community.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const logout = async () => {
    await authApi.logout();
    setAccessToken(null);
    setCurrentUser(null);
    setAccessibleCommunities([]);
    setMemberships([]);
    setAllCommunities([]);
    setCommunityMembers([]);
    setBackendAuditLogs([]);
    setBlockedUsers([]);
    setUserHistory(null);
    clearBackendCommunityData();
    try {
      sessionStorage.removeItem(RETURN_SCREEN_KEY);
    } catch {
      // Ignore sessionStorage errors
    }
    setScreen('login');
    showToast('Signed out securely. Session invalidated.');
  };

  const logoutAll = async () => {
    await authApi.logoutAll();
    setAccessToken(null);
    setCurrentUser(null);
    setAccessibleCommunities([]);
    setMemberships([]);
    setAllCommunities([]);
    setCommunityMembers([]);
    setBackendAuditLogs([]);
    setBlockedUsers([]);
    setUserHistory(null);
    clearBackendCommunityData();
    try {
      sessionStorage.removeItem(RETURN_SCREEN_KEY);
    } catch {
      // Ignore sessionStorage errors
    }
    setScreen('login');
    showToast('Signed out of all active devices.');
  };

  const registerVisitor: FindItContextValue['registerVisitor'] = async ({
    fullName,
    email,
    phoneNumber,
    password,
    confirmPassword,
    communityId,
    consentAccepted,
    honeypot,
  }) => {
    try {
      const res = await authApi.register({
        fullName,
        email,
        phoneNumber,
        password,
        confirmPassword,
        communityId,
        consentAccepted,
        honeypot,
      });
      if (
        res.data.autoActivated &&
        res.data.user &&
        res.data.activeCommunity &&
        res.data.accessibleCommunities &&
        res.data.memberships
      ) {
        setCurrentUser(res.data.user);
        setActiveCommunityState(res.data.activeCommunity);
        setAccessibleCommunities(res.data.accessibleCommunities);
        setMemberships(res.data.memberships);
        await loadCommunities();
        setScreen(resolvePostAuthScreen(res.data.user));
        showToast(`Welcome to FindIt, ${res.data.user.displayName}! Your account is active.`);
        return {
          ok: true,
          autoActivated: true,
        };
      }
      return {
        ok: true,
        pendingVerificationEmail: res.data.pendingVerificationEmail,
        emailQueued: res.data.emailQueued,
        devVerificationToken: res.meta.devVerificationToken,
      };
    } catch (err) {
      if (err instanceof ApiClientError) {
        const details = err.details as { pendingVerificationEmail?: string } | undefined;
        return {
          ok: false,
          error: err.message,
          code: err.code,
          fieldErrors: extractFieldErrors(err.details),
          pendingVerificationEmail: details?.pendingVerificationEmail,
        };
      }
      return { ok: false, error: 'Registration failed. Please try again.' };
    }
  };

  const completeEmailVerification: FindItContextValue['completeEmailVerification'] = async (
    token
  ) => {
    try {
      const res = await authApi.verifyEmail(token);
      setCurrentUser(res.data.user);
      setActiveCommunityState(res.data.activeCommunity);
      setAccessibleCommunities(res.data.accessibleCommunities);
      setMemberships(res.data.memberships);
      await loadCommunities();
      if (res.data.purpose === 'verify_email') {
        setScreen(resolvePostAuthScreen(res.data.user));
      }
      showToast(
        res.data.purpose === 'join_community'
          ? `Joined ${res.data.activeCommunity.name}!`
          : `Welcome to FindIt, ${res.data.user.displayName}! Your community account is active.`
      );
      return { ok: true, purpose: res.data.purpose };
    } catch (err) {
      if (err instanceof ApiClientError) {
        return { ok: false, error: err.message, code: err.code };
      }
      return { ok: false, error: 'Verification failed. Please request a new link.' };
    }
  };

  const resendVerificationEmail: FindItContextValue['resendVerificationEmail'] = async (
    email,
    purpose = 'verify_email'
  ) => {
    try {
      const res = await authApi.resendVerification(email, purpose);
      showToast(
        res.data.emailQueued
          ? 'Mail service is temporarily busy. Your verification email is queued for retry.'
          : 'Verification email sent. Please check your inbox.'
      );
      return {
        ok: true,
        emailQueued: res.data.emailQueued,
        devVerificationToken: res.meta.devVerificationToken,
      };
    } catch (err) {
      if (err instanceof ApiClientError) {
        return { ok: false, error: err.message, code: err.code };
      }
      return { ok: false, error: 'Unable to resend verification email.' };
    }
  };

  const loginVisitor: FindItContextValue['loginVisitor'] = async (email, password, honeypot) => {
    try {
      const res = await authApi.login({ email, password, honeypot });
      setCurrentUser(res.data.user);
      setActiveCommunityState(res.data.activeCommunity);
      setAccessibleCommunities(res.data.accessibleCommunities);
      setMemberships(res.data.memberships);
      setScreen(resolvePostAuthScreen(res.data.user));
      showToast(`Signed in as ${res.data.user.displayName}`);
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiClientError) {
        return {
          ok: false,
          error: err.message,
          code: err.code,
          fieldErrors: extractFieldErrors(err.details),
        };
      }
      return { ok: false, error: 'Unable to sign in.' };
    }
  };

  const adminLoginVisitor: FindItContextValue['adminLoginVisitor'] = async (
    email,
    password,
    honeypot
  ) => {
    try {
      const res = await authApi.adminLogin({ email, password, honeypot });
      setCurrentUser(res.data.user);
      setActiveCommunityState(res.data.activeCommunity);
      setAccessibleCommunities(res.data.accessibleCommunities);
      setMemberships(res.data.memberships);
      setScreen('admin');
      showToast(
        res.data.user.mustChangePassword
          ? 'Please change your initial password to continue.'
          : `Admin session started for ${res.data.user.displayName}`
      );
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiClientError) {
        return {
          ok: false,
          error: err.message,
          code: err.code,
          fieldErrors: extractFieldErrors(err.details),
        };
      }
      return { ok: false, error: 'Unable to sign in to Admin Portal.' };
    }
  };

  const changePassword: FindItContextValue['changePassword'] = async (
    currentPassword,
    newPassword,
    confirmPassword
  ) => {
    try {
      const res = await authApi.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentUser(res.data.user);
      if (res.data.user.role === 'admin' || res.data.user.role === 'super_admin') {
        setScreen('admin');
      }
      showToast('Password updated successfully.');
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiClientError) {
        return { ok: false, error: err.message, code: err.code };
      }
      return { ok: false, error: 'Unable to change password.' };
    }
  };

  const forgotPassword: FindItContextValue['forgotPassword'] = async (email) => {
    try {
      const res = await authApi.forgotPassword(email);
      return {
        ok: true,
        message: res.data.message,
        emailQueued: res.data.emailQueued,
        devResetToken: res.meta.devResetToken,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof ApiClientError ? err.message : 'Unable to request password reset.',
      };
    }
  };

  const resetPassword: FindItContextValue['resetPassword'] = async (token, newPassword) => {
    try {
      await authApi.resetPassword(token, newPassword);
      showToast('Password reset successfully. Please sign in with your new password.');
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiClientError) {
        return {
          ok: false,
          error: err.message,
          code: err.code,
          fieldErrors: extractFieldErrors(err.details),
        };
      }
      return { ok: false, error: 'Unable to reset password.' };
    }
  };

  const matchesActiveCommunity = useCallback(
    (cid: string) => cid === activeCommunity.id || (activeCommunity.slug ? cid === activeCommunity.slug : false),
    [activeCommunity.id, activeCommunity.slug]
  );

  // Multi-tenant isolation filter: prefer live MongoDB records when authenticated
  const communityItems = useMemo(
    () =>
      backendItems !== null
        ? backendItems.filter((i) => matchesActiveCommunity(i.communityId))
        : state.items.filter((i) => matchesActiveCommunity(i.communityId)),
    [backendItems, state.items, matchesActiveCommunity]
  );

  const communityDropOffPoints = useMemo(
    () =>
      backendDropOffPoints !== null
        ? backendDropOffPoints.filter((d) => matchesActiveCommunity(d.communityId))
        : state.dropOffPoints.filter((d) => matchesActiveCommunity(d.communityId)),
    [backendDropOffPoints, state.dropOffPoints, matchesActiveCommunity]
  );

  const communityClaims = useMemo(
    () =>
      backendClaims !== null
        ? backendClaims.filter((c) => matchesActiveCommunity(c.communityId))
        : state.claims.filter((c) => matchesActiveCommunity(c.communityId)),
    [backendClaims, state.claims, matchesActiveCommunity]
  );

  const communityThreads = useMemo(() => {
    if (!currentUser) return [];
    const source = backendThreads !== null ? backendThreads : state.threads;
    return source.filter((t) => {
      if (!matchesActiveCommunity(t.communityId)) return false;
      if (currentUser.role === 'admin' || currentUser.role === 'super_admin') {
        return t.finderId === currentUser.id || t.claimantId === currentUser.id || t.adminEscalated;
      }
      return t.finderId === currentUser.id || t.claimantId === currentUser.id;
    });
  }, [backendThreads, state.threads, matchesActiveCommunity, currentUser]);

  const communityNotifications = useMemo(() => {
    if (!currentUser) return [];
    const source = backendNotifications !== null ? backendNotifications : state.notifications;
    return source.filter(
      (n) =>
        matchesActiveCommunity(n.communityId) &&
        (n.userId === currentUser.id || currentUser.role !== 'member')
    );
  }, [backendNotifications, state.notifications, matchesActiveCommunity, currentUser]);

  const communityModerationCases = useMemo(
    () =>
      backendModerationCases !== null
        ? backendModerationCases.filter((m) => matchesActiveCommunity(m.communityId))
        : state.moderationCases.filter((m) => matchesActiveCommunity(m.communityId)),
    [backendModerationCases, state.moderationCases, matchesActiveCommunity]
  );

  // Strictly backend-persisted audit logs (no mock fallback)
  const communityAuditLogs = backendAuditLogs;

  const communitySavedSearches = useMemo(
    () =>
      backendSavedSearches !== null
        ? backendSavedSearches.filter((s) => matchesActiveCommunity(s.communityId))
        : state.savedSearches.filter((s) => matchesActiveCommunity(s.communityId)),
    [backendSavedSearches, state.savedSearches, matchesActiveCommunity]
  );

  const allMatchesForUser = useMemo(() => {
    if (!currentUser) return [];
    const myLost = communityItems.filter(
      (i) =>
        i.type === 'lost' &&
        i.reporterId === currentUser.id &&
        !['Returned', 'Closed', 'Removed', 'Expired'].includes(i.status)
    );
    const seenPairs = new Set<string>();
    const results: MatchSuggestion[] = [];
    for (const lost of myLost) {
      const candidates = findCandidateMatches(lost, communityItems, state.dismissedMatchKeys);
      for (const c of candidates) {
        const key = `${c.lostItem.id}::${c.foundItem.id}`;
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          results.push(c);
        }
      }
    }
    return results.sort((a, b) => b.score - a.score);
  }, [communityItems, currentUser, state.dismissedMatchKeys]);

  const unreadNotificationCount = useMemo(
    () => communityNotifications.filter((n) => !n.read).length,
    [communityNotifications]
  );

  const unreadMessageCount = useMemo(
    () => communityThreads.reduce((acc, t) => acc + t.unreadCount, 0),
    [communityThreads]
  );

  const createItemReport: FindItContextValue['createItemReport'] = (payload) => {
    if (!currentUser) return { ok: false, error: 'Authentication required.', matches: [] };

    const nowIso = new Date().toISOString();
    const resolvedZone = payload.locationZone || activeCommunity.zones[0] || 'Main Campus';
    const resolvedTitle = payload.title.trim() || `Untitled ${payload.type === 'lost' ? 'Lost' : 'Found'} Item`;
    const resolvedDescription = payload.publicDescription.trim() || 'No description provided.';
    const resolvedDate = payload.dateOccurred || nowIso;

    const expiryDate = new Date(
      Date.now() + activeCommunity.settings.expiryDays * 24 * 60 * 60 * 1000
    ).toISOString();
    const zoneCoords: Record<string, { xPct: number; yPct: number }> = {
      'Science Library': { xPct: 26, yPct: 24 },
      'Student Union': { xPct: 44, yPct: 62 },
      'Engineering Quad': { xPct: 62, yPct: 38 },
      'Athletic Center': { xPct: 80, yPct: 68 },
      'North Dining Commons': { xPct: 54, yPct: 20 },
    };
    const baseCoord = zoneCoords[resolvedZone] || {
      xPct: 35 + Math.floor(Math.random() * 30),
      yPct: 30 + Math.floor(Math.random() * 40),
    };

    const sensitive = isSensitiveCategory(payload.category);
    const initialStatus: ItemStatus =
      payload.type === 'lost'
        ? 'Reported'
        : payload.storageMethod === 'drop_off'
        ? 'At Drop-off Point'
        : 'Posted';

    const defaultFallbackPhoto =
      payload.category.includes('Laptop')
        ? ASSET_IMAGES.macbook
        : payload.category.includes('Bottle')
        ? ASSET_IMAGES.bottle
        : payload.category.includes('Key')
        ? ASSET_IMAGES.keys
        : payload.category.includes('Wallet')
        ? ASSET_IMAGES.wallet
        : ASSET_IMAGES.headphones;

    const newItem: ItemReport = {
      id: `item-${Date.now()}`,
      code: `FI-${Math.floor(10000 + Math.random() * 89999)}`,
      communityId: activeCommunity.id,
      type: payload.type,
      title: resolvedTitle,
      category: payload.category,
      isSensitive: sensitive,
      publicDescription: resolvedDescription,
      privateIdentifyingDetail: payload.privateIdentifyingDetail?.trim(),
      verificationQuestion:
        payload.verificationQuestion?.trim() ||
        'Describe a unique hidden mark, accessory, or identifying detail.',
      dateOccurred: resolvedDate,
      locationZone: resolvedZone,
      approxDistanceKm: Number((0.2 + Math.random() * 2.2).toFixed(1)),
      fuzzedCoords: {
        xPct: Math.min(88, Math.max(12, baseCoord.xPct + (Math.random() * 4 - 2))),
        yPct: Math.min(84, Math.max(16, baseCoord.yPct + (Math.random() * 4 - 2))),
      },
      storageMethod: payload.storageMethod,
      dropOffPointId: payload.dropOffPointId,
      photos: payload.photos.length > 0 ? payload.photos : [defaultFallbackPhoto],
      exifStripped: true,
      reporterId: currentUser.id,
      reporterDisplayName: currentUser.displayName,
      status: initialStatus,
      adminVerified: false,
      flagCount: 0,
      flaggedBy: [],
      estimatedValue: payload.estimatedValue,
      statusHistory: [
        {
          status: initialStatus,
          timestamp: nowIso,
          actorName: currentUser.displayName,
          note: `${payload.type === 'lost' ? 'Lost' : 'Found'} report submitted (EXIF metadata stripped).`,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt: expiryDate,
    };

    const matches = findCandidateMatches(newItem, state.items, state.dismissedMatchKeys);
    const newNotifs: NotificationItem[] = matches.slice(0, 2).map((m, idx) => ({
      id: `notif-${Date.now()}-${idx}`,
      communityId: activeCommunity.id,
      userId: m.lostItem.reporterId,
      category: 'matches',
      title: `${m.score}% Match Detected: ${m.foundItem.title}`,
      body: `Potential match found in ${m.foundItem.locationZone}. Review details to submit an ownership claim.`,
      itemId: m.foundItem.id,
      read: false,
      createdAt: nowIso,
    }));

    setState((prev) => ({
      ...prev,
      items: [newItem, ...prev.items],
      notifications: [...newNotifs, ...prev.notifications],
    }));

    showToast(
      `Posted ${newItem.code} — EXIF stripped & checking ${activeCommunity.shortName} for matches.`
    );
    return { ok: true, item: newItem, matches };
  };

  const updateItemStatus = (itemId: string, status: ItemStatus, note?: string) => {
    if (!currentUser) return;
    if (MONGO_ID_RE.test(itemId)) {
      void itemsApi
        .updateStatus(itemId, status, { note })
        .then(() => {
          void refreshCommunityData();
          showToast(`Item status updated to ${status}`);
        })
        .catch((err) => {
          showToast(err instanceof ApiClientError ? err.message : 'Unable to update item status.');
        });
      return;
    }
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              status,
              updatedAt: nowIso,
              statusHistory: [
                ...item.statusHistory,
                {
                  status,
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: note || `Status updated to ${status}.`,
                },
              ],
            }
          : item
      ),
    }));
    showToast(`Item status updated to ${status}`);
  };

  const deleteItemReport: FindItContextValue['deleteItemReport'] = (itemId) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    if (MONGO_ID_RE.test(itemId)) {
      const target = communityItems.find((i) => i.id === itemId);
      if (!target) return { ok: false, error: 'Item not found.' };
      if (target.reporterId !== currentUser.id && currentUser.role === 'member') {
        return { ok: false, error: '403: Only the item owner or admin can remove this post.' };
      }
      setBackendItems((prev) => (prev ? prev.filter((i) => i.id !== itemId) : prev));
      void itemsApi
        .remove(itemId)
        .then(() => {
          void refreshCommunityData();
          showToast('Report removed from community feed.');
        })
        .catch((err) => {
          void refreshCommunityData();
          showToast(err instanceof ApiClientError ? err.message : 'Could not delete report.');
        });
      return { ok: true };
    }
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return { ok: false, error: 'Item not found.' };
    if (item.reporterId !== currentUser.id && currentUser.role === 'member') {
      return { ok: false, error: '403: Only the item owner or admin can remove this post.' };
    }
    const activeClaim = state.claims.find(
      (c) => c.itemId === itemId && ['Requested', 'Verified', 'Escalated'].includes(c.status)
    );
    if (activeClaim) {
      return {
        ok: false,
        error: 'Cannot delete a post while an ownership claim is active. Escalate or close via Admin.',
      };
    }
    setState((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== itemId),
    }));
    showToast('Report removed from community feed.');
    return { ok: true };
  };

  const renewItemReport = (itemId: string) => {
    if (MONGO_ID_RE.test(itemId)) {
      void itemsApi
        .renew(itemId)
        .then(() => {
          void refreshCommunityData();
          showToast('Report renewed for another community cycle.');
        })
        .catch((err) => {
          showToast(err instanceof ApiClientError ? err.message : 'Could not renew report.');
        });
      return;
    }
    const newExpiry = new Date(
      Date.now() + activeCommunity.settings.expiryDays * 24 * 60 * 60 * 1000
    ).toISOString();
    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId ? { ...i, expiresAt: newExpiry, updatedAt: new Date().toISOString() } : i
      ),
    }));
    showToast('Report renewed for another community cycle.');
  };

  const dismissMatch = (lostId: string, foundId: string) => {
    setState((prev) => ({
      ...prev,
      dismissedMatchKeys: [...prev.dismissedMatchKeys, `${lostId}::${foundId}`],
    }));
    showToast('Match suggestion dismissed.');
  };

  const addSavedSearch = (
    query: string,
    typeFilter: 'all' | ItemType,
    categoryFilter: 'all' | ItemCategory
  ) => {
    const newSaved: SavedSearch = {
      id: `saved-${Date.now()}`,
      communityId: activeCommunity.id,
      query: query.trim() || 'All matching items',
      typeFilter,
      categoryFilter,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      savedSearches: [newSaved, ...prev.savedSearches],
    }));
    showToast('Search alert saved! You will be notified on new matches.');
  };

  const removeSavedSearch = (id: string) => {
    setState((prev) => ({
      ...prev,
      savedSearches: prev.savedSearches.filter((s) => s.id !== id),
    }));
  };

  const submitClaim: FindItContextValue['submitClaim'] = ({
    itemId,
    answerToQuestion,
    uniqueIdentifierDesc,
    proofFileName,
  }) => {
    if (!currentUser) return { ok: false, error: 'Please sign in to claim an item.' };
    const item = state.items.find((i) => i.id === itemId && i.communityId === activeCommunity.id);
    if (!item) return { ok: false, error: 'Item not found in your community.' };
    if (item.reporterId === currentUser.id) {
      return { ok: false, error: 'You cannot claim your own post.' };
    }
    const existingActive = state.claims.find(
      (c) =>
        c.itemId === itemId &&
        c.claimantId === currentUser.id &&
        ['Requested', 'Verified', 'Escalated', 'On Hold'].includes(c.status)
    );
    if (existingActive) {
      return { ok: false, error: 'You already have an active claim on this item.' };
    }

    const nowIso = new Date().toISOString();
    const needsAutoAdmin = item.isSensitive || activeCommunity.type === 'public';
    const claimStatus = needsAutoAdmin ? 'Escalated' : 'Requested';

    const newClaim: Claim = {
      id: `claim-${Date.now()}`,
      communityId: activeCommunity.id,
      itemId,
      claimantId: currentUser.id,
      claimantDisplayName: currentUser.displayName,
      answerToQuestion: answerToQuestion.trim() || 'No verification answer provided.',
      uniqueIdentifierDesc: uniqueIdentifierDesc.trim() || 'No additional identifiers provided.',
      proofFileName,
      status: claimStatus,
      resubmitCount: 0,
      finderConfirmedHandover: false,
      ownerConfirmedHandover: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const newThread: MessageThread = {
      id: `thread-${Date.now()}`,
      communityId: activeCommunity.id,
      itemId,
      claimId: newClaim.id,
      finderId: item.reporterId,
      finderDisplayName: item.reporterDisplayName,
      claimantId: currentUser.id,
      claimantDisplayName: currentUser.displayName,
      adminEscalated: needsAutoAdmin,
      closed: false,
      unreadCount: 1,
      updatedAt: nowIso,
    };

    const welcomeMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      threadId: newThread.id,
      senderId: currentUser.id,
      senderDisplayName: currentUser.displayName,
      text: `Claim submitted for ${item.title}. Looking forward to verifying ownership safely.`,
      createdAt: nowIso,
    };

    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}`,
      communityId: activeCommunity.id,
      userId: item.reporterId,
      category: 'claims',
      title: `New Ownership Claim on ${item.code}`,
      body: `${currentUser.displayName} submitted verification answers for ${item.title}.`,
      itemId: item.id,
      read: false,
      createdAt: nowIso,
    };

    const modCase: ModerationCase[] = needsAutoAdmin
      ? [
          {
            id: `mod-${Date.now()}`,
            communityId: activeCommunity.id,
            targetType: 'claim',
            targetId: newClaim.id,
            targetTitle: `${item.title} (${item.code})`,
            reporterDisplayName: 'Sensitive / Public Trust Policy',
            reason: 'Admin approval mandatory before handover.',
            status: 'In Review',
            createdAt: nowIso,
          },
        ]
      : [];

    setState((prev) => ({
      ...prev,
      claims: [newClaim, ...prev.claims],
      threads: [newThread, ...prev.threads],
      messages: [...prev.messages, welcomeMsg],
      notifications: [newNotif, ...prev.notifications],
      moderationCases: [...modCase, ...prev.moderationCases],
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'Claim Requested',
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'Claim Requested',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: needsAutoAdmin
                    ? 'Claim submitted & queued for mandatory Admin verification.'
                    : 'Ownership claim submitted for finder review.',
                },
              ],
            }
          : i
      ),
    }));

    showToast(
      needsAutoAdmin
        ? 'Claim submitted & routed to Admin verification per sensitive item policy.'
        : 'Claim submitted! A masked chat thread has been opened.'
    );
    return { ok: true, claim: newClaim, threadId: newThread.id };
  };

  const decideClaim: FindItContextValue['decideClaim'] = (claimId, decision, reason) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    const claim = state.claims.find((c) => c.id === claimId);
    if (!claim) return { ok: false, error: 'Claim not found.' };
    const item = state.items.find((i) => i.id === claim.itemId);
    if (!item) return { ok: false, error: 'Item not found.' };

    const isAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';
    if (decision === 'approve' && (item.isSensitive || activeCommunity.type === 'public') && !isAdmin) {
      return {
        ok: false,
        error:
          'Sensitive items and public-community items require Admin approval or drop-off verification before reaching Claim Verified.',
      };
    }

    const nowIso = new Date().toISOString();
    setState((prev) => {
      let nextClaims = prev.claims.map((c) => {
        if (c.id === claimId) {
          const nextStatus: ClaimStatus =
            decision === 'approve'
              ? 'Verified'
              : decision === 'reject'
              ? 'Rejected'
              : decision === 'escalate'
              ? 'Escalated'
              : 'Requested';
          return { ...c, status: nextStatus, decisionReason: reason, updatedAt: nowIso };
        }
        // Atomic update: approving one claim puts competing claims on the same item On Hold (FR-CLAIM-06)
        if (decision === 'approve' && c.itemId === claim.itemId && c.status === 'Requested') {
          return { ...c, status: 'On Hold' as ClaimStatus, updatedAt: nowIso };
        }
        return c;
      });

      const nextItemStatus: ItemStatus =
        decision === 'approve'
          ? 'Claim Verified'
          : decision === 'reject'
          ? item.storageMethod === 'drop_off'
            ? 'At Drop-off Point'
            : 'Posted'
          : 'Claim Requested';

      const nextModCases =
        decision === 'escalate'
          ? [
              {
                id: `mod-${Date.now()}`,
                communityId: activeCommunity.id,
                targetType: 'claim' as const,
                targetId: claimId,
                targetTitle: `${item.title} (${item.code})`,
                reporterDisplayName: currentUser.displayName,
                reason: reason || 'Escalated for Admin ownership review.',
                status: 'In Review' as const,
                createdAt: nowIso,
              },
              ...prev.moderationCases,
            ]
          : prev.moderationCases;

      const notifTitle =
        decision === 'approve'
          ? `Claim Verified for ${item.code}`
          : decision === 'reject'
          ? `Claim Update on ${item.code}`
          : decision === 'escalate'
          ? `Claim Escalated to Admin on ${item.code}`
          : `More Proof Requested on ${item.code}`;

      const notif: NotificationItem = {
        id: `notif-${Date.now()}`,
        communityId: activeCommunity.id,
        userId: claim.claimantId,
        category: 'claims',
        title: notifTitle,
        body: reason || `Decision recorded by ${currentUser.displayName}.`,
        itemId: item.id,
        read: false,
        createdAt: nowIso,
      };

      const nextAudit = isAdmin
        ? appendAudit(prev, {
            communityId: activeCommunity.id,
            actorName: currentUser.displayName,
            actorRole: currentUser.role,
            action: `CLAIM_${decision.toUpperCase()}`,
            targetEntity: 'Claim',
            targetId: claimId,
            reason: reason || 'Reviewed proofs and verification answers.',
            details: `Admin decision on ${item.code}`,
          })
        : prev.auditLogs;

      return {
        ...prev,
        claims: nextClaims,
        moderationCases: nextModCases,
        notifications: [notif, ...prev.notifications],
        auditLogs: nextAudit,
        threads: prev.threads.map((t) =>
          t.claimId === claimId && decision === 'escalate' ? { ...t, adminEscalated: true } : t
        ),
        items: prev.items.map((i) =>
          i.id === item.id
            ? {
                ...i,
                status: nextItemStatus,
                updatedAt: nowIso,
                statusHistory: [
                  ...i.statusHistory,
                  {
                    status: nextItemStatus,
                    timestamp: nowIso,
                    actorName: currentUser.displayName,
                    note:
                      decision === 'approve'
                        ? 'Claim verified; ready to schedule handover.'
                        : decision === 'reject'
                        ? `Claim rejected: ${reason || 'Proof insufficient.'}`
                        : decision === 'escalate'
                        ? 'Claim escalated to Institution Admin.'
                        : `Additional proof requested: ${reason || 'Please clarify.'}`,
                  },
                ],
              }
            : i
        ),
      };
    });

    showToast(
      decision === 'approve'
        ? 'Claim verified! Masked chat is ready for handover scheduling.'
        : decision === 'escalate'
        ? 'Claim escalated to Institution Admin.'
        : 'Claim decision saved and claimant notified.'
    );
    return { ok: true };
  };

  const cancelClaim = (claimId: string) => {
    if (!currentUser) return;
    if (MONGO_ID_RE.test(claimId)) {
      void claimsApi
        .cancel(claimId)
        .then(() => {
          void refreshCommunityData();
          showToast('Claim cancelled. Item returned to available status.');
        })
        .catch((err) => {
          showToast(err instanceof ApiClientError ? err.message : 'Could not cancel claim.');
        });
      return;
    }
    const claim = state.claims.find((c) => c.id === claimId);
    if (!claim) return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      claims: prev.claims.map((c) =>
        c.id === claimId ? { ...c, status: 'Cancelled', updatedAt: nowIso } : c
      ),
      items: prev.items.map((i) =>
        i.id === claim.itemId
          ? {
              ...i,
              status: i.storageMethod === 'drop_off' ? 'At Drop-off Point' : 'Posted',
              updatedAt: nowIso,
            }
          : i
      ),
    }));
    showToast('Claim cancelled. Item returned to available status.');
  };

  const scheduleHandover = (claimId: string, place: string, dateTime: string) => {
    if (!currentUser) return;
    const claim = state.claims.find((c) => c.id === claimId);
    if (!claim) return;
    const nowIso = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      claims: prev.claims.map((c) =>
        c.id === claimId
          ? {
              ...c,
              scheduledHandover: { place, dateTime, proposedBy: currentUser.displayName },
              updatedAt: nowIso,
            }
          : c
      ),
      items: prev.items.map((i) =>
        i.id === claim.itemId
          ? {
              ...i,
              status: 'Handover Scheduled',
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'Handover Scheduled',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: `Handover proposed at ${place} (${dateTime}).`,
                },
              ],
            }
          : i
      ),
    }));
    showToast(`Handover scheduled at ${place}.`);
  };

  const confirmHandover = (claimId: string) => {
    if (!currentUser) return;
    const claim = state.claims.find((c) => c.id === claimId);
    if (!claim) return;
    const item = state.items.find((i) => i.id === claim.itemId);
    if (!item) return;

    const isFinder = item.reporterId === currentUser.id;
    const isAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';
    const nextFinder = claim.finderConfirmedHandover || isFinder || isAdmin;
    const nextOwner = claim.ownerConfirmedHandover || !isFinder || isAdmin;
    const bothConfirmed = nextFinder && nextOwner;
    const nextStatus: ItemStatus = bothConfirmed ? 'Returned' : 'Awaiting Confirmation';
    const nowIso = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      claims: prev.claims.map((c) =>
        c.id === claimId
          ? {
              ...c,
              finderConfirmedHandover: nextFinder,
              ownerConfirmedHandover: nextOwner,
              status: bothConfirmed ? 'Completed' : c.status,
              updatedAt: nowIso,
            }
          : c
      ),
      items: prev.items.map((i) =>
        i.id === item.id
          ? {
              ...i,
              status: nextStatus,
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: nextStatus,
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: bothConfirmed
                    ? 'Verified Return complete — both parties confirmed handover.'
                    : 'One party confirmed handover; awaiting confirmation from the other party.',
                },
              ],
            }
          : i
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: bothConfirmed ? 'ITEM_RETURNED' : 'HANDOVER_PARTIAL_CONFIRM',
        targetEntity: 'FoundReport',
        targetId: item.code,
        details: bothConfirmed
          ? 'Both parties/admin confirmed handover.'
          : 'Single-party handover confirmation recorded.',
      }),
    }));

    showToast(
      bothConfirmed
        ? 'Verified Return recorded! 7-day dispute window active.'
        : 'Handover confirmed by you — awaiting confirmation from the other party.'
    );
  };

  const disputeHandover = (itemId: string, reason: string) => {
    if (!currentUser) return;
    const cleanReason = reason.trim() || 'Handover disputed';
    const nowIso = new Date().toISOString();
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'Under Review',
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'Under Review',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: `Handover disputed: ${cleanReason}`,
                },
              ],
            }
          : i
      ),
      moderationCases: [
        {
          id: `mod-${Date.now()}`,
          communityId: activeCommunity.id,
          targetType: 'item',
          targetId: itemId,
          targetTitle: `${item.title} (${item.code})`,
          reporterDisplayName: currentUser.displayName,
          reason: `Disputed Handover: ${cleanReason}`,
          status: 'Open',
          createdAt: nowIso,
        },
        ...prev.moderationCases,
      ],
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'DISPUTE_OPENED',
        targetEntity: 'FoundReport',
        targetId: item.code,
        reason: cleanReason,
        details: 'Item reopened to Under Review and escalated to Admin Queue.',
      }),
    }));
    showToast('Dispute logged. Item moved to Under Review and added to Admin Queue.');
  };

  const sendMessage: FindItContextValue['sendMessage'] = (threadId, text) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    const thread = state.threads.find((t) => t.id === threadId);
    if (!thread || thread.closed) {
      return { ok: false, error: 'This conversation thread is closed.' };
    }
    const otherId = thread.finderId === currentUser.id ? thread.claimantId : thread.finderId;
    const otherUser = state.users.find((u) => u.id === otherId);
    if (
      currentUser.blockedUserIds.includes(otherId) ||
      otherUser?.blockedUserIds.includes(currentUser.id)
    ) {
      return { ok: false, error: 'Messaging is disabled because one party blocked the other.' };
    }

    const msgText = text.trim() || ' ';
    const flaggedPattern = detectUnsafeMessagePattern(msgText);
    const nowIso = new Date().toISOString();
    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      threadId,
      senderId: currentUser.id,
      senderDisplayName: currentUser.displayName,
      text: msgText,
      flaggedPattern,
      createdAt: nowIso,
    };

    setState((prev) => ({
      ...prev,
      messages: [...prev.messages, newMsg],
      threads: prev.threads.map((t) => (t.id === threadId ? { ...t, updatedAt: nowIso } : t)),
    }));

    return {
      ok: true,
      warning:
        flaggedPattern === 'phone'
          ? 'Safety warning: phone numbers detected. Keep handovers inside FindIt masked chat.'
          : flaggedPattern === 'link'
          ? 'Safety warning: external link detected. Avoid clicking unverified URLs.'
          : undefined,
    };
  };

  const reportMessage = (messageId: string, reason: string) => {
    if (!currentUser) return;
    const msg = state.messages.find((m) => m.id === messageId);
    if (!msg) return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === messageId ? { ...m, reported: true } : m)),
      moderationCases: [
        {
          id: `mod-${Date.now()}`,
          communityId: activeCommunity.id,
          targetType: 'message',
          targetId: messageId,
          targetTitle: `Message from ${msg.senderDisplayName}`,
          reporterDisplayName: currentUser.displayName,
          reason,
          status: 'Open',
          createdAt: nowIso,
        },
        ...prev.moderationCases,
      ],
    }));
    showToast('Message reported to Community Admin for safety review.');
  };

  const toggleBlockUser: FindItContextValue['toggleBlockUser'] = async (targetUserId) => {
    if (!currentUser) return { ok: false, error: 'Authentication required.' };
    const isBlocked = currentUser.blockedUserIds.includes(targetUserId);
    try {
      const res = isBlocked
        ? await usersApi.unblockUser(targetUserId)
        : await usersApi.blockUser(targetUserId);
      setCurrentUser((prev) => (prev ? { ...prev, blockedUserIds: res.blockedUserIds } : prev));
      setBlockedUsers(res.blockedUsers);
      if (!isBlocked) {
        setState((prev) => ({
          ...prev,
          threads: prev.threads.map((t) =>
            t.finderId === targetUserId || t.claimantId === targetUserId ? { ...t, closed: true } : t
          ),
        }));
      }
      showToast(isBlocked ? 'User unblocked.' : 'User blocked from messaging you.');
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to update block list.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const flagObject: FindItContextValue['flagObject'] = (
    targetType,
    targetId,
    targetTitle,
    reason
  ) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    if (targetType === 'item') {
      const item = state.items.find((i) => i.id === targetId);
      if (item?.flaggedBy.includes(currentUser.id)) {
        return { ok: false, error: 'You have already flagged this item.' };
      }
    }
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const nextItems =
        targetType === 'item'
          ? prev.items.map((i) => {
              if (i.id !== targetId) return i;
              const nextFlagCount = i.flagCount + 1;
              return {
                ...i,
                flagCount: nextFlagCount,
                flaggedBy: [...i.flaggedBy, currentUser.id],
                status: nextFlagCount >= 3 ? ('Under Review' as ItemStatus) : i.status,
              };
            })
          : prev.items;

      return {
        ...prev,
        items: nextItems,
        moderationCases: [
          {
            id: `mod-${Date.now()}`,
            communityId: activeCommunity.id,
            targetType,
            targetId,
            targetTitle,
            reporterDisplayName: currentUser.displayName,
            reason,
            status: 'Open',
            createdAt: nowIso,
          },
          ...prev.moderationCases,
        ],
      };
    });
    showToast('Flag submitted to Moderation Queue (24h SLA).');
    return { ok: true };
  };

  const markNotificationRead = (id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  };

  const markAllNotificationsRead = () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.communityId === activeCommunity.id ? { ...n, read: true } : n
      ),
    }));
    showToast('All notifications marked as read.');
  };

  const loadBlockedUsers = useCallback(async () => {
    if (!currentUser) {
      setBlockedUsers([]);
      return;
    }
    try {
      const list = await usersApi.listBlocked();
      setBlockedUsers(list);
    } catch {
      // Surface inline when needed
    }
  }, [currentUser]);

  const loadUserHistory = useCallback(async () => {
    if (!currentUser) {
      setUserHistory(null);
      return;
    }
    try {
      const history = await usersApi.getHistory();
      setUserHistory(history);
    } catch {
      // Surface inline when needed
    }
  }, [currentUser]);

  const updateProfile: FindItContextValue['updateProfile'] = async (payload) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    try {
      const updated = await usersApi.updateProfile(payload);
      setCurrentUser(updated);
      showToast('Public profile saved.');
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiClientError) {
        return {
          ok: false,
          error: err.message,
          fieldErrors: extractFieldErrors(err.details),
        };
      }
      return { ok: false, error: 'Could not update profile.' };
    }
  };

  const updateNotificationPrefs: FindItContextValue['updateNotificationPrefs'] = async (prefs) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    try {
      const res = await usersApi.updatePreferences(prefs);
      setCurrentUser((prev) =>
        prev ? { ...prev, notificationPrefs: res.notificationPrefs } : prev
      );
      showToast('Notification preferences saved.');
      return { ok: true };
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Could not save notification preferences.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const recordConsent: FindItContextValue['recordConsent'] = async (version) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    try {
      const res = await usersApi.recordConsent(version, true);
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              consentVersion: res.consentVersion,
              consentTimestamp: res.consentTimestamp,
              consentHistory: res.consentHistory,
            }
          : prev
      );
      showToast(`Consent recorded for version ${res.consentVersion}.`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Could not record consent.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const exportPersonalData: FindItContextValue['exportPersonalData'] = async () => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    try {
      const data = await usersApi.exportData();
      showToast('Personal data export generated.');
      return { ok: true, data };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Could not export personal data.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const addSecondaryCommunityEmail: FindItContextValue['addSecondaryCommunityEmail'] = async (
    email,
    communityId
  ) => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    const normalized = email.trim().toLowerCase();
    const domain = normalized.split('@')[1] || '';
    const targetComm =
      (communityId ? communities.find((c) => c.id === communityId) : undefined) ||
      communities.find((c) => c.allowedDomains.some((d) => d.toLowerCase() === domain)) ||
      communities.find((c) => c.type === 'public');

    if (!targetComm) {
      return { ok: false, error: 'No matching community found for that email domain.' };
    }

    try {
      const res = await authApi.joinCommunity(targetComm.id, normalized);
      showToast(`Verification email sent to ${res.data.pendingEmail} for ${res.data.community.name}.`);
      return {
        ok: true,
        pendingEmail: res.data.pendingEmail,
        devVerificationToken: res.meta.devVerificationToken,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof ApiClientError ? err.message : 'Could not join community.',
      };
    }
  };

  const requestAccountDeletion: FindItContextValue['requestAccountDeletion'] = async (
    reason
  ) => {
    if (!currentUser) return { ok: false, message: 'Unauthorized.' };
    try {
      const res = await usersApi.requestDeletion(reason);
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              deletionRequestedAt: res.deletionRequestedAt,
              deletionScheduledFor: res.deletionScheduledFor,
              deletionReason: res.deletionReason,
            }
          : prev
      );
      showToast('Account deletion request recorded.');
      return {
        ok: true,
        message: res.message,
        deletionScheduledFor: res.deletionScheduledFor,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof ApiClientError
            ? err.message
            : 'Unable to submit account deletion request.',
      };
    }
  };

  const cancelAccountDeletion: FindItContextValue['cancelAccountDeletion'] = async () => {
    if (!currentUser) return { ok: false, error: 'Unauthorized.' };
    try {
      await usersApi.cancelDeletion();
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              deletionRequestedAt: null,
              deletionScheduledFor: null,
              deletionReason: null,
            }
          : prev
      );
      showToast('Account deletion request cancelled.');
      return { ok: true };
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to cancel deletion request.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  // Admin & Custodian actions
  const confirmDropOffCustody = (itemId: string) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'At Drop-off Point',
              adminVerified: true,
              custodianName: currentUser.displayName,
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'At Drop-off Point',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: 'Drop-off custodian confirmed physical receipt.',
                },
              ],
            }
          : i
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'CUSTODY_CONFIRMED',
        targetEntity: 'FoundReport',
        targetId: item.code,
        details: 'Custodian verified physical drop-off receipt.',
      }),
    }));
    showToast(`Custody confirmed for ${item.code}`);
  };

  const verifyIdAtDeskAndReturn = (itemId: string, reason: string) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'Returned',
              adminVerified: true,
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: 'Returned',
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: `Identity matched at desk (${reason || 'Official ID verified; no ID number stored'}).`,
                },
              ],
            }
          : i
      ),
      claims: prev.claims.map((c) =>
        c.itemId === itemId && ['Requested', 'Escalated', 'Verified'].includes(c.status)
          ? { ...c, status: 'Completed', finderConfirmedHandover: true, ownerConfirmedHandover: true, updatedAt: nowIso }
          : c
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: 'DESK_IDENTITY_RETURNED',
        targetEntity: 'FoundReport',
        targetId: item.code,
        reason: reason || 'Identity matched at desk.',
        details: 'Marked Returned by Drop-off Custodian.',
      }),
    }));
    showToast(`Identity matched at desk. ${item.code} marked Returned.`);
  };

  const adminHideOrRemoveItem = (
    itemId: string,
    action: 'hide' | 'remove' | 'reopen',
    reason: string
  ) => {
    if (!currentUser) return;
    const cleanReason = reason.trim() || `Admin ${action}`;
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;
    const nowIso = new Date().toISOString();
    const nextStatus: ItemStatus =
      action === 'reopen' ? 'Posted' : action === 'hide' ? 'Under Review' : 'Removed';

    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: nextStatus,
              hiddenReason: action === 'reopen' ? undefined : cleanReason,
              updatedAt: nowIso,
              statusHistory: [
                ...i.statusHistory,
                {
                  status: nextStatus,
                  timestamp: nowIso,
                  actorName: currentUser.displayName,
                  note: `Admin ${action}: ${cleanReason}`,
                },
              ],
            }
          : i
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: `ITEM_${action.toUpperCase()}`,
        targetEntity: 'ItemReport',
        targetId: item.code,
        reason: cleanReason,
        details: `Status changed ${item.status} -> ${nextStatus}`,
      }),
    }));
    showToast(`Item ${item.code} updated (${nextStatus}). Audit record created.`);
  };

  const adminResolveModerationCase = (
    caseId: string,
    action: 'actioned' | 'dismissed',
    note: string
  ) => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      moderationCases: prev.moderationCases.map((m) =>
        m.id === caseId
          ? { ...m, status: action === 'actioned' ? 'Actioned' : 'Dismissed' }
          : m
      ),
      auditLogs: appendAudit(prev, {
        communityId: activeCommunity.id,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        action: `MODERATION_${action.toUpperCase()}`,
        targetEntity: 'ModerationCase',
        targetId: caseId,
        reason: note || 'Reviewed by moderation team.',
        details: `Case marked ${action}.`,
      }),
    }));
    showToast(`Moderation case marked ${action}.`);
  };

  const adminToggleUserSuspension = async (userId: string, reason: string) => {
    if (!currentUser) return { ok: false, error: 'Authentication required.' };
    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      return { ok: false, error: 'A reason (at least 2 characters) is required.' };
    }
    const target = communityMembers.find((u) => u.id === userId);
    if (!target) return { ok: false, error: 'Member not found.' };
    const nextStatus = target.status === 'suspended' ? 'active' : 'suspended';
    try {
      await communitiesApi.updateMemberStatus(
        activeCommunity.id,
        userId,
        nextStatus,
        cleanReason
      );
      await Promise.all([refreshAdminData(), loadCommunities()]);
      showToast(`${target.displayName} is now ${nextStatus}.`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to update member status.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const adminApproveUser = async (userId: string) => {
    if (!currentUser) return { ok: false, error: 'Authentication required.' };
    const target = communityMembers.find((u) => u.id === userId);
    if (!target) return { ok: false, error: 'Member not found.' };
    try {
      await communitiesApi.updateMemberStatus(
        activeCommunity.id,
        userId,
        'active',
        'Admin membership approval'
      );
      await Promise.all([refreshAdminData(), loadCommunities()]);
      showToast(`${target.displayName} approved and activated.`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to approve member.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const adminWarnUser = async (userId: string, reason: string) => {
    if (!currentUser) return { ok: false, error: 'Authentication required.' };
    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      return { ok: false, error: 'A reason (at least 2 characters) is required to issue a warning.' };
    }
    const target = communityMembers.find((u) => u.id === userId);
    if (!target) return { ok: false, error: 'Member not found.' };
    try {
      await communitiesApi.warnMember(activeCommunity.id, userId, cleanReason);
      await refreshAdminData();
      showToast(`Formal warning issued to ${target.displayName}.`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to warn member.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const superAdminLockAccount = async (userId: string, reason: string) => {
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { ok: false, error: '403: Super Admin permissions required.' };
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      return { ok: false, error: 'A reason (at least 2 characters) is required to lock an account.' };
    }
    const target = communityMembers.find((u) => u.id === userId);
    try {
      await communitiesApi.lockAccount(activeCommunity.id, userId, cleanReason);
      await refreshAdminData();
      showToast(`Account globally locked for ${target?.displayName || 'user'}. All sessions revoked.`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to lock account.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const adminChangeUserRole = async (userId: string, role: 'member' | 'admin', reason: string) => {
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { ok: false, error: '403: Super Admin permissions required.' };
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      return { ok: false, error: 'A reason (at least 2 characters) is required for role changes.' };
    }
    const target = communityMembers.find((u) => u.id === userId);
    if (!target || target.role === role) return { ok: false, error: 'No role change needed.' };
    try {
      await communitiesApi.updateMemberRole(activeCommunity.id, userId, role, cleanReason);
      await refreshAdminData();
      showToast(`Updated ${target.displayName}'s role to ${role.replace('_', ' ')}.`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to update member role.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const adminSaveDropOffPoint: FindItContextValue['adminSaveDropOffPoint'] = (point) => {
    if (!currentUser) return;
    setState((prev) => {
      const exists = point.id && prev.dropOffPoints.some((d) => d.id === point.id);
      const nextPoints = exists
        ? prev.dropOffPoints.map((d) =>
            d.id === point.id ? { ...d, ...point } : d
          )
        : [
            ...prev.dropOffPoints,
            {
              ...point,
              id: `drop-${Date.now()}`,
              communityId: activeCommunity.id,
            },
          ];
      return {
        ...prev,
        dropOffPoints: nextPoints,
        auditLogs: appendAudit(prev, {
          communityId: activeCommunity.id,
          actorName: currentUser.displayName,
          actorRole: currentUser.role,
          action: exists ? 'DROPOFF_UPDATED' : 'DROPOFF_CREATED',
          targetEntity: 'DropOffPoint',
          targetId: point.name,
          details: `${point.location} (${point.hours})`,
        }),
      };
    });
    showToast(`Drop-off point "${point.name}" saved.`);
  };

  const adminToggleDropOffActive = (pointId: string) => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      dropOffPoints: prev.dropOffPoints.map((d) =>
        d.id === pointId ? { ...d, active: !d.active } : d
      ),
    }));
    showToast('Drop-off point availability updated.');
  };

  const adminUpdateCommunitySettings = async (settings: Community['settings'], reason: string) => {
    if (!currentUser) return { ok: false, error: 'Authentication required.' };
    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      return { ok: false, error: 'A reason (at least 2 characters) is required for policy changes.' };
    }
    try {
      const updated = await communitiesApi.updateSettings(
        activeCommunity.id,
        settings,
        cleanReason
      );
      setActiveCommunityState(updated);
      setCommunities((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setAllCommunities((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setAccessibleCommunities((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      await refreshAdminData();
      showToast('Community policies saved and audited.');
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to save community policies.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const superAdminCreateCommunity: FindItContextValue['superAdminCreateCommunity'] = async (
    payload
  ) => {
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { ok: false, error: '403: Super Admin permissions required.' };
    }
    try {
      const res = await communitiesApi.create(payload);
      await loadCommunities();
      const [me, all] = await Promise.all([authApi.me(), communitiesApi.listAll(true)]);
      setCurrentUser(me.data.user);
      setAccessibleCommunities(me.data.accessibleCommunities);
      setMemberships(me.data.memberships);
      setAllCommunities(all);
      showToast(`Community "${res.community.name}" onboarded.`);
      return {
        ok: true,
        community: res.community,
        invitedAdminEmail: res.invitedAdminEmail,
        devInviteToken: res.devInviteToken,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof ApiClientError ? err.message : 'Could not create community.',
      };
    }
  };

  const superAdminUpdateCommunity: FindItContextValue['superAdminUpdateCommunity'] = async (
    communityId,
    payload
  ) => {
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { ok: false, error: '403: Super Admin permissions required.' };
    }
    try {
      const updated = await communitiesApi.update(communityId, payload);
      await Promise.all([loadCommunities(), refreshAdminData()]);
      if (activeCommunity.id === updated.id && updated.status === 'active') {
        setActiveCommunityState(updated);
      }
      showToast(`Community "${updated.name}" updated (${updated.status}).`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Could not update community.';
      showToast(msg);
      return { ok: false, error: msg };
    }
  };

  const value: FindItContextValue = {
    screen,
    setScreen,
    selectedItemId,
    openItemDetail,
    selectedThreadId,
    openMessageThread,
    communities,
    allCommunities,
    accessibleCommunities,
    memberships,
    activeCommunity,
    communityMembers,
    authLoading,
    communitiesLoading,
    backendError,
    adminError,
    pendingUrlAction,
    clearPendingUrlAction,
    retryLoadCommunities: loadCommunities,
    switchCommunity,
    users: state.users,
    currentUser,
    logout,
    logoutAll,
    registerVisitor,
    completeEmailVerification,
    resendVerificationEmail,
    loginVisitor,
    adminLoginVisitor,
    changePassword,
    forgotPassword,
    resetPassword,
    refreshAdminData,
    refreshCommunityData,
    communityItems,
    communityDropOffPoints,
    communityClaims,
    communityThreads,
    communityNotifications,
    communityModerationCases,
    communityAuditLogs,
    communitySavedSearches,
    allMatchesForUser,
    unreadNotificationCount,
    unreadMessageCount,
    allMessages: state.messages,
    allDropOffPoints: state.dropOffPoints,
    createItemReport,
    updateItemStatus,
    deleteItemReport,
    renewItemReport,
    dismissMatch,
    addSavedSearch,
    removeSavedSearch,
    submitClaim,
    decideClaim,
    cancelClaim,
    scheduleHandover,
    confirmHandover,
    disputeHandover,
    sendMessage,
    reportMessage,
    toggleBlockUser,
    flagObject,
    markNotificationRead,
    markAllNotificationsRead,
    blockedUsers,
    userHistory,
    updateProfile,
    updateNotificationPrefs,
    recordConsent,
    loadBlockedUsers,
    loadUserHistory,
    exportPersonalData,
    cancelAccountDeletion,
    addSecondaryCommunityEmail,
    requestAccountDeletion,
    confirmDropOffCustody,
    verifyIdAtDeskAndReturn,
    adminHideOrRemoveItem,
    adminResolveModerationCase,
    adminToggleUserSuspension,
    adminApproveUser,
    adminWarnUser,
    superAdminLockAccount,
    adminChangeUserRole,
    adminSaveDropOffPoint,
    adminToggleDropOffActive,
    adminUpdateCommunitySettings,
    superAdminCreateCommunity,
    superAdminUpdateCommunity,
    toast,
    showToast,
  };

  return <FindItContext.Provider value={value}>{children}</FindItContext.Provider>;
};

export function useFindIt(): FindItContextValue {
  const ctx = useContext(FindItContext);
  if (!ctx) throw new Error('useFindIt must be used within FindItProvider');
  return ctx;
}
