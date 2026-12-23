import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';

// attendance_pct and fee_status are server/trigger-computed and ignored from CSV
const StudentRowSchema = z.object({
  roll_number: z.string().trim().min(3).max(32),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  branch: z.string().trim().min(2).max(80),
  semester: z.coerce.number().int().min(1).max(12).default(1),
  enrollment_year: z.coerce.number().int().min(1990).max(2100).default(2026),
  cgpa: z.coerce.number().min(0).max(4).default(0),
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

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }

    const parsedPayload = BulkPayloadSchema.safeParse(body);
    if (!parsedPayload.success) {
      return jsonResponse({ error: 'Invalid import payload', details: parsedPayload.error.flatten() }, 400);
    }

    const validEntries: Array<{ rowNumber: number; row: z.infer<typeof StudentRowSchema> & { college_id: string } }> =
      [];
    const errors: Array<{ row: number; message: string }> = [];
    const seenRolls = new Set<string>();
    const seenEmails = new Set<string>();
    let invalidCount = 0;
    let duplicatesSkippedCount = 0;

    parsedPayload.data.rows.forEach((raw, idx) => {
      const rowNumber = idx + 1;
      const res = StudentRowSchema.safeParse(raw);
      if (!res.success) {
        invalidCount += 1;
        errors.push({
          row: rowNumber,
          message: res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        });
        return;
      }

      const rollKey = res.data.roll_number.toLowerCase();
      const emailKey = res.data.email.toLowerCase();
      if (seenRolls.has(rollKey) || seenEmails.has(emailKey)) {
        duplicatesSkippedCount += 1;
        errors.push({
          row: rowNumber,
          message: 'Duplicate roll_number or email within CSV batch',
        });
        return;
      }

      seenRolls.add(rollKey);
      seenEmails.add(emailKey);
      validEntries.push({
        rowNumber,
        row: {
          ...res.data,
          email: emailKey,
          college_id: auth.collegeId!,
        },
      });
    });

    let insertedCount = 0;
    const chunkSize = 500;

    for (let i = 0; i < validEntries.length; i += chunkSize) {
      const chunkEntries = validEntries.slice(i, i + chunkSize);
      const chunkRows = chunkEntries.map((e) => e.row);

      const { data: inserted, error: insertErr } = await auth.adminClient
        .from('students')
        .upsert(chunkRows, { onConflict: 'college_id,roll_number', ignoreDuplicates: true })
        .select('id');

      if (!insertErr) {
        const chunkInserted = inserted?.length ?? 0;
        insertedCount += chunkInserted;
        duplicatesSkippedCount += Math.max(0, chunkRows.length - chunkInserted);
      } else {
        // Retry failing chunk row by row and record only the failing rows
        for (const entry of chunkEntries) {
          const { data: rowData, error: rowErr } = await auth.adminClient
            .from('students')
            .upsert([entry.row], { onConflict: 'college_id,roll_number', ignoreDuplicates: true })
            .select('id');

          if (rowErr) {
            if (rowErr.code === '23505') {
              duplicatesSkippedCount += 1;
            } else {
              invalidCount += 1;
            }
            errors.push({
              row: entry.rowNumber,
              message:
                rowErr.code === '23505'
                  ? 'Student email or roll number already exists'
                  : 'Row failed database validation',
            });
          } else {
            const rowInserted = rowData?.length ?? 0;
            if (rowInserted > 0) {
              insertedCount += rowInserted;
            } else {
              duplicatesSkippedCount += 1;
            }
          }
        }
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
        inserted_rows: insertedCount,
        duplicates_skipped: duplicatesSkippedCount,
        invalid_rows: invalidCount,
      },
    });

    return jsonResponse({
      submitted: parsedPayload.data.rows.length,
      inserted: insertedCount,
      duplicates_skipped: duplicatesSkippedCount,
      invalid: invalidCount,
      errors: errors.slice(0, 50),
    });
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    console.error('bulk-import-students error:', err);
    return jsonResponse({ error: 'Unexpected server error' }, 500);
  }
});
