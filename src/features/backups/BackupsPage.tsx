import { ChangeEvent, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileCheck2,
  FolderOpen,
  HardDrive,
  History,
  RefreshCw,
  ShieldCheck,
  Upload,
  Usb,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import {
  useBackupDestinations,
  useBackupHistory,
  useBackupStatus,
  useCreateBackup,
  useDiscoveredBackups,
  useRestoreBackup,
} from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { dbService } from '@/services/db.service';
import { BackupInspection, RestoreResult } from '@/types/billing';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupsPage() {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { data: status } = useBackupStatus();
  const { data: destinations = [] } = useBackupDestinations();
  const { data: history = [] } = useBackupHistory();
  const { data: discovered = [], refetch: refetchDiscovered } = useDiscoveredBackups();

  const createBackupMutation = useCreateBackup();
  const restoreBackupMutation = useRestoreBackup();

  const [selectedDestDir, setSelectedDestDir] = useState<string>('');
  const [customDirInput, setCustomDirInput] = useState<string>('');
  const [backupFeedback, setBackupFeedback] = useState<{ path: string; size: number } | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const [inspectPathInput, setInspectPathInput] = useState('');
  const [inspection, setInspection] = useState<BackupInspection | null>(null);
  const [pendingRestoreContent, setPendingRestoreContent] = useState<{
    fileName: string;
    content: string;
  } | null>(null);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);
  const [restoreResult, setRestoreResult] = useState<RestoreResult | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const activeDestination =
    selectedDestDir || status?.defaultBackupDir || destinations[0]?.path || '';

  const handleCreateBackup = async () => {
    setBackupError(null);
    setBackupFeedback(null);
    try {
      const rec = await createBackupMutation.mutateAsync(activeDestination || null);
      setBackupFeedback({ path: rec.backupPath, size: rec.fileSizeBytes });
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Backup failed.');
    }
  };

  const handleInspectFilePath = async (filePath: string) => {
    const trimmed = filePath.trim();
    if (!trimmed) return;
    setRestoreError(null);
    setRestoreResult(null);
    setPendingRestoreContent(null);
    try {
      const res = await dbService.backupInspectFile(trimmed);
      setInspection(res);
      setInspectPathInput(trimmed);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Failed to inspect backup file.');
    }
  };

  const handlePickLocalFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setRestoreResult(null);
    try {
      const content = await file.text();
      const res = await dbService.backupInspectContent(file.name, content);
      setInspection(res);
      setPendingRestoreContent(res.valid ? { fileName: file.name, content } : null);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Could not read selected backup file.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!inspection?.valid) return;
    setRestoreError(null);
    try {
      const res = await restoreBackupMutation.mutateAsync(
        pendingRestoreContent
          ? { fileName: pendingRestoreContent.fileName, content: pendingRestoreContent.content }
          : { filePath: inspection.filePath },
      );
      setShowRestoreConfirm(false);
      setRestoreResult(res);
      setPendingRestoreContent(null);
    } catch (err) {
      setShowRestoreConfirm(false);
      setRestoreError(err instanceof Error ? err.message : 'Restore failed.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header + Local DB Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-5 py-4">
        <div>
          <h1 className="text-lg font-bold">{t.backups.title}</h1>
          <p className="text-xs text-[var(--shayona-text-secondary)]">{t.backups.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--shayona-jama)]">
          <ShieldCheck className="h-4 w-4" />
          <span>
            {status?.integrityOk ? t.dashboard.dbHealthy : t.dashboard.dbIssue} · Schema v
            {status?.schemaVersion ?? 3}
          </span>
        </div>
      </div>

      {/* Primary Storage Info Banner */}
      <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-5 py-3.5 text-xs space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[var(--shayona-accent)]" />
            <span className="font-semibold">{t.dashboard.dbLocationLabel}:</span>
            <code className="rounded bg-[var(--shayona-surface-subtle)] px-2 py-0.5 font-mono">
              {status?.dbPath ?? '%LOCALAPPDATA%\\ShayonaEnterprise\\shayona.db'}
            </code>
            {status && (
              <span className="text-[var(--shayona-text-secondary)]">
                ({formatBytes(status.dbSizeBytes)})
              </span>
            )}
          </div>
          <div>
            <span className="text-[var(--shayona-text-secondary)]">
              {t.dashboard.lastBackupLabel}:{' '}
            </span>
            <span className="font-semibold">
              {status?.lastSuccessfulBackup
                ? new Date(status.lastSuccessfulBackup.createdAt).toLocaleString()
                : t.dashboard.noBackupYet}
            </span>
          </div>
        </div>
        <p className="text-[11px] text-[var(--shayona-text-secondary)]">{t.backups.usbNote}</p>
        <p className="text-[11px] font-medium text-[var(--shayona-expense)]">
          {t.backups.securityNotice}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Create Backup Section */}
        <section className="lg:col-span-6 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-[var(--shayona-accent)]" />
            <h2 className="text-sm font-bold">{t.backups.createSectionTitle}</h2>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--shayona-text-secondary)]">
              {t.backups.destinationLabel}
            </div>
            <div className="space-y-2">
              {destinations.map((dest) => {
                const selected = activeDestination === dest.path;
                return (
                  <button
                    key={dest.path}
                    type="button"
                    onClick={() => setSelectedDestDir(dest.path)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)]'
                        : 'border-[var(--shayona-border)] hover:bg-[var(--shayona-surface-subtle)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {dest.isRemovable ? (
                        <Usb className="h-4 w-4 shrink-0 text-[var(--shayona-expense)]" />
                      ) : (
                        <FolderOpen className="h-4 w-4 shrink-0 text-[var(--shayona-accent)]" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{dest.label}</div>
                        <div className="text-[11px] text-[var(--shayona-text-secondary)] truncate">
                          {dest.path}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom / External Folder Entry */}
          <div className="space-y-1.5">
            <label
              htmlFor="custom-backup-folder"
              className="block text-xs font-semibold text-[var(--shayona-text-secondary)]"
            >
              {t.backups.customFolderLabel}
            </label>
            <div className="flex gap-2">
              <input
                id="custom-backup-folder"
                type="text"
                value={customDirInput}
                onChange={(e) => setCustomDirInput(e.target.value)}
                placeholder={t.backups.customFolderPlaceholder}
                className="flex-1 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
              />
              <button
                type="button"
                onClick={() => {
                  if (customDirInput.trim()) setSelectedDestDir(customDirInput.trim());
                }}
                className="rounded-lg border border-[var(--shayona-border)] px-3 py-2 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
              >
                {t.backups.useCustomFolderBtn}
              </button>
            </div>
          </div>

          {backupError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3 py-2 text-xs text-[var(--shayona-baki)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{backupError}</span>
            </div>
          )}

          {backupFeedback && (
            <div className="rounded-lg border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] px-3.5 py-2.5 text-xs text-[var(--shayona-jama)] space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4" />
                <span>{t.backups.backupSuccess}</span>
              </div>
              <div className="font-mono text-[11px] break-all">{backupFeedback.path}</div>
              <div>{formatBytes(backupFeedback.size)}</div>
            </div>
          )}

          <button
            type="button"
            disabled={createBackupMutation.isPending}
            onClick={() => void handleCreateBackup()}
            className="w-full rounded-lg bg-[var(--shayona-accent)] py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
          >
            {createBackupMutation.isPending
              ? t.backups.creatingBackup
              : t.backups.createBackupBtn}
          </button>
        </section>

        {/* Restore Backup Section */}
        <section className="lg:col-span-6 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-[var(--shayona-accent)]" />
              <h2 className="text-sm font-bold">{t.backups.restoreSectionTitle}</h2>
            </div>
            <button
              type="button"
              onClick={() => void refetchDiscovered()}
              aria-label="Scan backups"
              className="rounded-lg border border-[var(--shayona-border)] p-1.5 hover:bg-[var(--shayona-surface-subtle)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".shayonabackup,.json"
              onChange={(e) => void handlePickLocalFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)] py-2.5 text-xs font-semibold text-[var(--shayona-accent)] hover:opacity-90"
            >
              <FileCheck2 className="h-4 w-4" />
              {t.backups.chooseFileBtn}
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              aria-label={t.backups.inspectPathLabel}
              value={inspectPathInput}
              onChange={(e) => setInspectPathInput(e.target.value)}
              placeholder="C:\Users\...\Documents\Shayona Backups\shayona-*.shayonabackup"
              className="flex-1 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
            />
            <button
              type="button"
              onClick={() => void handleInspectFilePath(inspectPathInput)}
              className="rounded-lg border border-[var(--shayona-border)] px-3 py-2 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
            >
              {t.backups.inspectBtn}
            </button>
          </div>

          {/* Detected Backups List */}
          <div>
            <div className="text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1.5">
              {t.backups.detectedFilesTitle}
            </div>
            {discovered.length === 0 ? (
              <p className="text-xs text-[var(--shayona-text-secondary)]">
                {t.backups.noDetectedFiles}
              </p>
            ) : (
              <div className="max-h-36 overflow-y-auto divide-y divide-[var(--shayona-border)] rounded-lg border border-[var(--shayona-border)]">
                {discovered.map((item) => (
                  <button
                    key={item.filePath}
                    type="button"
                    onClick={() => void handleInspectFilePath(item.filePath)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[var(--shayona-surface-subtle)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{item.fileName}</div>
                      <div className="text-[11px] text-[var(--shayona-text-secondary)]">
                        {item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'} ·{' '}
                        {formatBytes(item.fileSizeBytes)}
                      </div>
                    </div>
                    <span
                      className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.valid
                          ? 'bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
                          : 'bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)]'
                      }`}
                    >
                      {item.valid ? 'OK' : 'INVALID'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {restoreError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3 py-2 text-xs text-[var(--shayona-baki)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{restoreError}</span>
            </div>
          )}

          {/* Validation Inspection Result */}
          {inspection && (
            <div
              className={`rounded-lg border p-3.5 text-xs space-y-2 ${
                inspection.valid
                  ? 'border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)]'
                  : 'border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)]'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>
                  {inspection.valid ? t.backups.validBadge : t.backups.invalidBadge}
                </span>
                <span>{formatBytes(inspection.fileSizeBytes)}</span>
              </div>

              {inspection.error ? (
                <div className="text-[var(--shayona-baki)]">{inspection.error}</div>
              ) : (
                <>
                  <div className="text-[11px] text-[var(--shayona-text-secondary)]">
                    {new Date(inspection.createdAt).toLocaleString()} · Format:{' '}
                    {inspection.formatVersion} (Schema v{inspection.schemaVersion})
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center bg-[var(--shayona-surface)] rounded p-2 border border-[var(--shayona-border)]">
                    <div>
                      <div className="text-[10px] text-[var(--shayona-text-secondary)]">
                        Invoices
                      </div>
                      <div className="font-bold">{inspection.recordCounts.invoices}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--shayona-text-secondary)]">
                        Payments
                      </div>
                      <div className="font-bold">{inspection.recordCounts.payments}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--shayona-text-secondary)]">
                        Customers
                      </div>
                      <div className="font-bold">
                        {inspection.recordCounts.customers + inspection.recordCounts.buyers}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--shayona-text-secondary)]">
                        Expenses
                      </div>
                      <div className="font-bold">{inspection.recordCounts.expenses}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={restoreBackupMutation.isPending}
                    onClick={() => setShowRestoreConfirm(true)}
                    className="w-full rounded-lg bg-[var(--shayona-accent)] py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {restoreBackupMutation.isPending
                      ? t.backups.restoring
                      : t.backups.restoreBtn}
                  </button>
                </>
              )}
            </div>
          )}

          {restoreResult && (
            <div className="rounded-lg border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] p-3.5 text-xs text-[var(--shayona-jama)] space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                <span>{t.backups.restoreSuccessTitle}</span>
              </div>
              <div className="text-[11px]">
                {t.backups.preRestoreSavedLabel}:{' '}
                <span className="font-mono break-all">{restoreResult.preRestoreBackupPath}</span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Backup Verification History */}
      <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
        <div className="flex items-center gap-2 mb-3">
          <History className="h-4 w-4 text-[var(--shayona-accent)]" />
          <h2 className="text-sm font-bold">{t.backups.historyTitle}</h2>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-[var(--shayona-text-secondary)]">{t.backups.noHistory}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--shayona-border)] uppercase text-[var(--shayona-text-secondary)]">
                  <th className="py-2 pr-3">Date & Time</th>
                  <th className="py-2 pr-3">Trigger</th>
                  <th className="py-2 pr-3">Destination</th>
                  <th className="py-2 pr-3 text-right">Size</th>
                  <th className="py-2 pr-3 text-center">Status</th>
                  <th className="py-2">File Path</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--shayona-border)]">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {new Date(h.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold">{h.triggerType}</td>
                    <td className="py-2.5 pr-3 text-[var(--shayona-text-secondary)]">
                      {h.destinationType}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {formatBytes(h.fileSizeBytes)}
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          h.verified
                            ? 'bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
                            : 'bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)]'
                        }`}
                      >
                        {h.status}
                      </span>
                    </td>
                    <td className="py-2.5 font-mono text-[11px] truncate max-w-xs">
                      {h.backupPath}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={showRestoreConfirm}
        title={t.backups.restoreConfirmTitle}
        message={t.backups.restoreConfirmBody}
        confirmLabel={t.backups.restoreBtn}
        cancelLabel={t.common.cancel}
        destructive
        loading={restoreBackupMutation.isPending}
        onCancel={() => setShowRestoreConfirm(false)}
        onConfirm={() => void handleConfirmRestore()}
      />
    </div>
  );
}
