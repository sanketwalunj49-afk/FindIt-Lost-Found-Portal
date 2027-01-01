import React, { useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, LogOut, ShieldCheck, X } from 'lucide-react';
import { useFindIt } from '../context/FindItContext';

function evaluatePassword(pw: string) {
  return {
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /[0-9]/.test(pw),
  };
}

export const ForcePasswordChangeModal: React.FC = () => {
  const { currentUser, changePassword, logout } = useFindIt();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!currentUser?.mustChangePassword) return null;

  const checks = evaluatePassword(newPassword);
  const policyValid = checks.length && checks.upper && checks.lower && checks.number;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!currentPassword) {
      setError('Please enter your initial password.');
      return;
    }
    if (!policyValid) {
      setError('New password must be 8+ characters with uppercase, lowercase, and a number.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your initial password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    const res = await changePassword(currentPassword, newPassword, confirmPassword);
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Could not update password.');
    }
  };

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface-lowest border border-outline-variant/70 rounded-2xl shadow-xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-navy text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-display font-bold text-navy">
              Change Initial Admin Password
            </h1>
            <p className="text-xs text-on-surface-variant mt-1">
              Signed in as <strong className="text-navy">{currentUser.email}</strong>. For
              security, you must set a new password before accessing the Admin Dashboard.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 text-xs">
          <div>
            <label htmlFor="force-current-pw" className="block font-semibold text-on-surface mb-1">
              Initial / Current Password
            </label>
            <div className="relative">
              <input
                id="force-current-pw"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter your initial password"
                className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((p) => !p)}
                aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="force-new-pw" className="block font-semibold text-on-surface mb-1">
              New Password
            </label>
            <div className="relative">
              <input
                id="force-new-pw"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Choose a strong new password"
                className="w-full px-3.5 pr-10 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
              <button
                type="button"
                onClick={() => setShowNew((p) => !p)}
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-navy cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
              {[
                { ok: checks.length, label: '8+ chars' },
                { ok: checks.upper, label: 'Uppercase' },
                { ok: checks.lower, label: 'Lowercase' },
                { ok: checks.number, label: 'Number' },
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
          </div>

          <div>
            <label htmlFor="force-confirm-pw" className="block font-semibold text-on-surface mb-1">
              Confirm New Password
            </label>
            <input
              id="force-confirm-pw"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              className="w-full px-3.5 py-2.5 text-sm bg-surface border border-outline-variant rounded-lg focus:outline-none focus:ring-2 focus:ring-cobalt"
            />
          </div>

          {error && (
            <p role="alert" className="p-3 rounded-lg bg-crimson-soft text-crimson font-semibold">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-cobalt transition-colors cursor-pointer disabled:opacity-60"
          >
            <KeyRound className="w-4 h-4" />
            <span>{submitting ? 'Updating Password...' : 'Save New Password & Continue'}</span>
          </button>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 border border-outline-variant text-on-surface-variant font-semibold rounded-lg hover:bg-surface-low cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </form>
      </div>
    </div>
  );
};
