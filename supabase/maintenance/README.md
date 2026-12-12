# Retiring Old Public Demo Accounts

Follow these steps carefully in your Supabase Dashboard to retire all legacy demo credentials that shared the old dev password:

1. **Run the PREVIEW query first**
   - Open **Supabase Dashboard → SQL Editor**.
   - Copy and run **Section (a) PREVIEW** from [`retire_demo_accounts.sql`](./retire_demo_accounts.sql).
   - Inspect the returned rows (`email`, `role`, `college_slug`, `college_name`) to confirm only expected demo accounts appear.

2. **Delete non-privileged demo users (`faculty` and `student`)**
   - After confirming the preview results, run **Section (b) DELETE** (`BEGIN; ... COMMIT;`) from [`retire_demo_accounts.sql`](./retire_demo_accounts.sql).
   - *(Optional)* If you also want to remove the unlinked student records from `public.students` (`user_id IS NULL`), uncomment and run the commented-out `DELETE FROM public.students` block inside the transaction.

3. **Rotate passwords for privileged demo accounts (do NOT delete them)**
   - Deleting `superadmin@campusos.dev` would lock you out of `/platform-admin`.
   - Go to **Supabase Dashboard → Authentication → Users** and reset the passwords to unique, strong secrets for any of these accounts that exist in your project:
     - `superadmin@campusos.dev` (`super_admin`)
     - `admin@aether.edu` (`college_admin`)
     - `admin@aurelius.edu` (`college_admin`)
     - `admin@nordic.edu` (`college_admin`)
   - *(If you no longer want `aether-tech`, `st-aurelius`, or `nordic-design` at all, delete or suspend them from the Super Admin dashboard after rotating `superadmin@campusos.dev`.)*

4. **Verify old credentials no longer work**
   - Attempt to log in with the retired shared password on `/platform-admin/login` and the college login portals for each of the 10 demo emails (`superadmin@campusos.dev`, `admin@*`, `faculty@*`, `student@*`).
   - Confirm every login attempt fails cleanly.
