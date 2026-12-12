import React, { useEffect } from 'react';
import { Link, Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { AlertTriangle, Lock, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCollegeTheme } from '../context/CollegeThemeContext';
import type { AppRole } from '../types/domain';

export const TenantLoaderLayout: React.FC = () => {
  const { collegeSlug } = useParams<{ collegeSlug: string }>();
  const { college: tenant, loading, error, loadCollegeBySlug } = useCollegeTheme();

  useEffect(() => {
    loadCollegeBySlug(collegeSlug ?? null);
  }, [collegeSlug, loadCollegeBySlug]);

  if (loading) {
    return (
      <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
        <div className="cos-card p-8 flex flex-col items-center gap-3 text-center max-w-sm w-full">
          <RefreshCw className="h-7 w-7 animate-spin cos-primary-text" />
          <div className="font-display font-semibold">Loading Campus Identity…</div>
          <div className="text-xs cos-text-muted">Resolving white-label palette, fonts & layout shell</div>
        </div>
      </div>
    );
  }

  if (error || !tenant) {
    const isNotFound = !error || error === 'Institution not found';
    return (
      <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
        <div className="cos-card p-8 max-w-md w-full text-center space-y-4">
          <AlertTriangle className="h-10 w-10 cos-warning-text mx-auto" />
          <h1 className="font-display text-xl font-bold">
            {isNotFound ? 'Page not found' : 'Institution Portal Unavailable'}
          </h1>
          <p className="text-sm cos-text-muted">
            {isNotFound
              ? `No page or college portal exists at "/${collegeSlug ?? ''}".`
              : error}
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg cos-primary-bg text-sm font-medium"
          >
            Go to Home
          </Link>
        </div>
      </div>
    );
  }

  if (tenant.status === 'suspended') {
    return (
      <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
        <div className="cos-card p-8 max-w-md w-full text-center space-y-4 cos-alert-danger">
          <Lock className="h-10 w-10 cos-danger-text mx-auto" />
          <h1 className="font-display text-xl font-bold">{tenant.name} — Suspended</h1>
          <p className="text-sm cos-text-muted">
            This tenant portal has been suspended by Platform Operations. All database queries and logins are blocked by Row-Level Security.
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg border cos-border text-sm font-medium"
          >
            Return to College Selector
          </Link>
        </div>
      </div>
    );
  }

  return <Outlet />;
};

export const RequireCollegeAuth: React.FC<{
  allowedRoles?: AppRole[];
  allowMustChangePassword?: boolean;
}> = ({ allowedRoles, allowMustChangePassword = false }) => {
  const { college: tenant } = useCollegeTheme();
  const { user, role, tenantId, mustChangePassword, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen cos-bg cos-text flex items-center justify-center">
        <RefreshCw className="h-6 w-6 animate-spin cos-primary-text" />
      </div>
    );
  }

  if (!tenant) return <Navigate to="/" replace />;

  const basePrefix = location.pathname.startsWith('/c/') ? `/c/${tenant.slug}` : `/${tenant.slug}`;

  // Enforce strict tenant match on every protected route
  if (!user || !role || role === 'super_admin' || tenantId !== tenant.id) {
    return <Navigate to={`${basePrefix}/login`} replace />;
  }

  const home = role === 'student' ? 'student' : role === 'faculty' ? 'faculty' : 'admin';

  if (mustChangePassword && !allowMustChangePassword) {
    return <Navigate to={`${basePrefix}/set-password`} replace />;
  }

  if (!mustChangePassword && allowMustChangePassword) {
    return <Navigate to={`${basePrefix}/${home}`} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={`${basePrefix}/${home}`} replace />;
  }

  return <Outlet />;
};

export const RequireSuperAdmin: React.FC<{ allowMustChangePassword?: boolean }> = ({
  allowMustChangePassword = false,
}) => {
  const { user, role, tenantId, mustChangePassword, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen cos-bg cos-text flex items-center justify-center">
        <RefreshCw className="h-6 w-6 animate-spin cos-primary-text" />
      </div>
    );
  }

  if (!user || role !== 'super_admin' || tenantId !== null) {
    return <Navigate to="/platform-admin/login" replace />;
  }

  if (mustChangePassword && !allowMustChangePassword) {
    return <Navigate to="/platform-admin/set-password" replace />;
  }

  if (!mustChangePassword && allowMustChangePassword) {
    return <Navigate to="/platform-admin" replace />;
  }

  return <Outlet />;
};
