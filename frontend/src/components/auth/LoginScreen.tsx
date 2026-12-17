import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowRight, Lock, Shield, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const LoginScreen: React.FC = () => {
  const { login, register, allowPublicRegistration, authError, clearAuthError } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const switchMode = (nextMode: 'login' | 'register') => {
    if (nextMode === 'register' && !allowPublicRegistration) return;
    setMode(nextMode);
    setLocalError(null);
    if (authError) clearAuthError();
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    await login({ identifier: identifier.trim(), password });
    setSubmitting(false);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (authError) clearAuthError();

    if (regName.trim().length < 2) {
      setLocalError('Full name must be at least 2 characters.');
      return;
    }
    if (
      regPassword.length < 8 ||
      !/[A-Z]/.test(regPassword) ||
      !/[a-z]/.test(regPassword) ||
      !/[0-9]/.test(regPassword)
    ) {
      setLocalError(
        'Password must be at least 8 characters and include uppercase, lowercase, and numeric characters.'
      );
      return;
    }
    if (regPassword !== regConfirm) {
      setLocalError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    await register({
      fullName: regName.trim(),
      email: regEmail.trim(),
      ...(regUsername.trim() ? { username: regUsername.trim() } : {}),
      password: regPassword,
    });
    setSubmitting(false);
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen w-full bg-[#111820] obsidian-grid-bg flex items-center justify-center p-4 sm:p-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 border border-[#344252] rounded-md bg-[#151E27] overflow-hidden shadow-2xl"
      >
        <div className="lg:col-span-5 bg-[#111820] border-b lg:border-b-0 lg:border-r border-[#344252] p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <polygon
                  points="12,2 21,7 21,17 12,22 3,17 3,7"
                  stroke="#FF8A45"
                  strokeWidth="1.7"
                  fill="#151E27"
                />
                <polygon
                  points="12,6 17,9 17,15 12,18 7,15 7,9"
                  fill="#FF8A45"
                  fillOpacity="0.18"
                />
                <circle cx="12" cy="12" r="2.3" fill="#FF8A45" />
              </svg>
              <div>
                <div className="font-display font-bold text-base tracking-[0.16em] text-[#F4F0E8]">
                  LUMO
                </div>
                <div className="text-[10px] font-mono-num tracking-[0.16em] text-[#A6B0BB]">
                  CLAUDE CONTROL PLANE
                </div>
              </div>
            </div>

            <h1 className="mt-8 font-display font-bold text-2xl sm:text-3xl tracking-tight leading-tight text-[#F4F0E8]">
              Infrastructure &amp; Token{' '}
              <span className="text-[#FF8A45]">Governance.</span>
            </h1>
            <p className="mt-3 text-xs text-[#A6B0BB] leading-relaxed">
              Centralized Anthropic Claude API telemetry, transactional quota enforcement, and
              per-seat expenditure auditing backed by MongoDB.
            </p>
          </div>

          <div className="mt-8 pt-4 border-t border-[#344252]/70 space-y-2 text-[11px] font-mono-num text-[#A6B0BB]">
            <div className="flex items-center justify-between">
              <span>RBAC ENFORCEMENT</span>
              <span className="text-[#5DD6C0]">ACTIVE</span>
            </div>
            <div className="flex items-center justify-between">
              <span>USAGE LEDGER</span>
              <span className="text-[#FF8A45]">MONGODB ACID</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-mono-num uppercase tracking-[0.16em] text-[#FF8A45]">
                AUTHENTICATION GATE
              </div>
              <h2 className="mt-1 font-display font-semibold text-lg text-[#F4F0E8]">
                {mode === 'login' ? 'Sign in to Workspace' : 'Create User Account'}
              </h2>
            </div>

            {allowPublicRegistration && (
              <div className="flex items-center rounded bg-[#111820] border border-[#344252] p-0.5">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`px-3 py-1.5 rounded-[2px] text-[10.5px] font-mono-num transition-colors ${
                    mode === 'login'
                      ? 'bg-[#FF8A45] text-[#111820] font-semibold'
                      : 'text-[#A6B0BB] hover:text-[#F4F0E8]'
                  }`}
                >
                  SIGN IN
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`px-3 py-1.5 rounded-[2px] text-[10.5px] font-mono-num transition-colors ${
                    mode === 'register'
                      ? 'bg-[#FF8A45] text-[#111820] font-semibold'
                      : 'text-[#A6B0BB] hover:text-[#F4F0E8]'
                  }`}
                >
                  CREATE ACCOUNT
                </button>
              </div>
            )}
          </div>

          {displayedError && (
            <div className="flex items-start gap-2.5 p-3 rounded border border-[#FF5F63]/50 bg-[#FF5F63]/10 text-xs text-[#F4F0E8]">
              <AlertCircle className="w-4 h-4 text-[#FF5F63] shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
          )}

          {mode === 'login' || !allowPublicRegistration ? (
            <>
              <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="block text-[10.5px] font-mono-num uppercase tracking-wider text-[#A6B0BB] mb-1.5"
                  >
                    Email or Username
                  </label>
                  <input
                    id="login-identifier"
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      if (authError) clearAuthError();
                    }}
                    placeholder="user@domain.com or username"
                    className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] placeholder:text-[#728090] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-[10.5px] font-mono-num uppercase tracking-wider text-[#A6B0BB] mb-1.5"
                  >
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) clearAuthError();
                    }}
                    placeholder="Enter password"
                    className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] placeholder:text-[#728090] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs tracking-wide hover:bg-[#ff9c63] disabled:opacity-50 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{submitting ? 'VERIFYING...' : 'SIGN IN'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>

              <div className="pt-4 border-t border-[#344252] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-mono-num text-[11px] text-[#A6B0BB]">
                  <Shield className="w-3.5 h-3.5 text-[#FF8A45]" />
                  <span>
                    {allowPublicRegistration
                      ? 'Public sign-up enabled for standard seats'
                      : 'Accounts are provisioned by your administrator'}
                  </span>
                </div>
                {allowPublicRegistration && (
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-mono-num text-[11px] text-[#5DD6C0] hover:underline"
                  >
                    CREATE USER ACCOUNT →
                  </button>
                )}
              </div>
            </>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-[10.5px] font-mono-num uppercase tracking-wider text-[#A6B0BB] mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => {
                    setRegName(e.target.value);
                    setLocalError(null);
                  }}
                  placeholder="Full name"
                  className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] placeholder:text-[#728090] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-[10.5px] font-mono-num uppercase tracking-wider text-[#A6B0BB] mb-1.5"
                  >
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => {
                      setRegEmail(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="name@domain.com"
                    className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] placeholder:text-[#728090] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-username"
                    className="block text-[10.5px] font-mono-num uppercase tracking-wider text-[#A6B0BB] mb-1.5"
                  >
                    Username (optional)
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    value={regUsername}
                    onChange={(e) => {
                      setRegUsername(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="auto from email"
                    className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] placeholder:text-[#728090] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reg-password"
                    className="block text-[10.5px] font-mono-num uppercase tracking-wider text-[#A6B0BB] mb-1.5"
                  >
                    Password (min 8 chars)
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => {
                      setRegPassword(e.target.value);
                      setLocalError(null);
                    }}
                    className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm"
                    className="block text-[10.5px] font-mono-num uppercase tracking-wider text-[#A6B0BB] mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="reg-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={regConfirm}
                    onChange={(e) => {
                      setRegConfirm(e.target.value);
                      setLocalError(null);
                    }}
                    className="w-full rounded bg-[#111820] border border-[#344252] focus:border-[#FF8A45] px-3 py-2 text-xs text-[#F4F0E8] focus:outline-none"
                  />
                </div>
              </div>

              <p className="text-[11px] font-mono-num text-[#728090]">
                Standard MEMBER seat provisioned with the platform default token allowance.
              </p>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded bg-[#FF8A45] text-[#111820] font-display font-semibold text-xs tracking-wide hover:bg-[#ff9c63] disabled:opacity-50 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{submitting ? 'PROVISIONING ACCOUNT...' : 'CREATE ACCOUNT'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center justify-between text-xs text-[#A6B0BB]">
                <span>Already registered?</span>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-mono-num text-[11px] text-[#FF8A45] hover:underline"
                >
                  BACK TO SIGN IN →
                </button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
};
