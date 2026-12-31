import React, { useEffect, useState } from 'react';
import { Loader2, LogIn, Mail, UserPlus, X } from 'lucide-react';
import { loginAccount, registerAccount } from '../authClient';
import { LocalAuthUser } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onLocalAuthSuccess: (user: LocalAuthUser) => void;
  onGoogleSignIn: () => void;
  showGoogleOption: boolean;
}

export function AuthModal({
  open,
  initialMode = 'login',
  onClose,
  onLocalAuthSuccess,
  onGoogleSignIn,
  showGoogleOption,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, initialMode, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user =
        mode === 'register'
          ? await registerAccount({ name: name.trim(), email: email.trim(), password })
          : await loginAccount({ email: email.trim(), password });
      setPassword('');
      onLocalAuthSuccess(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-neural-fade-up w-full max-w-md rounded-[28px] bg-[#F8FAFD] p-6 shadow-2xl dark:bg-[#282A2C]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="auth-modal-title"
              className="font-display text-xl font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
            >
              {mode === 'login' ? 'Sign in to Multi-AI' : 'Create your account'}
            </h2>
            <p className="mt-1 text-xs text-[#444746] dark:text-[#C4C7C5]">
              Required to isolate your saved conversations and secure ChatGPT account connection.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode switcher */}
        <div
          className="mt-4 grid grid-cols-2 rounded-full bg-[#E9EEF6] p-1 dark:bg-[#1E1F20]"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-full py-1.5 text-xs font-medium transition ${
              mode === 'login'
                ? 'bg-white text-[#041E49] shadow-2xs dark:bg-[#004A77] dark:text-[#C2E7FF]'
                : 'text-[#444746] dark:text-[#C4C7C5]'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-full py-1.5 text-xs font-medium transition ${
              mode === 'register'
                ? 'bg-white text-[#041E49] shadow-2xs dark:bg-[#004A77] dark:text-[#C2E7FF]'
                : 'text-[#444746] dark:text-[#C4C7C5]'
            }`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'register' && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1 block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]"
              >
                Full name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border border-[#C4C7C5] bg-white px-3.5 py-2.5 text-xs text-[#1F1F1F] outline-none focus:border-[#0B57D0] dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]"
            >
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-[#C4C7C5] bg-white px-3.5 py-2.5 text-xs text-[#1F1F1F] outline-none focus:border-[#0B57D0] dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
              className="w-full rounded-xl border border-[#C4C7C5] bg-white px-3.5 py-2.5 text-xs text-[#1F1F1F] outline-none focus:border-[#0B57D0] dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[#FCE8E6] px-3.5 py-2 text-xs text-[#8C1D18] dark:bg-[#601410] dark:text-[#F9DEDC]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#0B57D0] px-5 text-xs font-medium text-white transition hover:bg-[#0842A0] disabled:opacity-60 dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8]"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === 'register' ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            <span>{mode === 'register' ? 'Create account' : 'Sign in'}</span>
          </button>
        </form>

        {showGoogleOption && (
          <>
            <div className="my-4 flex items-center gap-3 text-[11px] text-[#747775] dark:text-[#8E918F]">
              <span className="h-px flex-1 bg-[#E1E3E1] dark:bg-[#3C4043]" />
              <span>or</span>
              <span className="h-px flex-1 bg-[#E1E3E1] dark:bg-[#3C4043]" />
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoogleSignIn();
              }}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[#C4C7C5] bg-white px-5 text-xs font-medium text-[#1F1F1F] transition hover:bg-[#F0F4F9] dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:hover:bg-[#3C4043]"
            >
              <Mail className="h-4 w-4 text-[#1A73E8]" />
              <span>Continue with Google (cloud sync)</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
