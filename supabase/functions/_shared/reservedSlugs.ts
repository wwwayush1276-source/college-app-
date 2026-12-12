export const RESERVED_SLUGS = [
  'admin',
  'student',
  'faculty',
  'c',
  'platform-admin',
  'login',
  'api',
  'assets',
  'dashboard',
] as const;

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.includes(slug.trim().toLowerCase() as (typeof RESERVED_SLUGS)[number]);
}
