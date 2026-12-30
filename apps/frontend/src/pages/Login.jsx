import { useState, useEffect } from 'react';
import { LogIn, UserPlus, Mail, Lock, AlertTriangle, Hexagon, Zap, Bike } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { loginUser, registerUser, exploreDemo } from '../api/endpoints';

/* ── Subtle ops grid background ─────────────────────────────── */
const GridBg = ({ reducedMotion }) => (
  <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
    <div className="login-grid-overlay" />

    <div style={{
      position: 'absolute', top: '-20%', left: '-10%',
      width: 600, height: 600, borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(108,99,255,0.08) 0%, transparent 70%)',
      filter: 'blur(40px)',
    }} />
    <div style={{
      position: 'absolute', bottom: '-20%', right: '-10%',
      width: 500, height: 500, borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(0,212,170,0.05) 0%, transparent 70%)',
      filter: 'blur(40px)',
    }} />

    {!reducedMotion && [...Array(12)].map((_, i) => (
      <motion.div
        key={i}
        style={{
          position: 'absolute',
          width: i % 3 === 0 ? 3 : 2,
          height: i % 3 === 0 ? 3 : 2,
          borderRadius: '50%',
          background: i % 2 === 0 ? 'rgba(108,99,255,0.4)' : 'rgba(0,212,170,0.35)',
          left: `${(i * 19 + 6) % 94}%`,
          top: `${(i * 23 + 10) % 88}%`,
        }}
        animate={{
          y: [-8, 8, -8],
          opacity: [0.25, 0.7, 0.25],
        }}
        transition={{
          duration: 3.5 + (i % 3),
          repeat: Infinity,
          delay: i * 0.25,
          ease: 'easeInOut',
        }}
      />
    ))}
  </div>
);

/* ── Clean Top-Labeled Input (Autofill-safe, Dark Ops Surface) ─ */
const DarkInput = ({ id, type, label, placeholder, icon: Icon, value, onChange, required, minLength, autoComplete }) => {
  const [focused, setFocused] = useState(false);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label
        htmlFor={id}
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: focused ? '#A5A1FF' : '#A1A1AA',
          textTransform: 'uppercase',
          letterSpacing: '0.07em',
          transition: 'color 0.15s ease',
        }}
      >
        {label}
      </label>

      <div style={{ position: 'relative' }}>
        <div style={{
          position: 'absolute',
          left: 13,
          top: '50%',
          transform: 'translateY(-50%)',
          color: focused ? '#6C63FF' : '#71717A',
          transition: 'color 0.15s ease',
          pointerEvents: 'none',
          display: 'flex',
          alignItems: 'center',
        }}>
          <Icon size={15} />
        </div>

        <input
          id={id}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          minLength={minLength}
          autoComplete={autoComplete}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            width: '100%',
            height: 44,
            paddingLeft: 40,
            paddingRight: 14,
            backgroundColor: '#111114',
            border: `1px solid ${focused ? '#6C63FF' : '#27272A'}`,
            borderRadius: 'var(--radius-md)',
            color: '#FFFFFF',
            fontSize: 13.5,
            fontFamily: 'Inter, sans-serif',
            outline: 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
            boxShadow: focused ? '0 0 0 3px rgba(108,99,255,0.16)' : 'none',
          }}
        />
      </div>
    </div>
  );
};

/* ── Main Login & Registration component ────────────────────── */
const Login = ({ onLogin }) => {
  const reducedMotion = useReducedMotion();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (localStorage.getItem('access_token') && onLogin) onLogin();
  }, [onLogin]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (isSignUp) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (isSignUp) {
        await registerUser(email, password);
        setSuccessMsg('Account created successfully! Redirecting…');
      } else {
        await loginUser(email, password);
      }
      if (onLogin) onLogin();
    } catch (err) {
      const status = err.response?.status;
      const apiErrorMsg = err.response?.data?.error;

      if (apiErrorMsg) {
        setError(apiErrorMsg);
      } else if (status === 401) {
        setError('Invalid credentials. Check your email and password.');
      } else if (status === 409) {
        setError('Email already registered. Please sign in instead.');
      } else if (status === 500) {
        setError('Server error. Try again later.');
      } else {
        setError('Cannot connect to server.');
      }
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setSuccessMsg('');
    setDemoLoading(true);
    try {
      await exploreDemo();
      if (onLogin) onLogin();
    } catch {
      setError('Demo login failed. Cannot connect to server.');
      setDemoLoading(false);
    }
  };

  return (
    <div
      className="login-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        position: 'relative',
        padding: '24px 16px',
        background: '#09090B',
      }}
    >
      <GridBg reducedMotion={reducedMotion} />

      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="login-card"
        style={{
          width: 420,
          maxWidth: '100%',
          padding: '32px 28px',
          position: 'relative',
          zIndex: 10,
          background: 'rgba(18, 18, 22, 0.92)',
          border: '1px solid #27272A',
          borderRadius: 16,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          backdropFilter: 'blur(20px)',
        }}
      >
        {/* Header / Logo */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div
            style={{
              width: 48, height: 48,
              background: 'linear-gradient(135deg, #6C63FF, #8B85FF)',
              borderRadius: 12,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 14px',
              boxShadow: '0 0 24px rgba(108,99,255,0.35)',
            }}
          >
            <Hexagon size={24} color="#fff" fill="#fff" />
          </div>

          <h1 style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.4px', marginBottom: 4, color: '#FAFAFA' }}>
            TrackHive
          </h1>
          <p style={{ color: '#71717A', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
            Fleet Operations Console
          </p>

          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            marginTop: 10, padding: '3px 10px',
            background: 'rgba(46,213,115,0.08)',
            border: '1px solid rgba(46,213,115,0.22)',
            borderRadius: 99,
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2ED573' }} className="blink" />
            <span style={{ fontSize: 10, fontWeight: 700, color: '#2ED573', letterSpacing: '0.08em' }}>JWT AUTH SECURED</span>
          </div>
        </div>

        {/* Tab Switcher: Sign In vs Create Account */}
        <div style={{
          display: 'flex',
          background: '#111114',
          padding: 4,
          borderRadius: 10,
          marginBottom: 20,
          border: '1px solid #27272A',
        }}>
          <button
            type="button"
            onClick={() => { setIsSignUp(false); setError(''); }}
            style={{
              flex: 1,
              padding: '7px 12px',
              fontSize: 12.5,
              fontWeight: 700,
              borderRadius: 7,
              border: 'none',
              cursor: 'pointer',
              position: 'relative',
              background: 'transparent',
              color: !isSignUp ? '#fff' : '#71717A',
              transition: 'color 0.15s ease',
            }}
          >
            {!isSignUp && (
              <motion.div
                layoutId="auth-tab-pill"
                transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 450, damping: 32 }}
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: '#6C63FF',
                  borderRadius: 7,
                  zIndex: 0,
                }}
              />
            )}
            <span style={{ position: 'relative', zIndex: 1 }}>Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => { setIsSignUp(true); setError(''); }}
            style={{
              flex: 1,
              padding: '7px 12px',
              fontSize: 12.5,
              fontWeight: 700,
              borderRadius: 7,
              border: 'none',
              cursor: 'pointer',
              position: 'relative',
              background: 'transparent',
              color: isSignUp ? '#fff' : '#71717A',
              transition: 'color 0.15s ease',
            }}
          >
            {isSignUp && (
              <motion.div
                layoutId="auth-tab-pill"
                transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 450, damping: 32 }}
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: '#6C63FF',
                  borderRadius: 7,
                  zIndex: 0,
                }}
              />
            )}
            <span style={{ position: 'relative', zIndex: 1 }}>Create Account</span>
          </button>
        </div>

        {/* Feedback messages */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, height: 0, marginBottom: 0 }}
              animate={{ opacity: 1, height: 'auto', marginBottom: 14 }}
              exit={{ opacity: 0, height: 0, marginBottom: 0 }}
              style={{
                background: 'rgba(255,71,87,0.1)',
                border: '1px solid rgba(255,71,87,0.35)',
                borderRadius: 'var(--radius-sm)',
                padding: '10px 12px',
                display: 'flex', alignItems: 'center', gap: 10,
                overflow: 'hidden',
              }}
            >
              <AlertTriangle size={15} color="#FF4757" />
              <span style={{ fontSize: 12, fontWeight: 600, color: '#FF4757' }}>{error}</span>
            </motion.div>
          )}
          {successMsg && (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, height: 0, marginBottom: 0 }}
              animate={{ opacity: 1, height: 'auto', marginBottom: 14 }}
              exit={{ opacity: 0, height: 0, marginBottom: 0 }}
              style={{
                background: 'rgba(46,213,115,0.1)',
                border: '1px solid rgba(46,213,115,0.35)',
                borderRadius: 'var(--radius-sm)',
                padding: '10px 12px',
                display: 'flex', alignItems: 'center', gap: 10,
                overflow: 'hidden',
              }}
            >
              <Zap size={15} color="#2ED573" />
              <span style={{ fontSize: 12, fontWeight: 600, color: '#2ED573' }}>{successMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <DarkInput
            id="email"
            type="email"
            label="Email Address"
            placeholder="operator@trackhive.io"
            icon={Mail}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />

          {isSignUp && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid rgba(108,99,255,0.28)',
              background: 'rgba(108,99,255,0.08)',
              color: '#C7C3FF',
              fontSize: 12,
              fontWeight: 600,
            }}>
              <Bike size={15} color="#6C63FF" />
              <span>Registers as Delivery Agent · Use Demo below for Admin</span>
            </div>
          )}

          <DarkInput
            id="password"
            type="password"
            label="Password"
            placeholder="Minimum 6 characters"
            icon={Lock}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            required
            minLength={6}
          />

          {isSignUp && (
            <DarkInput
              id="confirmPassword"
              type="password"
              label="Confirm Password"
              placeholder="Re-enter password"
              icon={Lock}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
              minLength={6}
            />
          )}

          <motion.button
            whileHover={reducedMotion ? undefined : { scale: 1.01 }}
            whileTap={reducedMotion ? undefined : { scale: 0.99 }}
            type="submit"
            disabled={loading}
            style={{
              marginTop: 4,
              width: '100%',
              height: 44,
              background: loading
                ? 'rgba(108,99,255,0.5)'
                : 'linear-gradient(135deg, #6C63FF 0%, #8B85FF 100%)',
              border: 'none',
              borderRadius: 'var(--radius-md)',
              color: '#fff',
              fontSize: 13.5,
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              letterSpacing: '0.02em',
              fontFamily: 'Inter, sans-serif',
            }}
          >
            {loading ? (
              <>
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                  style={{ width: 15, height: 15, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff' }}
                />
                {isSignUp ? 'Creating Account…' : 'Authenticating…'}
              </>
            ) : isSignUp ? (
              <>
                <UserPlus size={16} />
                Create TrackHive Account
              </>
            ) : (
              <>
                <LogIn size={16} />
                Sign In to TrackHive
              </>
            )}
          </motion.button>
        </form>

        <div style={{ margin: '18px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, height: 1, background: '#27272A' }} />
          <span style={{ fontSize: 10.5, fontWeight: 700, color: '#52525B', letterSpacing: '0.08em' }}>OR</span>
          <div style={{ flex: 1, height: 1, background: '#27272A' }} />
        </div>

        {/* Clean Demo Button (No extra emojis) */}
        <motion.button
          onClick={handleDemo}
          disabled={demoLoading || loading}
          whileHover={reducedMotion ? undefined : { scale: 1.01 }}
          whileTap={reducedMotion ? undefined : { scale: 0.99 }}
          style={{
            width: '100%',
            height: 44,
            background: '#111114',
            border: '1px solid rgba(255,165,2,0.35)',
            borderRadius: 'var(--radius-md)',
            color: '#FFA502',
            fontSize: 13,
            fontWeight: 700,
            cursor: (demoLoading || loading) ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            letterSpacing: '0.02em',
            fontFamily: 'Inter, sans-serif',
          }}
        >
          {demoLoading ? (
            <>
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                style={{ width: 15, height: 15, borderRadius: '50%', border: '2px solid rgba(255,165,2,0.3)', borderTopColor: '#FFA502' }}
              />
              Loading Demo…
            </>
          ) : (
            <>
              <Zap size={15} />
              Explore Demo
            </>
          )}
        </motion.button>

        {/* Footer */}
        <p style={{
          textAlign: 'center', fontSize: 10, color: '#52525B',
          marginTop: 20, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase',
        }}>
          Dual Token Rotation · Delhi-NCR-01
        </p>
      </motion.div>
    </div>
  );
};

export default Login;
