import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Database } from 'lucide-react';
import { extract10DigitPhone, normalizePhoneE164 } from '@/domain/phone';
import { shopProfileSchema, ShopProfileFormValues } from '@/domain/validation';
import { useDbStatus, useShopProfile, useUpdateShopProfile } from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { useThemeStore } from '@/theme/themeStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

export function SettingsPage() {
  const { t, language, setLanguage } = useLanguage();
  const { themeMode, setThemeMode } = useThemeStore();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);

  const { data: profile } = useShopProfile(activeUserId);
  const { data: dbStatus } = useDbStatus();
  const updateProfileMutation = useUpdateShopProfile(activeUserId);

  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

      {/* SQLite Engine Status */}
      <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
        <div className="flex items-center gap-2 text-sm font-bold mb-3">
          <Database className="h-4 w-4 text-[var(--shayona-jama)]" />
          <span>{t.settings.sqliteStatusTitle}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-[var(--shayona-text-secondary)]">{t.settings.migrationsLabel}: </span>
            <span className="font-semibold">
              {dbStatus?.appliedMigrations.join(', ') ?? '1, 2'}
            </span>
          </div>
          <div>
            <span className="text-[var(--shayona-text-secondary)]">{t.settings.fkLabel}: </span>
            <span className="font-semibold text-[var(--shayona-jama)]">
              {dbStatus?.foreignKeysEnabled ? t.settings.enabled : 'Disabled'}
            </span>
          </div>
          <div className="sm:col-span-2 truncate text-[var(--shayona-text-secondary)]">
            {dbStatus?.dbPath}
          </div>
        </div>
      </section>
    </div>
  );
}
