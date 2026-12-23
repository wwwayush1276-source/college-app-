import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Sparkles,
  SwitchCamera,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCollegeTheme } from '../../context/CollegeThemeContext';
import { BrandMark } from '../BrandMark';
import { AIInspectorTrigger } from '../AIInspectorDrawer';
import { TENANT_NAV_ITEMS } from './navItems';

const ROLE_LABELS: Record<string, string> = {
  student: 'Student Portal',
  faculty: 'Faculty Workspace',
  college_admin: 'College Admin',
};

export const TenantShell: React.FC = () => {
  const { college: tenant } = useCollegeTheme();
  const { profile, role, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  if (!tenant || !role) return null;

  const basePrefix = location.pathname.startsWith('/c/') ? `/c/${tenant.slug}` : `/${tenant.slug}`;

  const allowedItems = TENANT_NAV_ITEMS.filter((item) => item.roles.includes(role)).map((item) => {
    if (item.path === 'dashboard') {
      return { ...item, path: role === 'student' ? 'student' : role === 'faculty' ? 'faculty' : 'admin' };
    }
    if (item.path === 'campus-map') {
      return { ...item, path: role === 'college_admin' ? 'admin/map' : role === 'student' ? 'student/map' : 'campus-map' };
    }
    return item;
  });
  const preset = tenant.layout_preset;

  const handleLogout = async () => {
    await signOut();
    navigate(`${basePrefix}/login`);
  };

  // =========================================================================
  // PRESET B: CLASSIC ACADEMIC (Top Horizontal Navigation Bar + Serif Headings)
  // =========================================================================
  if (preset === 'classic_academic') {
    return (
      <div className="min-h-screen cos-bg cos-text flex flex-col" data-shell-preset="classic_academic">
        <header
          className="border-b-4 cos-on-primary"
          style={{
            backgroundColor: tenant.palette.primary,
            borderColor: tenant.palette.secondary,
          }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <BrandMark tenant={tenant} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight truncate">
                    {tenant.name}
                  </h1>
                  <span className="hidden md:inline-flex items-center gap-1 text-[11px] uppercase tracking-widest px-2 py-0.5 rounded cos-header-pill">
                    <Shield className="h-3 w-3" /> Classic Academic
                  </span>
                </div>
                <p className="text-xs opacity-85 truncate">{tenant.tagline}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <div className="hidden sm:block text-right">
                <div className="text-sm font-semibold">{profile?.full_name}</div>
                <div className="text-xs opacity-80">{ROLE_LABELS[role] ?? role}</div>
              </div>
              <AIInspectorTrigger variant="header-pill" compact />
              <Link
                to="/"
                className="hidden sm:inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded cos-header-pill hover:opacity-90 transition"
              >
                <SwitchCamera className="h-3.5 w-3.5" /> Switch College
              </Link>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded cos-header-pill hover:opacity-90 transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
              <button
                onClick={() => setMobileOpen(!mobileOpen)}
                className="lg:hidden p-2 rounded cos-header-pill"
                aria-label="Toggle menu"
              >
                {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <nav className="cos-header-nav-bar border-t" aria-label="Horizontal Academic Navigation">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 hidden lg:flex flex-wrap items-center gap-1 py-1.5">
              {allowedItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={`${basePrefix}/${item.path}`}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap transition ${
                        isActive
                          ? 'cos-surface cos-text shadow-sm'
                          : 'cos-on-primary opacity-85 hover:opacity-100 cos-header-pill'
                      }`
                    }
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </NavLink>
                );
              })}
            </div>
          </nav>
        </header>

        {mobileOpen && (
          <div className="lg:hidden cos-surface border-b cos-border px-4 py-3 grid grid-cols-2 gap-1.5">
            {allowedItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={`${basePrefix}/${item.path}`}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-3 py-2 rounded text-xs font-medium ${
                      isActive ? 'cos-primary-bg' : 'cos-text hover:opacity-80'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              );
            })}
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
          <Outlet />
        </main>
      </div>
    );
  }

  // =========================================================================
  // PRESET C: MINIMALIST MOBILE-FIRST (High-Contrast Cards + Floating Pill Nav)
  // =========================================================================
  if (preset === 'minimalist_light') {
    return (
      <div className="min-h-screen cos-bg cos-text flex flex-col pb-20 lg:pb-8" data-shell-preset="minimalist_light">
        <header className="px-4 sm:px-8 pt-4 pb-2 max-w-7xl w-full mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark tenant={tenant} size="sm" />
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base truncate">{tenant.name}</div>
              <div className="text-[11px] cos-text-muted truncate">{ROLE_LABELS[role]} • Minimalist</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <AIInspectorTrigger compact />
            <Link
              to="/"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full cos-surface border cos-border hover:cos-surface-muted transition"
            >
              <SwitchCamera className="h-3.5 w-3.5" /> Switch
            </Link>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full cos-surface border cos-border hover:cos-surface-muted transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden p-2 rounded-full cos-surface border cos-border"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Floating Pill Navigation Bar (Desktop & Tablet) */}
        <div className="hidden lg:flex justify-center px-4 py-2 sticky top-3 z-30">
          <nav
            aria-label="Floating Pill Navigation"
            className="cos-surface border cos-border rounded-full px-2 py-1.5 shadow-lg flex items-center gap-1 overflow-x-auto max-w-full"
          >
            {allowedItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={`${basePrefix}/${item.path}`}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition ${
                      isActive
                        ? 'cos-primary-bg font-semibold shadow-sm'
                        : 'cos-text-muted hover:cos-text hover:cos-surface-muted'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {mobileOpen && (
          <div className="lg:hidden mx-4 mt-2 cos-card p-3 grid grid-cols-2 gap-1.5">
            {allowedItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={`${basePrefix}/${item.path}`}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-3 py-2 rounded-full text-xs font-medium ${
                      isActive ? 'cos-primary-bg' : 'cos-text'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              );
            })}
          </div>
        )}

        <main className="flex-1 px-4 sm:px-8 py-4 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>

        {/* Mobile Floating Bottom Pill Dock */}
        <nav
          aria-label="Mobile Pill Dock"
          className="lg:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-30 cos-surface border cos-border rounded-full px-2 py-1.5 shadow-xl flex items-center gap-1 max-w-[94vw] overflow-x-auto"
        >
          {allowedItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={`${basePrefix}/${item.path}`}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] whitespace-nowrap transition shrink-0 ${
                    isActive ? 'cos-primary-bg font-semibold' : 'cos-text-muted'
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    );
  }

  // =========================================================================
  // PRESET D: PW LEARNING HUB (Top Bar + Left Study Sidebar + Mobile Bottom Bar)
  // =========================================================================
  if (preset === 'edtech_pw') {
    const mobileTabOrder = ['student', 'faculty', 'admin', 'courses', 'attendance', 'timetable', 'settings'];
    const mobileTabs = allowedItems
      .filter((item) => mobileTabOrder.includes(item.path))
      .slice(0, 5);

    const groups: Array<{ id: 'core' | 'campus' | 'admin'; label: string }> = [
      { id: 'core', label: 'Study & Academics' },
      { id: 'campus', label: 'Campus Life' },
      { id: 'admin', label: 'Administration' },
    ];

    return (
      <div className="min-h-screen cos-bg cos-text flex flex-col pb-20 lg:pb-0" data-shell-preset="edtech_pw">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 cos-surface border-b cos-border">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                className="hidden lg:inline-flex p-1.5 rounded-lg cos-surface-muted border cos-border hover:opacity-90 cursor-pointer shrink-0"
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              </button>
              <BrandMark tenant={tenant} size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-display font-bold text-sm sm:text-base truncate">{tenant.name}</span>
                  <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full cos-surface-muted cos-primary-text shrink-0">
                    <Sparkles className="h-3 w-3" /> {ROLE_LABELS[role] ?? role}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <AIInspectorTrigger compact />
              <Link
                to="/"
                className="hidden sm:inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl cos-surface-muted border cos-border hover:opacity-90 transition"
              >
                <SwitchCamera className="h-3.5 w-3.5 cos-primary-text" /> Switch
              </Link>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-xl border cos-border cos-surface hover:cos-surface-muted transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
              <button
                onClick={() => setMobileOpen(!mobileOpen)}
                className="lg:hidden p-2 rounded-xl cos-surface-muted border cos-border cursor-pointer"
                aria-label="Toggle more menu"
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mobileOpen && (
            <div className="lg:hidden cos-surface border-t cos-border px-4 py-3 grid grid-cols-2 gap-1.5">
              {allowedItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={`${basePrefix}/${item.path}`}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium ${
                        isActive ? 'cos-primary-bg font-semibold' : 'cos-text hover:cos-surface-muted'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          )}
        </header>

        <div className="flex-1 max-w-[1440px] w-full mx-auto flex">
          {/* Desktop Left Sidebar */}
          <aside
            className={`hidden lg:flex shrink-0 flex-col cos-surface border-r cos-border transition-all duration-200 ${
              sidebarCollapsed ? 'w-20 px-2.5' : 'w-64 px-3.5'
            } py-4`}
          >
            <nav className="flex-1 space-y-5 overflow-y-auto" aria-label="Study Hub Navigation">
              {groups.map((grp) => {
                const items = allowedItems.filter((i) => i.group === grp.id);
                if (items.length === 0) return null;
                return (
                  <div key={grp.id} className="space-y-1">
                    {!sidebarCollapsed && (
                      <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider cos-text-muted">
                        {grp.label}
                      </div>
                    )}
                    {items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.path}
                          to={`${basePrefix}/${item.path}`}
                          title={item.label}
                          className={({ isActive }) =>
                            `flex items-center ${sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} py-2.5 rounded-xl text-sm transition ${
                              isActive
                                ? 'cos-primary-bg font-semibold shadow-sm'
                                : 'cos-text-muted hover:cos-text hover:cos-surface-muted'
                            }`
                          }
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        </NavLink>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            <div className="pt-4 mt-4 border-t cos-border">
              {!sidebarCollapsed ? (
                <div className="p-3 rounded-xl cos-surface-muted border cos-border space-y-0.5">
                  <div className="text-xs font-bold truncate">{profile?.full_name}</div>
                  <div className="text-[11px] cos-text-muted truncate">{profile?.email}</div>
                </div>
              ) : (
                <div className="text-center text-[10px] font-bold cos-primary-text">
                  {tenant.short_name.slice(0, 4)}
                </div>
              )}
            </div>
          </aside>

          <main className="flex-1 min-w-0 p-4 sm:p-6">
            <Outlet />
          </main>
        </div>

        {/* Mobile Fixed Bottom Navigation Bar */}
        <nav
          aria-label="Mobile Bottom Navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 cos-surface border-t cos-border px-2 py-1.5 flex items-center justify-around shadow-lg"
        >
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const shortLabel =
              item.label === 'Account & Password'
                ? 'Account'
                : item.label === 'Grades & GPA'
                ? 'Grades'
                : item.label;
            return (
              <NavLink
                key={item.path}
                to={`${basePrefix}/${item.path}`}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-xl text-[10px] font-medium transition ${
                    isActive ? 'cos-primary-text font-bold' : 'cos-text-muted'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate max-w-[60px]">{shortLabel}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    );
  }

  // =========================================================================
  // PRESET A: MODERN TECH (Dark Glassmorphic UI + Collapsible Left Sidebar)
  // =========================================================================
  return (
    <div className="min-h-screen cos-bg cos-text flex p-0 lg:p-4 gap-4" data-shell-preset="modern_dark">
      <aside
        className={`hidden lg:flex shrink-0 flex-col cos-card p-4 backdrop-blur-xl transition-all duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-68'
        }`}
      >
        <div className="flex items-center justify-between gap-2 pb-4 border-b cos-border">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark tenant={tenant} size="md" />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-display font-bold text-sm tracking-tight truncate">{tenant.short_name}</div>
                <div className="text-[11px] cos-text-muted truncate">{tenant.name}</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 rounded-lg cos-surface-muted border cos-border hover:opacity-90 cursor-pointer shrink-0"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        {!sidebarCollapsed && (
          <div className="mt-3 mb-2 px-2 py-1.5 rounded-lg cos-surface-muted flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-medium cos-secondary-text">
              <Sparkles className="h-3 w-3" /> {ROLE_LABELS[role]}
            </span>
            <span className="font-mono-code opacity-75">RLS:ON</span>
          </div>
        )}

        <nav className="flex-1 space-y-1 overflow-y-auto py-2">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={`${basePrefix}/${item.path}`}
                title={item.label}
                className={({ isActive }) =>
                  `flex items-center ${sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} py-2.5 rounded-xl text-sm transition-all ${
                    isActive
                      ? 'cos-primary-bg font-semibold shadow-md'
                      : 'cos-text-muted hover:cos-text hover:cos-surface-muted'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="pt-4 border-t cos-border space-y-3">
          {!sidebarCollapsed && (
            <div className="px-2">
              <div className="text-sm font-semibold truncate">{profile?.full_name}</div>
              <div className="text-xs cos-text-muted truncate">{profile?.email}</div>
            </div>
          )}
          <div className={`flex ${sidebarCollapsed ? 'justify-center' : 'px-1'}`}>
            <AIInspectorTrigger compact={sidebarCollapsed} />
          </div>
          <div className={`flex ${sidebarCollapsed ? 'flex-col' : ''} gap-2`}>
            <Link
              to="/"
              title="Switch College"
              className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs py-2 rounded-xl cos-surface-muted hover:opacity-90 transition"
            >
              <SwitchCamera className="h-3.5 w-3.5" />
              {!sidebarCollapsed && 'Switch'}
            </Link>
            <button
              onClick={handleLogout}
              title="Logout"
              className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs py-2 rounded-xl border cos-border hover:cos-surface-muted transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              {!sidebarCollapsed && 'Logout'}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden cos-surface border-b cos-border px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandMark tenant={tenant} size="sm" />
            <span className="font-display font-bold text-sm">{tenant.short_name}</span>
          </div>
          <div className="flex items-center gap-2">
            <AIInspectorTrigger compact />
            <button onClick={handleLogout} aria-label="Sign out" className="p-2 rounded-lg border cos-border text-xs">
              <LogOut className="h-4 w-4" />
            </button>
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="p-2 rounded-lg border cos-border"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {mobileOpen && (
          <div className="lg:hidden cos-surface border-b cos-border p-3 grid grid-cols-2 gap-1.5">
            {allowedItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={`${basePrefix}/${item.path}`}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium ${
                      isActive ? 'cos-primary-bg' : 'cos-text'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              );
            })}
          </div>
        )}

        <main className="flex-1 p-4 lg:p-2 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
