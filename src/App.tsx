import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { CollegeThemeProvider } from './context/CollegeThemeContext';
import { RequireCollegeAuth, RequireSuperAdmin, TenantLoaderLayout } from './components/RouteGuards';
import { TenantShell } from './components/shells/TenantShell';

import { LandingPage } from './pages/LandingPage';
import { CollegeLoginPage } from './pages/CollegeLoginPage';
import { SuperAdminLoginPage } from './pages/SuperAdminLoginPage';
import { SuperAdminDashboard } from './pages/SuperAdminDashboard';

import { DashboardOverview } from './pages/DashboardOverview';
import { StudentDirectoryPage } from './pages/StudentDirectoryPage';
import { CoursesPage } from './pages/CoursesPage';
import { AttendancePage } from './pages/AttendancePage';
import { GradesPage } from './pages/GradesPage';
import { TimetablePage } from './pages/TimetablePage';
import { FeesPage } from './pages/FeesPage';
import { NoticesEventsPage } from './pages/NoticesEventsPage';
import { CampusContentPage } from './pages/CampusContentPage';
import { CampusMapPage } from './pages/CampusMapPage';
import { BrandStudioPage } from './pages/BrandStudioPage';
import { AuditLogsPage } from './pages/AuditLogsPage';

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
      </Route>
    </Route>
  </Route>
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <CollegeThemeProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/admin/map" element={<TopLevelPortalRedirect subPath="admin/map" />} />
            <Route path="/student/map" element={<TopLevelPortalRedirect subPath="student/map" />} />
            <Route path="/admin" element={<TopLevelPortalRedirect />} />
            <Route path="/admin/*" element={<TopLevelPortalRedirect />} />
            <Route path="/student" element={<TopLevelPortalRedirect />} />
            <Route path="/faculty" element={<TopLevelPortalRedirect />} />
            <Route path="/platform-admin/login" element={<SuperAdminLoginPage />} />
            <Route element={<RequireSuperAdmin />}>
              <Route path="/platform-admin" element={<SuperAdminDashboard />} />
            </Route>

            {/* Support both /c/:collegeSlug/* and /:collegeSlug/* */}
            <Route path="/c/:collegeSlug">{CollegePortalRoutes}</Route>
            <Route path="/:collegeSlug">{CollegePortalRoutes}</Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </CollegeThemeProvider>
    </BrowserRouter>
  );
};

export default App;
