import React, { useState } from 'react';
import { CheckCircle2, KeyRound, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({ open, onClose }) => {
  const { changePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      setError('New password must be 8+ chars with uppercase, lowercase, and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setSubmitting(true);
    const res = await changePassword({ currentPassword, newPassword });
    setSubmitting(false);

    if (res.ok) {
      setSuccess(res.message || 'Password updated.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } else {
      setError(res.error || 'Unable to update password.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
      <div className="w-full max-w-md rounded bg-[#1C2732] border border-[#344252] p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#344252] pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#FF8A45]" />
            <h2 className="font-display font-semibold text-sm text-[#F4F0E8]">
              Change Account Password
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-[#A6B0BB] hover:text-[#F4F0E8]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded border border-[#FF5F63]/50 bg-[#FF5F63]/10 text-xs text-[#F4F0E8]">
            {error}
          </div>
        )}

        {success && (
          <div className="flex items-center gap-2 p-2.5 rounded border border-[#5DD6C0]/50 bg-[#5DD6C0]/10 text-xs text-[#5DD6C0]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
              New Password (min 8 chars, mixed case + number)
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded border border-[#344252] text-xs text-[#A6B0BB]"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs disabled:opacity-50"
            >
              {submitting ? 'UPDATING...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
