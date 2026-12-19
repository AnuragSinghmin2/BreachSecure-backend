import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldOff } from 'lucide-react';

interface ForbiddenPageProps {
  requiredRole?: string;
}

export const ForbiddenPage: React.FC<ForbiddenPageProps> = ({ requiredRole = 'super_admin' }) => {
  return (
    <div className="min-h-screen bg-[#020812] text-[#f4f7ff] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-[rgba(118,134,168,.13)] bg-[#030b18] p-8 text-center shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[rgba(244,63,94,0.14)] text-[#f43f5e]">
          <ShieldOff className="h-6 w-6" />
        </div>
        <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#f43f5e]">403 Forbidden</p>
        <h1 className="mt-2 text-2xl font-bold">Access denied</h1>
        <p className="mt-2 text-sm text-[#9ba7bd]">
          This area requires the <span className="text-[#f4f7ff] font-semibold">{requiredRole}</span> role. You are
          signed in, but your account cannot open the Super Admin panel.
        </p>
        <Link
          to="/dashboard"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#6f4dff] px-4 py-2.5 text-sm font-semibold text-white"
        >
          Back to dashboard
        </Link>
      </div>
    </div>
  );
};
