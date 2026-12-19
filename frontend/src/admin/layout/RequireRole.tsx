import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import type { AdminRole } from '../api/types';

interface RequireRoleProps {
  role?: AdminRole;
  children: React.ReactNode;
}

export const RequireRole: React.FC<RequireRoleProps> = ({ role = 'admin', children }) => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (role === 'super_admin') {
    if (user?.role !== 'super_admin') {
      return <Navigate to={user?.role === 'admin' ? '/admin' : '/dashboard'} replace />;
    }
    return <>{children}</>;
  }

  const isAllowed = user?.role === 'admin' || user?.role === 'super_admin';
  if (!isAllowed) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};
