import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { CommunityType } from '../types/findit';

type AdminTab = 'moderation' | 'items' | 'custody' | 'users' | 'reports' | 'governance';

export const AdminDashboardView: React.FC = () => {
  const {
    currentUser,
    activeCommunity,
    communities,
    allCommunities,
    communityMembers,
    communityItems,
    communityClaims,
    communityDropOffPoints,
    communityModerationCases,
    communityAuditLogs,
    adminError,
    refreshAdminData,
    openItemDetail,
    setScreen,
    logout,
    decideClaim,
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
  } = useFindIt();

  const [tab, setTab] = useState<AdminTab>('moderation');
  const [reasonInput, setReasonInput] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [itemStatusFilter, setItemStatusFilter] = useState<'all' | 'active' | 'hidden' | 'returned'>('all');
  const [userSearch, setUserSearch] = useState('');
  const [dropName, setDropName] = useState('');
  const [dropLocation, setDropLocation] = useState('');
  const [dropHours, setDropHours] = useState('Mon–Fri, 8:00 AM – 6:00 PM');

  // Community Settings state
  const [expiryDays, setExpiryDays] = useState(activeCommunity.settings.expiryDays);
  const [maxPostsPerDay, setMaxPostsPerDay] = useState(activeCommunity.settings.maxPostsPerDay);
  const [maxOpenClaims, setMaxOpenClaims] = useState(activeCommunity.settings.maxOpenClaims);

  useEffect(() => {
    setExpiryDays(activeCommunity.settings.expiryDays);
    setMaxPostsPerDay(activeCommunity.settings.maxPostsPerDay);
    setMaxOpenClaims(activeCommunity.settings.maxOpenClaims);
  }, [activeCommunity]);

  // Super Admin Community Creation state
  const [newCommName, setNewCommName] = useState('');
  const [newCommShort, setNewCommShort] = useState('');
  const [newCommType, setNewCommType] = useState<CommunityType>('college');
  const [newCommDomains, setNewCommDomains] = useState('');
  const [newCommZones, setNewCommZones] = useState('Main Lobby, Central Library, North Gate');
  const [newCommAdminEmail, setNewCommAdminEmail] = useState('');
  const [newCommAdminName, setNewCommAdminName] = useState('');
  const [superError, setSuperError] = useState<string | null>(null);
  const [superNotice, setSuperNotice] = useState<string | null>(null);
  const [userActionError, setUserActionError] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);

  if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'super_admin')) {
    return (
      <div className="bg-surface-lowest border border-crimson/40 rounded-xl p-8 text-center">
        <p className="text-base font-display font-bold text-crimson mb-1">
          403 · Administrator Access Required
        </p>
        <p className="text-sm text-on-surface-variant">
          Only Institution Admins or Super Admins can access community moderation and audit logs.
        </p>
      </div>
    );
  }

  const activeMemberCount = communityMembers.filter((m) => m.status === 'active').length;
  const pendingMemberCount = communityMembers.filter((m) => m.status === 'pending').length;
  const totalMemberCount =
    communityMembers.length > 0 ? communityMembers.length : activeCommunity.memberCount;

  const openModCases = communityModerationCases.filter(
    (m) => m.status === 'Open' || m.status === 'In Review'
  );
  const escalatedClaims = communityClaims.filter((c) => c.status === 'Escalated');
  const returnedCount = communityItems.filter((i) => i.status === 'Returned' || i.status === 'Closed').length;
  const activeCount = communityItems.filter(
    (i) => !['Returned', 'Closed', 'Expired', 'Removed'].includes(i.status)
  ).length;

  const categoryBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    communityItems.forEach((i) => {
      counts[i.category] = (counts[i.category] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [communityItems]);

  const zoneHotspots = useMemo(() => {
    const counts: Record<string, number> = {};
    communityItems.forEach((i) => {
      counts[i.locationZone] = (counts[i.locationZone] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [communityItems]);

  const filteredAdminItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return communityItems.filter((item) => {
      if (itemStatusFilter === 'active' && ['Returned', 'Closed', 'Expired', 'Removed', 'Under Review'].includes(item.status)) {
        return false;
      }
      if (itemStatusFilter === 'hidden' && !['Under Review', 'Removed'].includes(item.status)) {
        return false;
      }
      if (itemStatusFilter === 'returned' && !['Returned', 'Closed'].includes(item.status)) {
        return false;
      }
      if (q) {
        const hay = `${item.code} ${item.title} ${item.category} ${item.locationZone} ${item.reporterDisplayName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [communityItems, itemSearch, itemStatusFilter]);

  const communityUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return communityMembers.filter((u) => {
      if (q) {
        const hay = `${u.displayName} ${u.email} ${u.role} ${u.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [communityMembers, userSearch]);

  // FR-ADM-09: Export community CSV excluding private identifying details
  const handleExportCsv = () => {
    const headers = ['Code', 'Type', 'Title', 'Category', 'Zone', 'Status', 'DateOccurred'];
    const rows = communityItems.map((i) => [
      i.code,
      i.type,
      `"${i.title.replace(/"/g, '""')}"`,
      `"${i.category}"`,
      `"${i.locationZone}"`,
      i.status,
      i.dateOccurred,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `findit-${activeCommunity.id}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateDropOff = (e: React.FormEvent) => {
    e.preventDefault();
    adminSaveDropOffPoint({
      name: dropName.trim() || 'Campus Drop-off Desk',
      location: dropLocation.trim() || 'Main Building Lobby',
      hours: dropHours.trim() || 'Mon–Fri, 8:00 AM – 6:00 PM',
      active: true,
    });
    setDropName('');
    setDropLocation('');
  };

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuperError(null);
    setSuperNotice(null);
    const domains = newCommDomains
      .split(',')
      .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean);
    const zones = newCommZones
      .split(',')
      .map((z) => z.trim())
      .filter(Boolean);
    const res = await superAdminCreateCommunity({
      name: newCommName,
      shortName: newCommShort || newCommName,
      type: newCommType,
      allowedDomains: domains,
      zones: zones.length > 0 ? zones : ['Main Campus'],
      initialAdminEmail: newCommAdminEmail.trim() || undefined,
      initialAdminName: newCommAdminName.trim() || undefined,
    });
    if (!res.ok) {
      setSuperError(res.error || 'Could not create community.');
      return;
    }
    setSuperNotice(
      res.invitedAdminEmail
        ? `Community created. Invitation emailed to ${res.invitedAdminEmail}.`
        : 'Community created successfully.'
    );
    setNewCommName('');
    setNewCommShort('');
    setNewCommDomains('');
    setNewCommAdminEmail('');
    setNewCommAdminName('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-navy tracking-tight">
            Admin Panel · Moderation &amp; Operations
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Scoped to {activeCommunity.name} · Every sensitive action creates an immutable audit
            record.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Community CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('login')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-outline-variant bg-surface-lowest text-navy text-xs font-semibold rounded-lg hover:border-cobalt hover:text-cobalt shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Login Page</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-crimson-soft text-crimson text-xs font-semibold rounded-lg hover:opacity-90 shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {adminError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-crimson-soft border border-crimson/30 text-crimson text-xs flex items-center justify-between gap-3"
        >
          <span>{adminError}</span>
          <button
            type="button"
            onClick={() => void refreshAdminData()}
            className="px-2.5 py-1 rounded bg-white text-navy font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => setTab('users')}
          className="text-left bg-surface-lowest border border-outline-variant/60 hover:border-cobalt rounded-xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs text-on-surface-variant">Total Registered Members</p>
          <p className="text-2xl font-display font-bold text-navy tabular-nums mt-1">
            {totalMemberCount}
          </p>
          <p className="text-[11px] text-emerald font-medium mt-0.5">
            {activeMemberCount} active{pendingMemberCount > 0 ? ` · ${pendingMemberCount} pending` : ''} · View all →
          </p>
        </button>
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Open Community Items</p>
          <p className="text-2xl font-display font-bold text-navy tabular-nums mt-1">
            {activeCount}
          </p>
        </div>
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Moderation Queue</p>
          <p className="text-2xl font-display font-bold text-crimson tabular-nums mt-1">
            {openModCases.length}
          </p>
        </div>
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Escalated Claims</p>
          <p className="text-2xl font-display font-bold text-cobalt tabular-nums mt-1">
            {escalatedClaims.length}
          </p>
        </div>
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-4">
          <p className="text-xs text-on-surface-variant">Verified Returns</p>
          <p className="text-2xl font-display font-bold text-emerald tabular-nums mt-1">
            {returnedCount}
          </p>
        </div>
      </section>

      {/* Admin Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-low rounded-lg w-fit">
        {(
          [
            { id: 'moderation', label: `Moderation & Escalations (${openModCases.length})` },
            { id: 'items', label: `Items & Claims (${communityItems.length})` },
            { id: 'custody', label: 'Drop-off Custody' },
            { id: 'users', label: `Members (${totalMemberCount})` },
            { id: 'reports', label: 'Analytics & Reports' },
            { id: 'governance', label: 'Settings & Audit Log' },
          ] as { id: AdminTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'bg-surface-lowest text-navy shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Moderation Queue & Escalated Claims */}
      {tab === 'moderation' && (
        <div className="space-y-6">
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-display font-bold text-navy">
                Moderation Queue &amp; Escalations
              </h2>
              <input
                type="text"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Mandatory audit reason for admin actions..."
                className="w-full sm:w-80 px-3 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg"
              />
            </div>

            {communityModerationCases.length === 0 ? (
              <p className="text-sm text-on-surface-variant">No flagged or escalated items.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant/60 text-on-surface-variant">
                      <th className="py-2.5 pr-4">Target</th>
                      <th className="py-2.5 pr-4">Reported By</th>
                      <th className="py-2.5 pr-4">Reason</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/30">
                    {communityModerationCases.map((mc) => (
                      <tr key={mc.id} className="hover:bg-surface-low/50">
                        <td className="py-3 pr-4 font-semibold text-navy">{mc.targetTitle}</td>
                        <td className="py-3 pr-4 text-on-surface-variant">
                          {mc.reporterDisplayName}
                        </td>
                        <td className="py-3 pr-4 text-on-surface-variant max-w-xs">{mc.reason}</td>
                        <td className="py-3 pr-4 font-mono">{mc.status}</td>
                        <td className="py-3 text-right space-x-2 whitespace-nowrap">
                          {mc.targetType === 'claim' && mc.status !== 'Actioned' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  decideClaim(
                                    mc.targetId,
                                    'approve',
                                    reasonInput || 'Verified by Admin'
                                  );
                                  adminResolveModerationCase(
                                    mc.id,
                                    'actioned',
                                    reasonInput || 'Claim approved'
                                  );
                                }}
                                className="px-2.5 py-1 bg-emerald text-white font-semibold rounded cursor-pointer"
                              >
                                Approve Claim
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  decideClaim(
                                    mc.targetId,
                                    'reject',
                                    reasonInput || 'Insufficient proof'
                                  );
                                  adminResolveModerationCase(
                                    mc.id,
                                    'actioned',
                                    reasonInput || 'Claim rejected'
                                  );
                                }}
                                className="px-2.5 py-1 bg-crimson-soft text-crimson font-semibold rounded cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {mc.targetType === 'item' && mc.status !== 'Actioned' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openItemDetail(mc.targetId)}
                                className="px-2.5 py-1 border border-outline-variant font-medium rounded cursor-pointer"
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  adminHideOrRemoveItem(
                                    mc.targetId,
                                    'hide',
                                    reasonInput || 'Flagged pending verification'
                                  );
                                  adminResolveModerationCase(
                                    mc.id,
                                    'actioned',
                                    reasonInput || 'Hidden by admin'
                                  );
                                }}
                                className="px-2.5 py-1 bg-crimson-soft text-crimson font-semibold rounded cursor-pointer"
                              >
                                Hide Post
                              </button>
                            </>
                          )}
                          {mc.status !== 'Dismissed' && mc.status !== 'Actioned' && (
                            <button
                              type="button"
                              onClick={() =>
                                adminResolveModerationCase(
                                  mc.id,
                                  'dismissed',
                                  reasonInput || 'Cleared after review'
                                )
                              }
                              className="px-2.5 py-1 text-on-surface-variant hover:underline cursor-pointer"
                            >
                              Dismiss
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Community Members & Trust Scores (FR-ADM-04 / FR-TRUST-04) */}
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-display font-bold text-navy">
              Community Members &amp; Internal Trust Scores
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-outline-variant/60 text-on-surface-variant">
                    <th className="py-2 pr-4">Member</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4">Trust Score</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {communityMembers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-4 font-semibold text-navy">{u.displayName}</td>
                        <td className="py-2.5 pr-4 capitalize">{u.role.replace('_', ' ')}</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">{u.trustScore}/100</td>
                        <td className="py-2.5 pr-4 capitalize">{u.status}</td>
                        <td className="py-2.5 text-right">
                          {u.id !== currentUser.id && (
                            <button
                              type="button"
                              onClick={() =>
                                adminToggleUserSuspension(
                                  u.id,
                                  reasonInput || 'Admin policy enforcement'
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-outline-variant rounded hover:border-crimson hover:text-crimson cursor-pointer"
                            >
                              <UserX className="w-3 h-3" />
                              <span>{u.status === 'suspended' ? 'Reinstate' : 'Suspend'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Items & Claims Management */}
      {tab === 'items' && (
        <div className="space-y-6">
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <h2 className="text-base font-display font-bold text-navy">
                All Community Reports ({filteredAdminItems.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Search code, title, reporter..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg w-56"
                  />
                </div>
                <select
                  aria-label="Filter items by status"
                  value={itemStatusFilter}
                  onChange={(e) =>
                    setItemStatusFilter(e.target.value as 'all' | 'active' | 'hidden' | 'returned')
                  }
                  className="px-2.5 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active / Open</option>
                  <option value="hidden">Under Review / Removed</option>
                  <option value="returned">Returned / Closed</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-outline-variant/60 text-on-surface-variant">
                    <th className="py-2 pr-4">Code</th>
                    <th className="py-2 pr-4">Item</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Reporter</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {filteredAdminItems.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-low/50">
                      <td className="py-2.5 pr-4 font-mono text-cobalt whitespace-nowrap">{item.code}</td>
                      <td className="py-2.5 pr-4">
                        <p className="font-semibold text-navy">{item.title}</p>
                        <p className="text-[11px] text-on-surface-variant">
                          {item.category} · {item.locationZone}
                        </p>
                      </td>
                      <td className="py-2.5 pr-4 uppercase font-mono">{item.type}</td>
                      <td className="py-2.5 pr-4 text-on-surface-variant">{item.reporterDisplayName}</td>
                      <td className="py-2.5 pr-4 font-mono">{item.status}</td>
                      <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openItemDetail(item.id)}
                          className="px-2.5 py-1 border border-outline-variant rounded hover:border-cobalt cursor-pointer"
                        >
                          Inspect
                        </button>
                        {item.status === 'Under Review' || item.status === 'Removed' ? (
                          <button
                            type="button"
                            onClick={() =>
                              adminHideOrRemoveItem(
                                item.id,
                                'reopen',
                                reasonInput || 'Reopened by admin'
                              )
                            }
                            className="px-2.5 py-1 bg-emerald-soft text-emerald font-semibold rounded cursor-pointer"
                          >
                            Reopen
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                adminHideOrRemoveItem(
                                  item.id,
                                  'hide',
                                  reasonInput || 'Moved under admin review'
                                )
                              }
                              className="px-2.5 py-1 bg-amber-soft text-amber font-semibold rounded cursor-pointer"
                            >
                              Hide
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                adminHideOrRemoveItem(
                                  item.id,
                                  'remove',
                                  reasonInput || 'Removed by admin'
                                )
                              }
                              className="px-2.5 py-1 bg-crimson-soft text-crimson font-semibold rounded cursor-pointer"
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-display font-bold text-navy">
              All Ownership Claims ({communityClaims.length})
            </h2>
            {communityClaims.length === 0 ? (
              <p className="text-xs text-on-surface-variant">No claims submitted in this community.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant/60 text-on-surface-variant">
                      <th className="py-2 pr-4">Claimant</th>
                      <th className="py-2 pr-4">Item</th>
                      <th className="py-2 pr-4">Verification Answer</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 text-right">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/30">
                    {communityClaims.map((claim) => {
                      const item = communityItems.find((i) => i.id === claim.itemId);
                      return (
                        <tr key={claim.id} className="hover:bg-surface-low/50">
                          <td className="py-2.5 pr-4 font-semibold text-navy">
                            {claim.claimantDisplayName}
                          </td>
                          <td className="py-2.5 pr-4">
                            {item ? `${item.code} · ${item.title}` : claim.itemId}
                          </td>
                          <td className="py-2.5 pr-4 text-on-surface-variant max-w-xs truncate">
                            {claim.answerToQuestion}
                          </td>
                          <td className="py-2.5 pr-4 font-mono">{claim.status}</td>
                          <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                            {['Requested', 'Escalated', 'On Hold'].includes(claim.status) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    decideClaim(
                                      claim.id,
                                      'approve',
                                      reasonInput || 'Approved in Admin Panel'
                                    )
                                  }
                                  className="px-2.5 py-1 bg-emerald text-white font-semibold rounded cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    decideClaim(
                                      claim.id,
                                      'reject',
                                      reasonInput || 'Rejected in Admin Panel'
                                    )
                                  }
                                  className="px-2.5 py-1 bg-crimson-soft text-crimson font-semibold rounded cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Users & Trust Management */}
      {tab === 'users' && (
        <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-navy">
                Registered Members ({totalMemberCount})
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Showing {communityUsers.length} of {totalMemberCount} members in {activeCommunity.name}.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search members by name or email..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg w-60"
                />
              </div>
              <button
                type="button"
                onClick={() => void refreshAdminData()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-outline-variant rounded-lg bg-surface hover:border-cobalt hover:text-cobalt cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="admin-member-reason" className="sr-only">
              Mandatory reason for member actions
            </label>
            <input
              id="admin-member-reason"
              type="text"
              value={reasonInput}
              onChange={(e) => {
                setReasonInput(e.target.value);
                setUserActionError(null);
              }}
              placeholder="Mandatory reason for warn / suspend / reinstate / role change / lock..."
              className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
            />
            {userActionError && (
              <p role="alert" className="text-xs text-crimson font-semibold">
                {userActionError}
              </p>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-outline-variant/60 text-on-surface-variant">
                  <th className="py-2 pr-4">Member</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">Joined</th>
                  <th className="py-2 pr-4">Trust</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {communityUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-on-surface-variant">
                      No members found matching your filter.
                    </td>
                  </tr>
                ) : (
                  communityUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-surface-low/50">
                      <td className="py-2.5 pr-4">
                        <p className="font-semibold text-navy">{u.displayName}</p>
                        <p className="text-[11px] text-on-surface-variant">{u.titleOrUnit}</p>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-on-surface-variant">{u.email}</td>
                      <td className="py-2.5 pr-4">
                        {currentUser.role === 'super_admin' && u.id !== currentUser.id && u.role !== 'super_admin' ? (
                          <select
                            aria-label={`Change role for ${u.displayName}`}
                            value={u.role}
                            onChange={(e) => {
                              setUserActionError(null);
                              void adminChangeUserRole(
                                u.id,
                                e.target.value as 'member' | 'admin',
                                reasonInput
                              ).then((r) => {
                                if (!r.ok) setUserActionError(r.error || 'Role update failed.');
                              });
                            }}
                            className="px-2 py-1 bg-surface border border-outline-variant rounded text-xs capitalize"
                          >
                            <option value="member">member</option>
                            <option value="admin">admin</option>
                          </select>
                        ) : (
                          <span className="capitalize">{u.role.replace('_', ' ')}</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-on-surface-variant whitespace-nowrap">
                        {u.joinedAt ? new Date(u.joinedAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">{u.trustScore}/100</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`px-2 py-0.5 rounded font-mono capitalize ${
                            u.status === 'active'
                              ? 'bg-emerald-soft text-emerald'
                              : u.status === 'pending'
                              ? 'bg-amber-soft text-amber'
                              : 'bg-crimson-soft text-crimson'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                        {u.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => void adminApproveUser(u.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald text-white font-semibold rounded cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Approve</span>
                          </button>
                        )}
                        {u.id !== currentUser.id && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setUserActionError(null);
                                void adminWarnUser(u.id, reasonInput).then((r) => {
                                  if (!r.ok) setUserActionError(r.error || 'Warning failed.');
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-outline-variant rounded hover:border-amber hover:text-amber cursor-pointer"
                            >
                              <span>Warn</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setUserActionError(null);
                                void adminToggleUserSuspension(u.id, reasonInput).then((r) => {
                                  if (!r.ok) setUserActionError(r.error || 'Status update failed.');
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-outline-variant rounded hover:border-crimson hover:text-crimson cursor-pointer"
                            >
                              <UserX className="w-3 h-3" />
                              <span>{u.status === 'suspended' ? 'Reinstate' : 'Suspend'}</span>
                            </button>
                            {currentUser.role === 'super_admin' && u.role !== 'super_admin' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUserActionError(null);
                                  void superAdminLockAccount(u.id, reasonInput).then((r) => {
                                    if (!r.ok) setUserActionError(r.error || 'Lock failed.');
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 bg-crimson-soft text-crimson font-semibold rounded hover:opacity-90 cursor-pointer"
                              >
                                <span>Lock Global</span>
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Drop-off Points & Desk Custody Verification */}
      {tab === 'custody' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-display font-bold text-navy">
              Found Items Assigned to Drop-off Points
            </h2>
            <div className="space-y-3">
              {communityItems
                .filter((i) => i.type === 'found' && i.storageMethod === 'drop_off')
                .map((item) => {
                  const point = communityDropOffPoints.find((d) => d.id === item.dropOffPointId);
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 bg-surface-low rounded-lg border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-mono text-cobalt tabular-nums">
                          {item.code} · {item.status}
                        </p>
                        <p className="text-sm font-semibold text-navy truncate">{item.title}</p>
                        <p className="text-xs text-on-surface-variant">
                          Desk: {point?.name || 'Assigned Desk'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {item.status === 'Posted' && (
                          <button
                            type="button"
                            onClick={() => confirmDropOffCustody(item.id)}
                            className="px-3 py-1.5 bg-cobalt text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Confirm Custody Receipt
                          </button>
                        )}
                        {!['Returned', 'Closed', 'Removed'].includes(item.status) && (
                          <button
                            type="button"
                            onClick={() =>
                              verifyIdAtDeskAndReturn(item.id, 'Identity matched at desk')
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Verify ID &amp; Mark Returned</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-display font-bold text-navy">
              Manage Official Drop-off Points
            </h2>
            <div className="space-y-2.5">
              {communityDropOffPoints.map((d) => (
                <div
                  key={d.id}
                  className="p-3 bg-surface-low rounded-lg flex items-start justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-navy flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-cobalt" />
                      <span>{d.name}</span>
                    </p>
                    <p className="text-on-surface-variant mt-0.5">
                      {d.location} · {d.hours}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => adminToggleDropOffActive(d.id)}
                    className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                      d.active ? 'text-emerald bg-emerald-soft' : 'text-on-surface-variant bg-surface'
                    }`}
                  >
                    {d.active ? 'Active' : 'Inactive'}
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleCreateDropOff} noValidate className="space-y-2.5 pt-3 border-t border-outline-variant/40">
              <p className="text-xs font-semibold text-navy">Add Drop-off Point</p>
              <input
                type="text"
                value={dropName}
                onChange={(e) => setDropName(e.target.value)}
                placeholder="Desk name (e.g., Engineering Lobby Desk)"
                className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
              />
              <input
                type="text"
                value={dropLocation}
                onChange={(e) => setDropLocation(e.target.value)}
                placeholder="Building & room"
                className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
              />
              <input
                type="text"
                value={dropHours}
                onChange={(e) => setDropHours(e.target.value)}
                placeholder="Operating hours"
                className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt cursor-pointer"
              >
                Add Drop-off Location
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Tab 3: Analytics & Reports (FR-RPT-01) */}
      {tab === 'reports' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-display font-bold text-navy">Top Item Categories</h2>
            <div className="space-y-2.5">
              {categoryBreakdown.map(([cat, count]) => (
                <div key={cat} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-on-surface">{cat}</span>
                    <span className="font-mono tabular-nums text-on-surface-variant">
                      {count} reports
                    </span>
                  </div>
                  <div className="w-full h-2 bg-surface-low rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cobalt rounded-full"
                      style={{
                        width: `${Math.min(100, (count / Math.max(1, communityItems.length)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-display font-bold text-navy">
              Hotspot Campus Zones &amp; Recovery SLA
            </h2>
            <div className="space-y-2.5">
              {zoneHotspots.map(([zone, count]) => (
                <div key={zone} className="flex items-center justify-between text-xs py-1.5 border-b border-outline-variant/30">
                  <span className="font-medium text-on-surface">{zone}</span>
                  <span className="font-mono tabular-nums text-navy font-semibold">
                    {count} items
                  </span>
                </div>
              ))}
            </div>
            <div className="p-3.5 bg-surface-low rounded-lg text-xs space-y-1">
              <p className="font-semibold text-navy">North Star: Verified Returns</p>
              <p className="text-on-surface-variant tabular-nums">
                {returnedCount} returned of {communityItems.length} total reports · Median time to
                return: 26 hours · Admin 24h SLA compliance: 98.4%
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Community Settings, Immutable Audit Log & Super Admin Onboarding */}
      {tab === 'governance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Community Policy Settings */}
            <div className="lg:col-span-5 bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
              <h2 className="text-base font-display font-bold text-navy">
                Community Policies ({activeCommunity.shortName})
              </h2>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Post Expiry Window (Days)</label>
                  <input
                    type="number"
                    value={expiryDays}
                    onChange={(e) => setExpiryDays(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Daily Post Rate Limit per User</label>
                  <input
                    type="number"
                    value={maxPostsPerDay}
                    onChange={(e) => setMaxPostsPerDay(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Max Open Claims per User</label>
                  <input
                    type="number"
                    value={maxOpenClaims}
                    onChange={(e) => setMaxOpenClaims(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="policy-reason" className="block font-semibold mb-1">
                    Change Reason (Required for Audit)
                  </label>
                  <input
                    id="policy-reason"
                    type="text"
                    value={reasonInput}
                    onChange={(e) => {
                      setReasonInput(e.target.value);
                      setPolicyError(null);
                    }}
                    placeholder="Why are these policies changing?"
                    className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg"
                  />
                </div>
                {policyError && (
                  <p role="alert" className="text-crimson font-semibold">
                    {policyError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPolicyError(null);
                    void adminUpdateCommunitySettings(
                      {
                        ...activeCommunity.settings,
                        expiryDays,
                        maxPostsPerDay,
                        maxOpenClaims,
                      },
                      reasonInput
                    ).then((r) => {
                      if (!r.ok) setPolicyError(r.error || 'Could not save policies.');
                    });
                  }}
                  className="w-full py-2 bg-navy text-white font-semibold rounded-lg hover:bg-cobalt cursor-pointer"
                >
                  Save Community Policies
                </button>
              </div>
            </div>

            {/* Super Admin Community Onboarding (FR-ORG-02 / FR-ADM-07) */}
            <div className="lg:col-span-7 bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-display font-bold text-navy flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-cobalt" />
                  <span>Super Admin Community Onboarding</span>
                </h2>
                <span className="text-xs font-mono text-on-surface-variant tabular-nums">
                  {currentUser.role === 'super_admin'
                    ? `${allCommunities.length} total tenants`
                    : `${communities.length} active tenants`}
                </span>
              </div>

              {currentUser.role !== 'super_admin' ? (
                <div className="p-4 bg-surface-low rounded-lg text-xs text-on-surface-variant flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber shrink-0" />
                  <span>
                    Platform Super Admin permissions are required to onboard new communities.
                  </span>
                </div>
              ) : (
                <div className="space-y-4">
                  <form onSubmit={handleCreateCommunity} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <input
                      type="text"
                      value={newCommName}
                      onChange={(e) => setNewCommName(e.target.value)}
                      placeholder="Community full name (e.g., Oakwood College)"
                      className="px-3 py-2 bg-surface border border-outline-variant rounded-lg"
                    />
                    <input
                      type="text"
                      value={newCommShort}
                      onChange={(e) => setNewCommShort(e.target.value)}
                      placeholder="Short label (e.g., Oakwood)"
                      className="px-3 py-2 bg-surface border border-outline-variant rounded-lg"
                    />
                    <select
                      value={newCommType}
                      onChange={(e) => setNewCommType(e.target.value as CommunityType)}
                      className="px-3 py-2 bg-surface border border-outline-variant rounded-lg"
                    >
                      <option value="college">College / University</option>
                      <option value="company">Company / Office</option>
                      <option value="public">City / Public</option>
                    </select>
                    <input
                      type="text"
                      value={newCommDomains}
                      onChange={(e) => setNewCommDomains(e.target.value)}
                      placeholder="Allowed domains (comma-separated, e.g., oakwood.edu)"
                      className="px-3 py-2 bg-surface border border-outline-variant rounded-lg"
                    />
                    <input
                      type="text"
                      value={newCommZones}
                      onChange={(e) => setNewCommZones(e.target.value)}
                      placeholder="Campus zones (comma-separated)"
                      className="sm:col-span-2 px-3 py-2 bg-surface border border-outline-variant rounded-lg"
                    />
                    <input
                      type="text"
                      value={newCommAdminName}
                      onChange={(e) => setNewCommAdminName(e.target.value)}
                      placeholder="Initial admin name (optional)"
                      className="px-3 py-2 bg-surface border border-outline-variant rounded-lg"
                    />
                    <input
                      type="email"
                      value={newCommAdminEmail}
                      onChange={(e) => setNewCommAdminEmail(e.target.value)}
                      placeholder="Initial admin email (optional)"
                      className="px-3 py-2 bg-surface border border-outline-variant rounded-lg"
                    />
                    {superNotice && (
                      <p className="sm:col-span-2 text-emerald font-semibold">{superNotice}</p>
                    )}
                    {superError && (
                      <p role="alert" className="sm:col-span-2 text-crimson font-semibold">
                        {superError}
                      </p>
                    )}
                    <button
                      type="submit"
                      className="sm:col-span-2 py-2 bg-cobalt text-white font-semibold rounded-lg hover:opacity-95 cursor-pointer"
                    >
                      Create Isolated Community Tenant
                    </button>
                  </form>

                  {/* Platform Community Directory */}
                  <div className="pt-3 border-t border-outline-variant/40 space-y-2 text-xs">
                    <p className="font-semibold text-navy">All Communities (Suspend / Reactivate / Archive)</p>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {allCommunities.map((comm) => (
                        <div
                          key={comm.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-surface-low"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-navy truncate">{comm.name}</p>
                            <p className="text-[11px] font-mono text-on-surface-variant">
                              {comm.type} · {comm.memberCount} members ·{' '}
                              <span
                                className={
                                  comm.status === 'active'
                                    ? 'text-emerald'
                                    : comm.status === 'suspended'
                                    ? 'text-amber'
                                    : 'text-crimson'
                                }
                              >
                                {comm.status}
                              </span>
                            </p>
                          </div>
                          <div className="flex gap-1.5 shrink-0">
                            {comm.status !== 'active' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const reason = reasonInput.trim();
                                  if (reason.length < 2) {
                                    setSuperError('Enter a reason above before changing community status.');
                                    return;
                                  }
                                  setSuperError(null);
                                  void superAdminUpdateCommunity(comm.id, {
                                    status: 'active',
                                    reason,
                                  });
                                }}
                                className="px-2 py-1 rounded bg-emerald-soft text-emerald font-semibold cursor-pointer"
                              >
                                Activate
                              </button>
                            )}
                            {comm.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const reason = reasonInput.trim();
                                  if (reason.length < 2) {
                                    setSuperError('Enter a reason above before suspending a community.');
                                    return;
                                  }
                                  setSuperError(null);
                                  void superAdminUpdateCommunity(comm.id, {
                                    status: 'suspended',
                                    reason,
                                  });
                                }}
                                className="px-2 py-1 rounded bg-amber-soft text-amber font-semibold cursor-pointer"
                              >
                                Suspend
                              </button>
                            )}
                            {comm.status !== 'archived' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const reason = reasonInput.trim();
                                  if (reason.length < 2) {
                                    setSuperError('Enter a reason above before archiving a community.');
                                    return;
                                  }
                                  setSuperError(null);
                                  void superAdminUpdateCommunity(comm.id, {
                                    status: 'archived',
                                    reason,
                                  });
                                }}
                                className="px-2 py-1 rounded bg-crimson-soft text-crimson font-semibold cursor-pointer"
                              >
                                Archive
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Append-Only Audit Log (PRD §18) */}
          <div className="bg-surface-lowest border border-outline-variant/60 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-display font-bold text-navy">
              Immutable Append-Only Audit Log
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-outline-variant/60 text-on-surface-variant">
                    <th className="py-2 pr-4">Timestamp (UTC)</th>
                    <th className="py-2 pr-4">Actor &amp; Device</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Target</th>
                    <th className="py-2">Details, Changes &amp; Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {communityAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-on-surface-variant">
                        No audit events recorded for this community yet.
                      </td>
                    </tr>
                  ) : (
                    communityAuditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-on-surface-variant whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          <span className="font-semibold text-navy">{log.actorName}</span>
                          {log.deviceClass && log.deviceClass !== 'unknown' && (
                            <span className="ml-1.5 text-[10px] font-mono text-on-surface-variant">
                              ({log.deviceClass})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-cobalt whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-2.5 pr-4 font-mono whitespace-nowrap">
                          {log.targetEntity} ({log.targetId})
                        </td>
                        <td className="py-2.5 text-on-surface-variant">
                          <div>{log.details}</div>
                          {(log.previousValue !== undefined || log.newValue !== undefined) && (
                            <div className="text-[11px] font-mono mt-0.5 text-navy/80">
                              {log.previousValue !== undefined
                                ? `${JSON.stringify(log.previousValue)} → `
                                : ''}
                              {log.newValue !== undefined ? JSON.stringify(log.newValue) : ''}
                            </div>
                          )}
                          {log.reason && (
                            <div className="text-[11px] mt-0.5">Reason: {log.reason}</div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
