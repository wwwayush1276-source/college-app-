import React from 'react';
import type { TenantBranding } from '../types/domain';

function getCollegeInitials(name: string, shortName: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['of', 'and', 'the', 'for', 'in'].includes(w.toLowerCase()));
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  const cleanShort = shortName.replace(/[^a-zA-Z0-9]/g, '').trim();
  if (cleanShort.length >= 2) {
    return cleanShort.slice(0, 2).toUpperCase();
  }
  return name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'CO';
}

export const BrandMark: React.FC<{
  tenant: Pick<TenantBranding, 'name' | 'short_name' | 'logo_url' | 'palette'>;
  size?: 'sm' | 'md' | 'lg';
}> = ({ tenant, size = 'md' }) => {
  const dims = size === 'sm' ? 'h-8 w-8 text-xs' : size === 'lg' ? 'h-12 w-12 text-base' : 'h-10 w-10 text-sm';

  if (tenant.logo_url) {
    return (
      <img
        src={tenant.logo_url}
        alt={`${tenant.name} crest`}
        className={`${dims} rounded object-cover border cos-border shrink-0`}
      />
    );
  }

  const initials = getCollegeInitials(tenant.name, tenant.short_name);

  return (
    <div
      aria-hidden="true"
      className={`${dims} rounded flex items-center justify-center shrink-0 font-display font-bold tracking-tight cos-on-primary select-none`}
      style={{ backgroundColor: tenant.palette.primary }}
    >
      {initials}
    </div>
  );
};
