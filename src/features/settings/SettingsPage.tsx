import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Lock,
  Plus,
  QrCode,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
  Wifi,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { extract10DigitPhone, normalizePhoneE164 } from '@/domain/phone';
import { shopProfileSchema, ShopProfileFormValues } from '@/domain/validation';
import {
  useCreateLocalOperator,
  useDbStatus,
  useDeleteLocalOperator,
  useDisableAppLock,
  useEnableAppLock,
  useIdleLockMinutes,
  useLocalAuthStatus,
  useMobileSyncStatus,
  usePairMobileDevice,
  useRevokeMobileDevice,
  useSetIdleLockMinutes,
  useSetMobileSyncEnabled,
  useShopProfile,
  useUpdateShopProfile,
} from '@/features/billing/hooks';
import { Dropdown } from '@/components/ui/Dropdown';
import { useLanguage } from '@/localization';
import { useThemeStore } from '@/theme/themeStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { PairedDeviceSummary, PairNewDeviceResponse } from '@/types/billing';

export function SettingsPage() {
  const { t, language, setLanguage } = useLanguage();
  const { themeMode, setThemeMode } = useThemeStore();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const setLockState = useWorkspaceStore((s) => s.setLockState);

  const { data: profile } = useShopProfile(activeUserId);
  const { data: dbStatus } = useDbStatus();
  const { data: authStatus } = useLocalAuthStatus();
  const { data: idleLockMinutes = 10 } = useIdleLockMinutes();
  const updateProfileMutation = useUpdateShopProfile(activeUserId);
  const enableLockMutation = useEnableAppLock();
  const disableLockMutation = useDisableAppLock();
  const createOperatorMutation = useCreateLocalOperator();
  const deleteOperatorMutation = useDeleteLocalOperator();
  const setIdleLockMutation = useSetIdleLockMinutes();
  const { data: syncStatus } = useMobileSyncStatus();
  const setSyncEnabledMutation = useSetMobileSyncEnabled();
  const pairDeviceMutation = usePairMobileDevice();
  const revokeDeviceMutation = useRevokeMobileDevice();

  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [phoneNameInput, setPhoneNameInput] = useState('Counter Phone');
  const [pairingResult, setPairingResult] = useState<PairNewDeviceResponse | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PairedDeviceSummary | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [syncErr, setSyncErr] = useState<string | null>(null);

  const [ownerNameInput, setOwnerNameInput] = useState('Shop Owner');
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [disablePinInput, setDisablePinInput] = useState('');
  const [staffNameInput, setStaffNameInput] = useState('');
  const [staffPinInput, setStaffPinInput] = useState('');
  const [staffOwnerVerifyPin, setStaffOwnerVerifyPin] = useState('');
  const [securityMsg, setSecurityMsg] = useState<string | null>(null);
  const [securityErr, setSecurityErr] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ShopProfileFormValues>({
    resolver: zodResolver(shopProfileSchema),
    defaultValues: { shop_name: 'Shayona Enterprise', phone: '', address: '' },
  });

  useEffect(() => {
    if (profile) {
      reset({
        shop_name: profile.shopName,
        phone: profile.phone ? extract10DigitPhone(profile.phone) : '',
        address: profile.address ?? '',
      });
    }
  }, [profile, reset]);

  const onSaveProfile = async (values: ShopProfileFormValues) => {
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      await updateProfileMutation.mutateAsync({
        shopName: values.shop_name.trim(),
        phone: values.phone?.trim() ? normalizePhoneE164(values.phone.trim()) : null,
        address: values.address?.trim() ? values.address.trim() : null,
        language,
      });
      setSavedMsg(t.settings.profileSaved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile.');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-5 py-3.5">
        <h1 className="text-lg font-bold">{t.settings.title}</h1>
        <p className="text-xs text-[var(--shayona-text-secondary)]">{t.settings.subtitle}</p>
      </div>

      {/* Shop Profile Form */}
      <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
        <form onSubmit={handleSubmit(onSaveProfile)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="shop-name-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.settings.shopNameLabel}
              </label>
              <input
                id="shop-name-input"
                type="text"
                {...register('shop_name')}
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
              />
              {errors.shop_name && (
                <p className="mt-1 text-xs text-[var(--shayona-baki)]">
                  {errors.shop_name.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="shop-phone-input"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.settings.shopPhoneLabel}
              </label>
              <input
                id="shop-phone-input"
                type="text"
                maxLength={10}
                {...register('phone')}
                placeholder="9876543210"
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
              />
              {errors.phone && (
                <p className="mt-1 text-xs text-[var(--shayona-baki)]">{errors.phone.message}</p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="shop-address-input"
              className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
            >
              {t.settings.shopAddressLabel}
            </label>
            <textarea
              id="shop-address-input"
              rows={2}
              {...register('address')}
              className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
            />
          </div>

          {savedMsg && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--shayona-jama)]">
              <CheckCircle2 className="h-4 w-4" />
              <span>{savedMsg}</span>
            </div>
          )}

          {errorMsg && <div className="text-xs text-[var(--shayona-baki)]">{errorMsg}</div>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {t.settings.saveProfileBtn}
          </button>
        </form>
      </section>

      {/* Preferences */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
        <div>
          <div className="text-xs font-semibold text-[var(--shayona-text-secondary)] mb-2">
            {t.settings.languageLabel}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void setLanguage('en')}
              className={`flex-1 rounded-lg border py-2 text-xs font-semibold ${
                language === 'en'
                  ? 'border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)] text-[var(--shayona-accent)]'
                  : 'border-[var(--shayona-border)]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => void setLanguage('gu')}
              className={`flex-1 rounded-lg border py-2 text-xs font-semibold ${
                language === 'gu'
                  ? 'border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)] text-[var(--shayona-accent)]'
                  : 'border-[var(--shayona-border)]'
              }`}
            >
              ગુજરાતી (Gujarati)
            </button>
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-[var(--shayona-text-secondary)] mb-2">
            {t.settings.themeLabel}
          </div>
          <div className="flex gap-2">
            {(['light', 'dark', 'system'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => void setThemeMode(mode)}
                className={`flex-1 rounded-lg border py-2 text-xs font-semibold ${
                  themeMode === mode
                    ? 'border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)] text-[var(--shayona-accent)]'
                    : 'border-[var(--shayona-border)]'
                }`}
              >
                {mode === 'light'
                  ? t.settings.themeLight
                  : mode === 'dark'
                    ? t.settings.themeDark
                    : t.settings.themeSystem}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Local App PIN / Password Lock */}
      <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold">
              {authStatus?.appLockEnabled ? (
                <Lock className="h-4 w-4 text-[var(--shayona-jama)]" />
              ) : (
                <Unlock className="h-4 w-4 text-[var(--shayona-text-secondary)]" />
              )}
              <span>{t.security.title}</span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--shayona-text-secondary)]">
              {t.security.subtitle}
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              authStatus?.appLockEnabled
                ? 'bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
                : 'bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text-secondary)]'
            }`}
          >
            {authStatus?.appLockEnabled ? t.security.statusEnabled : t.security.statusDisabled}
          </span>
        </div>

        {securityErr && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3 py-2 text-xs text-[var(--shayona-baki)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{securityErr}</span>
          </div>
        )}
        {securityMsg && (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--shayona-jama)]">
            <CheckCircle2 className="h-4 w-4" />
            <span>{securityMsg}</span>
          </div>
        )}

        {!authStatus?.appLockEnabled ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label
                htmlFor="lock-owner-name"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.security.ownerNameLabel}
              </label>
              <input
                id="lock-owner-name"
                type="text"
                value={ownerNameInput}
                onChange={(e) => setOwnerNameInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="lock-owner-pin"
                className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
              >
                {t.security.pinLabel}
              </label>
              <input
                id="lock-owner-pin"
                type="password"
                value={ownerPinInput}
                onChange={(e) => setOwnerPinInput(e.target.value)}
                placeholder="••••"
                className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={enableLockMutation.isPending}
              onClick={() => {
                setSecurityErr(null);
                setSecurityMsg(null);
                void enableLockMutation
                  .mutateAsync({ displayName: ownerNameInput, pin: ownerPinInput })
                  .then((updated) => {
                    setOwnerPinInput('');
                    setLockState(false, updated.operators[0] ?? null);
                    setSecurityMsg(t.security.statusEnabled);
                  })
                  .catch((err) => {
                    setSecurityErr(err instanceof Error ? err.message : 'Failed to enable App Lock.');
                  });
              }}
              className="rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {t.security.enableBtn}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Active Operator List */}
            <div className="divide-y divide-[var(--shayona-border)] rounded-lg border border-[var(--shayona-border)]">
              {authStatus.operators.map((op) => (
                <div key={op.id} className="flex items-center justify-between px-3 py-2 text-xs">
                  <div>
                    <span className="font-bold">{op.displayName}</span>
                    <span className="ml-2 rounded bg-[var(--shayona-surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold">
                      {op.role === 'OWNER'
                        ? t.security.operatorRoleOwner
                        : t.security.operatorRoleStaff}
                    </span>
                  </div>
                  {op.role !== 'OWNER' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!staffOwnerVerifyPin.trim()) {
                          setSecurityErr('Enter Owner PIN below to remove a counter staff profile.');
                          return;
                        }
                        setSecurityErr(null);
                        void deleteOperatorMutation
                          .mutateAsync({ ownerPin: staffOwnerVerifyPin, operatorId: op.id })
                          .catch((err) =>
                            setSecurityErr(
                              err instanceof Error ? err.message : 'Failed to delete operator.',
                            ),
                          );
                      }}
                      className="rounded border border-[var(--shayona-baki-border)] p-1 text-[var(--shayona-baki)] hover:bg-[var(--shayona-baki-bg)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Add Counter Staff Operator */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--shayona-text-secondary)] mb-1">
                  {t.security.operatorNameLabel}
                </label>
                <input
                  type="text"
                  value={staffNameInput}
                  onChange={(e) => setStaffNameInput(e.target.value)}
                  placeholder="Staff Name"
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--shayona-text-secondary)] mb-1">
                  {t.security.pinLabel}
                </label>
                <input
                  type="password"
                  value={staffPinInput}
                  onChange={(e) => setStaffPinInput(e.target.value)}
                  placeholder="Staff PIN"
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--shayona-text-secondary)] mb-1">
                  {t.security.ownerPinConfirmLabel}
                </label>
                <input
                  type="password"
                  value={staffOwnerVerifyPin}
                  onChange={(e) => setStaffOwnerVerifyPin(e.target.value)}
                  placeholder="Owner PIN"
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setSecurityErr(null);
                  setSecurityMsg(null);
                  void createOperatorMutation
                    .mutateAsync({
                      ownerPin: staffOwnerVerifyPin,
                      displayName: staffNameInput,
                      role: 'STAFF',
                      pin: staffPinInput,
                    })
                    .then(() => {
                      setStaffNameInput('');
                      setStaffPinInput('');
                      setSecurityMsg('Counter operator added.');
                    })
                    .catch((err) =>
                      setSecurityErr(
                        err instanceof Error ? err.message : 'Failed to add operator.',
                      ),
                    );
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-3 py-1.5 text-xs font-semibold hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.security.addOperatorBtn}
              </button>
            </div>

            {/* Auto-lock Inactivity Timeout, Lock Now & Disable App Lock */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--shayona-border)] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLockState(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--shayona-border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {t.security.lockNowBtn}
                </button>

                <div className="inline-flex items-center gap-2 text-xs">
                  <span className="text-[var(--shayona-text-secondary)] font-medium">
                    {t.security.autoLockLabel}:
                  </span>
                  <Dropdown
                    size="sm"
                    ariaLabel={t.security.autoLockLabel}
                    value={String(idleLockMinutes)}
                    options={[
                      { value: '5', label: t.security.autoLockMinutes.replace('{m}', '5') },
                      { value: '10', label: t.security.autoLockMinutes.replace('{m}', '10') },
                      { value: '15', label: t.security.autoLockMinutes.replace('{m}', '15') },
                      { value: '30', label: t.security.autoLockMinutes.replace('{m}', '30') },
                      { value: '0', label: t.security.autoLockNever },
                    ]}
                    onChange={(val) => {
                      const mins = parseInt(val, 10);
                      void setIdleLockMutation.mutateAsync(mins);
                    }}
                    menuMinWidth={160}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={disablePinInput}
                  onChange={(e) => setDisablePinInput(e.target.value)}
                  placeholder={t.security.ownerPinConfirmLabel}
                  className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSecurityErr(null);
                    setSecurityMsg(null);
                    void disableLockMutation
                      .mutateAsync(disablePinInput)
                      .then(() => {
                        setDisablePinInput('');
                        setSecurityMsg(t.security.statusDisabled);
                      })
                      .catch((err) =>
                        setSecurityErr(
                          err instanceof Error ? err.message : 'Failed to disable App Lock.',
                        ),
                      );
                  }}
                  className="rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--shayona-baki)] hover:opacity-90"
                >
                  {t.security.disableBtn}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Mobile Devices (Wi-Fi LAN Sync) */}
      <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[var(--shayona-accent)]" />
              Mobile devices
            </h2>
            <p className="text-xs text-[var(--shayona-text-secondary)]">
              Sync offline Android phones over private office Wi-Fi (HTTP port {syncStatus?.port ?? 8787})
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                syncStatus?.enabled
                  ? 'bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)] border border-[var(--shayona-jama-border)]'
                  : 'bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text-secondary)] border border-[var(--shayona-border)]'
              }`}
            >
              {syncStatus?.enabled ? 'Sync Enabled' : 'Sync Off'}
            </span>
            <button
              type="button"
              disabled={setSyncEnabledMutation.isPending}
              onClick={() => {
                setSyncErr(null);
                setSyncMsg(null);
                const next = !syncStatus?.enabled;
                void setSyncEnabledMutation
                  .mutateAsync(next)
                  .then(() => {
                    setSyncMsg(next ? 'Mobile Wi-Fi sync enabled.' : 'Mobile Wi-Fi sync disabled.');
                  })
                  .catch((err) =>
                    setSyncErr(err instanceof Error ? err.message : 'Failed to update sync mode.'),
                  );
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                syncStatus?.enabled
                  ? 'border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text)] hover:opacity-90'
                  : 'bg-[var(--shayona-accent)] text-white hover:opacity-90'
              }`}
            >
              {syncStatus?.enabled ? 'Disable Sync' : 'Enable Sync'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Wifi className="h-3.5 w-3.5 text-[var(--shayona-accent)] shrink-0" />
            <span className="text-[var(--shayona-text-secondary)]">Laptop LAN Endpoint:</span>
            <code className="font-mono font-bold text-[var(--shayona-text)]">
              http://{syncStatus?.localIp ?? '127.0.0.1'}:{syncStatus?.port ?? 8787}
            </code>
          </div>
          <span className="text-[11px] text-[var(--shayona-text-muted)]">
            Private Wi-Fi only · Do not port-forward
          </span>
        </div>

        {syncErr && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-3 py-2 text-xs text-[var(--shayona-baki)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{syncErr}</span>
          </div>
        )}
        {syncMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)] px-3 py-2 text-xs text-[var(--shayona-jama)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{syncMsg}</span>
          </div>
        )}

        {/* Pair New Phone */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
          <div className="sm:col-span-3">
            <label
              htmlFor="sync-phone-name"
              className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
            >
              Phone Name
            </label>
            <input
              id="sync-phone-name"
              type="text"
              value={phoneNameInput}
              onChange={(e) => setPhoneNameInput(e.target.value)}
              placeholder="e.g. Father Phone"
              className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={pairDeviceMutation.isPending}
            onClick={() => {
              setSyncErr(null);
              setSyncMsg(null);
              void pairDeviceMutation
                .mutateAsync(phoneNameInput)
                .then((res) => {
                  setPairingResult(res);
                  setSyncMsg(
                    `Paired "${res.device.deviceName}" (${res.device.prefix}). Scan the QR code below.`,
                  );
                })
                .catch((err) =>
                  setSyncErr(err instanceof Error ? err.message : 'Failed to pair device.'),
                );
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5" />
            Pair Phone
          </button>
        </div>

        {/* One-time Pairing QR Code Display */}
        {pairingResult && (
          <div className="rounded-xl border border-[var(--shayona-accent)]/40 bg-[var(--shayona-surface-subtle)] p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="shrink-0 rounded-xl border border-[var(--shayona-border)] bg-white p-2.5">
              <img
                src={`data:image/svg+xml;utf8,${encodeURIComponent(pairingResult.qrSvg)}`}
                alt="Mobile sync pairing QR code"
                className="h-44 w-44 object-contain"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-2 text-xs">
              <div className="font-bold text-sm text-[var(--shayona-text)]">
                Pairing QR Ready — {pairingResult.device.deviceName} (Bill Prefix{' '}
                <span className="text-[var(--shayona-accent)]">{pairingResult.device.prefix}</span>)
              </div>
              <p className="text-[var(--shayona-text-secondary)]">
                Scan this QR code in the Shayona Mobile app. The secret bearer token is shown once
                and stored hashed on this laptop.
              </p>
              <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-2 font-mono text-[11px] break-all text-[var(--shayona-text-secondary)]">
                IP: {pairingResult.localIp}:{pairingResult.port} · Prefix:{' '}
                {pairingResult.device.prefix}-0001 · Token: {pairingResult.token.slice(0, 12)}...
              </div>
              <button
                type="button"
                onClick={() => setPairingResult(null)}
                className="rounded-lg border border-[var(--shayona-border)] px-3 py-1 text-xs font-semibold hover:bg-[var(--shayona-surface)] cursor-pointer"
              >
                Hide QR Code
              </button>
            </div>
          </div>
        )}

        {/* Paired Devices List */}
        {(syncStatus?.devices.length ?? 0) > 0 && (
          <div className="divide-y divide-[var(--shayona-border)] rounded-lg border border-[var(--shayona-border)]">
            {syncStatus?.devices.map((dev) => (
              <div key={dev.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[var(--shayona-text)]">{dev.deviceName}</span>
                    <span className="rounded bg-[var(--shayona-accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--shayona-accent)]">
                      {dev.prefix}-####
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        dev.active
                          ? 'bg-[var(--shayona-jama-bg)] text-[var(--shayona-jama)]'
                          : 'bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)]'
                      }`}
                    >
                      {dev.active ? 'Active' : 'Revoked'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--shayona-text-muted)]">
                    Last sync:{' '}
                    {dev.lastSyncAt ? new Date(dev.lastSyncAt).toLocaleString() : 'Never synced yet'}
                  </div>
                </div>

                {dev.active && (
                  <button
                    type="button"
                    onClick={() => setRevokeTarget(dev)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--shayona-baki)] hover:opacity-90 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Paired Phone"
        message={`Revoke "${revokeTarget?.deviceName ?? ''}" (${revokeTarget?.prefix ?? ''})? That phone will no longer be able to sync until re-paired.`}
        confirmLabel="Revoke"
        cancelLabel={t.common.cancel}
        destructive
        loading={revokeDeviceMutation.isPending}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => {
          if (!revokeTarget) return;
          void revokeDeviceMutation.mutateAsync(revokeTarget.id).then(() => {
            setSyncMsg(`Revoked "${revokeTarget.deviceName}".`);
            setRevokeTarget(null);
          });
        }}
      />

      {/* SQLite Engine Status */}
      <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
        <div className="flex items-center gap-2 text-sm font-bold mb-3">
          <Database className="h-4 w-4 text-[var(--shayona-jama)]" />
          <span>{t.settings.sqliteStatusTitle}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <span className="text-[var(--shayona-text-secondary)]">{t.settings.migrationsLabel}: </span>
            <span className="font-semibold">
              {dbStatus?.appliedMigrations.join(', ') ?? '1, 2, 3'}
            </span>
          </div>
          <div>
            <span className="text-[var(--shayona-text-secondary)]">{t.settings.fkLabel}: </span>
            <span className="font-semibold text-[var(--shayona-jama)]">
              {dbStatus?.foreignKeysEnabled ? t.settings.enabled : 'Disabled'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--shayona-jama)]" />
            <span className="text-[var(--shayona-text-secondary)]">{t.settings.integrityLabel}: </span>
            <span className="font-semibold text-[var(--shayona-jama)]">
              {dbStatus?.integrityOk ? t.settings.integrityOk : 'Error'}
            </span>
          </div>
          <div className="sm:col-span-3 truncate text-[var(--shayona-text-secondary)] font-mono">
            {dbStatus?.dbPath}
          </div>
        </div>
      </section>
    </div>
  );
}
