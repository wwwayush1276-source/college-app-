import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';

const StudentRowSchema = z.object({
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
  phone: z.string().trim().max(32).optional().nullable(),
  guardian_name: z.string().trim().max(120).optional().nullable(),
});

const BulkPayloadSchema = z.object({
  rows: z.array(z.unknown()).min(1).max(2500),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const auth = await requireAuth(req);
    if (auth.role !== 'college_admin' || !auth.collegeId) {
      return jsonResponse({ error: 'Only College Admins can bulk import students' }, 403);
    }

    const body = await req.json();
    const parsedPayload = BulkPayloadSchema.safeParse(body);
    if (!parsedPayload.success) {
      return jsonResponse({ error: 'Invalid import payload', details: parsedPayload.error.flatten() }, 400);
    }

    const validRows: Array<z.infer<typeof StudentRowSchema> & { college_id: string }> = [];
    const errors: Array<{ row: number; message: string }> = [];
    const seenRolls = new Set<string>();
    const seenEmails = new Set<string>();

    parsedPayload.data.rows.forEach((raw, idx) => {
      const res = StudentRowSchema.safeParse(raw);
      if (!res.success) {
        errors.push({
          row: idx + 1,
          message: res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        });
        return;
      }

      const rollKey = res.data.roll_number.toLowerCase();
      const emailKey = res.data.email.toLowerCase();
      if (seenRolls.has(rollKey) || seenEmails.has(emailKey)) {
        errors.push({
          row: idx + 1,
          message: 'Duplicate roll_number or email within CSV batch',
        });
        return;
      }

      seenRolls.add(rollKey);
      seenEmails.add(emailKey);
      validRows.push({
        ...res.data,
        email: emailKey,
        college_id: auth.collegeId!,
      });
    });

    let insertedCount = 0;
    const chunkSize = 500;

    for (let i = 0; i < validRows.length; i += chunkSize) {
      const chunk = validRows.slice(i, i + chunkSize);
      const { data: inserted, error: insertErr } = await auth.adminClient
        .from('students')
        .upsert(chunk, { onConflict: 'college_id,roll_number', ignoreDuplicates: true })
        .select('id');

      if (insertErr) {
        errors.push({ row: i + 1, message: `Batch write error: ${insertErr.message}` });
      } else {
        insertedCount += inserted?.length ?? 0;
      }
    }

    await auth.adminClient.from('audit_logs').insert({
      college_id: auth.collegeId,
      actor_user_id: auth.user.id,
      actor_email: auth.user.email,
      actor_role: auth.role,
      action: 'CSV_BULK_IMPORT',
      target_type: 'students',
      severity: errors.length > 0 ? 'warning' : 'info',
      metadata: {
        submitted_rows: parsedPayload.data.rows.length,
        valid_rows: validRows.length,
        inserted_rows: insertedCount,
        error_count: errors.length,
      },
    });

    return jsonResponse({
      submitted: parsedPayload.data.rows.length,
      inserted: insertedCount,
      skippedOrInvalid: parsedPayload.data.rows.length - insertedCount,
      errors: errors.slice(0, 50),
    });
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
