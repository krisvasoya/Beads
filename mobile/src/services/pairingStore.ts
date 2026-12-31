import * as SecureStore from 'expo-secure-store';

import type { SqlDatabase } from '../db/driver';
import { deleteAppMeta, getAppMeta, setAppMeta } from '../db/snapshotStore';
import type { PairingQrPayload, StoredPairingConfig } from '../types/sync';

const SECURE_TOKEN_KEY = 'shayona_mobile_sync_token';
const PAIRING_CONFIG_META_KEY = 'pairing_config';
const LANGUAGE_META_KEY = 'app_language';
const THEME_META_KEY = 'app_theme';

export type AppLanguage = 'en' | 'gu';
export type ThemeMode = 'light' | 'dark' | 'system';

export function parsePairingQrPayload(raw: string): PairingQrPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    throw new Error('Invalid pairing QR code format.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid pairing QR payload.');
  }

  const obj = parsed as Record<string, unknown>;
  const ip = typeof obj.ip === 'string' ? obj.ip.trim() : '';
  const port = typeof obj.port === 'number' ? Math.trunc(obj.port) : Number(obj.port);
  const token = typeof obj.token === 'string' ? obj.token.trim() : '';
  const prefix = typeof obj.prefix === 'string' ? obj.prefix.trim() : '';
  const shopName =
    typeof obj.shopName === 'string' && obj.shopName.trim().length > 0
      ? obj.shopName.trim()
      : 'Shayona Enterprise';

  if (!ip) {
    throw new Error('Pairing QR is missing the laptop IP address.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Pairing QR has an invalid port number.');
  }
  if (token.length < 16) {
    throw new Error('Pairing QR is missing a valid bearer token.');
  }
  if (!prefix) {
    throw new Error('Pairing QR is missing a phone bill prefix.');
  }

  return { ip, port, token, prefix, shopName };
}

export async function savePairingToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(SECURE_TOKEN_KEY, token.trim());
}

export async function loadPairingToken(): Promise<string | null> {
  return SecureStore.getItemAsync(SECURE_TOKEN_KEY);
}

export async function clearPairingToken(): Promise<void> {
  await SecureStore.deleteItemAsync(SECURE_TOKEN_KEY);
}

export async function loadPairingConfig(db: SqlDatabase): Promise<StoredPairingConfig | null> {
  const raw = await getAppMeta(db, PAIRING_CONFIG_META_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredPairingConfig>;
    if (!parsed.ip || !parsed.port || !parsed.prefix) return null;
    return {
      ip: parsed.ip,
      port: parsed.port,
      prefix: parsed.prefix,
      shopName: parsed.shopName || 'Shayona Enterprise',
      lastSyncAt: parsed.lastSyncAt ?? null,
    };
  } catch {
    return null;
  }
}

export async function savePairingConfig(
  db: SqlDatabase,
  config: StoredPairingConfig,
): Promise<void> {
  await setAppMeta(db, PAIRING_CONFIG_META_KEY, JSON.stringify(config));
}

export async function clearPairingConfig(db: SqlDatabase): Promise<void> {
  await deleteAppMeta(db, PAIRING_CONFIG_META_KEY);
}

/**
 * Removes pairing token and server address cleanly without ever discarding
 * unsynced local records or `sync_outbox` entries.
 */
export async function unpairPreservingPendingChanges(db: SqlDatabase): Promise<{
  preservedOutboxCount: number;
}> {
  const { getOutboxCounts } = await import('../db/offlineMutations');
  const { clearBusinessSnapshot } = await import('../db/snapshotStore');
  await clearPairingToken();
  await clearPairingConfig(db);
  const counts = await getOutboxCounts(db);
  const totalUnsynced = counts.pending + counts.attention;
  if (totalUnsynced === 0) {
    await clearBusinessSnapshot(db);
  }
  return { preservedOutboxCount: totalUnsynced };
}

export async function loadLanguagePreference(db: SqlDatabase): Promise<AppLanguage> {
  const val = await getAppMeta(db, LANGUAGE_META_KEY);
  return val === 'gu' ? 'gu' : 'en';
}

export async function saveLanguagePreference(db: SqlDatabase, lang: AppLanguage): Promise<void> {
  await setAppMeta(db, LANGUAGE_META_KEY, lang);
}

export async function loadThemePreference(db: SqlDatabase): Promise<ThemeMode> {
  const val = await getAppMeta(db, THEME_META_KEY);
  if (val === 'light' || val === 'dark' || val === 'system') return val;
  return 'system';
}

export async function saveThemePreference(db: SqlDatabase, theme: ThemeMode): Promise<void> {
  await setAppMeta(db, THEME_META_KEY, theme);
}
