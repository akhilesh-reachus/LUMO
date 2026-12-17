import React, { useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { UserTable } from '../../../components/admin/UserTable/UserTable';
import { userService } from '../../../services/userService';
import type { AdminUserRecord } from '../../../types';

interface UsersPageProps {
  users: AdminUserRecord[];
  onRefresh: () => Promise<void>;
  onSelectUser: (userId: string) => void;
  onNavigateLimits: () => void;
}

export const UsersPage: React.FC<UsersPageProps> = ({
  users,
  onRefresh,
  onSelectUser,
  onNavigateLimits,
}) => {
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tokenLimit, setTokenLimit] = useState(100_000);
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleUpdateLimit = async (userId: string, limit: number) => {
    await userService.updateUser(userId, { tokenLimit: limit });
    await onRefresh();
  };

  const handleToggleSuspend = async (user: AdminUserRecord) => {
    const nextStatus = user.status === 'suspended' ? 'active' : 'suspended';
    await userService.updateUser(user.id, { status: nextStatus });
    await onRefresh();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await userService.createUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        tokenLimit,
      });
      setCreateOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      setTokenLimit(100_000);
      setRole('user');
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create user.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs font-mono-num text-[#A6B0BB]">
          {users.length} REGISTERED {users.length === 1 ? 'ACCOUNT' : 'ACCOUNTS'}
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs hover:bg-[#ff9c63] transition-colors"
        >
          <UserPlus className="w-3.5 h-3.5" />
          ADD USER
        </button>
      </div>

      <UserTable
        users={users}
        onViewUser={onSelectUser}
        onUpdateLimit={handleUpdateLimit}
        onToggleSuspend={handleToggleSuspend}
        onBulkNavigateLimits={() => onNavigateLimits()}
      />

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="w-full max-w-md rounded bg-[#1C2732] border border-[#344252] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#344252] pb-3">
              <div>
                <div className="text-[10px] font-mono-num uppercase text-[#FF8A45]">
                  PROVISION SEAT
                </div>
                <h2 className="font-display font-semibold text-sm text-[#F4F0E8]">
                  Create User Account
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-[#A6B0BB] hover:text-[#F4F0E8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded border border-[#FF5F63]/50 bg-[#FF5F63]/10 text-xs text-[#F4F0E8]">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                  Initial Password (min 6 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'user' | 'admin')}
                    className="w-full rounded bg-[#111820] border border-[#344252] px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
                  >
                    <option value="user">USER</option>
                    <option value="admin">ADMIN</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono-num uppercase text-[#A6B0BB] mb-1">
                    Token Limit
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={tokenLimit}
                    onChange={(e) => setTokenLimit(Math.max(0, Number(e.target.value)))}
                    className="w-full rounded bg-[#111820] border border-[#344252] px-3 py-2 text-xs font-mono-num text-[#F4F0E8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-3 py-1.5 rounded border border-[#344252] text-xs text-[#A6B0BB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs disabled:opacity-50"
                >
                  {submitting ? 'CREATING...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
