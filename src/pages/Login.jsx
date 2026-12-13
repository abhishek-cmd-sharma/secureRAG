import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { AstrixLogo } from '../components/ui/AstrixLogo';
import { ServerUrlConfig } from '../components/ui/ServerUrlConfig';

export function Login() {
  const { login, isLoggedIn } = useApp();
  const navigate = useNavigate();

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

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
      navigate('/chat', { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid email or password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="h-[100dvh] w-full overflow-y-auto overscroll-contain bg-[#080B16] text-[#F5F7FF] flex flex-col py-6 px-4 sm:px-6 relative"
      style={{
        paddingTop: 'max(1.25rem, env(safe-area-inset-top, 0px))',
        paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom, 0px))'
      }}
    >
      {/* Aurora ambient light */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-36 left-1/2 -translate-x-1/2 w-[580px] h-[340px] bg-[#4385FF]/18 rounded-full blur-3xl aurora-ambient" />
        <div className="absolute bottom-0 right-1/4 w-[420px] h-[260px] bg-[#8957FF]/14 rounded-full blur-3xl" />
        <div className="absolute top-1/3 left-1/6 w-[280px] h-[220px] bg-[#26D9E8]/8 rounded-full blur-3xl" />
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-[400px] my-auto relative z-10 animate-message-in">
        {/* Brand Header */}
        <div className="text-center mb-5 sm:mb-7">
          <div className="flex justify-center mb-4">
            <AstrixLogo size="lg" rounded="rounded-2xl" animated />
          </div>
          <h1 className="text-2xl font-semibold text-[#F5F7FF] tracking-tight">
            Welcome back to Astrix.
          </h1>
          <p className="mt-1.5 text-sm text-[#9BA8C7]">
            Your next idea starts here.
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-[#11182A]/90 backdrop-blur-md py-6 px-5 sm:py-7 sm:px-6 rounded-2xl border border-[rgba(148,163,184,0.14)] shadow-[0_0_40px_rgba(8,11,22,0.7)]">
          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2 text-xs text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit} noValidate>
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-[#F8FAFC] mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#151D31] border border-[rgba(148,163,184,0.16)] rounded-xl focus:outline-none focus:border-[#4385FF] text-[#F5F7FF] placeholder:text-[#68758F] transition-colors"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-[#F8FAFC] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-10 py-2.5 text-sm bg-[#151D31] border border-[rgba(148,163,184,0.16)] rounded-xl focus:outline-none focus:border-[#4385FF] text-[#F5F7FF] placeholder:text-[#68758F] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(prev => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#4385FF] to-[#8957FF] hover:brightness-110 shadow-[0_0_20px_rgba(67,133,255,0.28)] transition-all disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign in</span>
              )}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#9BA8C7]">
            Don&apos;t have an account?{' '}
            <Link
              to="/signup"
              className="font-medium text-[#4385FF] hover:text-[#26D9E8] transition-colors"
            >
              Sign up
            </Link>
          </p>
        </div>

        <ServerUrlConfig autoExpand={/connect|timeout|offline|network/i.test(error)} />

        <p className="mt-5 text-center text-xs text-[#68758F]">
          Think Beyond. Ask Astrix.
        </p>
      </div>
    </div>
  );
}
