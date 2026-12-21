import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import { ASSET_IMAGES } from '../data/seedData';
import { ItemImage } from './ItemImage';

export const LandingView: React.FC = () => {
  const {
    communities,
    users,
    registerVisitor,
    completeEmailVerification,
    loginVisitor,
    switchPersona,
  } = useFindIt();

  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>(communities[0]?.id || 'comm-univ');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resendCount, setResendCount] = useState(0);

  const selectedComm = communities.find((c) => c.id === selectedCommunityId) || communities[0];

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const res = registerVisitor({
      fullName,
      email,
      password,
      communityId: selectedCommunityId,
      consentAccepted,
    });
    if (!res.ok) {
      setFormError(res.error || 'Registration failed.');
      return;
    }
    setPendingEmail(res.pendingVerificationEmail || email);
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const res = loginVisitor(email);
    if (!res.ok) {
      setFormError(res.error || 'Invalid credentials.');
    }
  };

  const handleResend = () => {
    if (resendCount >= 3) {
      setFormError('Resend limit reached (max 3 per hour). Please check your spam folder.');
      return;
    }
    setResendCount((c) => c + 1);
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
                setAuthMode('login');
                document.getElementById('join-panel')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="hover:text-on-surface hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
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

              {/* Quick Demo Persona Entry (for instant walkthrough of all PRD roles) */}
              <div className="bg-surface-low border border-outline-variant/50 rounded-xl p-5 mb-8">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-semibold text-navy">
                    Instant Interactive Preview by Role
                  </h2>
                  <span className="text-xs text-on-surface-variant">
                    Isolated by community tenant
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => switchPersona(u.id)}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-surface-lowest border border-outline-variant/60 rounded-lg hover:border-cobalt hover:bg-surface-container/40 transition-colors text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-on-surface truncate">
                          {u.displayName}
                        </p>
                        <p className="text-xs text-on-surface-variant truncate">
                          {u.role === 'super_admin'
                            ? 'Super Admin · Platform Ops'
                            : u.role === 'admin'
                            ? 'Admin / Drop-off Custodian'
                            : u.id === 'user-aarav'
                            ? 'Member (Owner) · University'
                            : 'Member (Finder) · University'}
                        </p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-cobalt shrink-0" />
                    </button>
                  ))}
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
              <div className="flex items-center gap-1 p-1 bg-surface-low rounded-lg mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setFormError(null);
                    setPendingEmail(null);
                  }}
                  className={`flex-1 py-2 px-3 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-surface-lowest text-navy shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Verify &amp; Join
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setFormError(null);
                    setPendingEmail(null);
                  }}
                  className={`flex-1 py-2 px-3 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-surface-lowest text-navy shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Member Sign In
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
                    <span className="font-semibold text-on-surface">{selectedComm.name}</span>.
                  </p>
                  {formError && (
                    <div className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-medium">
                      {formError}
                    </div>
                  )}
                  <div className="pt-2 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => completeEmailVerification(pendingEmail)}
                      className="w-full py-2.5 px-4 bg-emerald text-white text-sm font-semibold rounded-lg hover:opacity-95 transition-opacity cursor-pointer"
                    >
                      Simulate Verification Link Click
                    </button>
                    <button
                      type="button"
                      onClick={handleResend}
                      className="w-full py-2 px-4 border border-outline-variant text-sm font-medium text-on-surface rounded-lg hover:bg-surface-low transition-colors cursor-pointer"
                    >
                      Resend Verification Email ({3 - resendCount} left this hour)
                    </button>
                  </div>
                </div>
              ) : authMode === 'register' ? (
                <form onSubmit={handleRegister} noValidate className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1.5">
                      Select Community
                    </label>
                    <select
                      value={selectedCommunityId}
                      onChange={(e) => setSelectedCommunityId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    >
                      {communities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}{' '}
                          {c.allowedDomains.length > 0
                            ? `(${c.allowedDomains.map((d) => '@' + d).join(', ')})`
                            : '(Public Community)'}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-on-surface-variant mt-1">
                      {selectedComm.type === 'public'
                        ? 'Public community applies stricter admin claim review.'
                        : `Allowed email domains: ${selectedComm.allowedDomains
                            .map((d) => '@' + d)
                            .join(', ')}`}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Aarav Sharma"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1.5">
                      Institution Email
                    </label>
                    <input
                      type="text"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={
                        selectedComm.allowedDomains[0]
                          ? `name@${selectedComm.allowedDomains[0]}`
                          : 'you@example.com'
                      }
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="8+ chars, upper, lower, number"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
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
                      I accept the FindIt Privacy Notice (v1.2) and Terms. My email and phone will
                      never be displayed publicly to other community members.
                    </span>
                  </label>

                  {formError && (
                    <div className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-medium">
                      {formError}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
                  >
                    Create Verified Account
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} noValidate className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1.5">
                      Verified Email
                    </label>
                    <input
                      type="text"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="aarav.sharma@university.edu"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
                    />
                  </div>
                  {formError && (
                    <div className="p-3 rounded-lg bg-crimson-soft text-crimson text-xs font-medium">
                      {formError}
                    </div>
                  )}
                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer"
                  >
                    Sign In
                  </button>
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
