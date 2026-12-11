import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export interface AuthContext {
  user: User;
  role: 'student' | 'faculty' | 'college_admin' | 'super_admin';
  collegeId: string | null;
  adminClient: SupabaseClient;
}

export async function requireAuth(req: Request): Promise<AuthContext> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceKey) {
    throw new Error('Missing Supabase environment configuration');
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ResponseError('Missing bearer token', 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data, error } = await userClient.auth.getUser();
  if (error || !data.user) {
    throw new ResponseError('Invalid or expired token', 401);
  }

  const appMeta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  const role = appMeta.role as AuthContext['role'] | undefined;
  const collegeId = ((appMeta.college_id ?? appMeta.tenant_id) as string | null | undefined) ?? null;

  if (!role || !['student', 'faculty', 'college_admin', 'super_admin'].includes(role)) {
    throw new ResponseError('Account missing verified role claim', 403);
  }

  if (role !== 'super_admin' && !collegeId) {
    throw new ResponseError('Account missing verified college claim', 403);
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (collegeId) {
    const { data: college, error: cErr } = await adminClient
      .from('colleges')
      .select('status')
      .eq('id', collegeId)
      .single();

    if (cErr || !college || college.status !== 'active') {
      throw new ResponseError('Institution is suspended or unavailable', 403);
    }
  }

  return {
    user: data.user,
    role,
    collegeId,
    adminClient,
  };
}

export class ResponseError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
