import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { authService } from '../services/authService';
import { useAuth } from '../context/AuthContext';
import { getHomePathForRole } from '../utils/roleRedirect';
import { Shield, CheckCircle2, XCircle } from 'lucide-react';
import { LoadingSpinner } from '../components/LoadingSpinner';

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { user, isAuthenticated } = useAuth();

  const [loading, setLoading] = useState(true);
  const [success, setSuccess] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setSuccess(false);
      setMessage('Verification token missing.');
      return;
    }

    authService
      .verifyEmail(token)
      .then((res) => {
        setSuccess(true);
        setMessage(res);
      })
      .catch((err) => {
        setSuccess(false);
        setMessage(err.message || 'Verification token is invalid or expired.');
      })
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6 text-center">
        <div className="w-12 h-12 rounded-xl bg-brand-500/10 border border-brand-500/30 flex items-center justify-center mx-auto text-brand-400">
          <Shield className="w-6 h-6" />
        </div>

        <div className="glass-panel p-8 space-y-4">
          {success ? (
            <>
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-slate-100">Email Verified!</h2>
              <p className="text-xs text-slate-400">{message}</p>
              <div className="pt-4">
                <Link
                  to={isAuthenticated && user ? getHomePathForRole(user.role) : '/login'}
                  className="inline-block px-4 py-2 rounded-lg bg-brand-500 hover:bg-brand-600 text-slate-950 font-bold text-sm"
                >
                  {isAuthenticated ? 'Continue to Workspace' : 'Sign In to Continue'}
                </Link>
              </div>
            </>
          ) : (
            <>
              <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto text-red-400">
                <XCircle className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-slate-100">Verification Failed</h2>
              <p className="text-xs text-slate-400">{message}</p>
              <div className="pt-4">
                <Link
                  to="/login"
                  className="inline-block px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm border border-slate-700"
                >
                  Back to Sign In
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
