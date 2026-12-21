import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserCog,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';

type AuthTab = 'login' | 'register';

export const LoginView: React.FC = () => {
  const {
    communities,
    users,
    currentUser,
    loginVisitor,
    registerVisitor,
    completeEmailVerification,
    switchPersona,
    logout,
    setScreen,
    toast,
  } = useFindIt();

  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('aarav.sharma@university.edu');
  const [password, setPassword] = useState('••••••••••••');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Registration state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [communityId, setCommunityId] = useState(communities[0]?.id || 'comm-univ');
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  const matchedAccount = useMemo(
    () => users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase()),
    [users, email]
  );

  const selectedCommunity = useMemo(
    () => communities.find((c) => c.id === communityId) || communities[0],
    [communities, communityId]
  );

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const res = loginVisitor(email, password);
    if (!res.ok) {
      setAuthError(res.error || 'Could not sign in.');
      if (res.error?.toLowerCase().includes('pending')) {
        setPendingEmail(email.trim().toLowerCase());
      }
    }
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!fullName.trim()) {
      setAuthError('Please enter your full name.');
      return;
    }
    if (!regEmail.trim() || !regEmail.includes('@')) {
      setAuthError('Please enter a valid community email address.');
      return;
    }
    if (regPassword.trim().length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }
    if (!consentAccepted) {
      setAuthError('Please accept the FindIt privacy and retention policy to continue.');
      return;
    }

    const res = registerVisitor({
      fullName,
      email: regEmail,
      password: regPassword,
      communityId,
      consentAccepted,
    });
    if (!res.ok) {
      setAuthError(res.error || 'Registration failed.');
      return;
    }
    if (res.pendingVerificationEmail) {
      setPendingEmail(res.pendingVerificationEmail);
    }
  };

  const quickAccounts = useMemo(
    () => [
      {
        user: users.find((u) => u.id === 'user-aarav') || users.find((u) => u.role === 'member'),
        badge: 'User Panel',
        subtitle: 'Member · Report, match & claim items',
        icon: UserCheck,
        tone: 'bg-cobalt-soft/70 text-cobalt border-cobalt/20',
      },
      {
        user: users.find((u) => u.id === 'user-meera') || users.find((u) => u.role === 'admin'),
        badge: 'Admin Panel',
        subtitle: 'Community Admin · Moderation & custody',
        icon: ShieldCheck,
        tone: 'bg-emerald-soft/80 text-emerald border-emerald/25',
      },
      {
        user: users.find((u) => u.id === 'user-super') || users.find((u) => u.role === 'super_admin'),
        badge: 'Super Admin',
        subtitle: 'Platform Ops · Multi-tenant governance',
        icon: UserCog,
        tone: 'bg-amber-soft/80 text-amber border-amber/25',
      },
    ],
    [users]
  );

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-outline-variant/50 bg-surface-lowest/90 backdrop-blur-sm">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-navy text-white font-display font-bold text-sm flex items-center justify-center">
              FI
            </div>
            <div>
              <span className="text-lg font-display font-bold text-navy tracking-tight">FindIt</span>
              <span className="hidden sm:inline text-xs text-on-surface-variant ml-2.5">
                Verified Lost &amp; Found Portal
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {currentUser ? (
              <>
                <span className="text-xs text-on-surface-variant hidden md:inline">
                  Signed in as <strong className="text-navy">{currentUser.displayName}</strong> (
                  {currentUser.role.replace('_', ' ')})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setScreen(
                      currentUser.role === 'admin' || currentUser.role === 'super_admin'
                        ? 'admin'
                        : 'user-panel'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
                >
                  <span>
                    Back to{' '}
                    {currentUser.role === 'admin' || currentUser.role === 'super_admin'
                      ? 'Admin Panel'
                      : 'User Panel'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-crimson-soft text-crimson text-xs font-semibold rounded-lg hover:opacity-90 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const member = users.find((u) => u.role === 'member');
                    if (member) switchPersona(member.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-cobalt-soft text-cobalt text-xs font-semibold rounded-lg hover:bg-cobalt hover:text-white transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>User Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const admin = users.find((u) => u.role === 'admin');
                    if (admin) switchPersona(admin.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Admin Login</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setScreen('landing')}
              className="text-xs font-semibold text-on-surface-variant hover:text-cobalt hover:underline cursor-pointer ml-1"
            >
              Overview
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 lg:py-12">
        <div className="max-w-[1100px] w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Panel: Brand & Role Quick Access */}
          <section className="lg:col-span-5 bg-navy text-white rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-8 shadow-lg">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-cobalt-soft">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Multi-Tenant Campus &amp; Org Security</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight leading-tight">
                Sign in to your User or Admin Panel
              </h1>
              <p className="text-sm text-white/75 leading-relaxed">
                Access community-scoped lost &amp; found feeds, rule-based matching, masked
                handover chat, and administrative moderation queues.
              </p>

              <ul className="space-y-2.5 pt-2 text-xs text-white/80">
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-soft shrink-0" />
                  <span>EXIF metadata stripped automatically on every uploaded item photo</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-soft shrink-0" />
                  <span>Private identifying details stay hidden until claim verification</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-soft shrink-0" />
                  <span>Immutable append-only audit logs for all admin moderation actions</span>
                </li>
              </ul>
            </div>

            {/* Instant Role Login Cards */}
            <div className="space-y-2.5 pt-4 border-t border-white/15">
              <p className="text-[11px] font-mono uppercase tracking-wider text-white/60">
                Instant Demo Access (One-Click Panel Launch)
              </p>
              <div className="space-y-2">
                {quickAccounts.map((item) => {
                  if (!item.user) return null;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.user.id}
                      type="button"
                      onClick={() => switchPersona(item.user!.id)}
                      className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 transition-colors text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-white/12 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-cobalt-soft" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {item.user.displayName}
                          </p>
                          <p className="text-[11px] text-white/65 truncate">{item.subtitle}</p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold border shrink-0 ${item.tone}`}
                      >
                        {item.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Right Panel: Sign In / Create Account Card */}
          <section className="lg:col-span-7 bg-surface-lowest border border-outline-variant/60 rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col justify-center">
            {/* Auth Mode Switcher */}
            <div className="flex items-center justify-between gap-4 mb-6">
              <div className="inline-flex p-1 bg-surface-low rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setAuthError(null);
                    setPendingEmail(null);
                  }}
                  className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    tab === 'login'
                      ? 'bg-surface-lowest text-navy shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('register');
                    setAuthError(null);
                    setPendingEmail(null);
                  }}
                  className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    tab === 'register'
                      ? 'bg-surface-lowest text-navy shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <span className="text-xs font-mono text-on-surface-variant hidden sm:inline">
                {communities.length} active communities
              </span>
            </div>

            {pendingEmail ? (
              <div className="p-6 rounded-xl bg-surface-low border border-cobalt/30 space-y-4">
                <div className="flex items-center gap-2.5 text-cobalt">
                  <Mail className="w-5 h-5" />
                  <h2 className="text-lg font-display font-bold text-navy">
                    Verify Your Community Email
                  </h2>
                </div>
                <p className="text-sm text-on-surface-variant">
                  A single-use verification link was generated for{' '}
                  <span className="font-mono font-semibold text-navy">{pendingEmail}</span>. Confirm
                  below to activate your membership and open your User Panel.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => completeEmailVerification(pendingEmail)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Verify Email &amp; Enter User Panel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingEmail(null)}
                    className="px-4 py-2.5 text-xs font-semibold text-on-surface-variant hover:text-navy cursor-pointer"
                  >
                    Back to Login
                  </button>
                </div>
              </div>
            ) : tab === 'login' ? (
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-5">
                <div>
                  <h2 className="text-xl font-display font-bold text-navy">Welcome back</h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Enter your community email to route directly to your User Panel or Admin Panel.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="login-email" className="text-xs font-semibold text-on-surface">
                        Community Email Address
                      </label>
                      {matchedAccount && (
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-cobalt-soft text-cobalt">
                          Role: {matchedAccount.role.replace('_', ' ')}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@university.edu"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-xs font-semibold text-on-surface mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-on-surface-variant">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-outline-variant text-cobalt focus:ring-cobalt"
                      />
                      <span>Keep session active on this device</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('meera.rao@university.edu');
                        setPassword('admin-demo-pass');
                        setAuthError(null);
                      }}
                      className="text-cobalt font-semibold hover:underline cursor-pointer"
                    >
                      Fill Admin Email
                    </button>
                  </div>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Login</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {/* Known demo emails helper */}
                <div className="pt-4 border-t border-outline-variant/40">
                  <p className="text-[11px] font-semibold text-on-surface-variant mb-2">
                    Available Demo Accounts (Click to populate):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {users.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setEmail(u.email);
                          setPassword('demo-password');
                          setAuthError(null);
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                          email.trim().toLowerCase() === u.email.toLowerCase()
                            ? 'bg-cobalt-soft text-cobalt border-cobalt/40 font-semibold'
                            : 'bg-surface-low text-on-surface-variant border-outline-variant/60 hover:text-navy'
                        }`}
                      >
                        {u.email} ({u.role.replace('_', ' ')})
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} noValidate className="space-y-4">
                <div>
                  <h2 className="text-xl font-display font-bold text-navy">
                    Create Community Account
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Register as a verified member to report items, receive match alerts, and submit
                    claims.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-on-surface mb-1">
                      Full Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Maya Patel"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-community" className="block text-xs font-semibold text-on-surface mb-1">
                      Community Workspace
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-cobalt absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        id="reg-community"
                        value={communityId}
                        onChange={(e) => setCommunityId(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                      >
                        {communities.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-on-surface mb-1">
                    Community Email
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder={
                      selectedCommunity?.allowedDomains[0]
                        ? `name@${selectedCommunity.allowedDomains[0]}`
                        : 'name@example.com'
                    }
                    className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                  />
                  {selectedCommunity && selectedCommunity.allowedDomains.length > 0 && (
                    <p className="text-[11px] text-on-surface-variant mt-1">
                      Accepted domains: {selectedCommunity.allowedDomains.join(', ')}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-on-surface mb-1">
                    Password
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-on-surface-variant cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    className="mt-0.5 rounded border-outline-variant text-cobalt focus:ring-cobalt"
                  />
                  <span>
                    I consent to FindIt&apos;s privacy notice (v1.2), EXIF photo stripping, and
                    community retention policies.
                  </span>
                </label>

                {authError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
                >
                  <span>Create Account &amp; Send Verification</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </section>
        </div>
      </main>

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
