import React, { useState, useEffect, useRef } from 'react';
import { 
  auth, 
  onAuthStateChanged, 
  signInWithPopup, 
  googleProvider,
  signOut,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  db,
  doc,
  setDoc,
  getDoc,
  collection,
  query,
  where,
  onSnapshot,
  updateDoc,
  getDocs,
  limit,
  serverTimestamp,
} from './firebase';
import { useAppStore } from './store';
import { cn } from './lib/utils';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { Dashboard } from './pages/Dashboard';
import { Servers } from './pages/Servers';
import { Analytics } from './pages/Analytics';
import { Logs } from './pages/Logs';
import { Alerts } from './pages/Alerts';
import { Incidents } from './pages/Incidents';
import { Cost } from './pages/Cost';
import { Settings } from './pages/Settings';
import { StatusPage } from './pages/StatusPage';
import { 
  Zap, 
  ShieldCheck, 
  Gauge,
  CheckCircle2,
  Mail,
  Lock,
  ArrowUpRight,
  Activity,
  Server,
  Cloud,
  BarChart3,
  Sparkles
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export default function App() {
  const { user, setUser, setOrg, setProject, theme, isSidebarCollapsed } = useAppStore();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const inviteHandledRef = useRef(false);

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  if (window.location.pathname === '/status') {
    return <StatusPage />;
  }

  useEffect(() => {
    inviteHandledRef.current = false;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        setAuthError('');

        if (firebaseUser) {
          const userRef = doc(db, 'users', firebaseUser.uid);
          const userSnap = await getDoc(userRef);
          let orgId = '';

          if (!firebaseUser.email) {
            throw new Error('This account does not include an email address.');
          }

          if (!userSnap.exists()) {
            const orgRef = doc(collection(db, 'organizations'));
            orgId = orgRef.id;

            await setDoc(orgRef, {
              id: orgId,
              name: `${firebaseUser.displayName || 'My'}'s Organization`,
              ownerId: firebaseUser.uid,
              plan: 'free',
              createdAt: serverTimestamp(),
            });

            const memberRef = doc(db, `organizations/${orgId}/members`, firebaseUser.uid);
            await setDoc(memberRef, {
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              displayName: firebaseUser.displayName || '',
              photoURL: firebaseUser.photoURL || '',
              role: 'owner',
              joinedAt: serverTimestamp(),
            });

            await setDoc(userRef, {
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              displayName: firebaseUser.displayName || '',
              photoURL: firebaseUser.photoURL || '',
              role: 'owner',
              currentOrgId: orgId,
              orgIds: [orgId],
              createdAt: serverTimestamp(),
            });
          } else {
            const userData = userSnap.data();
            orgId = userData.currentOrgId;

            if (!orgId) {
              const orgsQuery = query(collection(db, 'organizations'), where('ownerId', '==', firebaseUser.uid));
              const orgsSnap = await getDocs(orgsQuery);
              if (!orgsSnap.empty) {
                orgId = orgsSnap.docs[0].id;
                await setDoc(userRef, { currentOrgId: orgId, orgIds: [orgId] }, { merge: true });
              } else {
                const orgRef = doc(collection(db, 'organizations'));
                orgId = orgRef.id;
                await setDoc(orgRef, {
                  id: orgId,
                  name: `${firebaseUser.displayName || 'My'}'s Organization`,
                  ownerId: firebaseUser.uid,
                  plan: 'free',
                  createdAt: serverTimestamp(),
                });
                const memberRef = doc(db, `organizations/${orgId}/members`, firebaseUser.uid);
                await setDoc(memberRef, {
                  uid: firebaseUser.uid,
                  email: firebaseUser.email,
                  displayName: firebaseUser.displayName || '',
                  photoURL: firebaseUser.photoURL || '',
                  role: 'owner',
                  joinedAt: serverTimestamp(),
                });
                await setDoc(userRef, { currentOrgId: orgId, orgIds: [orgId] }, { merge: true });
              }
            }
          }

          if (!orgId) {
            throw new Error('No organization could be resolved for this account.');
          }

          const projectsQuery = query(collection(db, `organizations/${orgId}/projects`), limit(1));
          const projectsSnap = await getDocs(projectsQuery);
          let projectId = '';
          if (!projectsSnap.empty) {
            projectId = projectsSnap.docs[0].id;
          } else {
            const projectRef = doc(collection(db, `organizations/${orgId}/projects`));
            projectId = projectRef.id;
            await setDoc(projectRef, {
              id: projectId,
              orgId,
              name: 'Default Project',
              environment: 'prod',
              createdAt: serverTimestamp()
            });
          }

          setUser(firebaseUser);
          setOrg(orgId);
          setProject(projectId);
        } else {
          setUser(null);
          setOrg(null);
          setProject(null);
        }
      } catch (error) {
        console.error('Auth provisioning failed', error);
        setUser(null);
        setOrg(null);
        setProject(null);
        setAuthError('You signed in, but workspace setup failed. Check Firebase Auth and Firestore rules, then try again.');
        if (auth.currentUser) {
          await signOut(auth);
        }
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [setUser, setOrg, setProject]);

  useEffect(() => {
    const acceptInvite = async () => {
      if (!user || inviteHandledRef.current) return;
      if (window.location.pathname !== '/accept-invite') return;

      inviteHandledRef.current = true;
      const params = new URLSearchParams(window.location.search);
      const orgId = params.get('orgId');
      const inviteId = params.get('inviteId');
      const token = params.get('token');

      if (!orgId || !inviteId || !token || !user.email) {
        alert('Invalid invite link. Please ask for a new invitation.');
        window.history.replaceState({}, '', '/');
        return;
      }

      try {
        const inviteRef = doc(db, `organizations/${orgId}/invites`, inviteId);
        const inviteSnap = await getDoc(inviteRef);
        if (!inviteSnap.exists()) {
          alert('Invite not found or expired.');
          window.history.replaceState({}, '', '/');
          return;
        }

        const invite = inviteSnap.data() as any;
        const inviteEmail = String(invite.email || '').toLowerCase();
        const userEmail = String(user.email || '').toLowerCase();
        if (invite.status !== 'pending' || invite.inviteToken !== token || inviteEmail !== userEmail) {
          alert('This invite is invalid for your account.');
          window.history.replaceState({}, '', '/');
          return;
        }

        const memberRef = doc(db, `organizations/${orgId}/members`, user.uid);
        await setDoc(memberRef, {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || '',
          photoURL: user.photoURL || '',
          role: invite.role || 'viewer',
          joinedAt: serverTimestamp(),
        }, { merge: true });

        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);
        const existingOrgIds = (userSnap.exists() ? (userSnap.data().orgIds || []) : []) as string[];
        const mergedOrgIds = Array.from(new Set([orgId, ...existingOrgIds]));
        await setDoc(userRef, {
          currentOrgId: orgId,
          orgIds: mergedOrgIds,
        }, { merge: true });

        await updateDoc(inviteRef, {
          status: 'accepted',
          acceptedBy: user.uid,
          acceptedAt: serverTimestamp(),
        });

        setOrg(orgId);
        alert('Invite accepted. Welcome to the organization.');
      } catch (error) {
        console.error('Failed to accept invite', error);
        alert('Failed to accept invite. Please try again.');
      } finally {
        window.history.replaceState({}, '', '/');
      }
    };

    acceptInvite();
  }, [user, setOrg]);

  if (loading) {
    return (
      <div className="h-screen w-screen bg-white dark:bg-zinc-950 flex flex-col items-center justify-center gap-4 transition-colors duration-300">
        <div className="w-12 h-12 bg-emerald-500 rounded-xl flex items-center justify-center animate-pulse">
          <Zap className="text-zinc-950 w-6 h-6 fill-current" />
        </div>
        <p className="text-zinc-500 dark:text-zinc-400 font-mono text-sm tracking-widest animate-pulse">INITIALIZING NEXO CLOUD...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage authError={authError} />;
  }

  return (
    <div className="h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-200 overflow-hidden font-sans transition-colors duration-300">
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
      
      <main className={cn(
        "h-full bg-zinc-50 dark:bg-zinc-950 overflow-y-scroll force-scrollbar transition-all duration-700 ease-[cubic-bezier(0.23,1,0.32,1)]",
        isSidebarCollapsed ? "lg:ml-24" : "lg:ml-72"
      )}>
        <TopBar
          onSettingsClick={() => setActiveTab('settings')}
          showContextSelectors={false}
          showQuickContext={true}
        />
        
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
          >
            {activeTab === 'dashboard' && <Dashboard />}
            {activeTab === 'servers' && <Servers />}
            {activeTab === 'analytics' && <Analytics />}
            {activeTab === 'logs' && <Logs />}
            {activeTab === 'alerts' && <Alerts />}
            {activeTab === 'incidents' && <Incidents />}
            {activeTab === 'cost' && <Cost />}
            {activeTab === 'settings' && <Settings />}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

const getAuthErrorMessage = (error: unknown, fallback: string) => {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code) : '';

  if (code.includes('auth/popup-closed-by-user')) return 'The Google sign-in window was closed before authentication finished.';
  if (code.includes('auth/popup-blocked')) return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
  if (code.includes('auth/unauthorized-domain')) return 'This domain is not authorized in Firebase Authentication settings.';
  if (code.includes('auth/operation-not-allowed')) return 'This sign-in method is not enabled in Firebase Authentication.';
  if (code.includes('auth/invalid-credential') || code.includes('auth/wrong-password') || code.includes('auth/user-not-found')) return 'The email or password is incorrect.';
  if (code.includes('auth/email-already-in-use')) return 'An account already exists for this email address.';
  if (code.includes('auth/weak-password')) return 'Use a stronger password with at least 8 characters.';
  if (code.includes('auth/too-many-requests')) return 'Too many attempts. Please wait a moment and try again.';

  return fallback;
};

const LoginPage = ({ authError }: { authError?: string }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState(authError || '');

  useEffect(() => {
    if (authError) {
      setErrorMessage(authError);
    }
  }, [authError]);

  const handleGoogleLogin = async () => {
    setGoogleSubmitting(true);
    try {
      setErrorMessage('');
      setNoticeMessage('');
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login failed", error);
      setErrorMessage(getAuthErrorMessage(error, 'Google sign-in failed. Please try again.'));
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleEmailAuth = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password.trim()) {
      setErrorMessage('Email and password are required.');
      return;
    }
    if (mode === 'signup') {
      if (!displayName.trim()) {
        setErrorMessage('Display name is required for sign up.');
        return;
      }
      if (password.length < 8) {
        setErrorMessage('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    setErrorMessage('');
    setNoticeMessage('');
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, normalizedEmail, password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }
    } catch (error) {
      console.error('Email auth failed', error);
      setErrorMessage(getAuthErrorMessage(error, mode === 'login' ? 'Invalid email/password.' : 'Could not create account.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setErrorMessage('Enter your email address first, then request a reset link.');
      return;
    }

    try {
      setErrorMessage('');
      setNoticeMessage('');
      await sendPasswordResetEmail(auth, normalizedEmail);
      setNoticeMessage('Password reset link sent. Check your inbox for the next step.');
    } catch (error) {
      console.error('Password reset failed', error);
      setErrorMessage(getAuthErrorMessage(error, 'Could not send a reset link. Please try again.'));
    }
  };

  return (
    <div className="min-h-screen w-full bg-white text-[#0F172A] font-sans lg:h-screen lg:overflow-hidden">
      <div className="min-h-screen lg:grid lg:grid-cols-[55%_45%]">
        <section className="relative overflow-hidden bg-[#FAFAFA] px-6 py-10 sm:px-10 lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:px-16 lg:py-14">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(59,130,246,0.12),transparent_34%),radial-gradient(circle_at_80%_12%,rgba(15,23,42,0.08),transparent_28%),linear-gradient(135deg,rgba(255,255,255,0.9),rgba(250,250,250,0.72))]" />
          <div className="absolute -left-28 top-28 h-72 w-72 rounded-full border border-[#E5E7EB] bg-white/50 blur-3xl" />
          <div className="relative z-10">
            <div className="mb-14 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111827] shadow-xl shadow-slate-900/15">
                <Zap className="h-6 w-6 fill-white text-white" />
              </div>
              <div>
                <p className="font-display text-xl font-extrabold tracking-tight text-[#0F172A]">Nexo Cloud</p>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#64748B]">Observability OS</p>
              </div>
            </div>

            <div className="max-w-3xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#64748B] shadow-sm">
                <Sparkles className="h-4 w-4 text-[#111827]" />
                Built for high-velocity infrastructure teams
              </div>
              <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-[-0.04em] text-[#0F172A] sm:text-5xl xl:text-6xl">
                Cloud Infrastructure Monitoring Built For Modern Teams
              </h1>
              <p className="mt-6 max-w-2xl text-base leading-8 text-[#64748B] sm:text-lg">
                Monitor servers, logs, alerts, and cloud costs from one calm command center designed for engineering teams that move fast without losing control.
              </p>

              <div className="mt-10 grid max-w-2xl gap-4 sm:grid-cols-2">
                <PremiumFeature icon={Activity} title="Live signal clarity" text="Real-time infrastructure health without noisy dashboards." />
                <PremiumFeature icon={BarChart3} title="Cost intelligence" text="Spot spend anomalies before they become finance surprises." />
                <PremiumFeature icon={ShieldCheck} title="Secure by design" text="Authentication and workspace controls built for teams." />
                <PremiumFeature icon={Cloud} title="Unified operations" text="Servers, alerts, metrics, and logs in one refined workflow." />
              </div>
            </div>
          </div>

          <ProductMockup />
        </section>

        <section className="flex min-h-screen items-center justify-center bg-white px-5 py-10 sm:px-8 lg:px-12">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
            className="w-full max-w-[480px]"
          >
            <div className="rounded-[24px] border border-[#E5E7EB] bg-white/95 p-6 shadow-[0_24px_70px_rgba(15,23,42,0.10)] backdrop-blur-xl sm:p-8">
              <div className="mb-8">
                <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-[#64748B]">
                  {mode === 'login' ? 'Secure access' : 'Start your workspace'}
                </p>
                <h2 className="font-display text-3xl font-extrabold tracking-[-0.03em] text-[#0F172A]">
                  {mode === 'login' ? 'Welcome Back' : 'Create Account'}
                </h2>
                <p className="mt-2 text-sm font-medium text-[#64748B]">
                  {mode === 'login' ? 'Sign in to your account' : 'Create your Nexo Cloud workspace'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleSubmitting || submitting}
                className="group flex h-14 w-full items-center justify-center gap-3 rounded-[14px] border border-[#E5E7EB] bg-white text-sm font-semibold text-[#0F172A] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_14px_30px_rgba(15,23,42,0.08)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <GoogleMark />
                {googleSubmitting ? 'Opening Google...' : 'Continue with Google'}
              </button>

              <div className="my-6 flex items-center gap-4">
                <div className="h-px flex-1 bg-[#E5E7EB]" />
                <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">or</span>
                <div className="h-px flex-1 bg-[#E5E7EB]" />
              </div>

              <div className="space-y-4">
                {mode === 'signup' && (
                  <FloatingInput
                    icon={Server}
                    label="Full name"
                    type="text"
                    value={displayName}
                    onChange={setDisplayName}
                    autoComplete="name"
                  />
                )}
                <FloatingInput
                  icon={Mail}
                  label="Email address"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  autoComplete="email"
                />
                <FloatingInput
                  icon={Lock}
                  label="Password"
                  type="password"
                  value={password}
                  onChange={setPassword}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
                {mode === 'signup' && (
                  <FloatingInput
                    icon={Lock}
                    label="Confirm password"
                    type="password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    autoComplete="new-password"
                  />
                )}
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 text-sm">
                <button
                  type="button"
                  onClick={handlePasswordReset}
                  className="font-semibold text-[#64748B] transition-colors hover:text-[#0F172A]"
                >
                  Forgot Password
                </button>
              </div>

              {errorMessage && (
                <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium leading-6 text-red-700">
                  {errorMessage}
                </div>
              )}
              {noticeMessage && (
                <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium leading-6 text-emerald-800">
                  {noticeMessage}
                </div>
              )}

              <button
                type="button"
                onClick={handleEmailAuth}
                disabled={submitting || googleSubmitting}
                className="mt-6 flex h-14 w-full items-center justify-center rounded-[14px] bg-[#111827] text-sm font-semibold text-white shadow-[0_18px_35px_rgba(17,24,39,0.18)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-black hover:shadow-[0_22px_42px_rgba(17,24,39,0.22)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Please wait...' : mode === 'login' ? 'Login' : 'Create Account'}
              </button>

              <p className="mt-6 text-center text-sm font-medium text-[#64748B]">
                {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === 'login' ? 'signup' : 'login');
                    setErrorMessage('');
                    setNoticeMessage('');
                  }}
                  className="font-semibold text-[#111827] hover:text-black"
                >
                  {mode === 'login' ? 'Create Account' : 'Login'}
                </button>
              </p>

              <div className="mt-8 border-t border-[#E5E7EB] pt-6">
                <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">
                  Trusted by engineering teams worldwide
                </p>
                <div className="mt-4 grid gap-2 text-xs font-semibold text-[#64748B] sm:grid-cols-3">
                  <TrustItem label="Secure Authentication" />
                  <TrustItem label="Google OAuth" />
                  <TrustItem label="Enterprise Security" />
                </div>
              </div>
            </div>

            <p className="mx-auto mt-6 max-w-sm text-center text-xs leading-6 text-[#94A3B8]">
              By continuing, you agree to Nexo Cloud's Terms and Privacy Policy.
            </p>
          </motion.div>
        </section>
      </div>
    </div>
  );
};

const PremiumFeature = ({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) => (
  <div className="rounded-3xl border border-[#E5E7EB] bg-white/80 p-5 shadow-sm backdrop-blur">
    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#111827] text-white">
      <Icon className="h-5 w-5" />
    </div>
    <h3 className="text-sm font-bold text-[#0F172A]">{title}</h3>
    <p className="mt-2 text-sm leading-6 text-[#64748B]">{text}</p>
  </div>
);

const ProductMockup = () => (
  <div className="relative z-10 mt-12 hidden max-w-3xl rounded-[32px] border border-[#E5E7EB] bg-white p-3 shadow-[0_30px_90px_rgba(15,23,42,0.12)] lg:block">
    <div className="rounded-[24px] border border-[#E5E7EB] bg-[#FAFAFA] p-5">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <p className="text-sm font-bold text-[#0F172A]">Infrastructure Overview</p>
          <p className="text-xs font-medium text-[#64748B]">Production fleet health</p>
        </div>
        <div className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">99.99% uptime</div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[
          ['CPU', '42%', 'bg-blue-500'],
          ['Memory', '68%', 'bg-slate-900'],
          ['Network', '1.8TB', 'bg-violet-500'],
        ].map(([label, value, color]) => (
          <div key={label} className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
            <p className="text-xs font-semibold text-[#64748B]">{label}</p>
            <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#0F172A]">{value}</p>
            <div className="mt-4 h-1.5 rounded-full bg-slate-100">
              <div className={cn("h-full rounded-full", color, label === 'CPU' ? 'w-5/12' : label === 'Memory' ? 'w-8/12' : 'w-7/12')} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 rounded-2xl border border-[#E5E7EB] bg-white p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100">
            <Gauge className="h-5 w-5 text-[#111827]" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-[#0F172A]">Latency anomaly resolved</p>
            <p className="text-xs font-medium text-[#64748B]">Alert routed to platform team in 12 seconds</p>
          </div>
          <ArrowUpRight className="h-5 w-5 text-[#64748B]" />
        </div>
      </div>
    </div>
  </div>
);

const FloatingInput = ({
  icon: Icon,
  label,
  type,
  value,
  onChange,
  autoComplete,
}: {
  icon: LucideIcon;
  label: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
}) => (
  <label className="group relative block">
    <Icon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#94A3B8] transition-colors group-focus-within:text-blue-500" />
    <input
      type={type}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder=" "
      autoComplete={autoComplete}
      className="peer h-14 w-full rounded-[14px] border border-[#E5E7EB] bg-white px-12 pt-5 text-sm font-medium text-[#0F172A] outline-none transition-all duration-200 placeholder:text-transparent focus:border-blue-400 focus:shadow-[0_0_0_4px_rgba(59,130,246,0.14)]"
    />
    <span className="pointer-events-none absolute left-12 top-2 text-[11px] font-semibold text-[#64748B] transition-all peer-placeholder-shown:top-1/2 peer-placeholder-shown:-translate-y-1/2 peer-placeholder-shown:text-sm peer-placeholder-shown:font-medium peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-blue-600">
      {label}
    </span>
  </label>
);

const TrustItem = ({ label }: { label: string }) => (
  <div className="flex items-center justify-center gap-1.5 rounded-full bg-[#FAFAFA] px-3 py-2">
    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
    <span>{label}</span>
  </div>
);

const GoogleMark = () => (
  <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06L5.84 9.9C6.71 7.3 9.14 5.38 12 5.38z" />
  </svg>
);
