# CampusOS — Multi-Tenant White-Label University Platform

CampusOS is a multi-tenant, white-label college operating system built with **Vite + React + TypeScript + Tailwind CSS + Supabase (Postgres RLS + Edge Functions + Storage)** featuring `pg_trgm` GIN indexes and keyset pagination for large student lists, tenant isolation, and dynamic pre-login UI/UX shifting.

## Key Architecture Highlights

1. **Dynamic Interface Shifting (`src/theme/`, `src/context/CollegeThemeContext.tsx`, `src/components/shells/TenantShell.tsx`)**
   - Path-based college resolution (`/:collegeSlug/login`) loads non-sensitive branding via the `get_college_branding` RPC **before login**, and `list_public_colleges` powers the root selector.
   - **3 Structural & Visual Presets**:
     - `modern_dark` (Floating glassmorphic sidebar, Plus Jakarta Sans + JetBrains Mono)
     - `classic_academic` (Collegiate crest banner, horizontal ribbon nav, ivory parchment, Merriweather + Source Sans 3)
     - `minimalist_light` (Slim navigation rail, hairline precision borders, DM Sans + Inter)
   - College Admins can live-preview and persist colors, fonts, layout shells, crest/map uploads, and interactive Leaflet campus map pins/zones in **Brand Studio** and **Campus Map Editor**.

2. **Super-Strong Multi-Tenant Security (`supabase/migrations/0004_rls_policies.sql`)**
   - **Zero-Join JWT RLS**: `auth.users.raw_app_meta_data` holds server-synced `college_id` and `role`, checked via `STABLE` Postgres helpers (`current_college_id()`, `current_app_role()`).
   - **Privilege-Escalation Triggers**: `prevent_profile_escalation` and `prevent_college_status_escalation` prevent clients from modifying `role`, `college_id`, `status`, or `slug`.
   - **Tamper-Proof Audit Trail**: Direct client `INSERT` on `public.audit_logs` is revoked; all logs flow through `log_audit_event(...)` (`anon` limited to `AUTH_LOGIN_FAILED` and `SECURITY_CROSS_TENANT_LOGIN_ATTEMPT` with metadata sanitization and per-email rate limiting).
   - **Intra-Tenant Scoping**:
     - **Students**: Read only their own record, attendance, grades, and fees.
     - **Faculty**: Scoped to students enrolled in their assigned courses for directory, attendance, and grading.
     - **Super Admin Privacy Boundary**: Manages colleges, onboarding requests (`college_requests`), status (`active`/`suspended`), and aggregate stats (`get_platform_college_stats`) while **explicitly blocked by RLS from reading individual student PII/grades/fees**.
   - **Zod-Validated Edge Functions**: `ai-router`, `bulk-import-students`, `complete-password-change`, `manage-users`, `update-tenant-branding`, and `request-college`.

3. **Indexed Search & Pagination for Large Student Lists (`supabase/migrations/0002` & `0005`)**
   - Composite B-tree indexes + `pg_trgm` GIN indexes on `full_name`, `roll_number`, and `email`.
   - `search_students_paginated` RPC caps results at **25 rows/page** and supports keyset cursor seek and indexed page-jump pagination under `SECURITY INVOKER` RLS.
   - `get_college_student_facets` RPC returns distinct `branches` and `semesters` for server-side filtering.

---

## Setup Instructions

### Option A: Local Supabase CLI (Recommended)
1. Install Docker Desktop & [Supabase CLI](https://supabase.com/docs/guides/cli).
2. Start local Supabase stack (runs `supabase/migrations/0001`–`0005` + `supabase/seed.sql` automatically):
   ```bash
   supabase start
   supabase db reset
   ```
3. Serve Edge Functions locally:
   ```bash
   supabase functions serve --no-verify-jwt
   ```
4. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` printed by `supabase status`:
   ```bash
   cp .env.example .env
   ```
5. Start the frontend:
   ```bash
   npm install
   npm run dev
   ```

### Option B: Hosted Supabase Project
1. Create a new project at [supabase.com](https://supabase.com).
2. Run the SQL files in `supabase/migrations/` in numeric order (`0001` through `0005`) in the **Supabase SQL Editor**.
   - For local/demo testing only (never in production), you can run `supabase/seed.sql` (after replacing the placeholder password) or `DEMO_PASSWORD=... node scripts/seed_10k.mjs` (using `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in env) to populate local sample colleges and synthetic student records.
3. Deploy Edge Functions and set required secrets:
   ```bash
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase functions deploy ai-router bulk-import-students complete-password-change manage-users update-tenant-branding request-college
   ```
   - `request-college` secrets: `RESEND_API_KEY`, `SUPER_ADMIN_EMAIL`, `APP_URL`.
   - `ai-router` secrets (read strictly from `Deno.env`):
     - `LLM_API_KEY` — Primary provider API key (required for live LLM responses; falls back cleanly to deterministic templates / empty filters if omitted)
     - `LLM_MODEL` — Primary model ID (e.g., `gemini-2.5-flash` or `llama-3.3-70b-versatile`)
     - `LLM_API_URL` *(optional)* — OpenAI-compatible chat completions endpoint override for the primary provider
     - `LLM_PROVIDER` *(optional)* — Provider display label override
     - `LLM_FAILOVER_API_KEY` *(optional)* — Separate API key for the failover provider (defaults to `LLM_API_KEY`)
     - `LLM_FAILOVER_MODEL` *(or `LLM_FALLBACK_MODEL`, optional)* — Secondary model used when primary fails, times out (15s), or admin `simulateFailover` is enabled
     - `LLM_FAILOVER_API_URL` *(optional)* — Endpoint override for the failover provider
     - `LLM_FAILOVER_PROVIDER` *(optional)* — Display label override for the failover provider
4. Disable public self-signup on your hosted project in **Supabase Dashboard -> Authentication -> Providers -> Email -> Allow new users to sign up** (turn **off**). All accounts are provisioned by admins via the `manage-users` Edge Function (`supabase/config.toml` already sets `enable_signup = false` for local dev).
5. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`, then run `npm run dev`.

---

## Demo Accounts Retired
Public demo accounts and shared credentials have been retired. Provision all college admins, faculty, and students through **Super Admin Onboarding** or the `manage-users` Edge Function, and see [`supabase/maintenance/README.md`](supabase/maintenance/README.md) if retiring legacy seeded accounts in an existing database.

---

## Existing, open-source and AI-assisted components

- **Core Stack:** Vite 7, React 19, TypeScript 5.7, Tailwind CSS v4 (`@tailwindcss/vite`), Supabase (Postgres with RLS, Auth, Deno Edge Functions, Storage).
- **Open-Source Libraries:**
  - `@supabase/supabase-js` (Supabase client & Auth session handling)
  - `react-router-dom` v7 (multi-tenant URL routing & route guards)
  - `zod` v3 (shared client and Edge Function schema validation)
  - `lucide-react` (UI icons)
  - `leaflet` & `react-leaflet` (interactive campus map & polygon zones)
  - `recharts` (analytics charts)
- **AI-Assisted Components:**
  - `supabase/functions/ai-router/` — server-side router with Zod input/output validation, per-user rate limiting, provider failover, and deterministic fallback templates.
  - `src/components/portals/AttendanceEarlyWarningCard.tsx` and the `Ask Campus` intent filter in `src/pages/StudentDirectoryPage.tsx` (consuming `ai-router`).
  - Judge Mode AI telemetry (`src/lib/aiTelemetry.ts`, `src/context/AITelemetryContext.tsx`, `src/components/AIInspectorDrawer.tsx`) and Stitch Canvas UI exploration (`projects/6462073588343092238`) used for header and switcher UX refinements.
- **Built Before Redstone Rush (Baseline):**
  Everything in this repository as of the baseline tag was built prior to the Redstone Rush finale on **9 Jan 2027**. New features will be built on the day of the event and documented separately in the **Built during Redstone Rush** section below.
  - Multi-tenant database schema & RLS policies (`supabase/migrations/0001`–`0011`), dynamic college theme engine (`src/theme/`, `CollegeThemeContext`, `TenantShell`), Student/Faculty/College Admin/Super Admin portals, courses/grades/fees/attendance/timetable/notices/campus map CRUD workflows, and `scripts/seed_10k.mjs`.
  - **Hardened before the event (baseline):** `ai-router` server-side prompt isolation and fallback guarantees, atomic `complete-password-change` (`app_metadata.must_change_password`), `0012_college_requests_pending_slug_idx.sql`, CSV trigger-field/formula-injection hardening, `ALLOW_PLATFORM_WIPE` & slug-confirmed deletion guards, accessibility & focus-trap improvements, and GitHub Actions CI.

---

## Built during Redstone Rush

<!-- Remains empty until features are built during the Redstone Rush finale on 9 Jan 2027 -->
