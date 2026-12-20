export type LayoutPreset = 'modern_dark' | 'classic_academic' | 'minimalist_light' | 'edtech_pw';
export type FontPairing = 'jakarta_mono' | 'merriweather_source' | 'dm_sans_inter';
export type TenantStatus = 'active' | 'suspended';
export type AppRole = 'student' | 'faculty' | 'college_admin' | 'super_admin';
export type StudentStatus = 'active' | 'probation' | 'graduated' | 'leave';
export type FeeStatus = 'paid' | 'pending' | 'partial' | 'overdue';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type SlotKind = 'lecture' | 'lab' | 'seminar' | 'tutorial';
export type NoticeKind = 'announcement' | 'notice' | 'event' | 'important_info';
export type ContentCategory = 'handbook' | 'gallery' | 'brochure' | 'course_resource' | 'policy';
export type MapPinCategory =
  | 'academic'
  | 'lab'
  | 'hostel'
  | 'admin'
  | 'cafeteria'
  | 'auditorium'
  | 'medical'
  | 'sports';
export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface ThemePalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  surfaceMuted: string;
  text: string;
  textMuted: string;
  border: string;
}

export interface ThemeConfig {
  layout_preset: LayoutPreset;
  font_pairing: FontPairing;
  palette: ThemePalette;
}

export interface CollegeRow {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  tagline: string;
  logo_url: string | null;
  map_image_url?: string | null;
  status: TenantStatus;
  theme_config: ThemeConfig;
}

export interface TenantBranding {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  tagline: string;
  logo_url: string | null;
  map_image_url?: string | null;
  layout_preset: LayoutPreset;
  font_pairing: FontPairing;
  palette: ThemePalette;
  status: TenantStatus;
}

export function normalizeCollegeBranding(row: CollegeRow): TenantBranding {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    short_name: row.short_name,
    tagline: row.tagline,
    logo_url: row.logo_url,
    map_image_url: row.map_image_url ?? null,
    status: row.status,
    layout_preset: row.theme_config.layout_preset,
    font_pairing: row.theme_config.font_pairing,
    palette: row.theme_config.palette,
  };
}

export interface UserProfile {
  id: string;
  college_id: string | null;
  role: AppRole;
  full_name: string;
  email: string;
  department: string | null;
  avatar_url: string | null;
}

export interface StudentRecord {
  id: string;
  college_id: string;
  user_id: string | null;
  roll_number: string;
  full_name: string;
  email: string;
  branch: string;
  semester: number;
  enrollment_year: number;
  cgpa: number;
  attendance_pct: number;
  fee_status: FeeStatus;
  status: StudentStatus;
  phone?: string | null;
  guardian_name?: string | null;
  created_at: string;
}

export interface CourseRecord {
  id: string;
  college_id: string;
  code: string;
  title: string;
  branch: string;
  credits: number;
  semester: number;
  faculty_id: string | null;
  room: string | null;
  description: string | null;
  faculty?: { full_name: string; email: string } | null;
}

export interface TimetableSlot {
  id: string;
  college_id: string;
  course_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string;
  slot_type: SlotKind;
  courses?: { code: string; title: string; branch: string } | null;
}

export interface FeeInvoice {
  id: string;
  college_id: string;
  student_id: string;
  title: string;
  term: string;
  amount_cents: number;
  paid_cents: number;
  due_date: string;
  status: FeeStatus;
  paid_at: string | null;
  students?: { full_name: string; roll_number: string } | null;
}

export interface NoticeEvent {
  id: string;
  college_id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  category: string;
  event_date: string | null;
  location: string | null;
  is_pinned: boolean;
  created_by: string | null;
  author_name: string;
  created_at: string;
}

export interface ImportantContact {
  id: string;
  college_id: string;
  label: string;
  department_or_role: string;
  phone: string;
  email: string | null;
  office_location: string | null;
  hours: string | null;
  is_emergency: boolean;
  sort_order: number;
}

export interface CampusContentItem {
  id: string;
  college_id: string;
  title: string;
  description: string | null;
  category: ContentCategory;
  file_path: string;
  mime_type: string;
  file_size_bytes: number;
  uploaded_by: string | null;
  uploader_name: string;
  created_at: string;
}

export interface CampusCenter {
  lat: number;
  lng: number;
  zoom: number;
}

export type CampusMarkerCategory = 'Academic' | 'Hostel' | 'Dining' | 'Admin' | 'Emergency';

export interface CampusMapMarker {
  id: string;
  name: string;
  category: CampusMarkerCategory;
  description: string;
  lat: number;
  lng: number;
}

export interface CampusMapZone {
  id: string;
  name: string;
  color: string;
  category: string;
  paths: Array<{ lat: number; lng: number }>;
}

export interface CampusMapPin {
  id: string;
  college_id: string;
  name: string;
  building_code: string;
  category: MapPinCategory;
  x_percent: number;
  y_percent: number;
  description: string;
  hours: string;
  departments: string | null;
}

export interface AuditLogEntry {
  id: string;
  college_id: string | null;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  severity: AuditSeverity;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface PlatformCollegeStats {
  college_id: string;
  student_count: number;
  faculty_count: number;
  course_count: number;
  audit_count: number;
}
