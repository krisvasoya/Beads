import { FormEvent, useState } from 'react';
import { AlertCircle, KeyRound, Lock } from 'lucide-react';
import logoHorizontal from '@/assets/logo-horizontal.png';
import { useLanguage } from '@/localization';
import { dbService } from '@/services/db.service';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { LocalOperatorInfo } from '@/types/billing';

interface AppLockOverlayProps {
  shopName: string;
  operators: LocalOperatorInfo[];
}

export function AppLockOverlay({ shopName, operators }: AppLockOverlayProps) {
  const { t } = useLanguage();
  const setLockState = useWorkspaceStore((s) => s.setLockState);

  const [selectedOperatorId, setSelectedOperatorId] = useState<string>(
    () => operators[0]?.id ?? '',
  );
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resolvedOperatorId =
    operators.some((op) => op.id === selectedOperatorId)
      ? selectedOperatorId
      : (operators[0]?.id ?? '');

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || verifying) return;
    setVerifying(true);
    setErrorMsg(null);
    try {
      const operator = await dbService.authVerifyUnlock(resolvedOperatorId || null, pin);
      setPin('');
      setLockState(false, operator);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid PIN or password.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--shayona-bg)] p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-lock-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-7 shadow-xl">
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src={logoHorizontal}
            alt="Shayona Enterprise"
            className="h-10 w-auto object-contain mb-3"
          />
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--shayona-accent-soft)] text-[var(--shayona-accent)] mb-3">
            <Lock className="h-5 w-5" />
          </div>
          <h1 id="app-lock-title" className="text-lg font-bold">
            {t.security.unlockTitle}
          </h1>
          <p className="mt-1 text-xs text-[var(--shayona-text-secondary)]">
            {shopName} · {t.security.unlockSubtitle}
          </p>
        </div>

        <form onSubmit={(e) => void handleUnlock(e)} className="space-y-4">
          {operators.length > 1 && (
            <div>
              <label
                htmlFor="lock-operator-select"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.security.selectOperatorLabel}
              </label>
              <select
                id="lock-operator-select"
                value={resolvedOperatorId}
                onChange={(e) => setSelectedOperatorId(e.target.value)}
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm"
              >
                {operators.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.displayName} ({op.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="unlock-pin-input"
              className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
            >
              {t.security.pinLabel}
            </label>
            <input
              id="unlock-pin-input"
              type="password"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2.5 text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3 py-2 text-xs text-[var(--shayona-baki)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={verifying || !pin.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--shayona-accent)] py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {verifying ? t.security.verifying : t.security.unlockBtn}
          </button>
        </form>
      </div>
    </div>
  );
}
