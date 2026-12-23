import React from 'react';
import { GraduationCap } from 'lucide-react';
import type { TenantBranding } from '../types/domain';

export const BrandMark: React.FC<{
  tenant: Pick<TenantBranding, 'name' | 'short_name' | 'logo_url' | 'palette'>;
  size?: 'sm' | 'md' | 'lg';
}> = ({ tenant, size = 'md' }) => {
  const dims = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  const iconDims = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  if (tenant.logo_url) {
    return (
      <img
        src={tenant.logo_url}
        alt={`${tenant.name} crest`}
        className={`${dims} rounded-md object-cover border cos-border shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-md flex items-center justify-center shrink-0 font-bold cos-on-primary`}
      style={{ backgroundColor: tenant.palette.primary }}
    >
      <GraduationCap className={iconDims} />
    </div>
  );
};
