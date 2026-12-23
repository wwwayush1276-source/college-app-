const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatInrFromCents(cents: number, wholeRupees = false): string {
  const rupees = Number(cents || 0) / 100;
  return wholeRupees ? inrWholeFormatter.format(rupees) : inrFormatter.format(rupees);
}

export function formatInrFromRupees(rupees: number, wholeRupees = false): string {
  const amount = Number(rupees || 0);
  return wholeRupees ? inrWholeFormatter.format(amount) : inrFormatter.format(amount);
}

const istPartsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Formats an ISO timestamp in IST as "23 Dec 2026, 11:49".
 */
export function formatIstDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = istPartsFormatter.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${pick('day')} ${pick('month')} ${pick('year')}, ${pick('hour')}:${pick('minute')}`;
}

const AUDIT_EVENT_LABELS: Record<string, string> = {
  AUTH_LOGIN_SUCCESS: 'Signed in',
  AUTH_LOGIN_FAILED: 'Sign-in failed',
  SECURITY_CROSS_TENANT_LOGIN_ATTEMPT: 'Login attempt from a different college',
  TENANT_ONBOARDED: 'College onboarded',
  TENANT_SUSPENDED: 'College suspended',
  TENANT_REACTIVATED: 'College reactivated',
  TENANT_DELETED: 'College deleted',
  TENANTS_BULK_CLEARED: 'All registrations cleared',
  STUDENT_CREATED: 'Student enrolled',
  STUDENT_UPDATED: 'Student record updated',
  STUDENT_DELETED: 'Student removed',
  FACULTY_CREATED: 'Faculty account created',
  CSV_BULK_IMPORT: 'Students imported from CSV',
  COURSE_CREATED: 'Course created',
  STUDENT_ENROLLED: 'Student added to course',
  ATTENDANCE_MARKED: 'Attendance marked',
  ATTENDANCE_BATCH_MARKED: 'Class attendance recorded',
  ATTENDANCE_NUDGE_REQUESTED: 'Attendance advice requested',
  GRADE_RECORDED: 'Grade recorded',
  FEE_INVOICE_CREATED: 'Fee invoice issued',
  FEE_MARKED_PAID: 'Fee invoice marked paid',
  NOTICE_EVENT_PUBLISHED: 'Notice or event published',
  NOTICE_BROADCAST: 'Announcement published',
  CAMPUS_CONTENT_UPLOADED: 'Campus resource uploaded',
  CAMPUS_MAP_UPDATED: 'Campus map updated',
  BRAND_UPDATED: 'College branding updated',
  SEED_BATCH_IMPORT: 'Sample batch imported',
};

export function formatAuditAction(action: string): string {
  const mapped = AUDIT_EVENT_LABELS[action];
  if (mapped) return mapped;
  return action
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
}
