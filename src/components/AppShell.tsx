import React, { useState } from 'react';
import {
  Bell,
  Building2,
  Compass,
  FolderKanban,
  LayoutDashboard,
  LogIn,
  LogOut,
  Map,
  Menu,
  MessageSquare,
  PlusCircle,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { ScreenId } from '../types/findit';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const {
    screen,
    setScreen,
    communities,
    activeCommunity,
    switchCommunity,
    users,
    currentUser,
    switchPersona,
    logout,
    unreadNotificationCount,
    unreadMessageCount,
    toast,
  } = useFindIt();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!currentUser) return <>{children}</>;

  const isAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';

  const navItems: {
    id: ScreenId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'user-panel', label: 'User Panel', icon: LayoutDashboard },
    { id: 'feed', label: 'Discover Feed', icon: Compass },
    { id: 'map', label: 'Map View', icon: Map },
    { id: 'report', label: 'Report Item', icon: PlusCircle },
    { id: 'my-items', label: 'My Items & History', icon: FolderKanban },
    {
      id: 'messages',
      label: 'Masked Messages',
      icon: MessageSquare,
      badge: unreadMessageCount,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotificationCount,
    },
    { id: 'profile', label: 'Profile & Privacy', icon: Settings },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: currentUser.role === 'super_admin' ? 'Admin Panel (Ops)' : 'Admin Panel',
      icon: ShieldAlert,
    });
  }

  const handleNav = (id: ScreenId) => {
    setScreen(id);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between">
      <div>
        <div className="flex items-center justify-between px-3 py-2 mb-5">
          <button
            type="button"
            onClick={() => handleNav(isAdmin ? 'admin' : 'user-panel')}
            className="text-xl font-display font-bold tracking-tight text-navy cursor-pointer"
          >
            FindIt
          </button>
          <span className="text-xs font-mono text-on-surface-variant">
            {currentUser.role === 'super_admin'
              ? 'Super Admin'
              : currentUser.role === 'admin'
              ? 'Admin'
              : 'Member'}
          </span>
        </div>

        {/* Active Community Scope Switcher */}
        <div className="mb-5 px-2">
          <label className="block text-xs font-medium text-on-surface-variant mb-1.5 px-1">
            Community Scope
          </label>
          <div className="relative">
            <Building2 className="w-4 h-4 text-cobalt absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label="Active community tenant"
              value={activeCommunity.id}
              onChange={(e) => switchCommunity(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs font-semibold bg-surface-lowest border border-outline-variant/70 rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt cursor-pointer"
            >
              {communities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortName}
                </option>
              ))}
            </select>
          </div>
          {activeCommunity.type === 'public' && (
            <p className="text-[11px] text-amber mt-1.5 px-1 font-medium">
              Public community · Stricter verification
            </p>
          )}
        </div>

        <nav aria-label="Primary portal navigation" className="space-y-1 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-navy text-white font-semibold'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      active ? 'bg-white/20 text-white' : 'bg-cobalt-soft text-cobalt'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Role / Persona Switcher + Sign Out */}
      <div className="pt-4 border-t border-outline-variant/50 space-y-3 px-2">
        <div>
          <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
            Demo Role Switcher
          </label>
          <select
            aria-label="Switch signed-in user role"
            value={currentUser.id}
            onChange={(e) => switchPersona(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs bg-surface-lowest border border-outline-variant/70 rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt cursor-pointer"
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName} ({u.role.replace('_', ' ')})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5 px-1 py-1">
          <div className="w-8 h-8 rounded-lg bg-navy text-white text-xs font-bold flex items-center justify-center shrink-0">
            {currentUser.initials}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-on-surface truncate">
              {currentUser.displayName}
            </p>
            <p className="text-[11px] text-on-surface-variant truncate">
              {currentUser.titleOrUnit}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleNav('login')}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-xs font-semibold text-navy hover:border-cobalt hover:text-cobalt transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Login</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-crimson-soft text-xs font-semibold text-crimson hover:opacity-90 transition-opacity cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface text-on-surface flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 h-screen sticky top-0 bg-surface-low border-r border-outline-variant/50 p-4 shrink-0">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-navy/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-surface-low p-4 shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Context Header */}
        <header className="sticky top-0 z-30 bg-surface-lowest/95 backdrop-blur-sm border-b border-outline-variant/40">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-lg text-on-surface-variant hover:bg-surface-low cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="font-semibold text-navy truncate">{activeCommunity.name}</span>
                <span className="text-on-surface-variant hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <span className="text-on-surface-variant capitalize hidden sm:inline truncate">
                  {screen.replace('-', ' ')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setScreen('notifications')}
                aria-label="Open notifications"
                className="relative p-2 rounded-lg text-on-surface-variant hover:bg-surface-low hover:text-on-surface transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-crimson text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                    {unreadNotificationCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setScreen('report')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span className="hidden sm:inline">Report Item</span>
              </button>

              <button
                type="button"
                onClick={() => handleNav('login')}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-outline-variant bg-surface-lowest text-navy text-xs font-semibold rounded-lg hover:border-cobalt hover:text-cobalt transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Login</span>
              </button>

              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-crimson-soft text-crimson text-xs font-semibold rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-6">
          {children}
        </main>
      </div>

      {/* Live Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-navy text-white px-4 py-3 rounded-xl shadow-lg border border-white/10 text-sm font-medium"
        >
          {toast}
        </div>
      )}
    </div>
  );
};
