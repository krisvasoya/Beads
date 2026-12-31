/**
 * Public Supabase client environment validation.
 * No fallback credentials are embedded; configuration must come from .env.
 */

export interface ClientEnvironmentStatus {
  supabaseUrl: string;
  hasAnonKey: boolean;
  isConfigured: boolean;
  issues: string[];
}

export function getClientEnvironmentStatus(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): ClientEnvironmentStatus {
  const supabaseUrl = (env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const issues: string[] = [];

  if (!supabaseUrl) {
    issues.push('VITE_SUPABASE_URL is not configured.');
  } else if (
    supabaseUrl.includes('your-project-ref') ||
    supabaseUrl.includes('your-supabase-project')
  ) {
    issues.push('VITE_SUPABASE_URL still uses a placeholder URL.');
  } else if (!supabaseUrl.startsWith('https://')) {
    issues.push('VITE_SUPABASE_URL must use HTTPS.');
  }

  if (!anonKey) {
    issues.push('VITE_SUPABASE_ANON_KEY is not configured.');
  } else if (anonKey.includes('your-public-anon-key')) {
    issues.push('VITE_SUPABASE_ANON_KEY still uses a placeholder value.');
  } else if (anonKey.toLowerCase().includes('service_role')) {
    issues.push('Privileged service_role keys must never be used in the desktop client.');
  }

  return {
    supabaseUrl,
    hasAnonKey: Boolean(anonKey),
    isConfigured: issues.length === 0,
    issues,
  };
}
