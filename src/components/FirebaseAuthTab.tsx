import { useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Eye,
  EyeOff,
  FolderOpen,
  Loader2,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { auth, firebaseProjectId, googleProvider } from '../lib/firebase';
import { CreatorProfile } from '../types/vault';
import { ProfileAvatarIcon } from './ProfileAvatarIcon';

interface FirebaseAuthTabProps {
  user: User | null;
  authReady: boolean;
  activeProfile: CreatorProfile;
  localProjectCount: number;
  cloudProjectCount: number | null;
  syncing: boolean;
  syncMessage: string | null;
  onSyncNow: () => Promise<void>;
  onPullFromCloud: () => Promise<void>;
  onOpenProjects: () => void;
  onUserRefreshed: (user: User | null) => void;
}

function mapFirebaseAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Enable Email/Password in Firebase Console → Authentication → Sign-in method → Email/Password, or use Continue with Google.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Wrong email or password. Try again or reset your password.';
  }
  if (msg.includes('auth/user-not-found')) {
    return 'No account found for that email. Switch to Create Account.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'That email already has an account. Switch to Sign In.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Sign-in window closed before finishing.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    return 'Add this website domain in Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (msg.includes('auth/invalid-email')) {
    return 'Enter a valid email address.';
  }
  return msg.replace(/^Firebase:\s*/i, '');
}

export function FirebaseAuthTab({
  user,
  authReady,
  activeProfile,
  localProjectCount,
  cloudProjectCount,
  syncing,
  syncMessage,
  onSyncNow,
  onPullFromCloud,
  onOpenProjects,
  onUserRefreshed,
}: FirebaseAuthTabProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState(activeProfile.username || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [showHostingGuide, setShowHostingGuide] = useState(false);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusy(true);
    try {
      if (authMode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 60) });
        }
        await sendEmailVerification(cred.user);
        setNoticeMsg('Account created! Check your email inbox and click the verification link to unlock cloud sync.');
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
      setPassword('');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email.trim()) {
      setErrorMsg('Enter your email above first, then click Forgot password.');
      return;
    }
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNoticeMsg('Password reset email sent. Check your inbox.');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await sendEmailVerification(user);
      setNoticeMsg('Verification email sent again. Check your inbox.');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshVerified = async () => {
    if (!user) return;
    setBusy(true);
    try {
      await reload(user);
      await user.getIdToken(true);
      onUserRefreshed(auth.currentUser);
      if (auth.currentUser?.emailVerified) {
        setNoticeMsg('Email verified! Cloud sync is now active.');
      } else {
        setErrorMsg('Email not verified yet. Open the link in your inbox, then click Refresh.');
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusy(true);
    try {
      await signOut(auth);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  if (!authReady) {
    return (
      <div className="flex items-center justify-center gap-2 py-14 text-xs text-[#a1a1aa]">
        <Loader2 className="h-4 w-4 animate-spin text-[#e4e4e7]" strokeWidth={1.5} />
        Checking sign-in status...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {user ? (
        <div className="space-y-4 rounded-xl border border-[#2e2f36] bg-[#141519] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ProfileAvatarIcon avatarId={activeProfile.avatarId} size={44} />
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-bold text-[#f4f4f5]">
                  {user.displayName || activeProfile.username || 'Creator'}
                </h3>
                <p className="truncate text-xs text-[#a1a1aa]">
                  {user.email} ·{' '}
                  {user.emailVerified ? (
                    <span className="font-semibold text-emerald-400">Signed In</span>
                  ) : (
                    <span className="font-semibold text-amber-300">Email not verified</span>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLogout()}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 text-xs font-semibold text-[#e4e4e7] hover:border-rose-500/60 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              Log Out
            </button>
          </div>

          {!user.emailVerified && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2e2a20] bg-[#171612] p-3 text-xs text-[#e4e4e7]">
              <div className="flex items-center gap-2">
                <MailCheck className="h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.5} />
                <span>Verify your email link to enable cloud syncing.</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleResendVerification()}
                  className="rounded-md border border-[#2e2f36] bg-[#1b1c21] px-2.5 py-1 text-[11px] font-semibold text-[#e4e4e7] hover:border-[#3f4048]"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRefreshVerified()}
                  className="rounded-md bg-[#f4f4f5] px-2.5 py-1 text-[11px] font-semibold text-[#0d0e11] hover:bg-white"
                >
                  Refresh
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-[#26272c] bg-[#0d0e11] p-3">
              <p className="text-[10px] font-medium text-[#a1a1aa]">Cloud Projects</p>
              <p className="mt-1 font-mono text-lg font-bold text-[#f4f4f5] tabular-nums">
                {cloudProjectCount ?? '—'}
              </p>
            </div>
            <div className="rounded-lg border border-[#26272c] bg-[#0d0e11] p-3">
              <p className="text-[10px] font-medium text-[#a1a1aa]">Local Projects</p>
              <p className="mt-1 font-mono text-lg font-bold text-[#f4f4f5] tabular-nums">
                {localProjectCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#26272c] bg-[#0d0e11] p-3">
              <p className="text-[10px] font-medium text-[#a1a1aa]">Local API Keys</p>
              <p className="mt-1 font-mono text-lg font-bold text-[#e4e4e7] tabular-nums">
                {activeProfile.apiKeys.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing || !user.emailVerified}
              onClick={() => void onSyncNow()}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-4 text-xs font-semibold text-[#0d0e11] hover:bg-white disabled:opacity-40"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              Sync Projects Now
            </button>
            <button
              type="button"
              disabled={syncing || !user.emailVerified}
              onClick={() => void onPullFromCloud()}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 text-xs font-semibold text-[#e4e4e7] hover:border-[#3f4048] disabled:opacity-40"
            >
              <Cloud className="h-3.5 w-3.5" strokeWidth={1.5} />
              Pull from Cloud
            </button>
            <button
              type="button"
              onClick={onOpenProjects}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 text-xs font-semibold text-[#e4e4e7] hover:border-[#3f4048]"
            >
              <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
              My Projects
            </button>
          </div>

          {syncMessage && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-[#d4d4d8]">
              <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={1.5} />
              {syncMessage}
            </p>
          )}
          {noticeMsg && <p className="text-xs text-emerald-400">{noticeMsg}</p>}
          {errorMsg && <p className="text-xs text-rose-300">{errorMsg}</p>}

          <p className="flex items-start gap-2 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 py-2 text-[11px] text-[#a1a1aa]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#a1a1aa]" strokeWidth={1.5} />
            <span>
              Your story scripts, scenes, camera settings, and character designs sync securely to
              your private Firebase account. Your AI API keys stay strictly inside this browser
              (use <span className="font-semibold text-[#e4e4e7]">Profiles &amp; Backup</span> to
              export/import keys between computers).
            </span>
          </p>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-[#26272c] bg-[#141519] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#f4f4f5]">
                {authMode === 'login' ? 'Sign In to Cloud Account' : 'Create Cloud Account'}
              </h3>
              <p className="mt-0.5 text-[11px] text-[#a1a1aa]">
                Log in from any device or your Cloudflare Pages URL to sync your animation projects.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-[#0d0e11] p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setErrorMsg(null);
                  setNoticeMsg(null);
                }}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  authMode === 'login'
                    ? 'bg-[#f4f4f5] text-[#0d0e11]'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setErrorMsg(null);
                  setNoticeMsg(null);
                }}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  authMode === 'register'
                    ? 'bg-[#f4f4f5] text-[#0d0e11]'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>
          </div>

          {/* One-click Google Sign-In */}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogleSignIn()}
            className="flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-[#2e2f36] bg-[#1b1c21] text-xs font-semibold text-[#f4f4f5] transition-colors hover:border-[#4b4d58]"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.1 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="flex items-center gap-3 text-[11px] text-[#707889]">
            <span className="h-[1px] flex-1 bg-[#252a36]" />
            <span>or use email &amp; password</span>
            <span className="h-[1px] flex-1 bg-[#252a36]" />
          </div>

          <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
            {authMode === 'register' && (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#b5bcc9]">Display Name</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Alex Studio"
                  className="h-9 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-3 text-xs text-[#f1f3f5]"
                />
              </label>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#b5bcc9]">Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-9 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-3 text-xs text-[#f1f3f5] placeholder-[#525a6b]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#b5bcc9]">Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-9 w-full rounded-lg border border-[#2b303c] bg-[#0c0e13] pl-3 pr-9 text-xs text-[#f1f3f5] placeholder-[#525a6b]"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2 text-[#767f91] hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
            </div>

            {errorMsg && (
              <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {errorMsg}
              </p>
            )}
            {noticeMsg && (
              <p className="rounded-lg border border-emerald-500/35 bg-[#111915] px-3 py-2 text-xs text-emerald-300">
                {noticeMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {authMode === 'login' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleResetPassword()}
                  className="text-[11px] font-medium text-[#a1a1aa] hover:text-white"
                >
                  Forgot password?
                </button>
              ) : (
                <span className="text-[11px] text-[#a1a1aa]">
                  Works with Email/Password once enabled in Firebase Console.
                </span>
              )}
              <button
                type="submit"
                disabled={busy}
                className="flex h-9 items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-4 text-xs font-semibold text-[#0d0e11] hover:bg-white disabled:opacity-50"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />}
                {authMode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Compact Cloudflare Pages + Firebase Hosting Checklist */}
      <div className="rounded-xl border border-[#26272c] bg-[#141519]">
        <button
          type="button"
          onClick={() => setShowHostingGuide((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-left"
        >
          <div>
            <p className="text-xs font-bold text-[#f4f4f5]">
              Host on Cloudflare Pages (via GitHub) + Enable Email Login
            </p>
            <p className="text-[11px] text-[#a1a1aa]">
              Quick 3-step checklist so logins work on your permanent{' '}
              <span className="font-mono">*.pages.dev</span> URL.
            </p>
          </div>
          {showHostingGuide ? (
            <ChevronUp className="h-4 w-4 text-[#a1a1aa]" strokeWidth={1.5} />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#a1a1aa]" strokeWidth={1.5} />
          )}
        </button>

        {showHostingGuide && (
          <ol className="list-decimal space-y-1.5 border-t border-[#26272c] px-8 py-3.5 text-[11px] text-[#d4d4d8]">
            <li>
              In Firebase Console (<span className="font-mono text-white">{firebaseProjectId}</span>
              ), open <strong>Authentication → Sign-in method</strong> and enable{' '}
              <strong>Email/Password</strong>.
            </li>
            <li>
              Push this app to GitHub, then in Cloudflare open{' '}
              <strong>Workers &amp; Pages → Create → Pages</strong>, pick your repo, set Build
              command to <span className="font-mono text-white">npm run build</span> and Output
              directory to <span className="font-mono text-white">dist</span>.
            </li>
            <li>
              Copy your new <span className="font-mono">your-site.pages.dev</span> domain and add it
              under <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>.
            </li>
          </ol>
        )}
      </div>
    </div>
  );
}
