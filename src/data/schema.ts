import type { Driver } from './driver';
import { MAX_ML, MAX_PAYMENT_PAISE, MAX_RATE_PAISE } from './validate';

const dateCheck = (col: string) =>
  `${col} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(${col}) IS ${col}`;
const intCheck = (col: string, min: number, max: number) =>
  `typeof(${col}) = 'integer' AND ${col} BETWEEN ${min} AND ${max}`;

/**
 * migrations[n] takes the database from user_version n to n + 1.
 * Never edit a migration that has shipped; add a new one at the end.
 * Foreign keys have no CASCADE on purpose: only deleteCustomer may remove a customer's rows.
 */
export const migrations: readonly string[] = [
  `
  CREATE TABLE customers (
    id TEXT PRIMARY KEY NOT NULL CHECK (id <> ''),
    name TEXT NOT NULL CHECK (name <> ''),
    alias TEXT NOT NULL,
    house TEXT NOT NULL,
    phone TEXT NOT NULL CHECK (phone = '' OR (length(phone) = 10 AND phone NOT GLOB '*[^0-9]*')),
    start_date TEXT NOT NULL CHECK (${dateCheck('start_date')}),
    end_date TEXT CHECK (end_date IS NULL OR (${dateCheck('end_date')})),
    opening_paise INTEGER NOT NULL CHECK (${intCheck('opening_paise', -MAX_PAYMENT_PAISE, MAX_PAYMENT_PAISE)})
  );
  CREATE TABLE plans (
    id TEXT PRIMARY KEY NOT NULL CHECK (id <> ''),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    from_date TEXT NOT NULL CHECK (${dateCheck('from_date')}),
    usual_ml INTEGER NOT NULL CHECK (${intCheck('usual_ml', 0, MAX_ML)}),
    rate_paise INTEGER NOT NULL CHECK (${intCheck('rate_paise', 0, MAX_RATE_PAISE)}),
    UNIQUE (customer_id, from_date)
  );
  CREATE TABLE entries (
    customer_id TEXT NOT NULL REFERENCES customers(id),
    entry_date TEXT NOT NULL CHECK (${dateCheck('entry_date')}),
    ml INTEGER NOT NULL CHECK (${intCheck('ml', 0, MAX_ML)}),
    PRIMARY KEY (customer_id, entry_date)
  ) WITHOUT ROWID;
  CREATE INDEX entries_by_date ON entries(entry_date);
  CREATE TABLE payments (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE CHECK (id <> ''),
    customer_id TEXT NOT NULL REFERENCES customers(id),
    pay_date TEXT NOT NULL CHECK (${dateCheck('pay_date')}),
    amount_paise INTEGER NOT NULL CHECK (${intCheck('amount_paise', 1, MAX_PAYMENT_PAISE)})
  );
  CREATE INDEX payments_by_customer ON payments(customer_id, pay_date);
  CREATE TABLE settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  CREATE TABLE voice_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    at TEXT NOT NULL,
    lang TEXT NOT NULL CHECK (lang IN ('mr', 'hi')),
    heard TEXT NOT NULL,
    understood TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('confirmed', 'rejected', 'not_understood'))
  );
  `,
];

async function pragma(db: Driver, name: string): Promise<unknown> {
  const [row] = await db.all<Record<string, unknown>>(`PRAGMA ${name}`);
  return row ? Object.values(row)[0] : undefined;
}

/** Sets up the connection and brings the schema up to date. Refuses a database from a newer app. */
export async function prepare(db: Driver, steps: readonly string[] = migrations): Promise<void> {
  await db.exec('PRAGMA busy_timeout = 5000');
  await db.exec('PRAGMA journal_mode = WAL');
  // FULL makes every commit survive a dead battery; the default in WAL could lose the last ones.
  await db.exec('PRAGMA synchronous = FULL');
  await db.exec('PRAGMA foreign_keys = ON');
  if ((await pragma(db, 'foreign_keys')) !== 1) throw new Error('Foreign keys could not be turned on');

  const version = Number(await pragma(db, 'user_version'));
  if (version > steps.length) {
    throw new Error(`Database version ${version} is newer than this app (${steps.length})`);
  }
  for (let v = version; v < steps.length; v++) {
    await db.transaction(async () => {
      await db.exec(steps[v]!);
      await db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
