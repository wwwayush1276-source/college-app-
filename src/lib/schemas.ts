import { z } from 'zod';

export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Enter a valid 6-digit hex color (#RRGGBB)');

export const BrandingFormSchema = z.object({
  name: z.string().trim().min(2, 'College name is required').max(120),
  short_name: z.string().trim().min(2, 'Short name is required').max(24),
  tagline: z.string().trim().max(180),
  logo_url: z.string().url('Must be a valid URL').max(500).nullable().or(z.literal('')),
  map_image_url: z.string().url('Must be a valid URL').max(500).nullable().or(z.literal('')),
  layout_preset: z.enum(['modern_dark', 'classic_academic', 'minimalist_light', 'edtech_pw']),
  font_pairing: z.enum(['jakarta_mono', 'merriweather_source', 'dm_sans_inter']),
  palette: z.object({
    primary: HexColorSchema,
    secondary: HexColorSchema,
    accent: HexColorSchema,
    background: HexColorSchema,
    surface: HexColorSchema,
    surfaceMuted: HexColorSchema,
    text: HexColorSchema,
    textMuted: HexColorSchema,
    border: HexColorSchema,
  }),
});

export const StudentCsvRowSchema = z.object({
  roll_number: z.string().trim().min(3).max(32),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  branch: z.string().trim().min(2).max(80),
  semester: z.coerce.number().int().min(1).max(12).default(1),
  enrollment_year: z.coerce.number().int().min(1990).max(2100).default(2026),
  cgpa: z.coerce.number().min(0).max(4).default(0),
  attendance_pct: z.coerce.number().min(0).max(100).default(100),
  fee_status: z.enum(['paid', 'pending', 'partial', 'overdue']).default('paid'),
  status: z.enum(['active', 'probation', 'graduated', 'leave']).default('active'),
  phone: z.string().trim().max(32).optional(),
  guardian_name: z.string().trim().max(120).optional(),
});

export const CreateStudentSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(72).optional().or(z.literal('')),
  roll_number: z.string().trim().min(3).max(32),
  branch: z.string().trim().min(2).max(80),
  enrollment_year: z.coerce.number().int().min(1990).max(2100),
  semester: z.coerce.number().int().min(1).max(12),
  create_login: z.boolean(),
});

export const EditStudentSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name required').max(120),
  branch: z.string().trim().min(2, 'Branch required').max(80),
  semester: z.coerce.number().int().min(1).max(12),
  cgpa: z.coerce.number().min(0).max(4),
  attendance_pct: z.coerce.number().min(0).max(100),
  fee_status: z.enum(['paid', 'pending', 'partial', 'overdue']),
  status: z.enum(['active', 'probation', 'graduated', 'leave']),
});

export const CourseFormSchema = z.object({
  code: z.string().trim().min(2).max(24),
  title: z.string().trim().min(2).max(140),
  branch: z.string().trim().min(2).max(80),
  credits: z.coerce.number().int().min(1).max(8),
  semester: z.coerce.number().int().min(1).max(12),
  faculty_id: z.string().uuid().nullable().or(z.literal('')),
  room: z.string().trim().max(60).optional(),
  description: z.string().trim().max(500).optional(),
});

export const GradeFormSchema = z.object({
  course_id: z.string().uuid(),
  student_id: z.string().uuid(),
  assessment_title: z.string().trim().min(2).max(100),
  score: z.coerce.number().min(0).max(100),
  max_score: z.coerce.number().min(1).max(1000).default(100),
});

export const NoticeEventFormSchema = z.object({
  kind: z.enum(['announcement', 'notice', 'event', 'important_info']),
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(3).max(4000),
  category: z.string().trim().min(2).max(48),
  event_date: z.string().optional().nullable(),
  location: z.string().trim().max(120).optional().nullable(),
  is_pinned: z.boolean().default(false),
});

export const MapPinFormSchema = z.object({
  name: z.string().trim().min(2).max(100),
  building_code: z.string().trim().min(1).max(16),
  category: z.enum(['academic', 'lab', 'hostel', 'admin', 'cafeteria', 'auditorium', 'medical', 'sports']),
  x_percent: z.coerce.number().min(0).max(100),
  y_percent: z.coerce.number().min(0).max(100),
  description: z.string().trim().max(400),
  hours: z.string().trim().min(2).max(80),
  departments: z.string().trim().max(160).optional().nullable(),
});

export const CampusCenterSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  zoom: z.coerce.number().int().min(1).max(22),
});

export const CampusMarkerSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(2, 'Building name must be at least 2 characters').max(120),
  category: z.enum(['Academic', 'Hostel', 'Dining', 'Admin', 'Emergency']),
  description: z.string().trim().max(500).default(''),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const CampusZoneSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(2, 'Zone name must be at least 2 characters').max(120),
  color: HexColorSchema,
  category: z.string().trim().min(2).max(60),
  paths: z
    .array(
      z.object({
        lat: z.coerce.number().min(-90).max(90),
        lng: z.coerce.number().min(-180).max(180),
      })
    )
    .min(3, 'Polygon zone needs at least 3 points'),
});

export const CampusMapSaveSchema = z.object({
  campus_center: CampusCenterSchema,
  map_markers: z.array(CampusMarkerSchema).max(250),
  map_zones: z.array(CampusZoneSchema).max(100),
});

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

export const CollegeSlugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens')
  .min(2)
  .max(48)
  .refine(
    (s) => !RESERVED_SLUGS.includes(s.toLowerCase() as (typeof RESERVED_SLUGS)[number]),
    (s) => ({ message: `Slug "${s}" is reserved by the platform. Please choose a different college slug.` })
  );

export const OnboardCollegeSchema = z.object({
  slug: CollegeSlugSchema,
  name: z.string().trim().min(2).max(120),
  short_name: z.string().trim().min(2).max(24),
  tagline: z.string().trim().max(180),
  layout_preset: z.enum(['modern_dark', 'classic_academic', 'minimalist_light', 'edtech_pw']),
  font_pairing: z.enum(['jakarta_mono', 'merriweather_source', 'dm_sans_inter']),
  admin_name: z.string().trim().min(2).max(120),
  admin_email: z.string().trim().email().max(160),
  admin_password: z.string().min(8).max(72),
});

export const RequestCollegeSchema = z.object({
  college_name: z.string().trim().min(2).max(120),
  slug: CollegeSlugSchema,
  short_name: z.string().trim().min(2).max(24),
  tagline: z.string().trim().max(180).default('Unified Campus Operating System'),
  layout_preset: z.enum(['modern_dark', 'classic_academic', 'minimalist_light', 'edtech_pw']),
  font_pairing: z.enum(['jakarta_mono', 'merriweather_source', 'dm_sans_inter']),
  requester_name: z.string().trim().min(2).max(120),
  requester_email: z.string().trim().email().max(160),
  notes: z.string().trim().max(500).optional(),
  website: z.string().optional(),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160),
});

export const PasswordUpdateSchema = z
  .object({
    password: z
      .string()
      .min(10, 'Password must be at least 10 characters')
      .max(72, 'Password must be 72 characters or fewer'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const ChangePasswordWithCurrentSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Current password is required')
      .max(72, 'Password must be 72 characters or fewer'),
    password: z
      .string()
      .min(10, 'New password must be at least 10 characters')
      .max(72, 'Password must be 72 characters or fewer'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((v) => v.password !== v.currentPassword, {
    message: 'New password must be different from current password',
    path: ['password'],
  });

export function scoreToGrade(score: number): { letter: string; points: number } {
  if (score >= 95) return { letter: 'A+', points: 4.0 };
  if (score >= 90) return { letter: 'A', points: 4.0 };
  if (score >= 85) return { letter: 'A-', points: 3.7 };
  if (score >= 80) return { letter: 'B+', points: 3.3 };
  if (score >= 75) return { letter: 'B', points: 3.0 };
  if (score >= 70) return { letter: 'B-', points: 2.7 };
  if (score >= 65) return { letter: 'C+', points: 2.3 };
  if (score >= 60) return { letter: 'C', points: 2.0 };
  if (score >= 55) return { letter: 'C-', points: 1.7 };
  if (score >= 50) return { letter: 'D', points: 1.0 };
  return { letter: 'F', points: 0.0 };
}
