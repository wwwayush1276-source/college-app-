import React from 'react';
import { GraduationCap } from 'lucide-react';
import type { TenantBranding } from '../types/domain';

export const BrandMark: React.FC<{
  tenant: Pick<TenantBranding, 'name' | 'short_name' | 'logo_url' | 'palette'>;
  size?: 'sm' | 'md' | 'lg';
}> = ({ tenant, size = 'md' }) => {
  const dims = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';
  const iconDims = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';

  if (tenant.logo_url) {
    return (
      <img
        src={tenant.logo_url}
        alt={`${tenant.name} crest`}
        className={`${dims} rounded-xl object-cover border cos-border shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-xl flex items-center justify-center shrink-0 font-bold cos-on-primary shadow-sm`}
      style={{
        background: `linear-gradient(135deg, ${tenant.palette.primary}, ${tenant.palette.secondary})`,
      }}
    >
      <GraduationCap className={iconDims} />
    </div>
  );
};
