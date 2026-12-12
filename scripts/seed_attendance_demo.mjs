/**
 * CampusOS — Deterministic Attendance Projection Demo Seeder
 *
 * Usage:
 *   node scripts/seed_attendance_demo.mjs
 *   node scripts/seed_attendance_demo.mjs --dry-run
 *   node scripts/seed_attendance_demo.mjs --slug=mmmut-gorakhpur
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
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvFile('.env');
loadEnvFile('.env.local');

const DRY_RUN = process.argv.includes('--dry-run');
const slugArg = process.argv.find((a) => a.startsWith('--slug='))?.split('=')[1] ?? null;

// Deterministic PRNG (Mulberry32 with fixed seed)
function mulberry32(seed) {
  let t = seed >>> 0;
  return function next() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const TERM_START = '2026-09-07'; // Monday
const TERM_END = '2027-01-16';   // Saturday
const TODAY = '2026-12-12';      // Current semester snapshot date

function toIsoDate(d) {
  return d.toISOString().slice(0, 10);
}

function getDatesInRangeByWeekdays(startIso, endIso, weekdays) {
  const result = [];
  const cur = new Date(`${startIso}T00:00:00.000Z`);
  const end = new Date(`${endIso}T00:00:00.000Z`);
  while (cur <= end) {
    const dow = cur.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
    if (weekdays.includes(dow)) {
      result.push(toIsoDate(cur));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return result;
}

function nextDayIso(iso) {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return toIsoDate(d);
}

const COURSES_SPEC = [
  {
    code: 'CS-301',
    title: 'Data Structures & Algorithms',
    branch: 'Computer Science',
    semester: 5,
    credits: 4,
    room: 'LH-101',
    description: 'Trees, graphs, dynamic programming, and amortized complexity.',
    slots: [
      { day_of_week: 1, start_time: '09:00', end_time: '10:00', room: 'LH-101', slot_type: 'lecture' },
      { day_of_week: 2, start_time: '10:00', end_time: '11:00', room: 'LH-101', slot_type: 'lecture' },
      { day_of_week: 4, start_time: '09:00', end_time: '10:00', room: 'TR-202', slot_type: 'tutorial' },
      { day_of_week: 5, start_time: '14:00', end_time: '16:00', room: 'LAB-1', slot_type: 'lab' },
    ],
  },
  {
    code: 'CS-302',
    title: 'Operating Systems',
    branch: 'Computer Science',
    semester: 5,
    credits: 4,
    room: 'LH-102',
    description: 'Processes, scheduling, virtual memory, and file systems.',
    slots: [
      { day_of_week: 1, start_time: '11:00', end_time: '12:00', room: 'LH-102', slot_type: 'lecture' },
      { day_of_week: 3, start_time: '09:00', end_time: '10:00', room: 'LH-102', slot_type: 'lecture' },
      { day_of_week: 5, start_time: '10:00', end_time: '11:00', room: 'LH-102', slot_type: 'lecture' },
      { day_of_week: 6, start_time: '10:00', end_time: '12:00', room: 'LAB-2', slot_type: 'lab' },
    ],
  },
  {
    code: 'CS-303',
    title: 'Database Management Systems',
    branch: 'Computer Science',
    semester: 5,
    credits: 3,
    room: 'LH-103',
    description: 'Relational algebra, indexing, transactions, and query optimization.',
    slots: [
      { day_of_week: 2, start_time: '11:00', end_time: '12:00', room: 'LH-103', slot_type: 'lecture' },
      { day_of_week: 3, start_time: '11:00', end_time: '12:00', room: 'LH-103', slot_type: 'lecture' },
      { day_of_week: 4, start_time: '14:00', end_time: '15:00', room: 'SEM-1', slot_type: 'seminar' },
    ],
  },
  {
    code: 'CS-304',
    title: 'Computer Networks',
    branch: 'Computer Science',
    semester: 5,
    credits: 4,
    room: 'LH-104',
    description: 'TCP/IP stack, routing protocols, congestion control, and network security.',
    slots: [
      { day_of_week: 1, start_time: '14:00', end_time: '15:00', room: 'LH-104', slot_type: 'lecture' },
      { day_of_week: 3, start_time: '14:00', end_time: '15:00', room: 'LH-104', slot_type: 'lecture' },
      { day_of_week: 4, start_time: '11:00', end_time: '12:00', room: 'LH-104', slot_type: 'lecture' },
      { day_of_week: 6, start_time: '09:00', end_time: '10:00', room: 'TR-204', slot_type: 'tutorial' },
    ],
  },
];

const FIRST_NAMES = [
  'Aarav', 'Ananya', 'Vivaan', 'Diya', 'Aditya', 'Isha', 'Rohan', 'Kavya', 'Arjun', 'Meera',
  'Siddharth', 'Priya', 'Karan', 'Neha', 'Rahul', 'Sneha', 'Vikram', 'Pooja', 'Dev', 'Tanvi',
  'Nikhil', 'Riya', 'Harsh', 'Shreya', 'Manish', 'Aditi', 'Pranav', 'Nisha', 'Varun', 'Komal',
  'Yash', 'Sakshi', 'Tushar', 'Payal', 'Gaurav', 'Simran', 'Abhishek', 'Swati', 'Kunal', 'Kritika',
];

const LAST_NAMES = [
  'Verma', 'Sharma', 'Gupta', 'Tiwari', 'Mishra', 'Yadav', 'Singh', 'Pandey', 'Tripathi', 'Srivastava',
  'Dubey', 'Chauhan', 'Patel', 'Agarwal', 'Joshi', 'Saxena', 'Maurya', 'Shukla', 'Rastogi', 'Kulkarni',
];

function buildStudentBuckets(rand) {
  // 40 students:
  // - 24 (60%) comfortably above 80% (84% - 96%)
  // - 10 (25%) between 75% and 80% (76.2% - 79.2%)
  // - 4  (10%) below 75%, recoverable (69% - 73%)
  // - 2  (5%)  below 75%, unrecoverable (<58% current -> max possible <72%)
  const buckets = [];
  for (let i = 0; i < 24; i++) {
    buckets.push({ group: 'above_80', targetPct: 0.84 + rand() * 0.12 });
  }
  for (let i = 0; i < 10; i++) {
    buckets.push({ group: 'between_75_80', targetPct: 0.762 + rand() * 0.03 });
  }
  for (let i = 0; i < 4; i++) {
    buckets.push({ group: 'below_75_recoverable', targetPct: 0.695 + rand() * 0.035 });
  }
  for (let i = 0; i < 2; i++) {
    buckets.push({ group: 'unrecoverable', targetPct: 0.52 + rand() * 0.06 });
  }

  // Deterministic Fisher-Yates shuffle
  for (let i = buckets.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [buckets[i], buckets[j]] = [buckets[j], buckets[i]];
  }
  return buckets;
}

function generateDeterministicData() {
  const rand = mulberry32(20261212);
  const buckets = buildStudentBuckets(rand);

  const courseSchedules = COURSES_SPEC.map((c) => {
    const days = c.slots.map((s) => s.day_of_week);
    const elapsed = getDatesInRangeByWeekdays(TERM_START, TODAY, days);
    const remaining = getDatesInRangeByWeekdays(nextDayIso(TODAY), TERM_END, days);
    return {
      ...c,
      elapsedDates: elapsed,
      remainingCount: remaining.length,
      totalCount: elapsed.length + remaining.length,
    };
  });

  const students = Array.from({ length: 40 }, (_, i) => {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[Math.floor(i / 2) % LAST_NAMES.length];
    const num = String(i + 1).padStart(5, '0');
    return {
      roll_number: `MMMUT-2024-${num}`,
      full_name: `${first} ${last}`,
      email: `cs24.${num.toLowerCase()}@mmmut.ac.in`,
      branch: 'Computer Science',
      semester: 5,
      enrollment_year: 2024,
      cgpa: Number((2.4 + rand() * 1.55).toFixed(2)),
      fee_status: i % 9 === 0 ? 'pending' : i % 6 === 0 ? 'partial' : 'paid',
      status: 'active',
      bucket: buckets[i],
    };
  });

  return { courseSchedules, students, rand };
}

function pickStatusesForCourse({ elapsedDates, remainingCount, totalCount }, bucket, rand) {
  const n = elapsedDates.length;
  let attendedCount = Math.round(n * bucket.targetPct);

  // Enforce strict recovery boundaries
  if (bucket.group === 'unrecoverable') {
    // Ensure even attending 100% of remaining sessions stays strictly < 75%
    const maxAttendedAllowed = Math.floor(0.73 * totalCount) - remainingCount;
    attendedCount = Math.min(attendedCount, Math.max(0, maxAttendedAllowed));
  } else if (bucket.group === 'below_75_recoverable') {
    const minNeededForRecovery = Math.ceil(0.75 * totalCount) - remainingCount;
    const maxBelow75 = Math.floor(0.74 * n);
    attendedCount = Math.max(minNeededForRecovery, Math.min(maxBelow75, attendedCount));
  } else if (bucket.group === 'between_75_80') {
    attendedCount = Math.max(Math.ceil(0.755 * n), Math.min(Math.floor(0.798 * n), attendedCount));
  } else {
    attendedCount = Math.max(Math.ceil(0.82 * n), Math.min(n - 1, attendedCount));
  }

  // Pick which indices are attended deterministically
  const indices = Array.from({ length: n }, (_, idx) => idx);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const attendedSet = new Set(indices.slice(0, attendedCount));

  return elapsedDates.map((session_date, idx) => {
    if (attendedSet.has(idx)) {
      const status = rand() < 0.06 ? 'late' : 'present';
      return { session_date, status };
    }
    // Use 'excused' sparingly only in above_80 so borderline buckets remain exact
    const status = bucket.group === 'above_80' && rand() < 0.15 ? 'excused' : 'absent';
    return { session_date, status };
  });
}

async function run() {
  const { courseSchedules, students, rand } = generateDeterministicData();

  if (DRY_RUN) {
    let logCount = 0;
    const summary = { above_80: 0, between_75_80: 0, below_75_recoverable: 0, unrecoverable: 0 };
    for (const stu of students) {
      let stuAtt = 0;
      let stuElap = 0;
      let stuRem = 0;
      for (const cs of courseSchedules) {
        const entries = pickStatusesForCourse(cs, stu.bucket, rand);
        logCount += entries.length;
        stuElap += entries.length;
        stuRem += cs.remainingCount;
        stuAtt += entries.filter((e) => e.status === 'present' || e.status === 'late').length;
      }
      const pct = (stuAtt / stuElap) * 100;
      const maxPct = ((stuAtt + stuRem) / (stuElap + stuRem)) * 100;
      summary[stu.bucket.group]++;
      if (stu.bucket.group === 'unrecoverable') {
        console.log(`Unrecoverable student: ${stu.roll_number} current=${pct.toFixed(1)}% maxPossible=${maxPct.toFixed(1)}%`);
      }
    }
    console.log('DRY RUN COUNTS:', {
      colleges_updated: 1,
      courses: courseSchedules.length,
      timetable_slots: courseSchedules.reduce((a, c) => a + c.slots.length, 0),
      students: students.length,
      enrollments: students.length * courseSchedules.length,
      attendance_logs: logCount,
      buckets: summary,
    });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment');
  }

  const sb = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Locate existing demo college
  let collegeQuery = sb.from('colleges').select('id, slug, name').order('created_at', { ascending: true }).limit(1);
  if (slugArg) {
    collegeQuery = sb.from('colleges').select('id, slug, name').eq('slug', slugArg).limit(1);
  }
  const { data: collegeRows, error: colFindErr } = await collegeQuery;
  if (colFindErr) throw colFindErr;
  if (!collegeRows || collegeRows.length === 0) {
    throw new Error('No existing demo college found in public.colleges');
  }
  const college = collegeRows[0];

  // Update term_start and term_end
  const { error: termErr } = await sb
    .from('colleges')
    .update({ term_start: TERM_START, term_end: TERM_END })
    .eq('id', college.id);
  if (termErr) {
    throw new Error(`Failed setting term_start/term_end (did you run 0007_add_term_dates_to_colleges.sql?): ${termErr.message}`);
  }

  // Optional faculty profile for marked_by / faculty_id
  const { data: facProfiles } = await sb
    .from('profiles')
    .select('id')
    .eq('college_id', college.id)
    .in('role', ['faculty', 'college_admin'])
    .limit(1);
  const facultyId = facProfiles?.[0]?.id ?? null;

  // 2. Upsert 4 courses
  const coursePayloads = courseSchedules.map((c) => ({
    college_id: college.id,
    code: c.code,
    title: c.title,
    branch: c.branch,
    semester: c.semester,
    credits: c.credits,
    faculty_id: facultyId,
    room: c.room,
    description: c.description,
  }));
  const { data: savedCourses, error: crsErr } = await sb
    .from('courses')
    .upsert(coursePayloads, { onConflict: 'college_id,code' })
    .select('id, code');
  if (crsErr || !savedCourses) throw crsErr;

  const courseIdByCode = new Map(savedCourses.map((c) => [c.code, c.id]));

  // 3. Replace timetable_slots for these 4 courses cleanly
  const courseIds = savedCourses.map((c) => c.id);
  const { error: delSlotErr } = await sb.from('timetable_slots').delete().in('course_id', courseIds);
  if (delSlotErr) throw delSlotErr;

  const slotPayloads = [];
  for (const cs of courseSchedules) {
    const cid = courseIdByCode.get(cs.code);
    for (const s of cs.slots) {
      slotPayloads.push({
        college_id: college.id,
        course_id: cid,
        day_of_week: s.day_of_week,
        start_time: s.start_time,
        end_time: s.end_time,
        room: s.room,
        slot_type: s.slot_type,
      });
    }
  }
  const { error: slotErr } = await sb.from('timetable_slots').insert(slotPayloads);
  if (slotErr) throw slotErr;

  // 4. Compute attendance logs and student percentages, then upsert students
  const studentPayloads = [];
  const studentRecords = [];

  for (const stu of students) {
    const perCourseLogs = [];
    let totalAttended = 0;
    let totalElapsed = 0;

    for (const cs of courseSchedules) {
      const entries = pickStatusesForCourse(cs, stu.bucket, rand);
      perCourseLogs.push({ courseId: courseIdByCode.get(cs.code), entries });
      totalElapsed += entries.length;
      totalAttended += entries.filter((e) => e.status === 'present' || e.status === 'late').length;
    }

    const attendancePct = Number(((totalAttended / totalElapsed) * 100).toFixed(2));
    studentPayloads.push({
      college_id: college.id,
      roll_number: stu.roll_number,
      full_name: stu.full_name,
      email: stu.email,
      branch: stu.branch,
      semester: stu.semester,
      enrollment_year: stu.enrollment_year,
      cgpa: stu.cgpa,
      attendance_pct: attendancePct,
      fee_status: stu.fee_status,
      status: stu.status,
    });
    studentRecords.push({ roll_number: stu.roll_number, perCourseLogs, bucket: stu.bucket.group, attendancePct });
  }

  const { data: savedStudents, error: stuErr } = await sb
    .from('students')
    .upsert(studentPayloads, { onConflict: 'college_id,roll_number' })
    .select('id, roll_number');
  if (stuErr || !savedStudents) throw stuErr;

  const studentIdByRoll = new Map(savedStudents.map((s) => [s.roll_number, s.id]));

  // 5. Upsert enrollments (40 * 4 = 160)
  const enrollmentPayloads = [];
  for (const sr of studentRecords) {
    const sid = studentIdByRoll.get(sr.roll_number);
    for (const cl of sr.perCourseLogs) {
      enrollmentPayloads.push({
        college_id: college.id,
        course_id: cl.courseId,
        student_id: sid,
      });
    }
  }
  const { error: enrErr } = await sb
    .from('enrollments')
    .upsert(enrollmentPayloads, { onConflict: 'college_id,course_id,student_id', ignoreDuplicates: true });
  if (enrErr) throw enrErr;

  // 6. Chunked upsert of attendance_logs (respecting uq_attendance_logs_session)
  const logPayloads = [];
  for (const sr of studentRecords) {
    const sid = studentIdByRoll.get(sr.roll_number);
    for (const cl of sr.perCourseLogs) {
      for (const entry of cl.entries) {
        logPayloads.push({
          college_id: college.id,
          course_id: cl.courseId,
          student_id: sid,
          session_date: entry.session_date,
          status: entry.status,
          marked_by: facultyId,
        });
      }
    }
  }

  const CHUNK_SIZE = 500;
  for (let i = 0; i < logPayloads.length; i += CHUNK_SIZE) {
    const chunk = logPayloads.slice(i, i + CHUNK_SIZE);
    const { error: logErr } = await sb
      .from('attendance_logs')
      .upsert(chunk, { onConflict: 'college_id,course_id,student_id,session_date' });
    if (logErr) throw logErr;
  }

  console.log(`Seeded demo college: ${college.name} (${college.slug}) [term: ${TERM_START} to ${TERM_END}]`);
  console.log('Rows inserted/upserted per table:', {
    colleges_updated: 1,
    courses: coursePayloads.length,
    timetable_slots: slotPayloads.length,
    students: studentPayloads.length,
    enrollments: enrollmentPayloads.length,
    attendance_logs: logPayloads.length,
  });
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
