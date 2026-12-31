export type SqlValue = string | number | null;

/** The little that SqlRepo needs from a SQLite library. One driver = one connection. */
export interface Driver {
  /** Runs one or more statements without parameters. */
  exec(sql: string): Promise<void>;
  /** Runs one statement and returns the number of changed rows. */
  run(sql: string, params?: SqlValue[]): Promise<number>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Commits if fn resolves, rolls back and rethrows if it rejects. SqlRepo never overlaps calls. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

/**
 * Transaction on the driver's own connection. expo-sqlite's withExclusiveTransactionAsync is not used:
 * it opens a new connection on which foreign keys are off and cannot be turned on. Isolation from
 * other async calls comes from the queue in SqlRepo.
 */
export async function runTransaction<T>(exec: (sql: string) => Promise<void>, fn: () => Promise<T>): Promise<T> {
  await exec('BEGIN EXCLUSIVE');
  try {
    const result = await fn();
    await exec('COMMIT');
    return result;
  } catch (e) {
    try {
      await exec('ROLLBACK');
    } catch {
      // SQLite may have rolled back by itself (disk full). Keep the first error.
    }
    throw e;
  }
}
