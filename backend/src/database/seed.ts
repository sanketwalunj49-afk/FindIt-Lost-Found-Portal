import { initLogger } from '../common/logging/logger.js';
import { hashPassword } from '../common/security/password.js';
import type { UserRole } from '../common/types/api.js';
import { loadEnv } from '../config/env.js';
import { AllowedDomainModel, CommunityModel } from '../modules/communities/community.model.js';
import { DropOffPointModel } from '../modules/drop-off-points/drop-off-point.model.js';
import { MembershipModel } from '../modules/auth/membership.model.js';
import { UserModel } from '../modules/auth/user.model.js';
import { connectDatabase, disconnectDatabase } from './mongo.js';

export const DEFAULT_SEED_PASSWORD = 'FindItDemo123!';

interface SeedCommunityDef {
  slug: string;
  name: string;
  shortName: string;
  type: 'college' | 'company' | 'public';
  allowedDomains: string[];
  zones: string[];
  settings: {
    expiryDays: number;
    maxPostsPerDay: number;
    maxOpenClaims: number;
    sensitiveCategories: string[];
  };
}

const SEED_COMMUNITIES: SeedCommunityDef[] = [
  {
    slug: 'comm-univ',
    name: 'Northridge University Campus',
    shortName: 'University Campus',
    type: 'college',
    allowedDomains: ['university.edu', 'northridge.edu'],
    zones: [
      'Science Library',
      'Student Union',
      'Engineering Quad',
      'Athletic Center',
      'North Dining Commons',
    ],
    settings: {
      expiryDays: 90,
      maxPostsPerDay: 10,
      maxOpenClaims: 5,
      sensitiveCategories: ['ID Cards & Badges', 'Keys & Fobs', 'Wallets & Payment Cards'],
    },
  },
  {
    slug: 'comm-corp',
    name: 'Vertex TechCorp Campus',
    shortName: 'Vertex TechCorp',
    type: 'company',
    allowedDomains: ['vertextech.com', 'techcorp.io'],
    zones: ['Building A Atrium', 'Executive Cafeteria', 'North Parking Deck', 'R&D Lab Wing'],
    settings: {
      expiryDays: 60,
      maxPostsPerDay: 10,
      maxOpenClaims: 5,
      sensitiveCategories: ['ID Cards & Badges', 'Keys & Fobs', 'Wallets & Payment Cards'],
    },
  },
  {
    slug: 'comm-city',
    name: 'Metro City Public Community',
    shortName: 'City Public',
    type: 'public',
    allowedDomains: [],
    zones: [
      'Central Transit Hub',
      'Civic Park Pavilion',
      'Public Library Plaza',
      'Riverside Market',
    ],
    settings: {
      expiryDays: 45,
      maxPostsPerDay: 3,
      maxOpenClaims: 2,
      sensitiveCategories: ['ID Cards & Badges', 'Keys & Fobs', 'Wallets & Payment Cards'],
    },
  },
];

interface SeedUserDef {
  displayName: string;
  email: string;
  secondaryCommunityEmails: string[];
  role: UserRole;
  activeCommunitySlug: string;
  communityMemberships: { slug: string; role: UserRole; email?: string }[];
  trustScore: number;
  initials: string;
  titleOrUnit: string;
}

const SEED_USERS: SeedUserDef[] = [
  {
    displayName: 'Aarav Sharma',
    email: 'aarav.sharma@university.edu',
    secondaryCommunityEmails: ['aarav@vertextech.com'],
    role: 'member',
    activeCommunitySlug: 'comm-univ',
    communityMemberships: [
      { slug: 'comm-univ', role: 'member' },
      { slug: 'comm-corp', role: 'member', email: 'aarav@vertextech.com' },
      { slug: 'comm-city', role: 'member' },
    ],
    trustScore: 96,
    initials: 'AS',
    titleOrUnit: '2nd Year Computer Science',
  },
  {
    displayName: 'Priya Nair',
    email: 'priya.nair@university.edu',
    secondaryCommunityEmails: [],
    role: 'member',
    activeCommunitySlug: 'comm-univ',
    communityMemberships: [
      { slug: 'comm-univ', role: 'member' },
      { slug: 'comm-city', role: 'member' },
    ],
    trustScore: 99,
    initials: 'PN',
    titleOrUnit: '3rd Year Architecture',
  },
  {
    displayName: 'Officer Meera Rao',
    email: 'meera.rao@university.edu',
    secondaryCommunityEmails: [],
    role: 'admin',
    activeCommunitySlug: 'comm-univ',
    communityMemberships: [
      { slug: 'comm-univ', role: 'admin' },
      { slug: 'comm-corp', role: 'admin' },
      { slug: 'comm-city', role: 'admin' },
    ],
    trustScore: 100,
    initials: 'MR',
    titleOrUnit: 'Campus Security & Drop-off Custodian',
  },
  {
    displayName: 'Jordan Davis',
    email: 'jordan.davis@findit.portal',
    secondaryCommunityEmails: [],
    role: 'super_admin',
    activeCommunitySlug: 'comm-univ',
    communityMemberships: [
      { slug: 'comm-univ', role: 'super_admin' },
      { slug: 'comm-corp', role: 'super_admin' },
      { slug: 'comm-city', role: 'super_admin' },
    ],
    trustScore: 100,
    initials: 'JD',
    titleOrUnit: 'Platform Operations Lead',
  },
];

const SEED_DROPOFF_POINTS = [
  {
    communitySlug: 'comm-univ',
    name: 'Student Union Security Desk',
    location: 'Student Union Ground Floor, Desk B',
    hours: 'Mon–Sun, 7:00 AM – 10:00 PM',
  },
  {
    communitySlug: 'comm-univ',
    name: 'Science Library Circulation Desk',
    location: 'Science Library Main Lobby',
    hours: 'Mon–Fri, 8:00 AM – 9:00 PM',
  },
  {
    communitySlug: 'comm-univ',
    name: 'North Gate Dispatch Booth',
    location: 'North Gate Entry Plaza',
    hours: '24/7 Staffed',
  },
  {
    communitySlug: 'comm-corp',
    name: 'Building A Reception Desk',
    location: 'Main Atrium Security Counter',
    hours: 'Mon–Fri, 7:30 AM – 7:00 PM',
  },
  {
    communitySlug: 'comm-city',
    name: 'Central Transit Lost Property Office',
    location: 'Concourse Level, Window 4',
    hours: 'Daily, 8:00 AM – 8:00 PM',
  },
];

/**
 * Idempotently seeds initial pilot communities, allowed domains, and verified users.
 */
export async function seedModuleOneData(seedPassword = DEFAULT_SEED_PASSWORD): Promise<{
  communitiesCount: number;
  usersCount: number;
}> {
  const communityMap = new Map<string, (typeof CommunityModel)['prototype']>();

  for (const def of SEED_COMMUNITIES) {
    let community = await CommunityModel.findOne({ slug: def.slug });
    if (!community) {
      community = await CommunityModel.create({
        slug: def.slug,
        name: def.name,
        shortName: def.shortName,
        type: def.type,
        allowedDomains: def.allowedDomains,
        zones: def.zones,
        status: 'active',
        memberCount: 0,
        settings: def.settings,
      });
    }

    for (const domain of def.allowedDomains) {
      await AllowedDomainModel.updateOne(
        { domain: domain.toLowerCase() },
        { $setOnInsert: { domain: domain.toLowerCase(), communityId: community._id } },
        { upsert: true }
      );
    }

    communityMap.set(def.slug, community);
  }

  const passwordHash = await hashPassword(seedPassword);
  const now = new Date();

  for (const uDef of SEED_USERS) {
    const activeComm = communityMap.get(uDef.activeCommunitySlug);
    if (!activeComm) continue;

    let user = await UserModel.findOne({ email: uDef.email.toLowerCase() });
    if (!user) {
      user = await UserModel.create({
        displayName: uDef.displayName,
        email: uDef.email.toLowerCase(),
        secondaryCommunityEmails: uDef.secondaryCommunityEmails,
        passwordHash,
        role: uDef.role,
        activeCommunityId: activeComm._id,
        status: 'active',
        trustScore: uDef.trustScore,
        initials: uDef.initials,
        titleOrUnit: uDef.titleOrUnit,
        consentVersion: 'v1.2',
        consentTimestamp: now,
        emailVerifiedAt: now,
      });
    }

    for (const mDef of uDef.communityMemberships) {
      const comm = communityMap.get(mDef.slug);
      if (!comm) continue;

      await MembershipModel.updateOne(
        { userId: user._id, communityId: comm._id },
        {
          $setOnInsert: {
            userId: user._id,
            communityId: comm._id,
            role: mDef.role,
            status: 'active',
            verifiedEmail: (mDef.email ?? uDef.email).toLowerCase(),
            joinedAt: now,
          },
        },
        { upsert: true }
      );
    }
  }

  // Optional env-configured initial admin bootstrap (password MUST come from env, NEVER hardcoded)
  const initialAdminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'sanket123@gmail.com')
    .trim()
    .toLowerCase();
  const initialAdminPassword = process.env.INITIAL_ADMIN_PASSWORD?.trim();
  const publicComm = communityMap.get('comm-city') ?? Array.from(communityMap.values())[0];

  if (initialAdminPassword && publicComm) {
    let adminUser = await UserModel.findOne({ email: initialAdminEmail });
    if (!adminUser) {
      const adminHash = await hashPassword(initialAdminPassword);
      adminUser = await UserModel.create({
        displayName: 'Portal Admin',
        email: initialAdminEmail,
        secondaryCommunityEmails: [],
        passwordHash: adminHash,
        role: 'admin',
        activeCommunityId: publicComm._id,
        status: 'active',
        trustScore: 100,
        initials: 'PA',
        titleOrUnit: 'Community Administrator',
        consentVersion: 'v1.2',
        consentTimestamp: now,
        emailVerifiedAt: now,
        mustChangePassword: true,
      });
    }

    for (const comm of communityMap.values()) {
      await MembershipModel.updateOne(
        { userId: adminUser._id, communityId: comm._id },
        {
          $setOnInsert: {
            userId: adminUser._id,
            communityId: comm._id,
            role: 'admin',
            status: 'active',
            verifiedEmail: initialAdminEmail,
            joinedAt: now,
          },
        },
        { upsert: true }
      );
    }
  }

  // Reconcile accurate memberCount from active memberships
  for (const comm of communityMap.values()) {
    const activeCount = await MembershipModel.countDocuments({
      communityId: comm._id,
      status: 'active',
    });
    await CommunityModel.updateOne({ _id: comm._id }, { $set: { memberCount: activeCount } });
  }

  // Idempotently seed pilot drop-off points per community (Module 3 / FR-ORG-03)
  for (const dp of SEED_DROPOFF_POINTS) {
    const comm = communityMap.get(dp.communitySlug);
    if (!comm) continue;
    await DropOffPointModel.updateOne(
      { communityId: comm._id, name: dp.name },
      {
        $setOnInsert: {
          communityId: comm._id,
          name: dp.name,
          location: dp.location,
          hours: dp.hours,
          active: true,
        },
      },
      { upsert: true }
    );
  }

  return {
    communitiesCount: SEED_COMMUNITIES.length,
    usersCount: SEED_USERS.length,
  };
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  const config = loadEnv();
  const logger = initLogger({ level: config.LOG_LEVEL, environment: config.NODE_ENV });

  connectDatabase(config, logger)
    .then(() => seedModuleOneData())
    .then((res) => {
      logger.info(
        { module: 'seed', ...res },
        `Seeded ${res.communitiesCount} communities and ${res.usersCount} users`
      );
    })
    .catch((err) => {
      logger.error({ module: 'seed', err }, 'Database seed failed');
      process.exitCode = 1;
    })
    .finally(() => disconnectDatabase(logger));
}
