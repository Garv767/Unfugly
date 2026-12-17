'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, ShieldCheck, Lock, Mail, ArrowRight, KeyRound, Sparkles, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { silentRefreshToken } from '@/utils/apiClient';
import { useAuthMethods, fetchAuthMethods, isSpPasswordRetired } from '@/utils/authMethods';
import { clearLocalSession } from '@/utils/session';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const SP_RETIRED_MESSAGE =
  'Student Portal password sign-in is no longer available (the portal now uses Google sign-in). Please continue with an Email OTP instead.';

interface UserProfile {
  user_net_id: string;
  name?: string | null;
  gender?: string | null;
  registration_no?: string | null;
  batch_year?: number | null;
  // null = batch unknown. Never treat it as "true": only ask for an Academia password when `needs` says so.
  has_academia_access?: boolean | null;
  has_sp_connected?: boolean;
  has_academia_connected?: boolean;
}

/** What the backend says is still missing after login: batch | sp_link | sp_reconnect | academia_link | gender. */
type AuthNeed = string;

export default function LoginPage() {
  const router = useRouter();

  // Tab State: 'login' | 'register'
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');

  // Which login methods the backend currently offers (Student Portal password is retired by default).
  const { methods: authMethods } = useAuthMethods();

  // Login Method: 'otp' (default) | 'password' | 'sp' (only when the backend re-enables it)
  const [loginMethod, setLoginMethod] = useState<'sp' | 'password' | 'otp'>('otp');

  // Registration Step: 'form' | 'verify'
  const [registerStep, setRegisterStep] = useState<'form' | 'verify'>('form');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerOtp, setRegisterOtp] = useState('');

  // Form Fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showSpPassword, setShowSpPassword] = useState(false);
  const [showAcademiaPassword, setShowAcademiaPassword] = useState(false);

  // Status & Error
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Portal Onboarding Modal State
  const [showPortalModal, setShowPortalModal] = useState(false);
  const [portalStep, setPortalStep] = useState<'sp' | 'academia' | 'syncing'>('sp');
  const [spPassword, setSpPassword] = useState('');
  const [academiaPassword, setAcademiaPassword] = useState('');
  const [portalError, setPortalError] = useState('');
  const [portalLoading, setPortalLoading] = useState(false);
  const [activeProfile, setActiveProfile] = useState<UserProfile | null>(null);
  const [currentSessionToken, setCurrentSessionToken] = useState<string>('');

  // Resend OTP Countdown State
  const [resendTimer, setResendTimer] = useState(0);

  // Reset Password Modal State
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetStep, setResetStep] = useState<'request' | 'verify'>('request');
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [showNewResetPassword, setShowNewResetPassword] = useState(false);
  const [showConfirmResetPassword, setShowConfirmResetPassword] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const interval = setInterval(() => {
      setResendTimer(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendTimer]);

  useEffect(() => {
    // 1. Direct URL Magic Link / OTP Token Check from Search Params or Hash Fragment
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const hashStr = window.location.hash.startsWith('#') ? window.location.hash.substring(1) : window.location.hash;
      const hashParams = new URLSearchParams(hashStr);

      if (searchParams.get('logout') === 'true') {
        clearLocalSession();
        return;
      }

      const token = searchParams.get('token') || searchParams.get('access_token') || hashParams.get('access_token') || hashParams.get('token');
      const code = searchParams.get('code') || hashParams.get('code');
      const type = searchParams.get('type') || hashParams.get('type');

      if (token) {
        localStorage.setItem('unfugly_token', token);
        setCurrentSessionToken(token);
        fetch(`${API_URL}/api/v2/auth/me`, {
          headers: { Authorization: `Bearer ${token}` }
        })
          .then(res => res.json())
          .then(data => {
            if (data && data.user) {
              handlePostLoginCheck(data.profile, token, data.needs);
            }
          })
          .catch(() => {});
        return;
      }

      if (code) {
        setLoading(true);
        fetch(`${API_URL}/api/v2/auth/verify-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanNetIdOrEmail(username || ''), otp: code, type: type || 'magiclink' }),
        })
          .then(res => res.json())
          .then(data => {
            const tok = data.token || data.unfuglyToken || data.session?.access_token;
            const ref = data.refreshToken || data.session?.refresh_token;
            if (tok) {
              localStorage.setItem('unfugly_token', tok);
              setCurrentSessionToken(tok);
            }
            if (ref) {
              localStorage.setItem('unfugly_refresh_token', ref);
            }
            if (tok) {
              handlePostLoginCheck(data.profile, tok, data.needs);
            }
          })
          .catch(() => {})
          .finally(() => setLoading(false));
        return;
      }
    }

    // 2. Check if already authenticated by testing /api/v2/auth/me (with silent refresh fallback)
    const token = typeof window !== 'undefined' ? localStorage.getItem('unfugly_token') : null;
    if (token) {
      fetch(`${API_URL}/api/v2/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(async (res) => {
          if (res.status === 401) {
            const refreshed = await silentRefreshToken();
            if (refreshed) {
              const retryRes = await fetch(`${API_URL}/api/v2/auth/me`, {
                headers: { Authorization: `Bearer ${refreshed}` }
              });
              if (retryRes.ok) {
                const retryData = await retryRes.json();
                if (retryData?.user) {
                  router.push('/dashboard');
                }
              }
            }
            return null;
          }
          return res.json();
        })
        .then(data => {
          if (data && data.user) {
            router.push('/dashboard');
          }
        })
        .catch(() => {});
    }
  }, [router]);

  // Normalize NetID or Email
  const cleanNetIdOrEmail = (val: string) => {
    const trimmed = val.trim().toLowerCase();
    return trimmed.includes('@') ? trimmed : `${trimmed}@srmist.edu.in`;
  };

  // ─────────────────────────────────────────────────────────────
  // 1. Frictionless 1-Step Student Portal Login
  // ─────────────────────────────────────────────────────────────
  const handleSpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const email = cleanNetIdOrEmail(username);
      const res = await fetch(`${API_URL}/api/v2/auth/login-sp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (isSpPasswordRetired(res, data)) {
          // Retired: not an error to show verbatim, just steer the student to OTP.
          setLoginMethod('otp');
          setError(SP_RETIRED_MESSAGE);
          return;
        }
        if (data.isInvalidCredentials || (data.error && data.error.toLowerCase().includes('user id or password entered is invalid'))) {
          throw new Error('Invalid login credentials: The NetID or Student Portal password entered is invalid.');
        } else if (data.isAccountLocked || (data.error && data.error.toLowerCase().includes('locked'))) {
          throw new Error(data.error || 'Your Student Portal account has been temporarily locked by SRMIST. Please try again later.');
        } else {
          throw new Error(data.error || 'Student Portal login failed. Please verify credentials or try again shortly.');
        }
      }

      const token = data.token || data.unfuglyToken || data.session?.access_token;
      const refresh = data.refreshToken || data.session?.refresh_token;
      if (token) {
        localStorage.setItem('unfugly_token', token);
        setCurrentSessionToken(token);
      }
      if (refresh) {
        localStorage.setItem('unfugly_refresh_token', refresh);
      }

      setActiveProfile(data.profile);

      // Only ask for an Academia password when the backend says it is needed.
      if (data.requiresAcademiaPassword || (Array.isArray(data.needs) && data.needs.includes('academia_link'))) {
        setPortalStep('academia');
        setShowPortalModal(true);
      } else {
        triggerMasterSyncAndRedirect(token);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 2. Separate Unfugly Password Login
  // ─────────────────────────────────────────────────────────────
  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const email = cleanNetIdOrEmail(username);
      const res = await fetch(`${API_URL}/api/v2/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, method: 'password' }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'NO_PASSWORD_SET') {
          setError(data.error || "No separate Unfugly password has been set for this account yet. Please sign in with an Email OTP.");
          return;
        }
        throw new Error(data.error || 'Login failed');
      }

      const token = data.token || data.unfuglyToken || data.session?.access_token;
      const refresh = data.refreshToken || data.session?.refresh_token;
      if (token) {
        localStorage.setItem('unfugly_token', token);
        setCurrentSessionToken(token);
      }
      if (refresh) {
        localStorage.setItem('unfugly_refresh_token', refresh);
      }

      handlePostLoginCheck(data.profile, token, data.needs);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 2. Email OTP Flow
  // ─────────────────────────────────────────────────────────────
  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const email = cleanNetIdOrEmail(username);
      const res = await fetch(`${API_URL}/api/v2/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          method: 'otp',
          service: 'webapp',
          redirect_to: typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send OTP');

      setOtpSent(true);
      setSuccessMsg(data.message || `Verification code sent to ${email}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const email = cleanNetIdOrEmail(username);
      const res = await fetch(`${API_URL}/api/v2/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: otpCode }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid OTP code');

      const token = data.token || data.unfuglyToken || data.session?.access_token;
      const refresh = data.refreshToken || data.session?.refresh_token;
      if (token) {
        localStorage.setItem('unfugly_token', token);
        setCurrentSessionToken(token);
      }
      if (refresh) {
        localStorage.setItem('unfugly_refresh_token', refresh);
      }

      handlePostLoginCheck(data.profile, token, data.needs);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 3. Ecosystem Registration
  // ─────────────────────────────────────────────────────────────
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);

    try {
      const email = cleanNetIdOrEmail(username);
      const res = await fetch(`${API_URL}/api/v2/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          service: 'webapp',
          redirect_to: typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Registration failed');

      setRegisterEmail(email);
      setRegisterStep('verify');
      setSuccessMsg(data.message || `Verification code sent to ${email}. Check your inbox or spam folder.`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyRegisterOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const email = registerEmail || cleanNetIdOrEmail(username);
      const res = await fetch(`${API_URL}/api/v2/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: registerOtp, type: 'signup' }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid OTP code');

      const token = data.token || data.unfuglyToken || data.session?.access_token;
      const refresh = data.refreshToken || data.session?.refresh_token;
      if (token) {
        localStorage.setItem('unfugly_token', token);
        setCurrentSessionToken(token);
      }
      if (refresh) {
        localStorage.setItem('unfugly_refresh_token', refresh);
      }

      setSuccessMsg('Email verified successfully! Connecting portals...');
      handlePostLoginCheck(data.profile, token, data.needs);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendRegisterOtp = async () => {
    if (resendTimer > 0) return;
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const email = registerEmail || cleanNetIdOrEmail(username);
      const res = await fetch(`${API_URL}/api/v2/auth/resend-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          type: 'signup',
          service: 'webapp',
          redirect_to: typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to resend confirmation code');
      setResendTimer(60);
      setSuccessMsg(data.message || `Fresh confirmation code sent to ${email}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendLoginOtp = async () => {
    if (resendTimer > 0) return;
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const email = cleanNetIdOrEmail(username);
      const res = await fetch(`${API_URL}/api/v2/auth/resend-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          type: 'login',
          service: 'webapp',
          redirect_to: typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to resend login code');
      setResendTimer(60);
      setSuccessMsg(data.message || `Fresh login code sent to ${email}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setResetLoading(true);
    try {
      const email = cleanNetIdOrEmail(resetEmail || username);
      const res = await fetch(`${API_URL}/api/v2/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          service: 'webapp',
          redirect_to: typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send reset code');
      setResetEmail(email);
      setResetStep('verify');
    } catch (err: any) {
      setResetError(err.message);
    } finally {
      setResetLoading(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    if (newResetPassword !== confirmResetPassword) {
      setResetError('Passwords do not match');
      return;
    }
    if (newResetPassword.length < 6) {
      setResetError('Password must be at least 6 characters long');
      return;
    }
    setResetLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v2/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resetEmail,
          otp: resetOtp,
          new_password: newResetPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reset password');
      setShowResetModal(false);
      setSuccessMsg('Master password reset successfully! Please sign in with your new password.');
      setActiveTab('login');
      setLoginMethod('password');
      setPassword('');
      setResetOtp('');
      setNewResetPassword('');
      setConfirmResetPassword('');
    } catch (err: any) {
      setResetError(err.message);
    } finally {
      setResetLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 4. Post-Login Routing & Portal Check
  // ─────────────────────────────────────────────────────────────
  const handlePostLoginCheck = async (profile: UserProfile | null, token: string, needs?: AuthNeed[]) => {
    setActiveProfile(profile);
    // Ask for the flags here instead of reading component state: this also runs from the
    // on-mount token / magic-link handlers, before the hook's first fetch has resolved.
    const methods = await fetchAuthMethods();

    if (Array.isArray(needs)) {
      // Backend-driven: only prompt for what `needs` lists.
      if (needs.includes('academia_link')) {
        setPortalStep('academia');
        setShowPortalModal(true);
        return;
      }
      // The Student Portal password prompt exists only while the backend still allows it.
      // Otherwise the SP link comes from the browser extension, so go on to the dashboard.
      if (methods.spPassword && (needs.includes('sp_link') || needs.includes('sp_reconnect'))) {
        setPortalStep('sp');
        setShowPortalModal(true);
        return;
      }
      router.push('/dashboard');
      return;
    }

    // Older backend without `needs`. has_academia_access may now be null (batch unknown), so
    // require a strict `true` and never default it.
    if (methods.spPassword && !profile?.has_sp_connected) {
      setPortalStep('sp');
      setShowPortalModal(true);
    } else if (profile?.has_academia_access === true && !profile?.has_academia_connected) {
      setPortalStep('academia');
      setShowPortalModal(true);
    } else {
      router.push('/dashboard');
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 5. Connect Student Portal (AES-256-GCM Vaulting)
  // ─────────────────────────────────────────────────────────────
  const handleConnectSp = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError('');
    setPortalLoading(true);

    try {
      const token = currentSessionToken || localStorage.getItem('unfugly_token');
      const res = await fetch(`${API_URL}/api/v2/auth/connect-sp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ sp_password: spPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (isSpPasswordRetired(res, data)) {
          // Retired mid-session: close the prompt and continue; the extension supplies the SP link.
          setShowPortalModal(false);
          setError(SP_RETIRED_MESSAGE);
          router.push('/dashboard');
          return;
        }
        if (data.isInvalidCredentials || (data.error && data.error.toLowerCase().includes('user id or password entered is invalid'))) {
          throw new Error('Invalid login credentials: The user ID or password entered is invalid. Please check and re-enter your password.');
        } else if (data.isAccountLocked || (data.error && data.error.toLowerCase().includes('locked'))) {
          throw new Error(data.error || 'Your Student Portal account has been temporarily locked by SRMIST. Please try again later.');
        } else {
          throw new Error('Student Portal synchronization is temporarily unavailable. Please try again shortly.');
        }
      }

      // Check if senior batch requires Academia
      if (data.requires_academia && !activeProfile?.has_academia_connected) {
        setPortalStep('academia');
      } else {
        // Trigger initial background sync
        triggerMasterSyncAndRedirect(token);
      }
    } catch (err: any) {
      setPortalError(err.message);
    } finally {
      setPortalLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 6. Connect Academia (Senior Batches)
  // ─────────────────────────────────────────────────────────────
  const handleConnectAcademia = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError('');
    setPortalLoading(true);

    try {
      const token = currentSessionToken || localStorage.getItem('unfugly_token');
      const res = await fetch(`${API_URL}/api/v2/auth/connect-academia`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ academia_password: academiaPassword }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Academia authentication failed');

      triggerMasterSyncAndRedirect(token);
    } catch (err: any) {
      setPortalError(err.message);
    } finally {
      setPortalLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 7. Initial Master Sync Trigger
  // ─────────────────────────────────────────────────────────────
  const triggerMasterSyncAndRedirect = async (token: string | null) => {
    setPortalStep('syncing');
    try {
      await fetch(`${API_URL}/api/v2/sync/all`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (e) {
      // Non-blocking for UI redirect
    }
    router.push('/dashboard');
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden bg-background">
      {/* Background ambient lighting */}
      <div className="absolute top-[-15%] left-[-15%] w-[50%] h-[50%] bg-accent/20 blur-[140px] rounded-full pointer-events-none"></div>
      <div className="absolute bottom-[-15%] right-[-15%] w-[50%] h-[50%] bg-accent2/20 blur-[140px] rounded-full pointer-events-none"></div>

      <div className="card w-full max-w-md relative z-10 border-border/70 bg-surface/90 backdrop-blur-xl shadow-2xl">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-tr from-accent to-accent2 mb-3 shadow-lg shadow-accent/20">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-accent to-accent2">
            Unfugly
          </h1>
          <p className="text-muted text-xs mt-1">
            Integrated University Ecosystem for SRMIST
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 p-1 mb-6 rounded-lg bg-surface2 border border-border/60">
          <button
            type="button"
            className={`py-2 text-sm font-medium rounded-md transition-all ${
              activeTab === 'login'
                ? 'bg-accent text-white shadow-sm'
                : 'text-muted hover:text-text'
            }`}
            onClick={() => {
              setActiveTab('login');
              setError('');
              setSuccessMsg('');
            }}
          >
            Log In
          </button>
          <button
            type="button"
            className={`py-2 text-sm font-medium rounded-md transition-all ${
              activeTab === 'register'
                ? 'bg-accent text-white shadow-sm'
                : 'text-muted hover:text-text'
            }`}
            onClick={() => {
              setActiveTab('register');
              setError('');
              setSuccessMsg('');
            }}
          >
            Create Account
          </button>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mb-5 p-3.5 rounded-lg bg-red/10 border border-red/30 text-red text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-5 p-3.5 rounded-lg bg-green/10 border border-green/30 text-green text-xs flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* ───────────────────────────────────────────────────────────── */}
        {/* TAB 1: LOG IN */}
        {/* ───────────────────────────────────────────────────────────── */}
        {activeTab === 'login' && (
          <div>
            {/* Login Method Sub-Toggle */}
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-border/50 text-xs">
              <span className="text-muted font-medium">Method:</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  className={`px-2.5 py-1 rounded transition-colors ${
                    loginMethod === 'otp'
                      ? 'bg-accent/20 text-accent font-semibold'
                      : 'text-muted hover:text-text'
                  }`}
                  onClick={() => {
                    setLoginMethod('otp');
                    setError('');
                  }}
                >
                  Email OTP
                </button>
                {/* Student Portal password login: hidden unless the backend re-enables it */}
                {authMethods.spPassword && (
                  <button
                    type="button"
                    className={`px-2.5 py-1 rounded transition-colors ${
                      loginMethod === 'sp'
                        ? 'bg-accent/20 text-accent font-semibold'
                        : 'text-muted hover:text-text'
                    }`}
                    onClick={() => {
                      setLoginMethod('sp');
                      setError('');
                    }}
                  >
                    Student Portal
                  </button>
                )}
                <button
                  type="button"
                  className={`px-2.5 py-1 rounded transition-colors ${
                    loginMethod === 'password'
                      ? 'bg-accent/20 text-accent font-semibold'
                      : 'text-muted hover:text-text'
                  }`}
                  onClick={() => {
                    setLoginMethod('password');
                    setError('');
                  }}
                >
                  Separate Pass
                </button>
              </div>
            </div>

            {/* 1-STEP STUDENT PORTAL LOGIN (only while the backend still allows SP password login) */}
            {authMethods.spPassword && loginMethod === 'sp' && (
              <form onSubmit={handleSpLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    SRM NetID or Email
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      className="input-field w-full pl-9 text-sm"
                      placeholder="e.g. ab1234 or ab1234@srmist.edu.in"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      disabled={loading}
                      autoComplete="username"
                    />
                    <Mail className="w-4 h-4 text-muted absolute left-3 top-3" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                      Student Portal Password
                    </label>
                    <span className="text-[11px] text-accent font-medium">sp.srmist.edu.in</span>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="input-field w-full pl-9 pr-10 text-sm"
                      placeholder="Enter Student Portal password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={loading}
                      autoComplete="current-password"
                    />
                    <Lock className="w-4 h-4 text-muted absolute left-3 top-3" />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-text cursor-pointer"
                      onClick={() => setShowPassword(!showPassword)}
                      disabled={loading}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted/80 mt-1.5">
                    ⚡ 1-Step Login: Validates via Student Portal & auto-syncs attendance, marks, and profile instantly.
                  </p>
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full flex justify-center items-center h-10 text-sm font-semibold mt-5 cursor-pointer"
                  disabled={loading}
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    <>
                      <span>Sign In with Student Portal</span>
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </>
                  )}
                </button>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('register');
                      setError('');
                    }}
                    className="text-xs text-muted hover:text-accent transition-colors underline-offset-4 hover:underline"
                  >
                    Want a separate Unfugly password instead? Opt in here
                  </button>
                </div>
              </form>
            )}

            {/* SEPARATE PASSWORD LOGIN FORM */}
            {loginMethod === 'password' && (
              <form onSubmit={handlePasswordLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    SRM NetID or Email
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      className="input-field w-full pl-9 text-sm"
                      placeholder="e.g. ab1234 or ab1234@srmist.edu.in"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      disabled={loading}
                      autoComplete="username"
                    />
                    <Mail className="w-4 h-4 text-muted absolute left-3 top-3" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                      Unfugly Password
                    </label>
                    <button
                      type="button"
                      className="text-xs text-accent hover:underline"
                      onClick={() => {
                        setShowResetModal(true);
                        setResetEmail(cleanNetIdOrEmail(username || ''));
                        setResetStep('request');
                        setResetError('');
                      }}
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="input-field w-full pl-9 pr-10 text-sm"
                      placeholder="Enter Unfugly Password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={loading}
                      autoComplete="current-password"
                    />
                    <Lock className="w-4 h-4 text-muted absolute left-3 top-3" />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-text cursor-pointer"
                      onClick={() => setShowPassword(!showPassword)}
                      disabled={loading}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted/80 mt-1.5">
                    💡 Your Unfugly master password (separate from SRM portal credentials).
                  </p>
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full flex justify-center items-center h-10 text-sm font-semibold mt-5"
                  disabled={loading}
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* EMAIL OTP LOGIN FORM */}
            {loginMethod === 'otp' && (
              <div>
                {!otpSent ? (
                  <form onSubmit={handleSendOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                        SRM NetID or Email
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          className="input-field w-full pl-9 text-sm"
                          placeholder="e.g. ab1234 or ab1234@srmist.edu.in"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          required
                          disabled={loading}
                          autoComplete="email"
                        />
                        <Mail className="w-4 h-4 text-muted absolute left-3 top-3" />
                      </div>
                      <p className="text-[11px] text-muted/80 mt-1.5">
                        We will send a 6-digit access code directly to your SRM inbox.
                      </p>
                    </div>

                    <button
                      type="submit"
                      className="btn-primary w-full flex justify-center items-center h-10 text-sm font-semibold mt-4"
                      disabled={loading}
                    >
                      {loading ? (
                        <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                      ) : (
                        'Send OTP Code'
                      )}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                        Enter 6-Digit Code
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          className="input-field w-full pl-9 text-sm tracking-widest font-mono text-center text-lg"
                          placeholder="••••••"
                          maxLength={6}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                          required
                          disabled={loading}
                          autoFocus
                        />
                        <KeyRound className="w-4 h-4 text-muted absolute left-3 top-3.5" />
                      </div>
                      <div className="flex items-center justify-between text-xs mt-2 text-muted">
                        <button
                          type="button"
                          className="text-accent hover:underline disabled:text-muted/50 disabled:no-underline font-medium"
                          onClick={handleResendLoginOtp}
                          disabled={resendTimer > 0 || loading}
                        >
                          {resendTimer > 0 ? `Resend Code (${resendTimer}s)` : 'Resend Code'}
                        </button>
                        <button
                          type="button"
                          className="text-muted hover:underline"
                          onClick={() => {
                            setOtpSent(false);
                            setOtpCode('');
                          }}
                        >
                          Change NetID
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="btn-primary w-full flex justify-center items-center h-10 text-sm font-semibold mt-4"
                      disabled={loading}
                    >
                      {loading ? (
                        <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                      ) : (
                        'Verify & Log In'
                      )}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}

        {/* ───────────────────────────────────────────────────────────── */}
        {/* TAB 2: REGISTER */}
        {/* ───────────────────────────────────────────────────────────── */}
        {activeTab === 'register' && (
          <div>
            {registerStep === 'form' ? (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="p-3 rounded-lg bg-surface2/60 border border-border/50 text-[11px] text-muted space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-text text-xs">
                    <ShieldCheck className="w-4 h-4 text-accent" />
                    <span>One Master Account for Unfugly Ecosystem</span>
                  </div>
                  <p>
                    This password secures your access to <strong>Unfugly Webapp</strong>, <strong>Convoy Carpooling</strong>, and <strong>Campus Marketplace</strong>. It can be completely separate from your SRM passwords.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    SRMIST NetID or Email
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      className="input-field w-full pl-9 text-sm"
                      placeholder="e.g. ab1234 or ab1234@srmist.edu.in"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      disabled={loading}
                      autoComplete="username"
                    />
                    <Mail className="w-4 h-4 text-muted absolute left-3 top-3" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Create Master Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="input-field w-full pl-9 pr-10 text-sm"
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={loading}
                      minLength={6}
                    />
                    <Lock className="w-4 h-4 text-muted absolute left-3 top-3" />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-text cursor-pointer"
                      onClick={() => setShowPassword(!showPassword)}
                      disabled={loading}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      className="input-field w-full pl-9 pr-10 text-sm"
                      placeholder="Re-enter master password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      disabled={loading}
                      minLength={6}
                    />
                    <Lock className="w-4 h-4 text-muted absolute left-3 top-3" />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-text cursor-pointer"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      disabled={loading}
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full flex justify-center items-center h-10 text-sm font-semibold mt-4"
                  disabled={loading}
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    'Create Account & Send Verification Code'
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyRegisterOtp} className="space-y-4">
                <div className="p-3 rounded-lg bg-surface2/60 border border-border/50 text-[11px] text-muted space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-text text-xs">
                    <CheckCircle2 className="w-4 h-4 text-green" />
                    <span>Verify Your SRMIST Email</span>
                  </div>
                  <p>
                    We sent a 6-digit confirmation code to <strong className="text-text">{registerEmail}</strong>. Enter it below to activate your account.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Enter 6-Digit Code
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      className="input-field w-full pl-9 text-sm tracking-widest font-mono text-center text-lg"
                      placeholder="••••••"
                      maxLength={6}
                      value={registerOtp}
                      onChange={(e) => setRegisterOtp(e.target.value)}
                      required
                      disabled={loading}
                      autoFocus
                    />
                    <KeyRound className="w-4 h-4 text-muted absolute left-3 top-3.5" />
                  </div>
                  <div className="flex items-center justify-between text-xs mt-2 text-muted">
                    <button
                      type="button"
                      className="text-accent hover:underline disabled:text-muted/50 disabled:no-underline font-medium"
                      onClick={handleResendRegisterOtp}
                      disabled={resendTimer > 0 || loading}
                    >
                      {resendTimer > 0 ? `Resend Code (${resendTimer}s)` : 'Resend Code'}
                    </button>
                    <button
                      type="button"
                      className="text-muted hover:underline"
                      onClick={() => {
                        setRegisterStep('form');
                        setRegisterOtp('');
                        setError('');
                        setSuccessMsg('');
                      }}
                    >
                      Change Details / Re-enter
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full flex justify-center items-center h-10 text-sm font-semibold mt-4"
                  disabled={loading}
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    'Verify Email & Connect Portals'
                  )}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* 5. PORTAL CREDENTIAL VAULT ONBOARDING MODAL */}
      {/* ───────────────────────────────────────────────────────────── */}
      {showPortalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="card w-full max-w-md bg-surface border-border/80 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-border/60">
              <div className="p-2 rounded-lg bg-accent/10 text-accent">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-text">
                  {portalStep === 'sp' && 'Connect Student Portal'}
                  {portalStep === 'academia' && 'Connect Academia Portal'}
                  {portalStep === 'syncing' && 'Syncing Academic Records'}
                </h3>
                <p className="text-muted text-xs">
                  {portalStep === 'sp' && 'Step 1 of 2: Attendance & Exam Timetable'}
                  {portalStep === 'academia' && 'Step 2 of 2: Senior Class Timetable'}
                  {portalStep === 'syncing' && 'Running high-speed parallel sync...'}
                </p>
              </div>
            </div>

            {portalError && (
              <div className="mb-4 p-3 rounded-lg bg-red/10 border border-red/30 text-red text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{portalError}</span>
              </div>
            )}

            {/* STEP 1: STUDENT PORTAL PASSWORD */}
            {portalStep === 'sp' && (
              <form onSubmit={handleConnectSp} className="space-y-4">
                <div className="p-3 rounded-lg bg-surface2/50 border border-border/40 text-xs text-muted space-y-1">
                  <p className="text-text font-medium">🔒 Bank-Grade AES-256-GCM Encryption</p>
                  <p>
                    Your Student Portal password is encrypted in-memory and bound to your NetID. We never store or log plaintext passwords.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">SRM NetID</label>
                  <input
                    type="text"
                    className="input-field w-full text-sm bg-surface2/80 opacity-70"
                    value={activeProfile?.user_net_id || username.split('@')[0]}
                    disabled
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Student Portal Password (sp.srmist.edu.in)
                  </label>
                  <div className="relative">
                    <input
                      type={showSpPassword ? 'text' : 'password'}
                      className="input-field w-full pr-10 text-sm"
                      placeholder="Enter Student Portal password"
                      value={spPassword}
                      onChange={(e) => setSpPassword(e.target.value)}
                      required
                      disabled={portalLoading}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-text cursor-pointer"
                      onClick={() => setShowSpPassword(!showSpPassword)}
                      tabIndex={-1}
                      disabled={portalLoading}
                    >
                      {showSpPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full flex justify-center items-center h-10 text-sm font-semibold cursor-pointer"
                  disabled={portalLoading}
                >
                  {portalLoading ? (
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    'Connect Student Portal'
                  )}
                </button>
              </form>
            )}

            {/* STEP 2: ACADEMIA PASSWORD (FOR BATCHES < 2030) */}
            {portalStep === 'academia' && (
              <form onSubmit={handleConnectAcademia} className="space-y-4">
                <div className="p-3 rounded-lg bg-surface2/50 border border-border/40 text-xs text-muted space-y-1">
                  <p className="text-text font-medium">🎓 Senior Batch Timetable Access</p>
                  <p>
                    Your batch (2026–2029) relies on Academia Zoho SSO for enrolled slots, advisors, and unified 12-hour timetable matrices.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">SRM NetID</label>
                  <input
                    type="text"
                    className="input-field w-full text-sm bg-surface2/80 opacity-70"
                    value={activeProfile?.user_net_id || username.split('@')[0]}
                    disabled
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Academia Password (academia.srmist.edu.in)
                  </label>
                  <div className="relative">
                    <input
                      type={showAcademiaPassword ? 'text' : 'password'}
                      className="input-field w-full pr-10 text-sm"
                      placeholder="Enter Academia password"
                      value={academiaPassword}
                      onChange={(e) => setAcademiaPassword(e.target.value)}
                      required
                      disabled={portalLoading}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-text cursor-pointer"
                      onClick={() => setShowAcademiaPassword(!showAcademiaPassword)}
                      tabIndex={-1}
                      disabled={portalLoading}
                    >
                      {showAcademiaPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full flex justify-center items-center h-10 text-sm font-semibold"
                  disabled={portalLoading}
                >
                  {portalLoading ? (
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    'Verify & Save Academia Password'
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowPortalModal(false);
                    localStorage.removeItem('unfugly_token');
                    localStorage.removeItem('unfugly_refresh_token');
                    setCurrentSessionToken('');
                  }}
                  className="w-full py-2 text-xs text-muted hover:text-text transition-colors mt-2 text-center"
                >
                  Cancel & Sign Out
                </button>
              </form>
            )}

            {/* SYNCING ANIMATION */}
            {portalStep === 'syncing' && (
              <div className="py-8 text-center space-y-3">
                <RefreshCw className="w-10 h-10 text-accent animate-spin mx-auto" />
                <h4 className="text-sm font-semibold text-text">Loading Academic Records...</h4>
                <p className="text-xs text-muted max-w-xs mx-auto">
                  Pulling attendance, marks, personal timetable grid, and calendar. Redirecting to dashboard...
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* 6. RESET MASTER PASSWORD MODAL */}
      {/* ───────────────────────────────────────────────────────────── */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="card w-full max-w-md bg-surface border-border/80 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-border/60">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-accent/10 text-accent">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-text">Reset Master Password</h3>
                  <p className="text-muted text-xs">
                    {resetStep === 'request' ? 'Step 1: Get verification code' : 'Step 2: Enter code & new password'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="text-muted hover:text-text p-1 text-sm font-bold"
                onClick={() => setShowResetModal(false)}
              >
                ✕
              </button>
            </div>

            {resetError && (
              <div className="mb-4 p-3 rounded-lg bg-red/10 border border-red/30 text-red text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{resetError}</span>
              </div>
            )}

            {resetStep === 'request' ? (
              <form onSubmit={handleRequestPasswordReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    SRM NetID or Email
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      className="input-field w-full pl-9 text-sm"
                      placeholder="e.g. ab1234 or ab1234@srmist.edu.in"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      required
                      disabled={resetLoading}
                    />
                    <Mail className="w-4 h-4 text-muted absolute left-3 top-3" />
                  </div>
                  <p className="text-[11px] text-muted/80 mt-1.5">
                    We will send a password reset code directly to your SRM inbox.
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-secondary w-1/3 text-xs"
                    onClick={() => setShowResetModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary w-2/3 flex justify-center items-center h-10 text-sm font-semibold"
                    disabled={resetLoading}
                  >
                    {resetLoading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : 'Send Reset Code'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirmPasswordReset} className="space-y-4">
                <div className="p-3 rounded-lg bg-surface2/60 border border-border/50 text-[11px] text-muted space-y-1">
                  <span>Enter the 6-digit code sent to <strong className="text-text">{resetEmail}</strong> and your new password.</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    6-Digit Code
                  </label>
                  <input
                    type="text"
                    className="input-field w-full pl-3 text-sm tracking-widest font-mono text-center text-lg"
                    placeholder="••••••"
                    maxLength={6}
                    value={resetOtp}
                    onChange={(e) => setResetOtp(e.target.value)}
                    required
                    disabled={resetLoading}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    New Master Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewResetPassword ? 'text' : 'password'}
                      className="input-field w-full pl-9 pr-10 text-sm"
                      placeholder="At least 6 characters"
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      required
                      disabled={resetLoading}
                      minLength={6}
                    />
                    <Lock className="w-4 h-4 text-muted absolute left-3 top-3" />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-text cursor-pointer"
                      onClick={() => setShowNewResetPassword(!showNewResetPassword)}
                      disabled={resetLoading}
                    >
                      {showNewResetPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmResetPassword ? 'text' : 'password'}
                      className="input-field w-full pl-9 pr-10 text-sm"
                      placeholder="Re-enter password"
                      value={confirmResetPassword}
                      onChange={(e) => setConfirmResetPassword(e.target.value)}
                      required
                      disabled={resetLoading}
                      minLength={6}
                    />
                    <Lock className="w-4 h-4 text-muted absolute left-3 top-3" />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-text cursor-pointer"
                      onClick={() => setShowConfirmResetPassword(!showConfirmResetPassword)}
                      disabled={resetLoading}
                    >
                      {showConfirmResetPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-secondary w-1/3 text-xs"
                    onClick={() => setResetStep('request')}
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="btn-primary w-2/3 flex justify-center items-center h-10 text-sm font-semibold"
                    disabled={resetLoading}
                  >
                    {resetLoading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : 'Set New Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
