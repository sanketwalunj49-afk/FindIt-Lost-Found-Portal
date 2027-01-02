import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { communitiesApi } from '../api/communitiesApi';
import { useFindIt } from '../context/FindItContext';
import type { Community } from '../types/findit';

type AuthTab = 'login' | 'admin' | 'register' | 'forgot';
const REMEMBER_EMAIL_KEY = 'findit_remembered_email';

const DEV_DEMO_ACCOUNTS = [
  { label: 'Member (Aarav)', role: 'member', email: 'aarav.sharma@university.edu' },
  { label: 'Admin (Meera)', role: 'admin', email: 'meera.rao@university.edu' },
  { label: 'Super Admin (Jordan)', role: 'super_admin', email: 'jordan.davis@findit.portal' },
] as const;

function evaluatePassword(pw: string) {
  return {
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /[0-9]/.test(pw),
  };
}

const PasswordChecklist: React.FC<{ password: string }> = ({ password }) => {
  const checks = evaluatePassword(password);
  const items = [
    { ok: checks.length, label: '8+ chars' },
    { ok: checks.upper, label: 'Uppercase' },
    { ok: checks.lower, label: 'Lowercase' },
    { ok: checks.number, label: 'Number' },
  ];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5" aria-live="polite">
      {items.map((item) => (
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
  );
};

export const LoginView: React.FC = () => {
  const {
    communities,
    communitiesLoading,
    currentUser,
    backendError,
    retryLoadCommunities,
    pendingUrlAction,
    clearPendingUrlAction,
    loginVisitor,
    adminLoginVisitor,
    registerVisitor,
    completeEmailVerification,
    resendVerificationEmail,
    forgotPassword,
    resetPassword,
    logout,
    setScreen,
    toast,
  } = useFindIt();

  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [rememberEmail, setRememberEmail] = useState(() => {
    try {
      return Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY));
    } catch {
      return true;
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [devLoginEmail, setDevLoginEmail] = useState<string | null>(null);
  const [devTokenAutoFilled, setDevTokenAutoFilled] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Registration state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhoneNumber, setRegPhoneNumber] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [communityId, setCommunityId] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [domainHint, setDomainHint] = useState<{
    matched: Community | null;
    alternatives: Community[];
  } | null>(null);

  // Email verification state
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState('');
  const [emailQueuedNotice, setEmailQueuedNotice] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Password reset state
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStage, setResetStage] = useState<'request' | 'confirm'>('request');

  const publicCommunity = useMemo(
    () => communities.find((c) => c.type === 'public'),
    [communities]
  );
  const effectiveCommunityId = communityId || publicCommunity?.id || communities[0]?.id || '';
  const selectedCommunity = useMemo(
    () =>
      communities.find((c) => c.id === effectiveCommunityId) || publicCommunity || communities[0],
    [communities, effectiveCommunityId, publicCommunity]
  );

  // Handle email deep links: #/verify-email?token=... and #/reset-password?token=...
  useEffect(() => {
    if (!pendingUrlAction) return;
    if (pendingUrlAction.type === 'verify-email') {
      setPendingEmail('your community email');
      setVerificationToken(pendingUrlAction.token);
      setAuthError(null);
      setAuthNotice('Verification token loaded from link. Confirm below to activate your account.');
    } else if (pendingUrlAction.type === 'reset-password') {
      setTab('forgot');
      setResetStage('confirm');
      setPendingEmail(null);
      setResetToken(pendingUrlAction.token);
      setAuthError(null);
      setAuthNotice('Reset token loaded from link. Choose a new password below.');
    }
    clearPendingUrlAction();
  }, [pendingUrlAction, clearPendingUrlAction]);

  // 60-second resend cooldown timer (PRD §10)
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  // Live domain resolution check during registration (FR-AUTH-02)
  useEffect(() => {
    const trimmed = regEmail.trim().toLowerCase();
    const parts = trimmed.split('@');
    if (tab !== 'register' || parts.length !== 2 || !parts[1].includes('.')) {
      setDomainHint(null);
      return;
    }

    let cancelled = false;
    const handle = window.setTimeout(async () => {
      try {
        const res = await communitiesApi.resolveByEmail(trimmed);
        if (!cancelled) {
          setDomainHint({
            matched: res.matchedCommunity,
            alternatives: res.publicAlternatives,
          });
          if (res.matchedCommunity) {
            setCommunityId(res.matchedCommunity.id);
          } else if (res.publicAlternatives.length > 0) {
            setCommunityId(res.publicAlternatives[0].id);
          }
        }
      } catch {
        if (!cancelled) setDomainHint(null);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [regEmail, tab]);

  const clearFeedback = () => {
    setAuthError(null);
    setAuthErrorCode(null);
    setAuthNotice(null);
    setFieldErrors({});
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const errors: Record<string, string> = {};
    if (!email.trim() || !/^[^\s@]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(email.trim())) {
      errors.email = 'Please enter a valid email address (e.g., name@gmail.com — no dot right after @).';
    }
    if (!password) {
      errors.password = 'Password is required.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    const res =
      tab === 'admin'
        ? await adminLoginVisitor(email, password, honeypot)
        : await loginVisitor(email, password, honeypot);
    setSubmitting(false);

    if (!res.ok) {
      setAuthError(res.error || 'Could not sign in.');
      setAuthErrorCode(res.code || null);
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      if (res.code === 'EMAIL_NOT_VERIFIED') {
        setPendingEmail(email.trim().toLowerCase());
      }
      return;
    }

    try {
      if (rememberEmail) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim().toLowerCase());
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  };

  const handleQuickDemoSignIn = async (demoEmail: string) => {
    if (!import.meta.env.DEV || submitting) return;
    clearFeedback();
    setEmail(demoEmail);
    setPassword('FindItDemo123!');
    setDevLoginEmail(demoEmail);
    setSubmitting(true);
    const res = await loginVisitor(demoEmail, 'FindItDemo123!', '');
    setSubmitting(false);
    setDevLoginEmail(null);
    if (!res.ok) {
      setAuthError(res.error || 'Demo sign-in failed. Ensure backend is running.');
      setAuthErrorCode(res.code || null);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const errors: Record<string, string> = {};
    if (fullName.trim().length < 2 || fullName.trim().length > 50) {
      errors.fullName = 'Full name must be between 2 and 50 characters.';
    }
    if (!regEmail.trim() || !/^[^\s@]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(regEmail.trim())) {
      errors.email = 'Please enter a valid email address (e.g., name@gmail.com — no dot right after @).';
    }
    const phoneDigits = regPhoneNumber.replace(/\D/g, '');
    if (
      !regPhoneNumber.trim() ||
      phoneDigits.length < 10 ||
      phoneDigits.length > 15 ||
      !/^[+\d\s\-()]+$/.test(regPhoneNumber.trim())
    ) {
      errors.phoneNumber = 'Please enter a valid phone number (10–15 digits).';
    }
    const pwCheck = evaluatePassword(regPassword);
    if (!pwCheck.length || !pwCheck.upper || !pwCheck.lower || !pwCheck.number) {
      errors.password =
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
    }
    if (regConfirmPassword !== regPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    if (!consentAccepted) {
      errors.consentAccepted = 'You must accept the Privacy Notice and Terms to register.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    const res = await registerVisitor({
      fullName,
      email: regEmail,
      phoneNumber: regPhoneNumber.trim(),
      password: regPassword,
      confirmPassword: regConfirmPassword,
      communityId: effectiveCommunityId || undefined,
      consentAccepted,
      honeypot,
    });
    setSubmitting(false);

    if (!res.ok) {
      setAuthError(res.error || 'Registration failed.');
      setAuthErrorCode(res.code || null);
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      if (res.code === 'EMAIL_PENDING_VERIFICATION' && res.pendingVerificationEmail) {
        setPendingEmail(res.pendingVerificationEmail);
      }
      return;
    }
    if (res.autoActivated) {
      setRegConfirmPassword('');
      return;
    }

    if (res.pendingVerificationEmail) {
      setPendingEmail(res.pendingVerificationEmail);
      setEmailQueuedNotice(Boolean(res.emailQueued));
      setResendCooldown(60);
      if (res.devVerificationToken) {
        setVerificationToken(res.devVerificationToken);
        setDevTokenAutoFilled(true);
      } else {
        setDevTokenAutoFilled(false);
      }
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!verificationToken.trim()) {
      setFieldErrors({ token: 'Please enter the verification token from your email.' });
      return;
    }
    setSubmitting(true);
    const res = await completeEmailVerification(verificationToken.trim());
    setSubmitting(false);
    if (!res.ok) {
      setAuthError(res.error || 'Verification failed.');
      setAuthErrorCode(res.code || null);
    }
  };

  const handleResend = async () => {
    if (!pendingEmail || pendingEmail === 'your community email' || resendCooldown > 0) return;
    clearFeedback();
    setSubmitting(true);
    const res = await resendVerificationEmail(pendingEmail, 'verify_email');
    setSubmitting(false);
    if (!res.ok) {
      setAuthError(res.error || 'Could not resend verification email.');
      setAuthErrorCode(res.code || null);
      return;
    }
    setResendCooldown(60);
    setEmailQueuedNotice(Boolean(res.emailQueued));
    if (res.devVerificationToken) {
      setVerificationToken(res.devVerificationToken);
    }
    setAuthNotice(
      res.emailQueued
        ? 'Mail service is temporarily busy — we will email you shortly.'
        : 'A fresh verification link/token was sent.'
    );
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!resetEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      setFieldErrors({ resetEmail: 'Please enter a valid registered email address.' });
      return;
    }
    setSubmitting(true);
    const res = await forgotPassword(resetEmail);
    setSubmitting(false);
    if (!res.ok) {
      setAuthError(res.error || 'Unable to process password reset request.');
      return;
    }
    if (res.devResetToken) {
      setResetToken(res.devResetToken);
    }
    setAuthNotice(
      res.emailQueued
        ? 'Mail service is temporarily busy. Your reset link is queued and will be emailed shortly.'
        : res.message || 'If an account exists for that email, a reset link has been sent.'
    );
    setResetStage('confirm');
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const errors: Record<string, string> = {};
    if (!resetToken.trim()) {
      errors.resetToken = 'Please enter the reset token from your email.';
    }
    const pwCheck = evaluatePassword(newPassword);
    if (!pwCheck.length || !pwCheck.upper || !pwCheck.lower || !pwCheck.number) {
      errors.newPassword =
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    const res = await resetPassword(resetToken.trim(), newPassword);
    setSubmitting(false);
    if (!res.ok) {
      setAuthError(res.error || 'Password reset failed.');
      setAuthErrorCode(res.code || null);
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      return;
    }
    setTab('login');
    setResetStage('request');
    setResetToken('');
    setNewPassword('');
    setAuthNotice('Password reset complete. Sign in with your new password.');
  };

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
            {currentUser && (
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
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-crimson-soft text-crimson text-xs font-semibold rounded-lg hover:opacity-90 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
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
          {/* Left Panel */}
          <section className="lg:col-span-5 bg-navy text-white rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-8 shadow-lg">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-cobalt-soft">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Multi-Tenant Campus &amp; Org Security</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight leading-tight">
                Sign in to your verified community workspace
              </h1>
              <p className="text-sm text-white/75 leading-relaxed">
                Access community-scoped lost &amp; found feeds, rule-based matching, masked
                handover chat, and administrative moderation queues.
              </p>

              <ul className="space-y-2.5 pt-2 text-xs text-white/80">
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-soft shrink-0" />
                  <span>Domain-verified membership with strict tenant isolation</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-soft shrink-0" />
                  <span>Salted scrypt hashing, rotating refresh tokens &amp; 30m idle lock</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-soft shrink-0" />
                  <span>Immutable append-only audit logs for security &amp; admin events</span>
                </li>
              </ul>
            </div>

            <div className="space-y-2 pt-4 border-t border-white/15">
              <p className="text-[11px] font-mono uppercase tracking-wider text-white/60">
                Active Pilot Communities ({communities.length})
              </p>
              {communitiesLoading ? (
                <div className="space-y-1.5" aria-label="Loading communities">
                  <div className="h-9 rounded-lg bg-white/10 animate-pulse" />
                  <div className="h-9 rounded-lg bg-white/10 animate-pulse" />
                </div>
              ) : communities.length === 0 ? (
                <p className="text-xs text-white/70">
                  No active communities loaded yet. Ensure the backend API is connected.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {communities.map((comm) => (
                    <div
                      key={comm.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/8 border border-white/10 text-xs"
                    >
                      <span className="font-semibold text-white truncate">{comm.name}</span>
                      <span className="text-[11px] font-mono text-white/70 shrink-0">
                        {comm.allowedDomains.length > 0
                          ? comm.allowedDomains.map((d) => `@${d}`).join(', ')
                          : 'Public'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Right Panel */}
          <section className="lg:col-span-7 bg-surface-lowest border border-outline-variant/60 rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col justify-center">
            {backendError && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-amber-soft/70 border border-amber/30 text-amber text-xs flex items-center justify-between gap-3"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{backendError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void retryLoadCommunities()}
                  className="px-2.5 py-1 rounded bg-white/80 text-navy font-semibold hover:bg-white cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Auth Mode Switcher */}
            <div className="flex items-center justify-between gap-4 mb-6">
              <div className="inline-flex flex-wrap p-1 bg-surface-low rounded-lg">
                {(['login', 'admin', 'register', 'forgot'] as AuthTab[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTab(t);
                      clearFeedback();
                      setPendingEmail(null);
                    }}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      tab === t && !pendingEmail
                        ? t === 'admin'
                          ? 'bg-navy text-white shadow-xs'
                          : 'bg-surface-lowest text-navy shadow-xs'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {t === 'login'
                      ? 'Member Sign In'
                      : t === 'admin'
                        ? 'Admin Login'
                        : t === 'register'
                          ? 'Join Community'
                          : 'Reset Password'}
                  </button>
                ))}
              </div>
            </div>

            {pendingEmail ? (
              <form
                onSubmit={handleVerifySubmit}
                noValidate
                className="p-6 rounded-xl bg-surface-low border border-cobalt/30 space-y-4"
              >
                <div className="flex items-center gap-2.5 text-cobalt">
                  <Mail className="w-5 h-5" />
                  <h2 className="text-lg font-display font-bold text-navy">
                    Verify Your Community Email
                  </h2>
                </div>
                <p className="text-sm text-on-surface-variant">
                  A single-use verification link/token (valid 24 hours) was sent to{' '}
                  <span className="font-mono font-semibold text-navy">{pendingEmail}</span>.
                </p>

                {emailQueuedNotice && (
                  <div className="p-3 rounded-lg bg-amber-soft text-amber text-xs font-medium">
                    Our email provider is temporarily experiencing delays. Your registration is saved
                    as pending and we will email you shortly.
                  </div>
                )}
                {devTokenAutoFilled && (
                  <div className="p-2.5 rounded-lg bg-emerald-soft/70 text-emerald text-[11px] font-medium">
                    Dev mode: verification token auto-filled below — click verify to enter the
                    portal right away.
                  </div>
                )}

                <div>
                  <label htmlFor="verify-token" className="block text-xs font-semibold text-on-surface mb-1">
                    Verification Token
                  </label>
                  <input
                    id="verify-token"
                    type="text"
                    value={verificationToken}
                    onChange={(e) => setVerificationToken(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.token)}
                    placeholder="Paste verification token from your email"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-surface border border-outline-variant rounded-lg"
                  />
                  {fieldErrors.token && (
                    <p role="alert" className="text-xs text-crimson mt-1">
                      {fieldErrors.token}
                    </p>
                  )}
                </div>

                {authNotice && (
                  <div className="p-3 rounded-lg bg-emerald-soft text-emerald text-xs font-semibold">
                    {authNotice}
                  </div>
                )}
                {authError && (
                  <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
                    {authError}
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{submitting ? 'Verifying...' : 'Verify Email & Sign In'}</span>
                  </button>
                  {pendingEmail !== 'your community email' && (
                    <button
                      type="button"
                      disabled={submitting || resendCooldown > 0}
                      onClick={() => void handleResend()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-outline-variant text-xs font-semibold text-navy rounded-lg hover:bg-surface-lowest cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Email'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPendingEmail(null);
                      setTab('register');
                      clearFeedback();
                    }}
                    className="px-3 py-2.5 text-xs font-semibold text-cobalt hover:underline cursor-pointer"
                  >
                    Change Email
                  </button>
                </div>

                <p className="text-[11px] text-on-surface-variant pt-1">
                  Resends are limited to 3 per hour (60s cooldown). Need help? Contact{' '}
                  <a href="mailto:support@findit.local" className="text-cobalt hover:underline">
                    support@findit.local
                  </a>
                  .
                </p>
              </form>
            ) : tab === 'login' || tab === 'admin' ? (
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-5">
                <div>
                  <h2 className="text-xl font-display font-bold text-navy">
                    {tab === 'admin' ? 'Admin Portal Sign In' : 'Member Sign In'}
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    {tab === 'admin'
                      ? 'Authorized administrator accounts only. Members cannot access the Admin Dashboard.'
                      : 'Enter your registered Gmail or campus email and password to sign in.'}
                  </p>
                </div>

                <input
                  type="text"
                  tabIndex={-1}
                  aria-hidden="true"
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="hidden"
                />

                <div className="space-y-4">
                  <div>
                    <label htmlFor="login-email" className="block text-xs font-semibold text-on-surface mb-1.5">
                      Community Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        autoFocus={!email}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.email)}
                        placeholder="you@university.edu"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
                      />
                    </div>
                    {fieldErrors.email && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="login-password" className="text-xs font-semibold text-on-surface">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setTab('forgot');
                          setResetEmail(email);
                          clearFeedback();
                        }}
                        className="text-xs text-cobalt font-semibold hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        autoFocus={Boolean(email)}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.password)}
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
                    {fieldErrors.password && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.password}
                      </p>
                    )}
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberEmail}
                      onChange={(e) => setRememberEmail(e.target.checked)}
                      className="rounded border-outline-variant text-cobalt focus:ring-cobalt"
                    />
                    <span>Remember my email on this device</span>
                  </label>
                </div>

                {authNotice && (
                  <div className="p-3 rounded-lg bg-emerald-soft text-emerald text-xs font-semibold">
                    {authNotice}
                  </div>
                )}
                {authError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold space-y-1.5"
                  >
                    <p>{authError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('forgot');
                        setResetEmail(email);
                        clearFeedback();
                      }}
                      className="underline font-semibold text-navy cursor-pointer"
                    >
                      Trouble signing in? Reset password →
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{submitting && !devLoginEmail ? 'Signing in...' : 'Sign In'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {import.meta.env.DEV && (
                  <div className="pt-3 border-t border-outline-variant/40 space-y-2">
                    <p className="text-[11px] font-medium text-on-surface-variant">
                      One-click demo sign-in{' '}
                      <span className="font-mono">(dev only · FindItDemo123!)</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {DEV_DEMO_ACCOUNTS.map((acct) => (
                        <button
                          key={acct.email}
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleQuickDemoSignIn(acct.email)}
                          className="px-3 py-1.5 rounded-lg bg-surface-low border border-outline-variant/60 text-xs font-semibold text-navy hover:border-cobalt hover:bg-cobalt-soft/40 hover:text-cobalt transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {devLoginEmail === acct.email ? 'Signing in...' : acct.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </form>
            ) : tab === 'register' ? (
              <form onSubmit={handleRegisterSubmit} noValidate className="space-y-4">
                <div>
                  <h2 className="text-xl font-display font-bold text-navy">
                    Create Community Account
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Register with an allowed institution email to verify membership.
                  </p>
                </div>

                <input
                  type="text"
                  tabIndex={-1}
                  aria-hidden="true"
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="hidden"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-on-surface mb-1">
                      Full Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      placeholder="e.g., Maya Patel"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                    />
                    {fieldErrors.fullName && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="reg-community" className="block text-xs font-semibold text-on-surface mb-1">
                      Community Workspace
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-cobalt absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        id="reg-community"
                        value={effectiveCommunityId}
                        disabled={communitiesLoading || communities.length === 0}
                        onChange={(e) => setCommunityId(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {communities.length === 0 ? (
                          <option value="">
                            {communitiesLoading
                              ? 'Loading communities...'
                              : backendError
                                ? 'Backend offline — click Retry'
                                : 'No active communities available yet'}
                          </option>
                        ) : (
                          communities.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-on-surface mb-1">
                    Gmail / Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.email)}
                    placeholder="yourname@gmail.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                  />
                  {fieldErrors.email && (
                    <p role="alert" className="text-xs text-crimson mt-1">
                      {fieldErrors.email}
                    </p>
                  )}
                  {domainHint?.matched ? (
                    <p className="text-[11px] text-emerald mt-1 font-medium flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Domain matched: {domainHint.matched.name}</span>
                    </p>
                  ) : domainHint &&
                    !domainHint.matched &&
                    selectedCommunity?.type !== 'public' &&
                    domainHint.alternatives.length > 0 ? (
                    <div className="mt-1.5 p-2 rounded-lg bg-amber-soft/70 text-amber text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Not in {selectedCommunity?.shortName}&apos;s allowed domain list.
                      </span>
                      <button
                        type="button"
                        onClick={() => setCommunityId(domainHint.alternatives[0].id)}
                        className="font-semibold underline text-navy cursor-pointer"
                      >
                        Switch to {domainHint.alternatives[0].shortName}
                      </button>
                    </div>
                  ) : selectedCommunity && selectedCommunity.allowedDomains.length > 0 ? (
                    <p className="text-[11px] text-on-surface-variant mt-1">
                      Accepted domains: {selectedCommunity.allowedDomains.map((d) => `@${d}`).join(', ')}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-semibold text-on-surface mb-1">
                    Phone Number
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    autoComplete="tel"
                    value={regPhoneNumber}
                    onChange={(e) => setRegPhoneNumber(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.phoneNumber)}
                    placeholder="e.g., +91 98765 43210"
                    className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                  />
                  <p className="text-[11px] text-on-surface-variant mt-1">
                    Private — never displayed publicly to other members.
                  </p>
                  {fieldErrors.phoneNumber && (
                    <p role="alert" className="text-xs text-crimson mt-1">
                      {fieldErrors.phoneNumber}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-on-surface mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showRegPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.password)}
                      placeholder="8+ chars, uppercase, lowercase, and number"
                      className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
                    >
                      {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <PasswordChecklist password={regPassword} />
                  {fieldErrors.password && (
                    <p role="alert" className="text-xs text-crimson mt-1">
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm-password"
                    className="block text-xs font-semibold text-on-surface mb-1"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="reg-confirm-password"
                    type={showRegPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                    placeholder="Re-enter your password"
                    className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                  />
                  {fieldErrors.confirmPassword && (
                    <p role="alert" className="text-xs text-crimson mt-1">
                      {fieldErrors.confirmPassword}
                    </p>
                  )}
                </div>

                <div>
                  <label className="flex items-start gap-2.5 text-xs text-on-surface-variant cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      aria-invalid={Boolean(fieldErrors.consentAccepted)}
                      className="mt-0.5 rounded border-outline-variant text-cobalt focus:ring-cobalt"
                    />
                    <span>
                      I consent to FindIt&apos;s privacy notice (v1.2), EXIF photo stripping, and
                      community retention policies.
                    </span>
                  </label>
                  {fieldErrors.consentAccepted && (
                    <p role="alert" className="text-xs text-crimson mt-1">
                      {fieldErrors.consentAccepted}
                    </p>
                  )}
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold space-y-2"
                  >
                    <p>{authError}</p>
                    {authErrorCode === 'EMAIL_ALREADY_REGISTERED' && (
                      <div className="flex flex-wrap gap-3 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEmail(regEmail);
                            setTab('login');
                            clearFeedback();
                          }}
                          className="underline font-bold cursor-pointer"
                        >
                          Sign In Instead
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetEmail(regEmail);
                            setTab('forgot');
                            clearFeedback();
                          }}
                          className="underline font-bold cursor-pointer"
                        >
                          Reset Password
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || communitiesLoading}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer disabled:opacity-60"
                >
                  <span>{submitting ? 'Creating account...' : 'Create Account & Send Verification'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-display font-bold text-navy flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-cobalt" />
                    <span>Reset Your Password</span>
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Request a single-use reset link (valid 60 minutes). Resetting invalidates all
                    active sessions.
                  </p>
                </div>

                {resetStage === 'request' ? (
                  <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                    <div>
                      <label htmlFor="reset-email" className="block text-xs font-semibold text-on-surface mb-1">
                        Registered Email Address
                      </label>
                      <input
                        id="reset-email"
                        type="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.resetEmail)}
                        placeholder="you@university.edu"
                        className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                      />
                      {fieldErrors.resetEmail && (
                        <p role="alert" className="text-xs text-crimson mt-1">
                          {fieldErrors.resetEmail}
                        </p>
                      )}
                    </div>
                    {authError && (
                      <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
                        {authError}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt cursor-pointer disabled:opacity-60"
                    >
                      {submitting ? 'Sending...' : 'Send Password Reset Link'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleResetSubmit} noValidate className="space-y-4">
                    {authNotice && (
                      <div className="p-3 rounded-lg bg-emerald-soft text-emerald text-xs font-semibold">
                        {authNotice}
                      </div>
                    )}
                    <div>
                      <label htmlFor="reset-token" className="block text-xs font-semibold text-on-surface mb-1">
                        Reset Token
                      </label>
                      <input
                        id="reset-token"
                        type="text"
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.resetToken)}
                        placeholder="Paste single-use reset token"
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-surface border border-outline-variant rounded-lg"
                      />
                      {fieldErrors.resetToken && (
                        <p role="alert" className="text-xs text-crimson mt-1">
                          {fieldErrors.resetToken}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="new-password" className="block text-xs font-semibold text-on-surface mb-1">
                        New Password
                      </label>
                      <div className="relative">
                        <input
                          id="new-password"
                          type={showNewPassword ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          aria-invalid={Boolean(fieldErrors.newPassword)}
                          placeholder="8+ chars, uppercase, lowercase, and number"
                          className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((prev) => !prev)}
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <PasswordChecklist password={newPassword} />
                      {fieldErrors.newPassword && (
                        <p role="alert" className="text-xs text-crimson mt-1">
                          {fieldErrors.newPassword}
                        </p>
                      )}
                    </div>
                    {authError && (
                      <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-semibold">
                        {authError}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt cursor-pointer disabled:opacity-60"
                      >
                        {submitting ? 'Updating...' : 'Set New Password'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetStage('request');
                          clearFeedback();
                        }}
                        className="px-4 py-2.5 border border-outline-variant text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Back
                      </button>
                    </div>
                  </form>
                )}
              </div>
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
