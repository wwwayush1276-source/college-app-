import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AITelemetryProvider } from './context/AITelemetryContext';
import { CollegeThemeProvider } from './context/CollegeThemeContext';
import { AIInspectorDrawer } from './components/AIInspectorDrawer';
import { RequireCollegeAuth, RequireSuperAdmin, TenantLoaderLayout } from './components/RouteGuards';
import { TenantShell } from './components/shells/TenantShell';

const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const CollegeLoginPage = lazy(() => import('./pages/CollegeLoginPage').then((m) => ({ default: m.CollegeLoginPage })));
const SuperAdminLoginPage = lazy(() =>
  import('./pages/SuperAdminLoginPage').then((m) => ({ default: m.SuperAdminLoginPage }))
);
const SuperAdminDashboard = lazy(() =>
  import('./pages/SuperAdminDashboard').then((m) => ({ default: m.SuperAdminDashboard }))
);
const DashboardOverview = lazy(() => import('./pages/DashboardOverview').then((m) => ({ default: m.DashboardOverview })));
const StudentDirectoryPage = lazy(() =>
  import('./pages/StudentDirectoryPage').then((m) => ({ default: m.StudentDirectoryPage }))
);
const CoursesPage = lazy(() => import('./pages/CoursesPage').then((m) => ({ default: m.CoursesPage })));
const AttendancePage = lazy(() => import('./pages/AttendancePage').then((m) => ({ default: m.AttendancePage })));
const GradesPage = lazy(() => import('./pages/GradesPage').then((m) => ({ default: m.GradesPage })));
const TimetablePage = lazy(() => import('./pages/TimetablePage').then((m) => ({ default: m.TimetablePage })));
const FeesPage = lazy(() => import('./pages/FeesPage').then((m) => ({ default: m.FeesPage })));
const NoticesEventsPage = lazy(() => import('./pages/NoticesEventsPage').then((m) => ({ default: m.NoticesEventsPage })));
const CampusContentPage = lazy(() => import('./pages/CampusContentPage').then((m) => ({ default: m.CampusContentPage })));
const CampusMapPage = lazy(() => import('./pages/CampusMapPage').then((m) => ({ default: m.CampusMapPage })));
const BrandStudioPage = lazy(() => import('./pages/BrandStudioPage').then((m) => ({ default: m.BrandStudioPage })));
const AuditLogsPage = lazy(() => import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const SetNewPasswordPage = lazy(() =>
  import('./pages/SetNewPasswordPage').then((m) => ({ default: m.SetNewPasswordPage }))
);
const AccountSettingsPage = lazy(() =>
  import('./pages/AccountSettingsPage').then((m) => ({ default: m.AccountSettingsPage }))
);

const PageLoadingFallback: React.FC = () => (
  <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
    <div className="cos-card p-8 flex flex-col items-center gap-3 text-center max-w-sm w-full">
      <RefreshCw className="h-7 w-7 animate-spin cos-primary-text" />
      <div className="font-display font-semibold">Loading CampusOS…</div>
    </div>
  </div>
);

const RoleDashboardRedirect: React.FC = () => {
  const { role } = useAuth();
  const target = role === 'student' ? 'student' : role === 'faculty' ? 'faculty' : 'admin';
  return <Navigate to={`../${target}`} replace />;
};

const TopLevelPortalRedirect: React.FC<{ subPath?: string }> = ({ subPath }) => {
  const { user, role, loading } = useAuth();
  if (loading) return null;
  if (role === 'super_admin') return <Navigate to="/platform-admin" replace />;
  const lastSlug = (() => {
    try {
      return sessionStorage.getItem('cos_last_slug');
    } catch {
      return null;
    }
  })();
  if (user && role && lastSlug) {
    const target = subPath ?? (role === 'student' ? 'student' : role === 'faculty' ? 'faculty' : 'admin');
    return <Navigate to={`/${lastSlug}/${target}`} replace />;
  }
  return <Navigate to="/" replace />;
};

const CollegePortalRoutes = (
  <Route element={<TenantLoaderLayout />}>
    <Route index element={<Navigate to="login" replace />} />
    <Route path="login" element={<CollegeLoginPage />} />

    <Route element={<RequireCollegeAuth allowMustChangePassword />}>
      <Route path="set-password" element={<SetNewPasswordPage />} />
    </Route>

    <Route element={<RequireCollegeAuth />}>
      <Route element={<TenantShell />}>
        <Route path="dashboard" element={<RoleDashboardRedirect />} />
        <Route element={<RequireCollegeAuth allowedRoles={['student']} />}>
          <Route path="student" element={<DashboardOverview />} />
          <Route path="student/map" element={<CampusMapPage />} />
        </Route>
        <Route element={<RequireCollegeAuth allowedRoles={['faculty']} />}>
          <Route path="faculty" element={<DashboardOverview />} />
        </Route>
        <Route element={<RequireCollegeAuth allowedRoles={['college_admin']} />}>
          <Route path="admin" element={<DashboardOverview />} />
          <Route path="admin/students" element={<StudentDirectoryPage />} />
          <Route path="admin/map" element={<CampusMapPage />} />
        </Route>
        <Route path="courses" element={<CoursesPage />} />
        <Route path="attendance" element={<AttendancePage />} />
        <Route path="grades" element={<GradesPage />} />
        <Route path="timetable" element={<TimetablePage />} />
        <Route path="notices-events" element={<NoticesEventsPage />} />
        <Route path="campus-content" element={<CampusContentPage />} />
        <Route path="campus-map" element={<CampusMapPage />} />
        <Route path="settings" element={<AccountSettingsPage />} />

        <Route element={<RequireCollegeAuth allowedRoles={['college_admin', 'faculty']} />}>
          <Route path="students" element={<StudentDirectoryPage />} />
        </Route>

        <Route element={<RequireCollegeAuth allowedRoles={['college_admin', 'student']} />}>
          <Route path="fees" element={<FeesPage />} />
        </Route>

        <Route element={<RequireCollegeAuth allowedRoles={['college_admin']} />}>
          <Route path="brand-studio" element={<BrandStudioPage />} />
          <Route path="audit-logs" element={<AuditLogsPage />} />
        </Route>

        <Route path="*" element={<RoleDashboardRedirect />} />
      </Route>
    </Route>
  </Route>
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AITelemetryProvider>
        <CollegeThemeProvider>
          <AuthProvider>
            <Suspense fallback={<PageLoadingFallback />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/admin/map" element={<TopLevelPortalRedirect subPath="admin/map" />} />
                <Route path="/student/map" element={<TopLevelPortalRedirect subPath="student/map" />} />
                <Route path="/admin" element={<TopLevelPortalRedirect />} />
                <Route path="/admin/*" element={<TopLevelPortalRedirect />} />
                <Route path="/student" element={<TopLevelPortalRedirect />} />
                <Route path="/student/*" element={<TopLevelPortalRedirect />} />
                <Route path="/faculty" element={<TopLevelPortalRedirect />} />
                <Route path="/faculty/*" element={<TopLevelPortalRedirect />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/platform-admin/login" element={<SuperAdminLoginPage />} />
                <Route element={<RequireSuperAdmin allowMustChangePassword />}>
                  <Route path="/platform-admin/set-password" element={<SetNewPasswordPage />} />
                </Route>
                <Route element={<RequireSuperAdmin />}>
                  <Route path="/platform-admin" element={<SuperAdminDashboard />} />
                </Route>

                {/* Support both /c/:collegeSlug/* and /:collegeSlug/* */}
                <Route path="/c/:collegeSlug">{CollegePortalRoutes}</Route>
                <Route path="/:collegeSlug">{CollegePortalRoutes}</Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
            <AIInspectorDrawer />
          </AuthProvider>
        </CollegeThemeProvider>
      </AITelemetryProvider>
    </BrowserRouter>
  );
};

export default App;
