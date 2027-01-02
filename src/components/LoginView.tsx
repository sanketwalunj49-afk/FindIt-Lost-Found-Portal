import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  LogOut,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';

type PanelMode = 'select' | 'community' | 'admin' | 'verify';
type CommunityMode = 'register' | 'login';

const EMAIL_RE =
  /^[^\s@]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

function evaluatePassword(pw: string) {
  return {
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /[0-9]/.test(pw),
  };
}

export const LoginView: React.FC = () => {
  const {
    currentUser,
    backendError,
    retryLoadCommunities,
    pendingUrlAction,
    clearPendingUrlAction,
    registerVisitor,
    completeEmailVerification,
    loginVisitor,
    adminLoginVisitor,
    logout,
    setScreen,
    toast,
  } = useFindIt();

  const [panel, setPanel] = useState<PanelMode>('select');
  const [communityMode, setCommunityMode] = useState<CommunityMode>('register');

  // Register state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Member Login state
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [showMemberPassword, setShowMemberPassword] = useState(false);

  // Admin Login state
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  // Email verification fallback (for private campus accounts when SMTP is enabled)
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState('');

  // Shared feedback state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Preserve email verification deep links (#/verify-email?token=...)
  useEffect(() => {
    if (!pendingUrlAction) return;
    if (pendingUrlAction.type === 'verify-email') {
      setPanel('verify');
      setPendingEmail('your email');
      setVerificationToken(pendingUrlAction.token);
      setError(null);
      setSuccessMsg('Verification token loaded. Click Verify to activate your account.');
    }
    clearPendingUrlAction();
  }, [pendingUrlAction, clearPendingUrlAction]);

  const clearFeedback = () => {
    setError(null);
    setSuccessMsg(null);
    setFieldErrors({});
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const errs: Record<string, string> = {};
    if (fullName.trim().length < 2 || fullName.trim().length > 50) {
      errs.fullName = 'Full name must be between 2 and 50 characters.';
    }
    if (!regEmail.trim() || !EMAIL_RE.test(regEmail.trim())) {
      errs.email = 'Please enter a valid email address (e.g., name@gmail.com).';
    }
    const pw = evaluatePassword(regPassword);
    if (!pw.length || !pw.upper || !pw.lower || !pw.number) {
      errs.password = 'Password must be 8+ characters with uppercase, lowercase, and a number.';
    }
    if (regConfirmPassword !== regPassword) {
      errs.confirmPassword = 'Passwords do not match.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    const res = await registerVisitor({
      fullName: fullName.trim(),
      email: regEmail.trim(),
      password: regPassword,
      confirmPassword: regConfirmPassword,
      consentAccepted: true,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Registration failed. Please try again.');
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      return;
    }

    if (res.autoActivated) {
      setSuccessMsg('Registration Successful! Redirecting to your dashboard...');
      return;
    }

    if (res.pendingVerificationEmail) {
      setPendingEmail(res.pendingVerificationEmail);
      if (res.devVerificationToken) {
        setVerificationToken(res.devVerificationToken);
      }
      setPanel('verify');
      setSuccessMsg('Registration Successful! Please verify your email to activate your account.');
    }
  };

  const handleMemberLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const errs: Record<string, string> = {};
    if (!memberEmail.trim() || !EMAIL_RE.test(memberEmail.trim())) {
      errs.memberEmail = 'Please enter a valid email address.';
    }
    if (!memberPassword) {
      errs.memberPassword = 'Password is required.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    const res = await loginVisitor(memberEmail.trim(), memberPassword);
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Invalid email or password.');
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const errs: Record<string, string> = {};
    if (!adminEmail.trim() || !EMAIL_RE.test(adminEmail.trim())) {
      errs.adminEmail = 'Please enter a valid admin email address.';
    }
    if (!adminPassword) {
      errs.adminPassword = 'Password is required.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    const res = await adminLoginVisitor(adminEmail.trim(), adminPassword);
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Invalid admin email or password.');
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!verificationToken.trim()) {
      setError('Please enter your verification token.');
      return;
    }
    setSubmitting(true);
    const res = await completeEmailVerification(verificationToken.trim());
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Verification failed.');
    }
  };

  const pwChecks = evaluatePassword(regPassword);

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      {/* Simple Top Header */}
      <header className="bg-surface-lowest border-b border-outline-variant/50">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setPanel('select');
              clearFeedback();
            }}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-navy text-white font-display font-bold text-sm flex items-center justify-center">
              FI
            </div>
            <div className="text-left">
              <span className="block text-lg font-display font-bold text-navy leading-tight">
                FindIt
              </span>
              <span className="block text-[11px] text-on-surface-variant">
                Lost &amp; Found Portal
              </span>
            </div>
          </button>

          {currentUser && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setScreen(
                    currentUser.role === 'admin' || currentUser.role === 'super_admin'
                      ? 'admin'
                      : 'user-panel'
                  )
                }
                className="px-3 py-1.5 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
              >
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-crimson-soft text-crimson text-xs font-semibold rounded-lg hover:opacity-90 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Centered Container */}
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-2xl space-y-6">
          {backendError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-amber-soft/80 border border-amber/35 text-amber text-xs flex items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{backendError}</span>
              </span>
              <button
                type="button"
                onClick={() => void retryLoadCommunities()}
                className="px-3 py-1 rounded-md bg-white text-navy font-semibold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {panel === 'select' && (
            <div className="space-y-8">
              <div className="text-center space-y-2">
                <h1 className="text-3xl sm:text-4xl font-display font-bold text-navy tracking-tight">
                  Welcome to FindIt
                </h1>
                <p className="text-sm sm:text-base text-on-surface-variant">
                  Choose how you want to continue.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* Option 1: Join Community */}
                <button
                  type="button"
                  onClick={() => {
                    clearFeedback();
                    setCommunityMode('register');
                    setPanel('community');
                  }}
                  className="group text-left bg-surface-lowest border-2 border-outline-variant/60 hover:border-cobalt rounded-2xl p-7 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-6"
                >
                  <div className="space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-cobalt-soft text-cobalt flex items-center justify-center">
                      <Users className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-xl font-display font-bold text-navy">
                        Join Community
                      </h2>
                      <p className="text-sm text-on-surface-variant leading-relaxed">
                        New members can register with their own Name, Gmail, and Password. Existing
                        members can log in here.
                      </p>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-2 text-sm font-semibold text-cobalt group-hover:translate-x-0.5 transition-transform">
                    <span>Register or Member Login</span>
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </button>

                {/* Option 2: Admin Login */}
                <button
                  type="button"
                  onClick={() => {
                    clearFeedback();
                    setPanel('admin');
                  }}
                  className="group text-left bg-navy text-white border-2 border-navy hover:border-cobalt rounded-2xl p-7 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-6"
                >
                  <div className="space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-white/15 text-white flex items-center justify-center">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-xl font-display font-bold">Admin Login</h2>
                      <p className="text-sm text-white/75 leading-relaxed">
                        Restricted access for authorized administrators to manage members and lost
                        &amp; found reports.
                      </p>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-2 text-sm font-semibold text-white group-hover:translate-x-0.5 transition-transform">
                    <span>Sign in as Admin</span>
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </button>
              </div>
            </div>
          )}

          {panel === 'community' && (
            <div className="w-full max-w-md mx-auto bg-surface-lowest border border-outline-variant/60 rounded-2xl shadow-sm p-6 sm:p-8 space-y-5">
              <button
                type="button"
                onClick={() => {
                  clearFeedback();
                  setPanel('select');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant hover:text-navy cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              <div className="space-y-1">
                <h1 className="text-2xl font-display font-bold text-navy">Join Community</h1>
                <p className="text-xs text-on-surface-variant">
                  {communityMode === 'register'
                    ? 'Create your account with your own name, Gmail, and password.'
                    : 'Log in using the Gmail and password you registered with.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-surface-low rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setCommunityMode('register');
                    clearFeedback();
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    communityMode === 'register'
                      ? 'bg-surface-lowest text-navy shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCommunityMode('login');
                    clearFeedback();
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    communityMode === 'login'
                      ? 'bg-surface-lowest text-navy shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Login
                </button>
              </div>

              {communityMode === 'register' ? (
                <form onSubmit={handleRegister} noValidate className="space-y-4">
                  <div>
                    <label
                      htmlFor="join-fullname"
                      className="block text-xs font-semibold text-on-surface mb-1"
                    >
                      Full Name
                    </label>
                    <input
                      id="join-fullname"
                      type="text"
                      autoComplete="name"
                      autoFocus
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                    {fieldErrors.fullName && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="join-email"
                      className="block text-xs font-semibold text-on-surface mb-1"
                    >
                      Gmail / Email Address
                    </label>
                    <input
                      id="join-email"
                      type="email"
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                    {fieldErrors.email && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="join-password"
                      className="block text-xs font-semibold text-on-surface mb-1"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="join-password"
                        type={showRegPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="8+ chars, uppercase, lowercase, number"
                        className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((p) => !p)}
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
                      {[
                        { ok: pwChecks.length, label: '8+ chars' },
                        { ok: pwChecks.upper, label: 'Uppercase' },
                        { ok: pwChecks.lower, label: 'Lowercase' },
                        { ok: pwChecks.number, label: 'Number' },
                      ].map((item) => (
                        <span
                          key={item.label}
                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                            item.ok ? 'text-emerald' : 'text-on-surface-variant'
                          }`}
                        >
                          {item.ok ? <Check className="w-3 h-3" /> : <X className="w-3 h-3 opacity-60" />}
                          <span>{item.label}</span>
                        </span>
                      ))}
                    </div>
                    {fieldErrors.password && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.password}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="join-confirm-password"
                      className="block text-xs font-semibold text-on-surface mb-1"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="join-confirm-password"
                      type={showRegPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                    {fieldErrors.confirmPassword && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.confirmPassword}
                      </p>
                    )}
                  </div>

                  {error && (
                    <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
                      {error}
                    </div>
                  )}
                  {successMsg && (
                    <div className="p-3 rounded-lg bg-emerald-soft text-emerald text-xs font-semibold flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Creating Account...' : 'Create Account'}
                  </button>

                  <p className="text-[11px] text-center text-on-surface-variant">
                    By creating an account, you agree to FindIt&apos;s Privacy Notice (v1.2). Your
                    email is never displayed publicly.
                  </p>
                </form>
              ) : (
                <form onSubmit={handleMemberLogin} noValidate className="space-y-4">
                  <div>
                    <label
                      htmlFor="member-login-email"
                      className="block text-xs font-semibold text-on-surface mb-1"
                    >
                      Gmail / Email
                    </label>
                    <input
                      id="member-login-email"
                      type="email"
                      autoComplete="email"
                      autoFocus
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                    {fieldErrors.memberEmail && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.memberEmail}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="member-login-password"
                      className="block text-xs font-semibold text-on-surface mb-1"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="member-login-password"
                        type={showMemberPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={memberPassword}
                        onChange={(e) => setMemberPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                      />
                      <button
                        type="button"
                        onClick={() => setShowMemberPassword((p) => !p)}
                        aria-label={showMemberPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
                      >
                        {showMemberPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {fieldErrors.memberPassword && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.memberPassword}
                      </p>
                    )}
                  </div>

                  {error && (
                    <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Logging in...' : 'Login'}
                  </button>
                </form>
              )}
            </div>
          )}

          {panel === 'admin' && (
            <div className="w-full max-w-md mx-auto bg-surface-lowest border border-outline-variant/60 rounded-2xl shadow-sm p-6 sm:p-8 space-y-5">
              <button
                type="button"
                onClick={() => {
                  clearFeedback();
                  setPanel('select');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant hover:text-navy cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-navy text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-xl font-display font-bold text-navy">Admin Login</h1>
                  <p className="text-xs text-on-surface-variant">
                    Authorized administrator access only.
                  </p>
                </div>
              </div>

              <form onSubmit={handleAdminLogin} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-login-email"
                    className="block text-xs font-semibold text-on-surface mb-1"
                  >
                    Admin Email
                  </label>
                  <input
                    id="admin-login-email"
                    type="email"
                    autoComplete="email"
                    autoFocus
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="Enter admin email"
                    className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                  />
                  {fieldErrors.adminEmail && (
                    <p role="alert" className="text-xs text-crimson mt-1">
                      {fieldErrors.adminEmail}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="admin-login-password"
                    className="block text-xs font-semibold text-on-surface mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-login-password"
                      type={showAdminPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((p) => !p)}
                      aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
                    >
                      {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {fieldErrors.adminPassword && (
                    <p role="alert" className="text-xs text-crimson mt-1">
                      {fieldErrors.adminPassword}
                    </p>
                  )}
                </div>

                {error && (
                  <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Signing in...' : 'Admin Login'}
                </button>
              </form>
            </div>
          )}

          {panel === 'verify' && (
            <div className="w-full max-w-md mx-auto bg-surface-lowest border border-outline-variant/60 rounded-2xl shadow-sm p-6 sm:p-8 space-y-4">
              <h1 className="text-xl font-display font-bold text-navy">Verify Your Email</h1>
              <p className="text-xs text-on-surface-variant">
                Enter the verification token sent to{' '}
                <strong className="text-navy">{pendingEmail}</strong>.
              </p>
              <form onSubmit={handleVerify} className="space-y-4">
                <input
                  type="text"
                  value={verificationToken}
                  onChange={(e) => setVerificationToken(e.target.value)}
                  placeholder="Verification token"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-surface border border-outline-variant rounded-lg"
                />
                {successMsg && (
                  <p className="p-2.5 rounded-lg bg-emerald-soft text-emerald text-xs font-semibold">
                    {successMsg}
                  </p>
                )}
                {error && (
                  <p role="alert" className="p-2.5 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald text-white text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Verifying...' : 'Verify & Continue'}
                </button>
              </form>
            </div>
          )}
        </div>
      </main>

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-navy text-white px-4 py-3 rounded-xl shadow-lg text-sm font-medium"
        >
          {toast}
        </div>
      )}
    </div>
  );
};
