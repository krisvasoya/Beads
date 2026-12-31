import { useEffect, useState } from 'react';
import { ShieldCheck, Monitor, Database, CheckCircle2, AlertTriangle } from 'lucide-react';
import logoHorizontal from '@/assets/logo-horizontal.png';
import { getClientEnvironmentStatus } from '@/domain/environment';
import { AppRuntimeInfo, fetchAppRuntimeInfo } from '@/services/runtime';

export function App() {
  const envStatus = getClientEnvironmentStatus();
  const [runtimeInfo, setRuntimeInfo] = useState<AppRuntimeInfo | null>(null);

  useEffect(() => {
    let active = true;
    void fetchAppRuntimeInfo().then((info) => {
      if (active) {
        setRuntimeInfo(info);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[var(--shayona-bg)] text-[var(--shayona-text)] flex flex-col">
      <header className="h-14 border-b border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src={logoHorizontal} alt="Shayona Invoice" className="h-8 w-auto object-contain" />
          <span className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text-secondary)]">
            Desktop Foundation
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--shayona-text-secondary)]">
          <Monitor className="w-4 h-4" />
          <span>
            {runtimeInfo
              ? `${runtimeInfo.isTauri ? 'Tauri Native' : 'Vite Preview'} · v${runtimeInfo.version} (${runtimeInfo.platform}/${runtimeInfo.arch})`
              : 'Checking runtime...'}
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-10">
        <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-6 shadow-xs">
          <h1 className="text-2xl font-bold tracking-tight">Shayona Desktop — Phase 1 Foundation</h1>
          <p className="mt-2 text-sm text-[var(--shayona-text-secondary)] leading-relaxed">
            Isolated Windows desktop shell built with Tauri 2, React, TypeScript, Vite, and Tailwind
            CSS 4. Business modules, authentication, SQLite synchronization, and PDF workflows will
            be implemented sequentially in subsequent phases.
          </p>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Monitor className="w-4 h-4 text-[var(--shayona-accent)]" />
                <span>Desktop Runtime</span>
              </div>
              <p className="mt-2 text-xs text-[var(--shayona-text-secondary)]">
                {runtimeInfo?.isTauri
                  ? `Running inside Tauri 2 (${runtimeInfo.platform} ${runtimeInfo.arch})`
                  : 'Running in browser preview mode'}
              </p>
            </div>

            <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="w-4 h-4 text-[var(--shayona-jama)]" />
                <span>Security Baseline</span>
              </div>
              <p className="mt-2 text-xs text-[var(--shayona-text-secondary)]">
                Scoped Tauri capabilities (`core:default`), strict CSP, and zero embedded
                service-role credentials.
              </p>
            </div>

            <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Database className="w-4 h-4 text-[var(--shayona-expense)]" />
                <span>Supabase Config</span>
              </div>
              <div className="mt-2 flex items-start gap-1.5 text-xs">
                {envStatus.isConfigured ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[var(--shayona-jama)] shrink-0 mt-0.5" />
                    <span className="text-[var(--shayona-text-secondary)]">
                      Public client environment configured.
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-[var(--shayona-expense)] shrink-0 mt-0.5" />
                    <span className="text-[var(--shayona-text-secondary)]">
                      Pending `.env` setup ({envStatus.issues.length} item
                      {envStatus.issues.length === 1 ? '' : 's'}).
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {!envStatus.isConfigured && (
            <div className="mt-6 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-bg)] p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--shayona-text-secondary)]">
                Local Setup Checklist
              </p>
              <ul className="mt-2 space-y-1 text-xs text-[var(--shayona-text-secondary)] list-disc list-inside">
                {envStatus.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
