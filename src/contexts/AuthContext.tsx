import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AppRole, AuditSeverity, TenantBranding, UserProfile } from '../types/domain';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  role: AppRole | null;
  tenantId: string | null;
  mustChangePassword: boolean;
  loading: boolean;
  signInToCollege: (
    email: string,
    password: string,
    expectedTenant: TenantBranding
  ) => Promise<{ error: string | null; role?: AppRole | null }>;
  signInSuperAdmin: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  logAuditEvent: (params: {
    action: string;
    targetType?: string;
    targetId?: string;
    severity?: AuditSeverity;
    metadata?: Record<string, unknown>;
    tenantId?: string | null;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (uid: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('id, college_id, role, full_name, email, department, avatar_url')
      .eq('id', uid)
      .maybeSingle();
    setProfile((data as UserProfile | null) ?? null);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        fetchProfile(data.session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        fetchProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [fetchProfile]);

  const logAuditEvent = useCallback(
    async ({
      action,
      targetType,
      targetId,
      severity = 'info',
      metadata = {},
      tenantId = null,
    }: {
      action: string;
      targetType?: string;
      targetId?: string;
      severity?: AuditSeverity;
      metadata?: Record<string, unknown>;
      tenantId?: string | null;
    }) => {
      try {
        await supabase.rpc('log_audit_event', {
          p_action: action,
          p_target_type: targetType ?? null,
          p_target_id: targetId ?? null,
          p_severity: severity,
          p_metadata: metadata,
          p_college_id: tenantId,
        });
      } catch {
        // Best-effort client telemetry
      }
    },
    []
  );

  const signInToCollege = useCallback(
    async (
      email: string,
      password: string,
      expectedTenant: TenantBranding
    ): Promise<{ error: string | null; role?: AppRole | null }> => {
      if (expectedTenant.status !== 'active') {
        return { error: 'This institution portal is currently suspended by Platform Operations.' };
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data.user) {
        await logAuditEvent({
          action: 'AUTH_LOGIN_FAILED',
          targetType: 'college',
          targetId: expectedTenant.id,
          severity: 'warning',
          metadata: { attempted_email: email.trim().toLowerCase(), slug: expectedTenant.slug },
          tenantId: expectedTenant.id,
        });
        return { error: error?.message ?? 'Invalid credentials' };
      }

      const appMeta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
      const userCollegeId =
        ((appMeta.college_id ?? appMeta.tenant_id) as string | null | undefined) ?? null;
      const userRole = (appMeta.role as AppRole | undefined) ?? null;

      // Strict Cross-Tenant Login Guard
      if (userRole === 'super_admin' || !userCollegeId || userCollegeId !== expectedTenant.id) {
        await logAuditEvent({
          action: 'SECURITY_CROSS_TENANT_LOGIN_ATTEMPT',
          targetType: 'college',
          targetId: expectedTenant.id,
          severity: 'critical',
          metadata: {
            attempted_email: email.trim().toLowerCase(),
            attempted_portal_slug: expectedTenant.slug,
            actual_college_id: userCollegeId,
            actual_role: userRole,
          },
          tenantId: expectedTenant.id,
        });

        await supabase.auth.signOut();
        setSession(null);
        setUser(null);
        setProfile(null);

        return { error: 'Account not registered with this institution.' };
      }

      setSession(data.session);
      setUser(data.user);
      await fetchProfile(data.user.id);
      await logAuditEvent({
        action: 'AUTH_LOGIN_SUCCESS',
        targetType: 'college',
        targetId: expectedTenant.id,
        severity: 'info',
        metadata: { role: userRole, slug: expectedTenant.slug },
        tenantId: expectedTenant.id,
      });

      return { error: null, role: userRole };
    },
    [fetchProfile, logAuditEvent]
  );

  const signInSuperAdmin = useCallback(
    async (email: string, password: string): Promise<{ error: string | null }> => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data.user) {
        return { error: error?.message ?? 'Invalid credentials' };
      }

      const appMeta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
      const userRole = (appMeta.role as AppRole | undefined) ?? null;
      const userCollegeId =
        ((appMeta.college_id ?? appMeta.tenant_id) as string | null | undefined) ?? null;

      if (userRole !== 'super_admin' || userCollegeId !== null) {
        await logAuditEvent({
          action: 'SECURITY_CROSS_TENANT_LOGIN_ATTEMPT',
          targetType: 'platform_admin',
          severity: 'critical',
          metadata: { attempted_email: email.trim().toLowerCase(), actual_role: userRole },
          tenantId: userCollegeId,
        });
        await supabase.auth.signOut();
        setSession(null);
        setUser(null);
        setProfile(null);
        return { error: 'Platform Super Admin privileges required.' };
      }

      setSession(data.session);
      setUser(data.user);
      await fetchProfile(data.user.id);
      return { error: null };
    },
    [fetchProfile, logAuditEvent]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const { data: refreshed } = await supabase.auth.refreshSession();
    if (refreshed.session) {
      setSession(refreshed.session);
      setUser(refreshed.session.user);
      return;
    }
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      setUser(data.user);
    }
  }, []);

  const appMeta = (user?.app_metadata ?? {}) as Record<string, unknown>;
  const role = (appMeta.role as AppRole | undefined) ?? profile?.role ?? null;
  const tenantId =
    ((appMeta.college_id ?? appMeta.tenant_id) as string | null | undefined) ??
    profile?.college_id ??
    null;
  const mustChangePassword = Boolean(appMeta.must_change_password);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        role,
        tenantId,
        mustChangePassword,
        loading,
        signInToCollege,
        signInSuperAdmin,
        signOut,
        refreshUser,
        logAuditEvent,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
