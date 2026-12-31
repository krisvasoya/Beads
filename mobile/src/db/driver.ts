import * as SQLite from 'expo-sqlite';

export type SqlBindValue = string | number | null;

export interface SqlExecutor {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: SqlBindValue[]): Promise<void>;
  getAllAsync<T>(source: string, params?: SqlBindValue[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params?: SqlBindValue[]): Promise<T | null>;
}

export interface SqlDatabase extends SqlExecutor {
  withTransactionAsync(task: (txn: SqlExecutor) => Promise<void>): Promise<void>;
}

function wrapExecutor(target: SQLite.SQLiteDatabase): SqlExecutor {
  return {
    execAsync: (source) => target.execAsync(source),
    runAsync: async (source, params = []) => {
      await target.runAsync(source, params);
    },
    getAllAsync: (source, params = []) => target.getAllAsync(source, params),
    getFirstAsync: (source, params = []) => target.getFirstAsync(source, params),
  };
}

let cachedDbPromise: Promise<SqlDatabase> | null = null;

export function openMobileDatabase(): Promise<SqlDatabase> {
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = (async () => {
    const rawDb = await SQLite.openDatabaseAsync('shayona_mobile.db');
    return {
      ...wrapExecutor(rawDb),
      withTransactionAsync: (task) =>
        rawDb.withExclusiveTransactionAsync(async (txn) => {
          await task(wrapExecutor(txn));
        }),
    };
  })();

  return cachedDbPromise;
}
