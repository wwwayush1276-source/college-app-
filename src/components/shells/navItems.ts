import {
  BookOpen,
  CalendarClock,
  CheckSquare,
  CreditCard,
  FileText,
  FolderOpen,
  KeyRound,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Palette,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { AppRole } from '../../types/domain';

export interface NavItemConfig {
  path: string;
  label: string;
  icon: LucideIcon;
  roles: AppRole[];
  group: 'core' | 'campus' | 'admin';
}

export const TENANT_NAV_ITEMS: NavItemConfig[] = [
  { path: 'dashboard', label: 'Overview', icon: LayoutDashboard, roles: ['student', 'faculty', 'college_admin'], group: 'core' },
  { path: 'students', label: 'Students', icon: Users, roles: ['college_admin', 'faculty'], group: 'core' },
  { path: 'courses', label: 'Courses', icon: BookOpen, roles: ['college_admin', 'faculty', 'student'], group: 'core' },
  { path: 'attendance', label: 'Attendance', icon: CheckSquare, roles: ['college_admin', 'faculty', 'student'], group: 'core' },
  { path: 'grades', label: 'Grades & GPA', icon: FileText, roles: ['college_admin', 'faculty', 'student'], group: 'core' },
  { path: 'timetable', label: 'Timetable', icon: CalendarClock, roles: ['college_admin', 'faculty', 'student'], group: 'core' },
  { path: 'fees', label: 'Fees & Billing', icon: CreditCard, roles: ['college_admin', 'student'], group: 'core' },
  { path: 'notices-events', label: 'Notices & Events', icon: Megaphone, roles: ['college_admin', 'faculty', 'student'], group: 'campus' },
  { path: 'campus-content', label: 'Campus Content', icon: FolderOpen, roles: ['college_admin', 'faculty', 'student'], group: 'campus' },
  { path: 'campus-map', label: 'Campus Map', icon: MapPin, roles: ['college_admin', 'faculty', 'student'], group: 'campus' },
  { path: 'settings', label: 'Account & Password', icon: KeyRound, roles: ['college_admin', 'faculty', 'student'], group: 'core' },
  { path: 'brand-studio', label: 'Brand Studio', icon: Palette, roles: ['college_admin'], group: 'admin' },
  { path: 'audit-logs', label: 'Audit Logs', icon: ShieldCheck, roles: ['college_admin'], group: 'admin' },
];
