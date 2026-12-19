import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { SignupPersona } from '@breachradar/shared';
import { getHomePathForRole } from '../utils/roleRedirect';
import { Shield, Lock, Mail, User, AlertCircle, ArrowRight, Radar, BellRing, TrendingUp, ShieldCheck } from 'lucide-react';

export const RegisterPage: React.FC = () => {
  const { register, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  React.useEffect(() => {
    if (isAuthenticated && user) {
      navigate(getHomePathForRole(user.role), { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [signupPersona, setSignupPersona] = useState<SignupPersona>('security_professional');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match. Please check and try again.');
      return;
    }
    setLoading(true);

    try {
      const registeredUser = await register(name, email, password, signupPersona);
      navigate(getHomePathForRole(registeredUser.role), { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page signup-page">
      <div className="signup-layout">
        <section className="signup-story" aria-labelledby="signup-story-title">
          <Link to="/" className="login-brand">
            <span className="login-brand-icon"><ShieldCheck /></span>
            <span>Breach<span>Radar</span></span>
          </Link>
          <p className="signup-story-kicker">AI-POWERED BREACH &amp; LEAK INTELLIGENCE</p>
          <h1 id="signup-story-title">Create your account<br />and <span>stay ahead</span><br />of cyber threats.</h1>
          <div className="signup-benefits">
            <div><span><Radar /></span><p><strong>Get real-time alerts</strong><small>Be the first to know about potential threats.</small></p></div>
            <div><span><Shield /></span><p><strong>Monitor what matters</strong><small>Track your domains, data, and digital assets.</small></p></div>
            <div><span><TrendingUp /></span><p><strong>Actionable insights</strong><small>Make smarter security decisions with powerful intelligence.</small></p></div>
          </div>
          <div className="signup-shield-art" aria-hidden="true"><Shield /><span /><i /><i /></div>
        </section>

        <section className="signup-form-column" aria-labelledby="signup-form-title">
          <div className="signup-form-card">
            <div className="signup-form-heading">
              <p>START YOUR FREE TRIAL</p>
              <h2 id="signup-form-title">Create account</h2>
              <span>Start your 14-day free trial. No credit card required.</span>
            </div>

          {error && (
            <div role="alert" className="login-error">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="signup-form">
            <div>
              <label htmlFor="signup-name" className="login-label">
                Full Name
              </label>
              <div className="login-input-wrap">
                <User aria-hidden="true" />
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jane Analyst"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-email" className="login-label">
                Work Email
              </label>
              <div className="login-input-wrap">
                <Mail aria-hidden="true" />
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jane@company.com"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-password" className="login-label">
                Password
              </label>
              <div className="login-input-wrap">
                <Lock aria-hidden="true" />
                <input
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-confirm-password" className="login-label">Confirm Password</label>
              <div className="login-input-wrap">
                <Lock aria-hidden="true" />
                <input id="signup-confirm-password" type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter your password" />
              </div>
            </div>

            <fieldset className="signup-persona-fieldset">
              <legend>What best describes you?</legend>
              <label className="signup-persona-option">
                <input type="radio" name="signupPersona" value="security_professional" checked={signupPersona === 'security_professional'} onChange={() => setSignupPersona('security_professional')} />
                <span>IT / Security Professional</span>
              </label>
              <label className="signup-persona-option">
                <input type="radio" name="signupPersona" value="business_owner" checked={signupPersona === 'business_owner'} onChange={() => setSignupPersona('business_owner')} />
                <span>Business Owner / Executive</span>
              </label>
              <label className="signup-persona-option">
                <input type="radio" name="signupPersona" value="other" checked={signupPersona === 'other'} onChange={() => setSignupPersona('other')} />
                <span>Other</span>
              </label>
            </fieldset>

            <label className="signup-terms"><input type="checkbox" required /><span>I agree to the <Link to="/terms">Terms of Service</Link> and <Link to="/privacy">Privacy Policy</Link>.</span></label>

            <button
              type="submit"
              disabled={loading}
              className="login-submit"
            >
              <span>{loading ? 'Creating account...' : 'Create Account'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="signup-login-link">
            Already registered?{' '}
            <Link to="/login">Log in</Link>
          </div>
          <p className="signup-security-note"><ShieldCheck />Your information is protected with secure encryption</p>
          </div>
        </section>
      </div>
    </div>
  );
};
