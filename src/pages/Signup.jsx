import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import {
  Shield,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2
} from 'lucide-react';

export function Signup() {
  const { register, isLoggedIn } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (isLoggedIn) {
    return <Navigate to="/chat" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || !password) {
      setError('Please fill in your name, email, and password.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      await register(trimmedName, trimmedEmail, password);
      navigate('/chat', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to create account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-[#FFFFFF] dark:bg-zinc-900 flex flex-col justify-center py-10 px-4 sm:px-6"
      style={{
        paddingTop: 'max(1.5rem, env(safe-area-inset-top, 0px))',
        paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))'
      }}
    >
      <div className="sm:mx-auto sm:w-full sm:max-w-[400px] animate-message-in">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-[#2563EB] text-white shadow-xs mb-4">
            <Shield className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-semibold text-[#202123] dark:text-zinc-100 tracking-tight">
            Create your account
          </h1>
          <p className="mt-1.5 text-sm text-[#6B7280] dark:text-zinc-400">
            Start chatting, analyzing documents, and researching with SecureRAG AI.
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-[#FFFFFF] dark:bg-zinc-950/60 py-7 px-6 rounded-2xl border border-[#E5E7EB] dark:border-zinc-800 shadow-sm">
          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit} noValidate>
            <div>
              <label htmlFor="signup-name" className="block text-xs font-medium text-[#202123] dark:text-zinc-200 mb-1.5">
                Full name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#6B7280] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F7F7F8] dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 rounded-xl focus:bg-white dark:focus:bg-zinc-800 focus:outline-none focus:border-[#2563EB] text-[#202123] dark:text-zinc-100 placeholder:text-[#6B7280] dark:placeholder:text-zinc-500 transition-colors"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-xs font-medium text-[#202123] dark:text-zinc-200 mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#6B7280] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F7F7F8] dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 rounded-xl focus:bg-white dark:focus:bg-zinc-800 focus:outline-none focus:border-[#2563EB] text-[#202123] dark:text-zinc-100 placeholder:text-[#6B7280] dark:placeholder:text-zinc-500 transition-colors"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-xs font-medium text-[#202123] dark:text-zinc-200 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B7280] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full pl-10 pr-10 py-2.5 text-sm bg-[#F7F7F8] dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 rounded-xl focus:bg-white dark:focus:bg-zinc-800 focus:outline-none focus:border-[#2563EB] text-[#202123] dark:text-zinc-100 placeholder:text-[#6B7280] dark:placeholder:text-zinc-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(prev => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] dark:text-zinc-400 hover:text-[#202123] dark:hover:text-zinc-200 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating account...</span>
                </>
              ) : (
                <span>Create account</span>
              )}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#6B7280] dark:text-zinc-400">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-medium text-[#2563EB] hover:text-[#1D4ED8] dark:text-blue-400 dark:hover:text-blue-300"
            >
              Sign in
            </Link>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-[#6B7280] dark:text-zinc-500">
          Secure AI assistance for your everyday work.
        </p>
      </div>
    </div>
  );
}
