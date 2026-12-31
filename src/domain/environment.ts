/**
 * Local desktop runtime environment descriptor.
 * Shayona Desktop operates 100% offline with local SQLite storage and zero cloud dependencies.
 */

export interface LocalRuntimeEnvironment {
  mode: 'local-only';
  cloudSyncEnabled: false;
  requiresInternet: false;
  storageEngine: 'sqlite';
}

export function getLocalRuntimeEnvironment(): LocalRuntimeEnvironment {
  return {
    mode: 'local-only',
    cloudSyncEnabled: false,
    requiresInternet: false,
    storageEngine: 'sqlite',
  };
}
