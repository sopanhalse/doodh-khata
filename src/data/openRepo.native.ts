import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { runTransaction, type Driver } from './driver';
import type { Repo } from './repo';
import { createSqlRepo } from './sqlRepo';

function expoDriver(db: SQLiteDatabase): Driver {
  const exec = (sql: string) => db.execAsync(sql);
  return {
    exec,
    run: async (sql, params = []) => (await db.runAsync(sql, params)).changes,
    all: <T>(sql: string, params: (string | number | null)[] = []) => db.getAllAsync<T>(sql, params),
    transaction: (fn) => runTransaction(exec, fn),
  };
}

let opened: Promise<Repo> | null = null;

/** Resolves to one shared, migrated Repo. After a failure the next call tries again. */
export function openRepo(): Promise<Repo> {
  opened ??= (async () => {
    // A connection of our own: a cached one could be shared with code outside our queue.
    const db = await openDatabaseAsync('doodh-khata.db', { useNewConnection: true });
    try {
      const repo = createSqlRepo(expoDriver(db));
      await repo.init();
      return repo;
    } catch (e) {
      await db.closeAsync().catch(() => undefined);
      throw e;
    }
  })().catch((e: unknown) => {
    opened = null;
    throw e;
  });
  return opened;
}
