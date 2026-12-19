import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getHomePathForRole } from '../utils/roleRedirect';
import { Shield, Lock, Mail, AlertCircle, ArrowRight, Radar, BellRing, ShieldCheck } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const resetSuccess = searchParams.get('reset') === 'success';

  React.useEffect(() => {
    if (isAuthenticated && user) {
      navigate(getHomePathForRole(user.role), { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const loggedInUser = await login(email, password);
      navigate(getHomePathForRole(loggedInUser.role), { replace: true });
    } catch (err: any) {
      setError(err.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-layout">
        <section className="login-story" aria-labelledby="login-hero-title">
          <Link to="/" className="login-brand">
            <span className="login-brand-icon"><ShieldCheck /></span>
            <span>Breach<span>Radar</span></span>
          </Link>
          <div className="login-story-copy">
            <div className="login-eyebrow"><span />AI-POWERED BREACH &amp; LEAK INTELLIGENCE</div>
            <h1 id="login-hero-title">See Threats.<br /><span>Stop Breaches.</span><br />Stay Secure.</h1>
            <p>AI-powered breach and leak intelligence that helps organizations detect exposed data, monitor dark web leaks, and respond in real-time.</p>
            <div className="login-capabilities">
              <span><Radar />Continuous monitoring</span>
              <span><BellRing />Real-time alerts</span>
              <span><Shield />Built for security teams</span>
            </div>
          </div>
          <div className="login-orbit" aria-hidden="true">
            <div className="login-orbit-ring login-orbit-ring-a" />
            <div className="login-orbit-ring login-orbit-ring-b" />
            <div className="login-orbit-center"><Radar /></div>
            <i className="login-orbit-node login-orbit-node-a" />
            <i className="login-orbit-node login-orbit-node-b" />
            <i className="login-orbit-node login-orbit-node-c" />
          </div>
          <div className="login-story-foot"><span className="login-status-dot" />Protection that moves at the speed of risk</div>
        </section>

        <section className="login-form-column" aria-labelledby="login-form-title">
          <div className="login-form-card">
            <div className="login-form-heading">
              <span className="login-form-icon"><Lock /></span>
              <p>SECURE WORKSPACE</p>
              <h2 id="login-form-title">Welcome back</h2>
              <span>Sign in to continue to your security workspace.</span>
            </div>

          {resetSuccess && !error && (
            <div role="status" className="login-error" style={{ borderColor: 'rgba(34, 197, 94, 0.4)', background: 'rgba(34, 197, 94, 0.1)', color: '#4ade80' }}>
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>Password successfully reset. You can now sign in with your new password.</span>
            </div>
          )}

          {error && (
            <div role="alert" className="login-error">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="login-form">
            <div>
              <label htmlFor="login-email" className="login-label">
                Email Address
              </label>
              <div className="login-input-wrap">
                <Mail aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@company.com"
                />
              </div>
            </div>

            <div>
              <div className="login-label-row">
                <label htmlFor="login-password" className="login-label">
                  Password
                </label>
                <Link to="/forgot-password" className="login-forgot-link">Forgot password?</Link>
              </div>
              <div className="login-input-wrap">
                <Lock aria-hidden="true" />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="login-submit"
            >
              <span>{loading ? 'Authenticating...' : 'Sign In to BreachRadar'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="login-signup">
            Don't have an account?{' '}
            <Link to="/register">
              Create free account
            </Link>
          </div>
          <div className="login-secure-note"><ShieldCheck />Your session is protected with secure encryption</div>
          </div>
        </section>
        </div>
      </div>
  );
};