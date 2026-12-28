import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Loader2, X } from 'lucide-react';
import { useFindIt } from '../context/FindItContext';
import type { CommunityType } from '../types/findit';

interface AddCommunityModalProps {
  open: boolean;
  onClose: () => void;
}

export const AddCommunityModal: React.FC<AddCommunityModalProps> = ({ open, onClose }) => {
  const { superAdminCreateCommunity, switchCommunity } = useFindIt();

  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [type, setType] = useState<CommunityType>('college');
  const [domainsInput, setDomainsInput] = useState('');
  const [zonesInput, setZonesInput] = useState('Main Campus');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, submitting]);

  useEffect(() => {
    if (open) {
      setError(null);
      setNotice(null);
    }
  }, [open]);

  if (!open) return null;

  const resetForm = () => {
    setName('');
    setShortName('');
    setType('college');
    setDomainsInput('');
    setZonesInput('Main Campus');
    setAdminName('');
    setAdminEmail('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('Community name must be at least 2 characters.');
      return;
    }

    const trimmedAdminEmail = adminEmail.trim();
    if (trimmedAdminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedAdminEmail)) {
      setError('Please enter a valid initial admin email address.');
      return;
    }

    const allowedDomains = domainsInput
      .split(',')
      .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean);
    const zones = zonesInput
      .split(',')
      .map((z) => z.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      const res = await superAdminCreateCommunity({
        name: trimmedName,
        shortName: shortName.trim() || trimmedName,
        type,
        allowedDomains,
        zones: zones.length > 0 ? zones : ['Main Campus'],
        initialAdminEmail: trimmedAdminEmail || undefined,
        initialAdminName: adminName.trim() || undefined,
      });

      if (!res.ok) {
        setError(res.error || 'Could not create community.');
        return;
      }

      if (res.community) {
        await switchCommunity(res.community.id);
      }

      setNotice(
        res.invitedAdminEmail
          ? `Community created and invitation emailed to ${res.invitedAdminEmail}.`
          : 'Community created successfully.'
      );
      resetForm();
      window.setTimeout(() => {
        onClose();
      }, 900);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-community-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-surface-lowest border border-outline-variant/70 rounded-2xl shadow-xl p-6 space-y-5 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-cobalt-soft text-cobalt flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 id="add-community-title" className="text-lg font-display font-bold text-navy">
                Add New Community
              </h2>
              <p className="text-xs text-on-surface-variant">
                Onboard an isolated tenant community (Super Admin).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close Add Community modal"
            className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-low cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-navy">
                Full Name <span className="text-crimson">*</span>
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Oakwood College"
                autoFocus
                className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-navy">Short Label</span>
              <input
                type="text"
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="e.g., Oakwood"
                className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-navy">Community Type</span>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as CommunityType)}
                className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
              >
                <option value="college">College / University</option>
                <option value="company">Company / Office</option>
                <option value="public">City / Public</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-navy">Allowed Email Domains</span>
              <input
                type="text"
                value={domainsInput}
                onChange={(e) => setDomainsInput(e.target.value)}
                placeholder="e.g., oakwood.edu"
                className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-navy">Campus / Area Zones (comma-separated)</span>
            <input
              type="text"
              value={zonesInput}
              onChange={(e) => setZonesInput(e.target.value)}
              placeholder="Main Campus, Library, Student Union"
              className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
            />
          </label>

          <div className="pt-3 border-t border-outline-variant/40 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-navy">Initial Admin Name (optional)</span>
              <input
                type="text"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="e.g., Jordan Lee"
                className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-navy">Initial Admin Email (optional)</span>
              <input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@oakwood.edu"
                className="w-full px-3 py-2 bg-surface border border-outline-variant rounded-lg text-on-surface focus:outline-none focus:ring-2 focus:ring-cobalt"
              />
            </label>
          </div>

          {error && (
            <p
              role="alert"
              className="p-2.5 rounded-lg bg-crimson-soft text-crimson font-semibold"
            >
              {error}
            </p>
          )}
          {notice && (
            <p className="p-2.5 rounded-lg bg-emerald-soft text-emerald font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-lg border border-outline-variant text-on-surface font-semibold hover:bg-surface-low cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cobalt text-white font-semibold hover:opacity-95 cursor-pointer disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{submitting ? 'Creating...' : 'Create Community'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
