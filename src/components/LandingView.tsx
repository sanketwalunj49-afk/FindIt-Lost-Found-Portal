import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { communitiesApi } from '../api/communitiesApi';
import { useFindIt } from '../context/FindItContext';
import { ASSET_IMAGES } from '../data/seedData';
import type { Community } from '../types/findit';
import { ItemImage } from './ItemImage';

const REMEMBER_EMAIL_KEY = 'findit_remembered_email';

const DEV_DEMO_ACCOUNTS = [
  { label: 'Member', email: 'aarav.sharma@university.edu' },
  { label: 'Admin', email: 'meera.rao@university.edu' },
  { label: 'Super Admin', email: 'jordan.davis@findit.portal' },
] as const;

export const LandingView: React.FC = () => {
  const {
    communities,
    communitiesLoading,
    backendError,
    retryLoadCommunities,
    registerVisitor,
    completeEmailVerification,
    resendVerificationEmail,
    loginVisitor,
    adminLoginVisitor,
    setScreen,
  } = useFindIt();

  const [authMode, setAuthMode] = useState<'member' | 'admin' | 'register'>('member');
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>('');
  const publicCommunity = communities.find((c) => c.type === 'public');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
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
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [devLoginEmail, setDevLoginEmail] = useState<string | null>(null);
  const [devTokenAutoFilled, setDevTokenAutoFilled] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorCode, setFormErrorCode] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState('');
  const [emailQueuedNotice, setEmailQueuedNotice] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [domainHint, setDomainHint] = useState<{
    matched: Community | null;
    alternatives: Community[];
  } | null>(null);

  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1)), 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  // Live email-domain resolution during registration so @gmail.com / campus domains auto-match
  React.useEffect(() => {
    const trimmed = email.trim().toLowerCase();
    const parts = trimmed.split('@');
    if (authMode !== 'register' || parts.length !== 2 || !parts[1].includes('.')) {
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
            setSelectedCommunityId(res.matchedCommunity.id);
          } else if (res.publicAlternatives.length > 0) {
            setSelectedCommunityId(res.publicAlternatives[0].id);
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
  }, [email, authMode]);

  const effectiveCommunityId =
    selectedCommunityId || publicCommunity?.id || communities[0]?.id || '';
  const selectedComm =
    communities.find((c) => c.id === effectiveCommunityId) || publicCommunity || communities[0];

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormErrorCode(null);
    setFieldErrors({});
    const errs: Record<string, string> = {};
    if (fullName.trim().length < 2 || fullName.trim().length > 50) {
      errs.fullName = 'Full name must be between 2 and 50 characters.';
    }
    if (!email.trim() || !/^[^\s@]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(email.trim())) {
      errs.email = 'Please enter a valid email address (e.g., name@gmail.com — no dot right after @).';
    }
    const phoneDigits = phoneNumber.replace(/\D/g, '');
    if (
      !phoneNumber.trim() ||
      phoneDigits.length < 10 ||
      phoneDigits.length > 15 ||
      !/^[+\d\s\-()]+$/.test(phoneNumber.trim())
    ) {
      errs.phoneNumber = 'Please enter a valid phone number (10–15 digits).';
    }
    if (
      password.length < 8 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password)
    ) {
      errs.password = 'Password must be 8+ chars with uppercase, lowercase, and a number.';
    }
    if (confirmPassword !== password) {
      errs.confirmPassword = 'Passwords do not match.';
    }
    if (!consentAccepted) {
      errs.consentAccepted = 'You must accept the Privacy Notice and Terms to register.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    const res = await registerVisitor({
      fullName,
      email,
      phoneNumber: phoneNumber.trim(),
      password,
      confirmPassword,
      communityId: effectiveCommunityId || undefined,
      consentAccepted,
      honeypot,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error || 'Registration failed.');
      setFormErrorCode(res.code || null);
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      if (res.code === 'EMAIL_PENDING_VERIFICATION' && res.pendingVerificationEmail) {
        setPendingEmail(res.pendingVerificationEmail);
      }
      return;
    }
    if (res.autoActivated) {
      setConfirmPassword('');
      return;
    }
    setPendingEmail(res.pendingVerificationEmail || email);
    setEmailQueuedNotice(Boolean(res.emailQueued));
    setResendCooldown(60);
    if (res.devVerificationToken) {
      setVerificationToken(res.devVerificationToken);
      setDevTokenAutoFilled(true);
    } else {
      setDevTokenAutoFilled(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormErrorCode(null);
    setFieldErrors({});
    const errs: Record<string, string> = {};
    if (!email.trim() || !/^[^\s@]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(email.trim())) {
      errs.email = 'Please enter a valid email address (e.g., name@gmail.com — no dot right after @).';
    }
    if (!password) {
      errs.password = 'Password is required.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    const res =
      authMode === 'admin'
        ? await adminLoginVisitor(email, password, honeypot)
        : await loginVisitor(email, password, honeypot);
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error || 'Invalid credentials.');
      setFormErrorCode(res.code || null);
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
    setFormError(null);
    setFormErrorCode(null);
    setFieldErrors({});
    setEmail(demoEmail);
    setPassword('FindItDemo123!');
    setDevLoginEmail(demoEmail);
    setSubmitting(true);
    const res = await loginVisitor(demoEmail, 'FindItDemo123!', '');
    setSubmitting(false);
    setDevLoginEmail(null);
    if (!res.ok) {
      setFormError(res.error || 'Demo sign-in failed. Ensure backend is running.');
      setFormErrorCode(res.code || null);
    }
  };

  const handleVerify = async () => {
    setFormError(null);
    setFormErrorCode(null);
    if (!verificationToken.trim()) {
      setFormError('Please enter the verification token from your email.');
      return;
    }
    setSubmitting(true);
    const res = await completeEmailVerification(verificationToken.trim());
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error || 'Verification failed.');
      setFormErrorCode(res.code || null);
    }
  };

  const handleResend = async () => {
    if (!pendingEmail || resendCooldown > 0) return;
    setFormError(null);
    setFormErrorCode(null);
    setSubmitting(true);
    const res = await resendVerificationEmail(pendingEmail, 'verify_email');
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error || 'Unable to resend verification email.');
      setFormErrorCode(res.code || null);
      return;
    }
    setResendCooldown(60);
    setEmailQueuedNotice(Boolean(res.emailQueued));
    if (res.devVerificationToken) {
      setVerificationToken(res.devVerificationToken);
      setDevTokenAutoFilled(true);
    } else {
      setDevTokenAutoFilled(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="w-full bg-surface-lowest border-b border-outline-variant/40 sticky top-0 z-40">
        <div className="max-w-[1200px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-xl font-display font-bold tracking-tight text-navy whitespace-nowrap shrink-0"
          >
            FindIt
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-on-surface-variant">
            <a href="#how-it-works" className="hover:text-on-surface hover:underline whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#communities" className="hover:text-on-surface hover:underline whitespace-nowrap shrink-0">
              Communities
            </a>
            <a href="#safety" className="hover:text-on-surface hover:underline whitespace-nowrap shrink-0">
              Privacy &amp; Trust
            </a>
            <button
              type="button"
              onClick={() => {
                setAuthMode('member');
                setFormError(null);
                setPendingEmail(null);
                document.getElementById('join-panel')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="hover:text-on-surface hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Member Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('admin');
                setFormError(null);
                setPendingEmail(null);
                document.getElementById('join-panel')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-1 hover:text-cobalt hover:underline whitespace-nowrap shrink-0 cursor-pointer font-semibold text-navy"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-cobalt" />
              <span>Admin Login</span>
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setAuthMode('admin');
                setFormError(null);
                setPendingEmail(null);
                document.getElementById('join-panel')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="md:hidden inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-navy bg-surface-low border border-outline-variant/70 rounded-lg hover:border-cobalt transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-cobalt" />
              <span>Admin</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setFormError(null);
                setPendingEmail(null);
                document.getElementById('join-panel')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-navy rounded-lg hover:bg-cobalt transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join Community
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split + Join Panel */}
        <section className="max-w-[1200px] mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between">
            <div>
              <p className="text-sm font-medium text-cobalt mb-3">
                Verified Campus &amp; Community Lost-and-Found
              </p>
              <h1
                className="font-display font-bold text-navy tracking-tight mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.35rem)', lineHeight: 1.1, textWrap: 'balance' }}
              >
                Return lost belongings safely in under two minutes
              </h1>
              <p className="text-base md:text-lg text-on-surface-variant max-w-2xl leading-relaxed mb-8">
                FindIt scopes every lost and found report to verified members of your university,
                company, or local community. Private identifying details stay hidden for ownership
                verification, EXIF GPS data is stripped on upload, and every handover is tracked.
              </p>

              {/* Community Access Entry */}
              <div className="bg-surface-low border border-outline-variant/50 rounded-xl p-5 mb-8">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-semibold text-navy">
                    Verified Communities Ready for Onboarding
                  </h2>
                  <span className="text-xs text-on-surface-variant">
                    Isolated by community tenant
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {communitiesLoading ? (
                    [0, 1, 2].map((idx) => (
                      <div
                        key={idx}
                        className="h-[62px] rounded-lg bg-surface-container/70 border border-outline-variant/40 animate-pulse"
                      />
                    ))
                  ) : communities.length === 0 ? (
                    <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface-lowest border border-outline-variant/60 rounded-lg text-xs text-on-surface-variant">
                      <span>
                        {backendError
                          ? 'Communities could not load because the backend API is offline.'
                          : 'No active communities available yet.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void retryLoadCommunities()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-navy text-white font-semibold hover:bg-cobalt transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Retry</span>
                      </button>
                    </div>
                  ) : (
                    communities.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedCommunityId(c.id);
                          setAuthMode('register');
                          document.getElementById('join-panel')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 bg-surface-lowest border rounded-lg hover:border-cobalt hover:bg-surface-container/40 transition-colors text-left cursor-pointer ${
                          effectiveCommunityId === c.id
                            ? 'border-cobalt ring-1 ring-cobalt/30'
                            : 'border-outline-variant/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold text-on-surface truncate">
                              {c.shortName}
                            </p>
                          </div>
                          <p className="text-xs text-on-surface-variant truncate">
                            {c.type === 'public'
                              ? 'Open · @gmail.com allowed'
                              : c.allowedDomains.map((d) => `@${d}`).join(', ')}
                          </p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-cobalt shrink-0" />
                      </button>
                    ))
                  )}
                </div>
                <div className="mt-3 pt-3 border-t border-outline-variant/40 flex items-center justify-between text-xs">
                  <span className="text-on-surface-variant">Already verified?</span>
                  <button
                    type="button"
                    onClick={() => setScreen('login')}
                    className="font-semibold text-cobalt hover:underline cursor-pointer"
                  >
                    Go to Sign In &amp; Password Reset →
                  </button>
                </div>
              </div>
            </div>

            {/* Proof Media Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl overflow-hidden border border-outline-variant/40 aspect-[4/3]">
                <ItemImage src={ASSET_IMAGES.headphones} alt="Sony wireless headphones at library desk" />
              </div>
              <div className="rounded-xl overflow-hidden border border-outline-variant/40 aspect-[4/3]">
                <ItemImage src={ASSET_IMAGES.macbook} alt="Silver laptop on university study table" />
              </div>
              <div className="rounded-xl overflow-hidden border border-outline-variant/40 aspect-[4/3]">
                <ItemImage src={ASSET_IMAGES.keys} alt="Campus keys on navy lanyard at reception desk" />
              </div>
            </div>
          </div>

          {/* Right Column: Registration / Verification / Login Card */}
          <div id="join-panel" className="lg:col-span-5 bg-surface-lowest border border-outline-variant/60 rounded-xl p-6 md:p-8 flex flex-col justify-between">
            <div>
              {backendError && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-lg bg-amber-soft/80 border border-amber/35 text-amber text-xs flex items-start justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{backendError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void retryLoadCommunities()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/90 text-navy font-semibold hover:bg-white cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              <div
                role="tablist"
                aria-label="Choose sign-in or registration mode"
                className="grid grid-cols-3 gap-1 p-1 bg-surface-low rounded-xl mb-6"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'member'}
                  onClick={() => {
                    setAuthMode('member');
                    setFormError(null);
                    setFormErrorCode(null);
                    setFieldErrors({});
                    setPendingEmail(null);
                  }}
                  className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    authMode === 'member'
                      ? 'bg-surface-lowest text-navy shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Member</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'admin'}
                  onClick={() => {
                    setAuthMode('admin');
                    setFormError(null);
                    setFormErrorCode(null);
                    setFieldErrors({});
                    setPendingEmail(null);
                  }}
                  className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    authMode === 'admin'
                      ? 'bg-navy text-white shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Admin</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'register'}
                  onClick={() => {
                    setAuthMode('register');
                    setFormError(null);
                    setFormErrorCode(null);
                    setFieldErrors({});
                    setPendingEmail(null);
                  }}
                  className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-surface-lowest text-cobalt shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Join</span>
                </button>
              </div>

              {pendingEmail ? (
                <div className="space-y-4 py-4">
                  <div className="w-11 h-11 rounded-lg bg-emerald-soft text-emerald flex items-center justify-center">
                    <Mail className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl font-display font-bold text-navy">
                    Check your institution inbox
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    We sent a single-use verification link (valid for 24 hours) to{' '}
                    <span className="font-semibold text-on-surface">{pendingEmail}</span> for{' '}
                    <span className="font-semibold text-on-surface">{selectedComm?.name}</span>.
                  </p>
                  {emailQueuedNotice && (
                    <div className="p-3 rounded-lg bg-amber-soft text-amber text-xs font-medium">
                      Mail provider is temporarily delayed — your account is saved as pending and we
                      will email you shortly.
                    </div>
                  )}
                  {devTokenAutoFilled && (
                    <div className="p-2.5 rounded-lg bg-emerald-soft/70 text-emerald text-[11px] font-medium">
                      Dev mode: verification token auto-filled below — click Verify to enter right
                      away.
                    </div>
                  )}
                  <label htmlFor="landing-verify-token" className="sr-only">
                    Verification token
                  </label>
                  <input
                    id="landing-verify-token"
                    type="text"
                    value={verificationToken}
                    onChange={(e) => setVerificationToken(e.target.value)}
                    placeholder="Paste verification token"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-surface border border-outline-variant rounded-lg"
                  />
                  {formError && (
                    <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-medium">
                      {formError}
                    </div>
                  )}
                  <div className="pt-2 space-y-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleVerify()}
                      className="w-full py-2.5 px-4 bg-emerald text-white text-sm font-semibold rounded-lg hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                    >
                      {submitting ? 'Verifying...' : 'Verify Email & Enter Portal'}
                    </button>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={submitting || resendCooldown > 0}
                        onClick={() => void handleResend()}
                        className="flex-1 py-2 px-4 border border-outline-variant text-sm font-medium text-on-surface rounded-lg hover:bg-surface-low transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Email'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingEmail(null);
                          setAuthMode('register');
                          setFormError(null);
                        }}
                        className="px-3 py-2 text-xs font-semibold text-cobalt hover:underline cursor-pointer"
                      >
                        Change Email
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-on-surface-variant">
                    Max 3 resends per hour. Support: support@findit.local
                  </p>
                </div>
              ) : authMode === 'register' ? (
                <form onSubmit={handleRegister} noValidate className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-display font-bold text-navy">
                      Join a Community
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      Create a new account with your campus email or your own{' '}
                      <span className="font-semibold text-navy">@gmail.com</span>.
                    </p>
                  </div>

                  {publicCommunity && selectedComm?.id !== publicCommunity.id && (
                    <div className="p-2.5 rounded-lg bg-cobalt-soft/50 border border-cobalt/20 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-navy font-medium">
                        Want to use your personal <strong>@gmail.com</strong>?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCommunityId(publicCommunity.id);
                          setFormError(null);
                        }}
                        className="px-2.5 py-1 rounded-md bg-cobalt text-white font-semibold hover:opacity-90 cursor-pointer shrink-0"
                      >
                        Select {publicCommunity.shortName}
                      </button>
                    </div>
                  )}

                  <div>
                    <label htmlFor="landing-community" className="block text-xs font-semibold text-on-surface mb-1.5">
                      Select Community
                    </label>
                    <select
                      id="landing-community"
                      value={effectiveCommunityId}
                      disabled={communitiesLoading || communities.length === 0}
                      onChange={(e) => setSelectedCommunityId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {communities.length === 0 ? (
                        <option value="">
                          {communitiesLoading
                            ? 'Loading communities...'
                            : backendError
                              ? 'Backend offline — click Retry above'
                              : 'No active communities available yet'}
                        </option>
                      ) : (
                        communities.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}{' '}
                            {c.allowedDomains.length > 0
                              ? `(${c.allowedDomains.map((d) => '@' + d).join(', ')})`
                              : '(Public Community)'}
                          </option>
                        ))
                      )}
                    </select>
                    <input
                      type="text"
                      tabIndex={-1}
                      aria-hidden="true"
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                      className="hidden"
                    />
                    <p className="text-xs text-on-surface-variant mt-1">
                      {!selectedComm
                        ? 'Connect to the FindIt backend to see verified communities.'
                        : selectedComm.type === 'public'
                          ? 'Open to all emails · stricter admin claim review.'
                          : `Allowed email domains: ${selectedComm.allowedDomains
                              .map((d) => '@' + d)
                              .join(', ')}`}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="landing-fullname" className="block text-xs font-semibold text-on-surface mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="landing-fullname"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      placeholder="e.g., Aarav Sharma"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                    {fieldErrors.fullName && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="landing-reg-email" className="block text-xs font-semibold text-on-surface mb-1.5">
                      Gmail / Email Address
                    </label>
                    <input
                      id="landing-reg-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.email)}
                      placeholder="yourname@gmail.com"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                    {fieldErrors.email && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.email}
                      </p>
                    )}
                    {domainHint && domainHint.matched && (
                      <p className="text-[11px] text-emerald font-medium mt-1 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Matched verified community: {domainHint.matched.shortName}</span>
                      </p>
                    )}
                    {domainHint &&
                      !domainHint.matched &&
                      selectedComm?.type !== 'public' &&
                      domainHint.alternatives.length > 0 && (
                        <div className="mt-1.5 p-2 rounded-lg bg-amber-soft/70 text-amber text-[11px] flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Domain not in {selectedComm?.shortName}&apos;s allowlist.
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedCommunityId(domainHint.alternatives[0].id)}
                            className="font-semibold underline text-navy cursor-pointer"
                          >
                            Switch to {domainHint.alternatives[0].shortName}
                          </button>
                        </div>
                      )}
                  </div>

                  <div>
                    <label htmlFor="landing-reg-phone" className="block text-xs font-semibold text-on-surface mb-1.5">
                      Phone Number
                    </label>
                    <input
                      id="landing-reg-phone"
                      type="tel"
                      autoComplete="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.phoneNumber)}
                      placeholder="e.g., +91 98765 43210"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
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
                    <label htmlFor="landing-reg-password" className="block text-xs font-semibold text-on-surface mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="landing-reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.password)}
                        placeholder="8+ chars, upper, lower, number"
                        className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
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
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5" aria-live="polite">
                      {[
                        { ok: password.length >= 8, label: '8+ chars' },
                        { ok: /[A-Z]/.test(password), label: 'Uppercase' },
                        { ok: /[a-z]/.test(password), label: 'Lowercase' },
                        { ok: /[0-9]/.test(password), label: 'Number' },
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
                      htmlFor="landing-reg-confirm-password"
                      className="block text-xs font-semibold text-on-surface mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="landing-reg-confirm-password"
                      type={showRegPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.confirmPassword)}
                      placeholder="Re-enter your password"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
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
                        I accept the FindIt Privacy Notice (v1.2) and Terms. My email and phone will
                        never be displayed publicly to other community members.
                      </span>
                    </label>
                    {fieldErrors.consentAccepted && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.consentAccepted}
                      </p>
                    )}
                  </div>

                  {formError && (
                    <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-medium space-y-1.5">
                      <p>{formError}</p>
                      {formErrorCode === 'EMAIL_ALREADY_REGISTERED' && (
                        <div className="flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setAuthMode('member');
                              setFormError(null);
                            }}
                            className="underline font-semibold cursor-pointer"
                          >
                            Member Sign In
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAuthMode('admin');
                              setFormError(null);
                            }}
                            className="underline font-semibold cursor-pointer"
                          >
                            Admin Login
                          </button>
                          <button
                            type="button"
                            onClick={() => setScreen('login')}
                            className="underline font-semibold cursor-pointer"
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
                    className="w-full py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Creating Account...' : 'Create Account & Join Community'}
                  </button>

                  <p className="text-center text-xs text-on-surface-variant">
                    Already registered?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('member');
                        setFormError(null);
                      }}
                      className="font-semibold text-cobalt hover:underline cursor-pointer"
                    >
                      Member Sign In
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={handleLogin} noValidate className="space-y-4">
                  {authMode === 'admin' ? (
                    <div className="p-3 rounded-xl bg-navy text-white flex items-start gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-soft shrink-0 mt-0.5" />
                      <div>
                        <h2 className="text-sm font-display font-bold">
                          Admin &amp; Super Admin Sign In
                        </h2>
                        <p className="text-[11px] text-white/75 mt-0.5">
                          Opens the Moderation, Members, Community &amp; Audit Operations Console.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <h2 className="text-lg font-display font-bold text-navy">
                        Member Sign In
                      </h2>
                      <p className="text-xs text-on-surface-variant">
                        Sign in with your own <span className="font-semibold text-navy">@gmail.com</span>{' '}
                        (City Public) or campus email and password.
                      </p>
                    </div>
                  )}

                  <div>
                    <label htmlFor="landing-login-email" className="block text-xs font-semibold text-on-surface mb-1.5">
                      {authMode === 'admin'
                        ? 'Admin / Super Admin Email'
                        : 'Email (Gmail or Campus Email)'}
                    </label>
                    <input
                      id="landing-login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.email)}
                      placeholder={
                        authMode === 'admin'
                          ? 'admin@university.edu'
                          : 'you@gmail.com or you@university.edu'
                      }
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                    {fieldErrors.email && (
                      <p role="alert" className="text-xs text-crimson mt-1">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="landing-login-password" className="block text-xs font-semibold text-on-surface">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setScreen('login')}
                        className="text-xs text-cobalt font-semibold hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="landing-login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        aria-invalid={Boolean(fieldErrors.password)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
                      >
                        {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                    <span>Remember my email</span>
                  </label>
                  {formError && (
                    <div role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-medium space-y-1.5">
                      <p>{formError}</p>
                      <button
                        type="button"
                        onClick={() => setScreen('login')}
                        className="underline font-semibold text-navy cursor-pointer"
                      >
                        Trouble signing in? Reset password →
                      </button>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                      authMode === 'admin'
                        ? 'bg-cobalt hover:bg-navy'
                        : 'bg-navy hover:bg-cobalt'
                    }`}
                  >
                    {authMode === 'admin' ? (
                      <ShieldCheck className="w-4 h-4" />
                    ) : (
                      <UserCheck className="w-4 h-4" />
                    )}
                    <span>
                      {submitting && !devLoginEmail
                        ? 'Signing In...'
                        : authMode === 'admin'
                          ? 'Sign In to Admin Panel'
                          : 'Sign In as Member'}
                    </span>
                  </button>

                  {authMode === 'member' && (
                    <div className="pt-2 border-t border-outline-variant/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-on-surface-variant">New member?</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (publicCommunity) setSelectedCommunityId(publicCommunity.id);
                          setAuthMode('register');
                          setFormError(null);
                        }}
                        className="font-semibold text-cobalt hover:underline cursor-pointer"
                      >
                        Join Community with Gmail →
                      </button>
                    </div>
                  )}

                  {import.meta.env.DEV && (
                    <div className="pt-3 border-t border-outline-variant/40 space-y-2">
                      <p className="text-[11px] font-medium text-on-surface-variant">
                        One-click demo sign-in{' '}
                        <span className="font-mono">(dev only · FindItDemo123!)</span>
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {DEV_DEMO_ACCOUNTS.map((acct) => (
                          <button
                            key={acct.email}
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleQuickDemoSignIn(acct.email)}
                            className="px-3 py-1.5 rounded-md bg-surface-low border border-outline-variant/60 text-[11px] font-semibold text-navy hover:border-cobalt hover:bg-cobalt-soft/40 hover:text-cobalt cursor-pointer disabled:opacity-60"
                          >
                            {devLoginEmail === acct.email ? 'Signing in...' : acct.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-outline-variant/40 text-xs text-on-surface-variant flex items-center justify-between">
              <span>Protected by domain allowlists</span>
              <span className="font-mono tabular-nums">EXIF-safe · 30m idle lock</span>
            </div>
          </div>
        </section>

        {/* Proof Metrics Strip */}
        <section className="border-y border-outline-variant/40 bg-surface-low">
          <div className="max-w-[1200px] mx-auto px-6 py-8 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-2xl font-display font-bold text-navy tabular-nums">&lt; 120s</p>
              <p className="text-xs text-on-surface-variant mt-1">Median time to post a found item</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-emerald tabular-nums">100%</p>
              <p className="text-xs text-on-surface-variant mt-1">EXIF GPS metadata stripped on upload</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-navy tabular-nums">~100 m</p>
              <p className="text-xs text-on-surface-variant mt-1">Public coordinate privacy fuzzing</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-navy tabular-nums">Dual-Party</p>
              <p className="text-xs text-on-surface-variant mt-1">Finder &amp; owner handover confirmation</p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-[1200px] mx-auto px-6 py-14">
          <div className="max-w-2xl mb-10">
            <h2 className="text-2xl md:text-3xl font-display font-bold text-navy">
              Built for verifiable, privacy-preserving recovery
            </h2>
            <p className="text-sm md:text-base text-on-surface-variant mt-2">
              Every stage eliminates personal phone sharing and unverified claims.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-surface-lowest border border-outline-variant/50 rounded-xl p-6">
              <p className="text-xs font-mono text-cobalt mb-2">01. Report &amp; Match</p>
              <h3 className="text-lg font-display font-semibold text-navy mb-2">
                Post with hidden identifiers
              </h3>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                Finders upload photos (stripped of GPS metadata) and store one private identifying
                detail that stays invisible to the public feed.
              </p>
            </div>
            <div className="bg-surface-lowest border border-outline-variant/50 rounded-xl p-6">
              <p className="text-xs font-mono text-cobalt mb-2">02. Verify Ownership</p>
              <h3 className="text-lg font-display font-semibold text-navy mb-2">
                Private proof &amp; admin escalation
              </h3>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                Owners answer verification questions and attach receipts. Sensitive items like IDs,
                keys, and wallets require campus admin sign-off.
              </p>
            </div>
            <div className="bg-surface-lowest border border-outline-variant/50 rounded-xl p-6">
              <p className="text-xs font-mono text-cobalt mb-2">03. Masked Handover</p>
              <h3 className="text-lg font-display font-semibold text-navy mb-2">
                Tracked pickup at drop-off desks
              </h3>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                Coordinate in masked in-app chat without sharing phone numbers, then confirm return
                by both parties or a drop-off custodian.
              </p>
            </div>
          </div>
        </section>

        {/* Active Pilot Communities */}
        <section id="communities" className="max-w-[1200px] mx-auto px-6 pb-14">
          <h2 className="text-2xl font-display font-bold text-navy mb-6">
            Active Communities (Strict Tenant Isolation)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {communities.map((comm) => (
              <div
                key={comm.id}
                className="bg-surface-lowest border border-outline-variant/50 rounded-xl p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <Building2 className="w-5 h-5 text-cobalt" />
                    <span className="text-xs font-mono text-on-surface-variant tabular-nums">
                      {comm.memberCount.toLocaleString()} members
                    </span>
                  </div>
                  <h3 className="text-lg font-display font-semibold text-navy mb-1">
                    {comm.name}
                  </h3>
                  <p className="text-xs text-on-surface-variant mb-4">
                    {comm.type === 'public'
                      ? 'Open community · Stricter admin verification'
                      : `Verified domains: ${comm.allowedDomains.map((d) => '@' + d).join(', ')}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCommunityId(comm.id);
                    setAuthMode('register');
                    document.getElementById('join-panel')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="text-sm font-semibold text-cobalt hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Join this community</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Privacy & Trust */}
        <section id="safety" className="bg-navy text-white py-12">
          <div className="max-w-[1200px] mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="md:col-span-1">
              <h2 className="text-xl font-display font-bold mb-2">Privacy by default</h2>
              <p className="text-sm text-white/75">
                Designed around zero personal contact leakage and auditable institutional custody.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-emerald-soft shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold mb-1">Masked Identities</h3>
                <p className="text-xs text-white/75">
                  Display names only. Emails and phone numbers are never returned to other members.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-emerald-soft shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold mb-1">Location Fuzzing</h3>
                <p className="text-xs text-white/75">
                  Public map pins snap to campus zones and ~100m rounded coordinates.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-soft shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold mb-1">Sensitive Item Rules</h3>
                <p className="text-xs text-white/75">
                  IDs, cards, and keys prompt photo masking and require admin desk verification.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-surface-lowest border-t border-outline-variant/40 py-6">
        <div className="max-w-[1200px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-on-surface-variant">
          <span>FindIt — Community-Scoped Lost &amp; Found Portal</span>
          <div className="flex items-center gap-6">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald" />
              EXIF Stripping Active
            </span>
            <span className="inline-flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-cobalt" />
              Private Details Hidden
            </span>
            <span className="inline-flex items-center gap-1">
              <UserCheck className="w-3.5 h-3.5 text-navy" />
              Verified Communities
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
