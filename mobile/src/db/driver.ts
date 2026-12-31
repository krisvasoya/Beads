import * as SQLite from 'expo-sqlite';

export type SqlBindValue = string | number | null;

export interface SqlDatabase {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: SqlBindValue[]): Promise<void>;
  getAllAsync<T>(source: string, params?: SqlBindValue[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params?: SqlBindValue[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

let cachedDbPromise: Promise<SqlDatabase> | null = null;

export function openMobileDatabase(): Promise<SqlDatabase> {
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = (async () => {
    const rawDb = await SQLite.openDatabaseAsync('shayona_mobile.db');
    return {
      execAsync: (source) => rawDb.execAsync(source),
      runAsync: async (source, params = []) => {
        await rawDb.runAsync(source, params);
      },
      getAllAsync: (source, params = []) => rawDb.getAllAsync(source, params),
      getFirstAsync: (source, params = []) => rawDb.getFirstAsync(source, params),
      withTransactionAsync: (task) => rawDb.withExclusiveTransactionAsync(task),
    };
  })();

  return cachedDbPromise;
}
