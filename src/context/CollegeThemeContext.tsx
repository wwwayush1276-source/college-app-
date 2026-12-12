import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { applyTenantTheme } from '../theme/applyTheme';
import { normalizeCollegeBranding, type CollegeRow, type TenantBranding } from '../types/domain';

interface CollegeThemeContextValue {
  college: TenantBranding | null;
  tenant: TenantBranding | null;
  loading: boolean;
  error: string | null;
  loadCollegeBySlug: (slug: string | null) => Promise<TenantBranding | null>;
  loadTenantBySlug: (slug: string | null) => Promise<TenantBranding | null>;
  loadCollegeById: (collegeId: string | null) => Promise<TenantBranding | null>;
  setLivePreviewCollege: (branding: TenantBranding | null) => void;
  setLivePreviewTenant: (branding: TenantBranding | null) => void;
  refreshCollege: () => Promise<TenantBranding | null>;
  refreshTenant: () => Promise<TenantBranding | null>;
}

const CollegeThemeContext = createContext<CollegeThemeContextValue | undefined>(undefined);

export const CollegeThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [college, setCollege] = useState<TenantBranding | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const loadCollegeBySlug = useCallback(async (slug: string | null): Promise<TenantBranding | null> => {
    const reqId = ++requestIdRef.current;
    setActiveSlug(slug);
    if (!slug) {
      setCollege(null);
      setError(null);
      setLoading(false);
      applyTenantTheme(null);
      return null;
    }

    if (!isSupabaseConfigured) {
      setError('Supabase environment variables are not configured.');
      setLoading(false);
      return null;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: rpcErr } = await supabase.rpc('get_college_branding', {
        p_slug: slug,
      });

      if (reqId !== requestIdRef.current) return null;

      if (rpcErr) {
        setError(rpcErr.message);
        setCollege(null);
        return null;
      }

      const row = (Array.isArray(data) ? data[0] : data) as CollegeRow | undefined;
      if (!row) {
        setError('Institution not found');
        setCollege(null);
        return null;
      }

      const branding = normalizeCollegeBranding(row);
      try {
        sessionStorage.setItem('cos_last_slug', branding.slug);
      } catch {
        // ignore storage errors
      }
      setCollege(branding);
      applyTenantTheme(branding);
      return branding;
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const refreshCollegeSilent = useCallback(async (): Promise<TenantBranding | null> => {
    if (!activeSlug || !isSupabaseConfigured) return null;
    const { data } = await supabase.rpc('get_college_branding', { p_slug: activeSlug });
    const row = (Array.isArray(data) ? data[0] : data) as CollegeRow | undefined;
    if (row) {
      const branding = normalizeCollegeBranding(row);
      setCollege(branding);
      applyTenantTheme(branding);
      return branding;
    }
    return null;
  }, [activeSlug]);

  const loadCollegeById = useCallback(async (collegeId: string | null): Promise<TenantBranding | null> => {
    if (!collegeId || !isSupabaseConfigured) return null;
    setLoading(true);
    try {
      const { data, error: qErr } = await supabase
        .from('colleges')
        .select('id, slug, name, short_name, tagline, logo_url, map_image_url, status, theme_config')
        .eq('id', collegeId)
        .maybeSingle();

      if (qErr || !data) return null;
      const branding = normalizeCollegeBranding(data as CollegeRow);
      setActiveSlug(branding.slug);
      setCollege(branding);
      applyTenantTheme(branding);
      return branding;
    } finally {
      setLoading(false);
    }
  }, []);

  const setLivePreviewCollege = useCallback((branding: TenantBranding | null) => {
    setCollege(branding);
    applyTenantTheme(branding);
  }, []);

  useEffect(() => {
    applyTenantTheme(college);
  }, [college]);

  return (
    <CollegeThemeContext.Provider
      value={{
        college,
        tenant: college,
        loading,
        error,
        loadCollegeBySlug,
        loadTenantBySlug: loadCollegeBySlug,
        loadCollegeById,
        setLivePreviewCollege,
        setLivePreviewTenant: setLivePreviewCollege,
        refreshCollege: refreshCollegeSilent,
        refreshTenant: refreshCollegeSilent,
      }}
    >
      {children}
    </CollegeThemeContext.Provider>
  );
};

export function useCollegeTheme(): CollegeThemeContextValue {
  const ctx = useContext(CollegeThemeContext);
  if (!ctx) throw new Error('useCollegeTheme must be used inside CollegeThemeProvider');
  return ctx;
}
