import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';
import { isReservedSlug } from '../_shared/reservedSlugs.ts';
import { PasswordSchema } from '../_shared/password.ts';

const CreateStudentSchema = z.object({
  action: z.literal('create_student'),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: PasswordSchema.optional(),
  roll_number: z.string().trim().min(3).max(32),
  branch: z.string().trim().min(2).max(80),
  enrollment_year: z.coerce.number().int().min(1990).max(2100),
  semester: z.coerce.number().int().min(1).max(12).default(1),
  create_login: z.boolean().default(true),
});

const CreateFacultySchema = z.object({
  action: z.literal('create_faculty'),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: PasswordSchema,
  department: z.string().trim().min(2).max(80),
});

const OnboardCollegeSchema = z.object({
  action: z.literal('onboard_college'),
  request_id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens')
    .min(2)
    .max(48)
    .refine((s) => !isReservedSlug(s), (s) => ({
      message: `Slug "${s}" is reserved by the platform. Please choose a different college slug.`,
    })),
  name: z.string().trim().min(2).max(120),
  short_name: z.string().trim().min(2).max(24),
  tagline: z.string().trim().max(180).default('Unified Campus Operating System'),
  layout_preset: z.enum(['modern_dark', 'classic_academic', 'minimalist_light', 'edtech_pw']).default('minimalist_light'),
  font_pairing: z.enum(['jakarta_mono', 'merriweather_source', 'dm_sans_inter']).default('dm_sans_inter'),
  admin_name: z.string().trim().min(2).max(120),
  admin_email: z.string().trim().email().max(160),
  admin_password: PasswordSchema,
});

const ToggleTenantStatusSchema = z.object({
  action: z.literal('toggle_tenant_status'),
  target_tenant_id: z.string().uuid(),
  status: z.enum(['active', 'suspended']),
});

const DeleteStudentSchema = z.object({
  action: z.literal('delete_student'),
  student_id: z.string().uuid(),
});

const DeleteCollegeSchema = z.object({
  action: z.literal('delete_college'),
  target_tenant_id: z.string().uuid(),
  request_id: z.string().uuid(),
  confirm: z.string().min(1),
});

const ClearAllRegistrationsSchema = z.object({
  action: z.literal('clear_all_registrations'),
  request_id: z.string().uuid(),
  confirm: z.string().min(1),
});

const PRESET_PALETTES = {
  modern_dark: {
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
  classic_academic: {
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
  minimalist_light: {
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
  edtech_pw: {
    primary: '#5a4bda',
    secondary: '#10b981',
    accent: '#f59e0b',
    background: '#f4f6fb',
    surface: '#ffffff',
    surfaceMuted: '#eef2ff',
    text: '#1b2124',
    textMuted: '#5a6470',
    border: '#e2e8f0',
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const auth = await requireAuth(req);
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }

    if (body?.action === 'create_student') {
      if (auth.role !== 'college_admin' || !auth.collegeId) {
        return jsonResponse({ error: 'College Admin privileges required' }, 403);
      }
      const input = CreateStudentSchema.parse(body);
      let userId: string | null = null;

      if (input.create_login) {
        const pwd = input.password ?? crypto.randomUUID().slice(0, 14) + 'A1!';
        const { data: createdUser, error: userErr } = await auth.adminClient.auth.admin.createUser({
          email: input.email.toLowerCase(),
          password: pwd,
          email_confirm: true,
          app_metadata: { college_id: auth.collegeId, tenant_id: auth.collegeId, role: 'student' },
          user_metadata: { full_name: input.full_name },
        });
        if (userErr || !createdUser.user) {
          return jsonResponse({ error: userErr?.message ?? 'Failed to create auth user' }, 400);
        }
        userId = createdUser.user.id;

        const { error: profErr } = await auth.adminClient.from('profiles').insert({
          id: userId,
          college_id: auth.collegeId,
          role: 'student',
          full_name: input.full_name,
          email: input.email.toLowerCase(),
          department: input.branch,
        });
        if (profErr) {
          console.error('create_student profile error:', profErr);
          await auth.adminClient.auth.admin.deleteUser(userId);
          return jsonResponse({ error: 'Failed to create student profile.' }, 400);
        }
      }

      const { data: student, error: stuErr } = await auth.adminClient
        .from('students')
        .insert({
          college_id: auth.collegeId,
          user_id: userId,
          roll_number: input.roll_number,
          full_name: input.full_name,
          email: input.email.toLowerCase(),
          branch: input.branch,
          enrollment_year: input.enrollment_year,
          semester: input.semester,
        })
        .select()
        .single();

      if (stuErr) {
        console.error('create_student insert error:', stuErr);
        if (userId) await auth.adminClient.auth.admin.deleteUser(userId);
        if (stuErr.code === '23505') {
          return jsonResponse({ error: 'A student with that roll number or email already exists.' }, 409);
        }
        return jsonResponse({ error: 'Failed to create student record.' }, 400);
      }

      await auth.adminClient.from('audit_logs').insert({
        college_id: auth.collegeId,
        actor_user_id: auth.user.id,
        actor_email: auth.user.email,
        actor_role: auth.role,
        action: 'STUDENT_CREATED',
        target_type: 'student',
        target_id: student.id,
        severity: 'info',
        metadata: { roll_number: input.roll_number, branch: input.branch },
      });

      return jsonResponse({ student }, 201);
    }

    if (body?.action === 'delete_student') {
      if (auth.role !== 'college_admin' || !auth.collegeId) {
        return jsonResponse({ error: 'College Admin privileges required' }, 403);
      }
      const input = DeleteStudentSchema.parse(body);

      const { data: student, error: fetchErr } = await auth.adminClient
        .from('students')
        .select('id, user_id, roll_number, full_name')
        .eq('id', input.student_id)
        .eq('college_id', auth.collegeId)
        .maybeSingle();

      if (fetchErr || !student) {
        if (fetchErr) console.error('delete_student fetch error:', fetchErr);
        return jsonResponse({ error: 'Student not found in your college' }, 404);
      }

      const { error: delErr } = await auth.adminClient
        .from('students')
        .delete()
        .eq('id', student.id)
        .eq('college_id', auth.collegeId);

      if (delErr) {
        console.error('delete_student error:', delErr);
        return jsonResponse({ error: 'Failed to delete student record.' }, 400);
      }

      if (student.user_id) {
        await auth.adminClient.auth.admin.deleteUser(student.user_id);
      }

      await auth.adminClient.from('audit_logs').insert({
        college_id: auth.collegeId,
        actor_user_id: auth.user.id,
        actor_email: auth.user.email,
        actor_role: auth.role,
        action: 'STUDENT_DELETED',
        target_type: 'student',
        target_id: student.id,
        severity: 'warning',
        metadata: {
          roll_number: student.roll_number,
          full_name: student.full_name,
          auth_user_deleted: Boolean(student.user_id),
        },
      });

      return jsonResponse({ deleted: true, auth_user_deleted: Boolean(student.user_id) });
    }

    if (body?.action === 'create_faculty') {
      if (auth.role !== 'college_admin' || !auth.collegeId) {
        return jsonResponse({ error: 'College Admin privileges required' }, 403);
      }
      const input = CreateFacultySchema.parse(body);
      const { data: createdUser, error: userErr } = await auth.adminClient.auth.admin.createUser({
        email: input.email.toLowerCase(),
        password: input.password,
        email_confirm: true,
        app_metadata: { college_id: auth.collegeId, tenant_id: auth.collegeId, role: 'faculty' },
        user_metadata: { full_name: input.full_name },
      });
      if (userErr || !createdUser.user) {
        return jsonResponse({ error: userErr?.message ?? 'Failed to create faculty account' }, 400);
      }

      const { data: profile, error: profErr } = await auth.adminClient
        .from('profiles')
        .insert({
          id: createdUser.user.id,
          college_id: auth.collegeId,
          role: 'faculty',
          full_name: input.full_name,
          email: input.email.toLowerCase(),
          department: input.department,
        })
        .select()
        .single();

      if (profErr) {
        console.error('create_faculty profile error:', profErr);
        await auth.adminClient.auth.admin.deleteUser(createdUser.user.id);
        return jsonResponse({ error: 'Failed to create faculty profile.' }, 400);
      }

      await auth.adminClient.from('audit_logs').insert({
        college_id: auth.collegeId,
        actor_user_id: auth.user.id,
        actor_email: auth.user.email,
        actor_role: auth.role,
        action: 'FACULTY_CREATED',
        target_type: 'profile',
        target_id: profile.id,
        severity: 'info',
        metadata: { department: input.department },
      });

      return jsonResponse({ profile }, 201);
    }

    if (body?.action === 'onboard_college') {
      if (auth.role !== 'super_admin') {
        return jsonResponse({ error: 'Super Admin privileges required' }, 403);
      }
      const input = OnboardCollegeSchema.parse(body);
      const palette = PRESET_PALETTES[input.layout_preset];

      // Verify slug does not exist in colleges or another pending college_requests row
      let pendingQuery = auth.adminClient
        .from('college_requests')
        .select('id')
        .eq('slug', input.slug)
        .eq('status', 'pending');
      if (input.request_id) {
        pendingQuery = pendingQuery.neq('id', input.request_id);
      }

      const [{ data: existingCollege, error: colLookupErr }, { data: otherPending, error: reqLookupErr }] =
        await Promise.all([
          auth.adminClient.from('colleges').select('id').eq('slug', input.slug).maybeSingle(),
          pendingQuery.maybeSingle(),
        ]);

      if (colLookupErr || reqLookupErr) {
        console.error('onboard_college slug lookup failed:', colLookupErr ?? reqLookupErr);
        return jsonResponse({ error: 'Unable to validate college slug availability.' }, 500);
      }
      if (existingCollege || otherPending) {
        return jsonResponse({ error: 'That college slug is already taken' }, 409);
      }

      const { data: college, error: collegeErr } = await auth.adminClient
        .from('colleges')
        .insert({
          slug: input.slug,
          name: input.name,
          short_name: input.short_name,
          tagline: input.tagline,
          status: 'active',
          theme_config: {
            layout_preset: input.layout_preset,
            font_pairing: input.font_pairing,
            palette,
          },
        })
        .select()
        .single();

      if (collegeErr || !college) {
        console.error('onboard_college insert failed:', collegeErr);
        if (collegeErr?.code === '23505') {
          return jsonResponse({ error: 'That college slug is already taken' }, 409);
        }
        return jsonResponse({ error: 'Failed to create college.' }, 400);
      }

      const { data: adminUser, error: userErr } = await auth.adminClient.auth.admin.createUser({
        email: input.admin_email.toLowerCase(),
        password: input.admin_password,
        email_confirm: true,
        app_metadata: {
          college_id: college.id,
          tenant_id: college.id,
          role: 'college_admin',
          must_change_password: true,
        },
        user_metadata: { full_name: input.admin_name },
      });

      if (userErr || !adminUser.user) {
        await auth.adminClient.from('colleges').delete().eq('id', college.id);
        return jsonResponse({ error: userErr?.message ?? 'Failed to create College Admin user' }, 400);
      }

      const { error: profErr } = await auth.adminClient.from('profiles').insert({
        id: adminUser.user.id,
        college_id: college.id,
        role: 'college_admin',
        full_name: input.admin_name,
        email: input.admin_email.toLowerCase(),
        department: 'Administration',
      });

      if (profErr) {
        console.error('onboard_college profile insert failed:', profErr);
        await auth.adminClient.auth.admin.deleteUser(adminUser.user.id);
        await auth.adminClient.from('colleges').delete().eq('id', college.id);
        return jsonResponse({ error: 'Failed to create College Admin profile.' }, 400);
      }

      if (input.request_id) {
        const { error: reqErr } = await auth.adminClient
          .from('college_requests')
          .update({ status: 'approved', slug: input.slug })
          .eq('id', input.request_id);
        if (reqErr) {
          console.error('onboard_college request update failed:', reqErr);
          return jsonResponse({ error: 'College created, but failed to update approval request.' }, 500);
        }
      }

      await auth.adminClient.from('audit_logs').insert({
        college_id: college.id,
        actor_user_id: auth.user.id,
        actor_email: auth.user.email,
        actor_role: auth.role,
        action: 'TENANT_ONBOARDED',
        target_type: 'college',
        target_id: college.id,
        severity: 'info',
        metadata: { slug: input.slug, layout_preset: input.layout_preset },
      });

      return jsonResponse({ college }, 201);
    }

    if (body?.action === 'toggle_tenant_status') {
      if (auth.role !== 'super_admin') {
        return jsonResponse({ error: 'Super Admin privileges required' }, 403);
      }
      const input = ToggleTenantStatusSchema.parse(body);
      const { data: college, error: updErr } = await auth.adminClient
        .from('colleges')
        .update({ status: input.status })
        .eq('id', input.target_tenant_id)
        .select()
        .single();

      if (updErr) {
        console.error('toggle_tenant_status error:', updErr);
        return jsonResponse({ error: 'Failed to update college status.' }, 400);
      }

      await auth.adminClient.from('audit_logs').insert({
        college_id: input.target_tenant_id,
        actor_user_id: auth.user.id,
        actor_email: auth.user.email,
        actor_role: auth.role,
        action: input.status === 'suspended' ? 'TENANT_SUSPENDED' : 'TENANT_REACTIVATED',
        target_type: 'college',
        target_id: input.target_tenant_id,
        severity: input.status === 'suspended' ? 'critical' : 'warning',
        metadata: { status: input.status },
      });

      return jsonResponse({ college });
    }

    if (body?.action === 'delete_college') {
      if (auth.role !== 'super_admin') {
        return jsonResponse({ error: 'Super Admin privileges required' }, 403);
      }
      const input = DeleteCollegeSchema.parse(body);

      const { data: college, error: fetchErr } = await auth.adminClient
        .from('colleges')
        .select('id, slug, name')
        .eq('id', input.target_tenant_id)
        .maybeSingle();

      if (fetchErr || !college) {
        if (fetchErr) console.error('delete_college fetch error:', fetchErr);
        return jsonResponse({ error: 'College not found' }, 404);
      }

      if (input.confirm !== `${college.slug}:${input.request_id}`) {
        return jsonResponse({ error: 'Confirmation slug does not match target college' }, 400);
      }

      const [{ data: profiles }, { data: students }] = await Promise.all([
        auth.adminClient.from('profiles').select('id').eq('college_id', college.id),
        auth.adminClient
          .from('students')
          .select('user_id')
          .eq('college_id', college.id)
          .not('user_id', 'is', null),
      ]);

      const userIds = Array.from(
        new Set([
          ...((profiles ?? []).map((p) => p.id).filter(Boolean) as string[]),
          ...((students ?? []).map((s) => s.user_id).filter(Boolean) as string[]),
        ])
      );

      const { error: delErr } = await auth.adminClient
        .from('colleges')
        .delete()
        .eq('id', college.id);

      if (delErr) {
        console.error('delete_college error:', delErr);
        return jsonResponse({ error: 'Failed to delete college.' }, 400);
      }

      let deletedAuthUsers = 0;
      for (const uid of userIds) {
        if (uid === auth.user.id) continue;
        const { error: authDelErr } = await auth.adminClient.auth.admin.deleteUser(uid);
        if (!authDelErr) deletedAuthUsers += 1;
      }

      await auth.adminClient.from('audit_logs').insert({
        college_id: null,
        actor_user_id: auth.user.id,
        actor_email: auth.user.email,
        actor_role: auth.role,
        action: 'TENANT_DELETED',
        target_type: 'college',
        target_id: college.id,
        severity: 'critical',
        metadata: {
          slug: college.slug,
          name: college.name,
          auth_users_deleted: deletedAuthUsers,
        },
      });

      return jsonResponse({ deleted: true, auth_users_deleted: deletedAuthUsers });
    }

    if (body?.action === 'clear_all_registrations') {
      if (auth.role !== 'super_admin' || auth.collegeId !== null) {
        return jsonResponse({ error: 'Super Admin privileges required' }, 403);
      }
      if (Deno.env.get('ALLOW_PLATFORM_WIPE') !== 'true') {
        return jsonResponse(
          { error: 'Platform wipe is disabled (ALLOW_PLATFORM_WIPE secret must be "true").' },
          403
        );
      }
      const input = ClearAllRegistrationsSchema.parse(body);
      if (input.confirm !== `WIPE-ALL:${input.request_id}`) {
        return jsonResponse({ error: 'Invalid confirmation token for platform wipe' }, 400);
      }

      const [
        { count: reqCount, error: reqCountErr },
        { count: colCount, error: colCountErr },
        { data: superProfiles, error: spErr },
        { data: tenantProfiles },
        { data: studentUsers },
      ] = await Promise.all([
        auth.adminClient.from('college_requests').select('id', { count: 'exact', head: true }),
        auth.adminClient.from('colleges').select('id', { count: 'exact', head: true }),
        auth.adminClient.from('profiles').select('id').eq('role', 'super_admin'),
        auth.adminClient.from('profiles').select('id').neq('role', 'super_admin'),
        auth.adminClient.from('students').select('user_id').not('user_id', 'is', null),
      ]);

      if (reqCountErr || colCountErr || spErr) {
        console.error('clear_all_registrations precheck error:', reqCountErr ?? colCountErr ?? spErr);
        return jsonResponse({ error: 'Unable to prepare platform cleanup.' }, 500);
      }

      // Strictly preserve the caller and every super_admin account; collect UUIDs only (zero PII).
      const superAdminIds = new Set<string>([
        auth.user.id,
        ...((superProfiles ?? []).map((p) => p.id).filter(Boolean) as string[]),
      ]);

      const deleteUserIds = new Set<string>();
      for (const p of tenantProfiles ?? []) {
        if (p.id && !superAdminIds.has(p.id)) deleteUserIds.add(p.id);
      }
      for (const s of studentUsers ?? []) {
        if (s.user_id && !superAdminIds.has(s.user_id)) deleteUserIds.add(s.user_id);
      }

      let page = 1;
      const perPage = 1000;
      while (page <= 50) {
        const { data: usersPage, error: listErr } = await auth.adminClient.auth.admin.listUsers({
          page,
          perPage,
        });
        if (listErr) {
          console.error('clear_all_registrations listUsers error:', listErr);
          return jsonResponse({ error: 'Unable to enumerate tenant accounts.' }, 500);
        }
        const batch = usersPage?.users ?? [];
        for (const u of batch) {
          const uRole = (u.app_metadata?.role as string | undefined) ?? '';
          if (u.id && !superAdminIds.has(u.id) && uRole !== 'super_admin') {
            deleteUserIds.add(u.id);
          }
        }
        if (batch.length < perPage) break;
        page += 1;
      }

      const { error: delReqErr } = await auth.adminClient
        .from('college_requests')
        .delete()
        .not('id', 'is', null);
      if (delReqErr) {
        console.error('clear_all_registrations delete requests error:', delReqErr);
        return jsonResponse({ error: 'Failed to clear college requests.' }, 400);
      }

      const { error: delColErr } = await auth.adminClient
        .from('colleges')
        .delete()
        .not('id', 'is', null);
      if (delColErr) {
        console.error('clear_all_registrations delete colleges error:', delColErr);
        return jsonResponse({ error: 'Failed to clear colleges.' }, 400);
      }

      const idsToDelete = Array.from(deleteUserIds);
      let deletedAuthUsers = 0;
      for (let i = 0; i < idsToDelete.length; i += 10) {
        const chunk = idsToDelete.slice(i, i + 10);
        const results = await Promise.allSettled(
          chunk.map((uid) => auth.adminClient.auth.admin.deleteUser(uid))
        );
        for (const r of results) {
          if (r.status === 'fulfilled' && !r.value.error) {
            deletedAuthUsers += 1;
          }
        }
      }

      await auth.adminClient.from('audit_logs').insert({
        college_id: null,
        actor_user_id: auth.user.id,
        actor_email: auth.user.email,
        actor_role: auth.role,
        action: 'TENANTS_BULK_CLEARED',
        target_type: 'platform',
        target_id: null,
        severity: 'critical',
        metadata: {
          colleges_deleted: colCount ?? 0,
          requests_deleted: reqCount ?? 0,
          auth_users_deleted: deletedAuthUsers,
        },
      });

      return jsonResponse({
        cleared: true,
        colleges_deleted: colCount ?? 0,
        requests_deleted: reqCount ?? 0,
        auth_users_deleted: deletedAuthUsers,
      });
    }

    return jsonResponse({ error: 'Unsupported action' }, 400);
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    if (err instanceof z.ZodError) {
      return jsonResponse({ error: err.issues[0]?.message ?? 'Validation failed', details: err.flatten() }, 400);
    }
    return jsonResponse({ error: 'Unexpected server error' }, 500);
  }
});
