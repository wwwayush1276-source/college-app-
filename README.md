# CampusOS — Multi-Tenant White-Label University Platform

CampusOS is a multi-tenant, white-label college operating system built with **Vite + React + TypeScript + Tailwind CSS + Supabase (Postgres RLS + Edge Functions + Storage)** designed to handle **10,000+ students per institution** with strict tenant isolation and dynamic pre-login UI/UX shifting.

## Key Architecture Highlights

1. **Dynamic Interface Shifting (`src/theme/`, `src/components/shells/TenantShell.tsx`)**
   - Path-based tenant resolution (`/:collegeSlug/login`) loads non-sensitive branding via the `get_tenant_branding` RPC **before login**.
   - **3 Structural & Visual Presets**:
     - `modern_dark` (Floating glassmorphic sidebar, Plus Jakarta Sans + JetBrains Mono)
     - `classic_academic` (Collegiate crest banner, horizontal ribbon nav, ivory parchment, Merriweather + Source Sans 3)
     - `minimalist_light` (Slim navigation rail, hairline precision borders, DM Sans + Inter)
   - College Admins can live-preview and persist colors, fonts, layout shells, and crest/map uploads in **Brand Studio**.

2. **Super-Strong Multi-Tenant Security (`supabase/migrations/0004_rls_policies.sql`)**
   - **Zero-Join JWT RLS**: `auth.users.raw_app_meta_data` holds server-synced `tenant_id` and `role`, checked via `STABLE` Postgres helpers (`current_tenant_id()`, `current_role()`).
   - **Cross-Tenant Login Guard**: Signing into College B with College A credentials immediately signs out the session, shows *"Account not registered with this institution"*, and records a `SECURITY_CROSS_TENANT_LOGIN_ATTEMPT` critical audit log.
   - **Intra-Tenant Scoping**:
     - **Students**: Read only their own record, attendance, grades, and fees.
     - **Faculty**: Scoped to students enrolled in their assigned courses for directory, attendance, and grading.
     - **Super Admin Privacy Boundary**: Manages tenants, status (`active`/`suspended`), and aggregate stats (`get_platform_tenant_stats`) while **explicitly blocked by RLS from reading individual student PII/grades/fees**.
   - **Zod-Validated Edge Functions**: `bulk-import-students`, `manage-users`, and `update-tenant-branding`.

3. **10,000+ Student Scale (`supabase/migrations/0002` & `0005`)**
   - Composite B-tree indexes + `pg_trgm` GIN indexes on `full_name`, `email`, and `student_code`.
   - `search_students_paginated` RPC supports keyset cursor seek and indexed page-jump pagination under `SECURITY INVOKER` RLS.
   - `supabase/seed.sql` seeds **20,600+ students** (`10,050` in Aether Tech, `10,050` in St. Aurelius, `500` in Nordic Design).

---

## Setup Instructions

### Option A: Local Supabase CLI (Recommended)
1. Install Docker Desktop & [Supabase CLI](https://supabase.com/docs/guides/cli).
2. Start local Supabase stack (runs migrations + `seed.sql` automatically):
   ```bash
   supabase start
   supabase db reset
   ```
3. Serve Edge Functions locally:
   ```bash
   supabase functions serve --no-verify-jwt
   ```
4. Copy `.env.example` to `.env` and fill in the `API URL` and `anon key` printed by `supabase status`:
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
2. Run the SQL files in `supabase/migrations/` in numeric order (`0001` through `0005`), then run `supabase/seed.sql` in the SQL Editor.
3. Deploy Edge Functions:
   ```bash
   supabase link --project-ref YOUR_PROJECT_REF
   supabase functions deploy bulk-import-students manage-users update-tenant-branding
   ```
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`, then run `npm run dev`.

---

## Demo Accounts (Password: `CampusOS2026!`)
- **Platform Super Admin** (`/platform-admin/login`): `superadmin@campusos.dev`
- **Aether Tech (Modern Dark)** (`/aether-tech/login`): `admin@aether.edu`, `faculty@aether.edu`, `student@aether.edu`
- **St. Aurelius (Classic Academic)** (`/st-aurelius/login`): `admin@aurelius.edu`, `faculty@aurelius.edu`, `student@aurelius.edu`
- **Nordic Design (Minimalist Light)** (`/nordic-design/login`): `admin@nordic.edu`, `faculty@nordic.edu`, `student@nordic.edu`
