# CampusOS — Engineering & Security Guardrails (`AGENTS.md`)

These rules are non-negotiable for every future code change, refactor, migration, and UI component in this repository.

## 1. Scale & Server-Side Pagination (10,000+ Records / Tenant)
- **Never** fetch all 10,000+ rows to the client (`select('*')` without pagination or unbounded queries are forbidden on high-volume tables such as `students`, `enrollments`, `attendance_records`, `grades`, `fee_invoices`, and `audit_logs`).
- **Always** use server-side pagination capped at **25 rows/page** by default (via `search_students_paginated` RPC or indexed `.range(...)` / keyset cursor queries) backed by composite B-tree and `pg_trgm` GIN indexes.
- All search inputs against large tables must be debounced and executed server-side using indexed Postgres queries/RPCs.

## 2. Zero-Trust Multi-Tenant Security & RLS
- **Never** bypass Supabase Row-Level Security (RLS) or expose `SUPABASE_SERVICE_ROLE_KEY` in frontend code (`src/`, `index.html`, or any `VITE_*` env var).
- Every tenant-owned table must enforce `RLS` with `tenant_id` matched against verified server-managed `auth.jwt() -> 'app_metadata' ->> 'tenant_id'` (`current_tenant_id()`) and `is_active_tenant()`.
- Privileged mutations (user/role provisioning, bulk CSV imports, tenant onboarding/suspension, branding updates) must execute inside Zod-validated Supabase Edge Functions (`supabase/functions/`) using `service_role` strictly after verifying the caller's JWT and role.
- Cross-tenant login attempts on `/:collegeSlug/login` must be immediately signed out, rejected, and recorded in `audit_logs` as `SECURITY_CROSS_TENANT_LOGIN_ATTEMPT`.
- `super_admin` is a platform operator only and must remain blocked by RLS from reading individual student PII, grades, attendance, or fee ledgers.

## 3. Dynamic College Theme Engine (No Hardcoded Colors)
- **Every** UI component inside tenant portals and platform shells must consume CSS custom properties (`--cos-primary`, `--cos-secondary`, `--cos-accent`, `--cos-bg`, `--cos-surface`, `--cos-surface-muted`, `--cos-text`, `--cos-text-muted`, `--cos-border`, `--cos-font-display`, `--cos-font-body`, `--cos-font-mono`, `--cos-radius`) or `.cos-*` utility classes driven by the Dynamic College Theme Engine (`src/theme/applyTheme.ts`).
- Do **not** hardcode brand hex colors or fixed light/dark palette classes (`bg-slate-950`, `text-slate-100`, `bg-indigo-600`, etc.) in tenant-facing or shared UI components. Status/semantic accents must also derive from theme tokens or CSS variables defined in `src/index.css`.

## 4. Verification Before Completion
- All form payloads, CSV rows, and Edge Function inputs must be validated with **Zod** (`src/lib/schemas.ts` and `supabase/functions/`).
- Run `npm run typecheck` (`tsc --noEmit`) and `npm run build` after any TypeScript/UI edits, and keep migrations in `supabase/migrations/` ordered and idempotent.
