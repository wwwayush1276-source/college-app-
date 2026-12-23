/**
 * CampusOS — Multi-Tenant 10,000+ Student Seeder (scripts/seed_10k.mjs)
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed_10k.mjs
 *   (Also reads .env / .env.local automatically if present)
 *   Pass --each-10k to seed 10,000 students in EVERY college (30,000 total).
 */

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile(filename) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile('.env');
loadEnvFile('.env.local');

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
const EACH_10K = process.argv.includes('--each-10k');
const CHUNK_SIZE = 500;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error(
    'Missing required environment variables: SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.\n' +
      'Never expose SUPABASE_SERVICE_ROLE_KEY in VITE_* variables.'
  );
  process.exit(1);
}

if (!DEMO_PASSWORD || !DEMO_PASSWORD.trim()) {
  console.error(
    'Missing required environment variable: DEMO_PASSWORD.\n' +
      'Set DEMO_PASSWORD (dev-only password) before running scripts/seed_10k.mjs.'
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const COLLEGES = [
  {
    slug: 'aether-tech',
    name: 'Aether Institute of Technology',
    short_name: 'AETHER TECH',
    tagline: 'Engineering Tomorrow at Hyperscale',
    status: 'active',
    studentTarget: 10000,
    branches: ['Computer Science', 'Artificial Intelligence', 'Robotics', 'Cybersecurity', 'Data Science', 'Electrical Engineering'],
    codePrefix: 'AIT',
    domain: 'aether.edu',
    theme_config: {
      layout_preset: 'modern_dark',
      font_pairing: 'jakarta_mono',
      palette: {
        primary: '#6366f1',
        secondary: '#10b981',
        accent: '#38bdf8',
        background: '#0b1120',
        surface: '#111827',
        surfaceMuted: '#1e293b',
        text: '#f8fafc',
        textMuted: '#94a3b8',
        border: '#1e293b',
      },
    },
    demoUsers: {
      admin: { full_name: 'Dr. Marcus Chen', email: 'admin@aether.edu', dept: 'Administration' },
      faculty: { full_name: 'Prof. Elena Rostova', email: 'faculty@aether.edu', dept: 'Computer Science' },
      student: { full_name: 'Rohan Mehta', email: 'student@aether.edu', branch: 'Computer Science', roll: 'AIT-2026-00001' },
    },
  },
  {
    slug: 'st-aurelius',
    name: 'St. Aurelius Liberal Arts College',
    short_name: 'ST. AURELIUS',
    tagline: 'Veritas, Disciplina, et Humanitas — Est. 1894',
    status: 'active',
    studentTarget: EACH_10K ? 10000 : 1000,
    branches: ['Classical Studies', 'Philosophy & Ethics', 'Literature', 'History', 'Fine Arts', 'Economics'],
    codePrefix: 'SAL',
    domain: 'aurelius.edu',
    theme_config: {
      layout_preset: 'classic_academic',
      font_pairing: 'merriweather_source',
      palette: {
        primary: '#7f1d1d',
        secondary: '#b45309',
        accent: '#1e3a8a',
        background: '#faf7f0',
        surface: '#ffffff',
        surfaceMuted: '#f3ede0',
        text: '#1c1917',
        textMuted: '#57534e',
        border: '#e5dcc8',
      },
    },
    demoUsers: {
      admin: { full_name: 'Dean Eleanor Whitmore', email: 'admin@aurelius.edu', dept: 'Administration' },
      faculty: { full_name: 'Prof. Julian Sterling', email: 'faculty@aurelius.edu', dept: 'Classical Studies' },
      student: { full_name: 'Clara Montgomery', email: 'student@aurelius.edu', branch: 'Philosophy & Ethics', roll: 'SAL-2026-00001' },
    },
  },
  {
    slug: 'nordic-design',
    name: 'Nordic Design & Systems University',
    short_name: 'NORDIC U',
    tagline: 'Clarity Through Form, Data & Sustainable Craft',
    status: 'active',
    studentTarget: EACH_10K ? 10000 : 1000,
    branches: ['Industrial Design', 'Human-Computer Interaction', 'Sustainable Architecture', 'Systems Engineering'],
    codePrefix: 'NDU',
    domain: 'nordic.edu',
    theme_config: {
      layout_preset: 'minimalist_light',
      font_pairing: 'dm_sans_inter',
      palette: {
        primary: '#2563eb',
        secondary: '#0d9488',
        accent: '#0284c7',
        background: '#f8fafc',
        surface: '#ffffff',
        surfaceMuted: '#f1f5f9',
        text: '#0f172a',
        textMuted: '#64748b',
        border: '#e2e8f0',
      },
    },
    demoUsers: {
      admin: { full_name: 'Freja Lindqvist', email: 'admin@nordic.edu', dept: 'Administration' },
      faculty: { full_name: 'Prof. Henrik Solberg', email: 'faculty@nordic.edu', dept: 'Industrial Design' },
      student: { full_name: 'Soren Lindholm', email: 'student@nordic.edu', branch: 'Industrial Design', roll: 'NDU-2026-00001' },
    },
  },
];

const FIRST_NAMES = [
  'Aarav', 'Liam', 'Maya', 'Zara', 'Noah', 'Priya', 'Ethan', 'Chloe', 'Lucas', 'Ananya',
  'Mateo', 'Sofia', 'Kiran', 'Hannah', 'Dev', 'Nadia', 'Arjun', 'Elena', 'Caleb', 'Tessa',
  'Julian', 'Beatrice', 'Oliver', 'Grace', 'Theodore', 'Clara', 'Sebastian', 'Evangeline', 'Henry', 'Amara',
];

const LAST_NAMES = [
  'Sharma', 'Patel', 'Kim', 'Alvarez', 'Nguyen', 'Kowalski', 'Mensah', 'Sato', 'Bennett', 'Singh',
  'Haddad', 'Rossi', 'Muller', 'Park', 'Torres', 'Das', 'Wright', 'Ibrahim', 'Zhao', 'Ashford',
  'Whitmore', 'Sterling', 'Beaumont', 'Hawthorne', 'Sinclair', 'Mercer', 'Lindholm', 'Solberg', 'Bergstrom', 'Dahl',
];

const FEE_STATUSES = ['paid', 'paid', 'paid', 'partial', 'pending', 'overdue'];
const STUDENT_STATUSES = ['active', 'active', 'active', 'active', 'probation', 'graduated', 'leave'];

async function ensureAuthUser({ email, password, full_name, college_id, role, department }) {
  const normalizedEmail = email.toLowerCase();
  const { data: created, error } = await supabase.auth.admin.createUser({
    email: normalizedEmail,
    password,
    email_confirm: true,
    app_metadata: { college_id, tenant_id: college_id, role },
    user_metadata: { full_name },
  });

  let userId = created?.user?.id;

  if (error) {
    // Look up existing user if already seeded
    const { data: listData, error: listErr } = await supabase.auth.admin.listUsers({ perPage: 200 });
    if (listErr) throw listErr;
    const found = listData.users.find((u) => u.email?.toLowerCase() === normalizedEmail);
    if (!found) throw error;
    userId = found.id;
    await supabase.auth.admin.updateUserById(userId, {
      app_metadata: { college_id, tenant_id: college_id, role },
    });
  }

  const { error: profErr } = await supabase.from('profiles').upsert(
    {
      id: userId,
      college_id,
      role,
      full_name,
      email: normalizedEmail,
      department,
    },
    { onConflict: 'id' }
  );
  if (profErr) throw profErr;

  return userId;
}

async function seed() {
  console.log('Starting CampusOS Phase 1 seeder...');
  const tStart = Date.now();

  // 1. Seed Platform Super Admin
  const superAdminId = await ensureAuthUser({
    email: 'superadmin@campusos.dev',
    password: DEMO_PASSWORD,
    full_name: 'Aria Vance (Platform Ops)',
    college_id: null,
    role: 'super_admin',
    department: 'Platform',
  });
  console.log('✓ Super Admin ready:', superAdminId);

  // 2. Seed each college + demo users + 500-row chunked students
  for (const col of COLLEGES) {
    const { data: collegeRow, error: colErr } = await supabase
      .from('colleges')
      .upsert(
        {
          slug: col.slug,
          name: col.name,
          short_name: col.short_name,
          tagline: col.tagline,
          status: col.status,
          theme_config: col.theme_config,
        },
        { onConflict: 'slug' }
      )
      .select()
      .single();

    if (colErr || !collegeRow) throw colErr;
    const collegeId = collegeRow.id;
    console.log(`\n🏫 Seeded college: ${col.name} (${col.slug}) [${col.theme_config.layout_preset}]`);

    // Demo users for this college
    const adminUid = await ensureAuthUser({
      email: col.demoUsers.admin.email,
      password: DEMO_PASSWORD,
      full_name: col.demoUsers.admin.full_name,
      college_id: collegeId,
      role: 'college_admin',
      department: col.demoUsers.admin.dept,
    });

    const facultyUid = await ensureAuthUser({
      email: col.demoUsers.faculty.email,
      password: DEMO_PASSWORD,
      full_name: col.demoUsers.faculty.full_name,
      college_id: collegeId,
      role: 'faculty',
      department: col.demoUsers.faculty.dept,
    });

    const studentUid = await ensureAuthUser({
      email: col.demoUsers.student.email,
      password: DEMO_PASSWORD,
      full_name: col.demoUsers.student.full_name,
      college_id: collegeId,
      role: 'student',
      department: col.demoUsers.student.branch,
    });

    // Primary login-linked demo student row
    const { data: primaryStu, error: primErr } = await supabase
      .from('students')
      .upsert(
        {
          college_id: collegeId,
          user_id: studentUid,
          roll_number: col.demoUsers.student.roll,
          full_name: col.demoUsers.student.full_name,
          email: col.demoUsers.student.email,
          branch: col.demoUsers.student.branch,
          semester: 5,
          enrollment_year: 2024,
          cgpa: 3.88,
          attendance_pct: 94.5,
          fee_status: 'paid',
          status: 'active',
        },
        { onConflict: 'college_id,roll_number' }
      )
      .select()
      .single();
    if (primErr) throw primErr;

    // Batch-insert students in chunks of 500
    let insertedTotal = 0;
    for (let offset = 0; offset < col.studentTarget; offset += CHUNK_SIZE) {
      const count = Math.min(CHUNK_SIZE, col.studentTarget - offset);
      const batch = [];

      for (let j = 0; j < count; j++) {
        const idx = offset + j + 1;
        const first = FIRST_NAMES[idx % FIRST_NAMES.length];
        const last = LAST_NAMES[Math.floor(idx / FIRST_NAMES.length) % LAST_NAMES.length];
        const year = 2022 + (idx % 5);
        const branch = col.branches[idx % col.branches.length];
        const semester = 1 + (idx % 8);
        const cgpa = Number((2.15 + ((idx * 7) % 185) / 100).toFixed(2));
        const attendancePct = Number((68 + ((idx * 13) % 3200) / 100).toFixed(2));

        batch.push({
          college_id: collegeId,
          roll_number: `${col.codePrefix}-${year}-${String(idx + 100).padStart(5, '0')}`,
          full_name: `${first} ${last} #${idx}`,
          email: `stu.${col.codePrefix.toLowerCase()}.${idx}@${col.domain}`,
          branch,
          semester,
          enrollment_year: year,
          cgpa: Math.min(4.0, cgpa),
          attendance_pct: Math.min(100.0, attendancePct),
          fee_status: FEE_STATUSES[idx % FEE_STATUSES.length],
          status: STUDENT_STATUSES[idx % STUDENT_STATUSES.length],
        });
      }

      const { error: batchErr } = await supabase
        .from('students')
        .upsert(batch, { onConflict: 'college_id,roll_number', ignoreDuplicates: true });

      if (batchErr) throw batchErr;
      insertedTotal += batch.length;
      process.stdout.write(`  -> ${col.slug}: ${insertedTotal}/${col.studentTarget} students seeded...\r`);
    }
    console.log(`  ✓ ${col.slug}: ${insertedTotal} students batch-inserted in ${CHUNK_SIZE}-row chunks.`);

    // Seed sample courses, enrollment, attendance log, notice, contact, map pin & audit log
    const { data: courseRow } = await supabase
      .from('courses')
      .upsert(
        {
          college_id: collegeId,
          code: `${col.codePrefix}-401`,
          title: `${col.branches[0]} Capstone & Systems`,
          branch: col.branches[0],
          semester: 5,
          credits: 4,
          faculty_id: facultyUid,
          room: 'Main Hall 301',
          description: 'Core upper-division seminar and applied studio.',
        },
        { onConflict: 'college_id,code' }
      )
      .select()
      .single();

    if (courseRow && primaryStu) {
      await supabase
        .from('enrollments')
        .upsert(
          { college_id: collegeId, course_id: courseRow.id, student_id: primaryStu.id },
          { onConflict: 'college_id,course_id,student_id', ignoreDuplicates: true }
        );

      await supabase.from('attendance_logs').upsert(
        {
          college_id: collegeId,
          course_id: courseRow.id,
          student_id: primaryStu.id,
          session_date: new Date().toISOString().slice(0, 10),
          status: 'present',
          marked_by: facultyUid,
        },
        { onConflict: 'college_id,course_id,student_id,session_date', ignoreDuplicates: true }
      );
    }

    await supabase.from('notices').insert([
      {
        college_id: collegeId,
        kind: 'notice',
        title: `${col.short_name} Semester Registration & Orientation`,
        body: 'Verify course enrollments and academic calendar milestones via your CampusOS portal.',
        category: 'Academics',
        is_pinned: true,
        created_by: adminUid,
        author_name: col.demoUsers.admin.full_name,
      },
      {
        college_id: collegeId,
        kind: 'event',
        title: `${col.short_name} Annual Innovation & Research Showcase`,
        body: 'Open campus symposium featuring faculty keynotes and student demonstrations.',
        category: 'Campus Event',
        event_date: new Date(Date.now() + 7 * 86400000).toISOString(),
        location: 'Central Auditorium',
        is_pinned: true,
        created_by: facultyUid,
        author_name: col.demoUsers.faculty.full_name,
      },
    ]);

    await supabase.from('important_contacts').insert({
      college_id: collegeId,
      label: '24/7 Campus Security & Medical Dispatch',
      department_or_role: 'Emergency Response',
      phone: '+1-800-555-0911',
      email: `security@${col.domain}`,
      office_location: 'Main Gate Pavilion',
      hours: '24 Hours',
      is_emergency: true,
      sort_order: 1,
    });

    await supabase.from('campus_map_pins').insert([
      {
        college_id: collegeId,
        name: 'Central Academic Hall',
        building_code: `${col.codePrefix}-01`,
        category: 'academic',
        x_percent: 34.0,
        y_percent: 38.0,
        description: 'Primary lecture theaters, seminar pods, and faculty offices.',
        hours: '07:00 - 22:00',
        departments: col.branches.slice(0, 2).join(', '),
      },
      {
        college_id: collegeId,
        name: 'Innovation Library & Registrar',
        building_code: 'LIB-01',
        category: 'admin',
        x_percent: 60.0,
        y_percent: 54.0,
        description: '24/7 study commons, archives, and Office of the Registrar.',
        hours: '24 Hours',
        departments: 'Administration, Library',
      },
    ]);

    await supabase.from('audit_logs').insert({
      college_id: collegeId,
      actor_user_id: adminUid,
      actor_email: col.demoUsers.admin.email,
      actor_role: 'college_admin',
      action: 'SEED_BATCH_IMPORT',
      target_type: 'students',
      severity: 'info',
      metadata: { seeded_students: col.studentTarget, chunk_size: CHUNK_SIZE },
    });
  }

  const seconds = ((Date.now() - tStart) / 1000).toFixed(1);
  console.log(`\n✅ CampusOS Phase 1 seeding completed in ${seconds}s.`);
}

seed().catch((err) => {
  console.error('❌ Seeding failed:', err);
  process.exit(1);
});
