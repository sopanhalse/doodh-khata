/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Customer, Ledger, Payment, Plan, VoiceLogRow } from '@/domain/types';
import { makeBackup, readBackup } from '@/data/backup';
import { runTransaction, type Driver } from '@/data/driver';
import { createMemoryRepo } from '@/data/memoryRepo';
import { VOICE_LOG_LIMIT, type Repo } from '@/data/repo';
import { migrations, prepare } from '@/data/schema';
import { createSqlRepo } from '@/data/sqlRepo';

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Node's built-in SQLite, so installing the project never has to compile anything. */
class Database extends DatabaseSync {
  pragma(text: string): unknown {
    const row = this.prepare(`PRAGMA ${text}`).get() as Record<string, unknown> | undefined;
    return row && Object.values(row)[0];
  }
}

/** Every call yields first, like the native bridge, so badly serialised calls would really interleave. */
function driverFor(db: Database, before: (sql: string) => void = () => undefined): Driver {
  const exec = async (sql: string) => {
    await tick();
    before(sql);
    db.exec(sql);
  };
  return {
    exec,
    async run(sql, params = []) {
      await tick();
      before(sql);
      return Number(db.prepare(sql).run(...params).changes);
    },
    async all<T>(sql: string, params: (string | number | null)[] = []) {
      await tick();
      before(sql);
      return db.prepare(sql).all(...params).map((row) => ({ ...row })) as T[];
    },
    transaction: (fn) => runTransaction(exec, fn),
  };
}

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
  vi.restoreAllMocks();
});

function memoryDb() {
  const db = new Database(':memory:');
  cleanup.push(() => db.close());
  return db;
}
function dbFile() {
  const dir = mkdtempSync(path.join(tmpdir(), 'khata-'));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'test.db');
}

const customer = (id: string, more: Partial<Customer> = {}): Customer => ({
  id, name: `सुनीता ${id}`, alias: 'Sunita', house: "A-1; DROP TABLE customers; --'", phone: '9876543210',
  startDate: '2026-01-01', endDate: null, openingPaise: 0, ...more,
});
const plan = (id: string, customerId: string, more: Partial<Plan> = {}): Plan => ({
  id, customerId, from: '2026-01-01', usualMl: 1500, ratePaisePerLitre: 6050, ...more,
});
const payment = (id: string, customerId: string, more: Partial<Payment> = {}): Payment => ({
  id, customerId, date: '2026-01-31', amountPaise: 50000, ...more,
});
const log = (id: string, more: Partial<VoiceLogRow> = {}): VoiceLogRow => ({
  id, at: '2026-01-01T05:00:00.000Z', lang: 'mr', heard: 'सुनीता दोन लिटर', understood: '2 L', outcome: 'confirmed', ...more,
});
const empty: Ledger = { customers: [], plans: [], entries: [], payments: [] };
const sample = (): Ledger => ({
  customers: [customer('a'), customer('b', { phone: '', endDate: '2026-02-28', openingPaise: -12_345 })],
  plans: [plan('p1', 'a'), plan('p2', 'a', { from: '2026-02-01', usualMl: 2000 }), plan('p3', 'b')],
  entries: [{ customerId: 'a', date: '2026-01-02', ml: 0 }, { customerId: 'b', date: '2026-01-02', ml: 750 }],
  payments: [payment('m1', 'a'), payment('m2', 'b', { date: '2026-02-01' })],
});

describe.each<[string, () => Repo]>([
  ['sql', () => createSqlRepo(driverFor(memoryDb()))],
  ['memory', () => { let text: string | null = null; return createMemoryRepo({ read: () => text, write: (t) => { text = t; } }); }],
])('Repo contract: %s', (_name, open) => {
  it('starts empty and init can be repeated', async () => {
    const repo = open();
    await Promise.all([repo.init(), repo.init()]);
    expect(await repo.load()).toEqual(empty);
  });

  it('saves, updates and returns a customer with its plan', async () => {
    const repo = open();
    await repo.saveCustomer(customer('a'), plan('p1', 'a'));
    await repo.setEntry({ customerId: 'a', date: '2026-01-05', ml: 500 });
    await repo.addPayment(payment('m1', 'a'));
    await repo.saveCustomer(customer('a', { name: 'नवीन नाव' }), null);
    expect(await repo.load()).toEqual({
      customers: [customer('a', { name: 'नवीन नाव' })],
      plans: [plan('p1', 'a')],
      entries: [{ customerId: 'a', date: '2026-01-05', ml: 500 }],
      payments: [payment('m1', 'a')],
    });
  });

  it('replaces a plan with the same start date and keeps the others', async () => {
    const repo = open();
    await repo.saveCustomer(customer('a'), plan('p1', 'a'));
    await repo.saveCustomer(customer('a'), plan('p2', 'a', { from: '2026-02-01', usualMl: 2000 }));
    await repo.saveCustomer(customer('a'), plan('p3', 'a', { from: '2026-02-01', usualMl: 2500 }));
    await repo.saveCustomer(customer('a'), plan('p1', 'a', { usualMl: 1000 }));
    expect((await repo.load()).plans).toEqual([
      plan('p1', 'a', { usualMl: 1000 }),
      plan('p3', 'a', { from: '2026-02-01', usualMl: 2500 }),
    ]);
  });

  it('refuses a plan id reused for another date, and undoes the customer change with it', async () => {
    const repo = open();
    await repo.saveCustomer(customer('a'), plan('p1', 'a'));
    const before = await repo.load();
    await expect(repo.saveCustomer(customer('a', { name: 'X' }), plan('p1', 'a', { from: '2026-03-01' }))).rejects.toThrow();
    await expect(repo.saveCustomer(customer('b'), plan('p1', 'b'))).rejects.toThrow();
    await expect(repo.saveCustomer(customer('b'), plan('p9', 'a'))).rejects.toThrow();
    expect(await repo.load()).toEqual(before);
  });

  it('ends and reactivates a customer, and rejects an unknown one', async () => {
    const repo = open();
    await repo.saveCustomer(customer('a'), null);
    await repo.endCustomer('a', '2026-03-31');
    expect((await repo.load()).customers[0]!.endDate).toBe('2026-03-31');
    await repo.reactivateCustomer('a');
    expect((await repo.load()).customers[0]!.endDate).toBeNull();
    await expect(repo.endCustomer('zz', '2026-03-31')).rejects.toThrow('not found');
    await expect(repo.reactivateCustomer('zz')).rejects.toThrow('not found');
    await expect(repo.endCustomer('a', '2026-02-30')).rejects.toThrow();
  });

  it('undoes a plan and the customer details together', async () => {
    const repo = open();
    await repo.replaceAll(sample());
    await repo.undoPlan(customer('a', { name: 'आधीचे' }), '2026-02-01');
    const l = await repo.load();
    expect(l.customers[0]!.name).toBe('आधीचे');
    expect(l.plans.map((p) => p.id)).toEqual(['p1', 'p3']);
    await expect(repo.undoPlan(customer('a', { name: ' ' }), '2026-01-01')).rejects.toThrow();
    await expect(repo.undoPlan(customer('a'), '2026-02-30')).rejects.toThrow();
    expect(await repo.load()).toEqual(l);
  });

  it('restarts a customer: plans, cleared days and end date together', async () => {
    const repo = open();
    await repo.replaceAll(sample());
    const zero = plan('z', 'b', { from: '2026-03-01', usualMl: 0 });
    const again = plan('n', 'b', { from: '2026-03-10' });
    await repo.setEntry({ customerId: 'b', date: '2026-03-05', ml: 9 });
    await repo.restartCustomer('b', [zero, again], ['2026-03-05']);
    const l = sample();
    expect(await repo.load()).toEqual({ ...l, customers: [l.customers[0], { ...l.customers[1], endDate: null }], plans: [...l.plans, zero, again] });
  });

  it('refuses a bad restart and changes nothing', async () => {
    const repo = open();
    await repo.replaceAll(sample());
    const good = plan('n', 'b', { from: '2026-03-10' });
    const bad = [
      repo.restartCustomer('b', [good, plan('p1', 'b', { from: '2026-03-11' })], ['2026-01-02']), // id belongs to another plan
      repo.restartCustomer('b', [good, plan('q', 'a')], []),
      repo.restartCustomer('b', [good], ['2026-02-30']),
      repo.restartCustomer('zz', [], []),
    ];
    for (const r of await Promise.allSettled(bad)) expect(r.status).toBe('rejected');
    expect(await repo.load()).toEqual(sample());
  });

  it('deletes only the chosen customer', async () => {
    const repo = open();
    const l = sample();
    await repo.replaceAll(l);
    await repo.deleteCustomer('a');
    expect(await repo.load()).toEqual({
      customers: [l.customers[1]], plans: [l.plans[2]], entries: [l.entries[1]], payments: [l.payments[1]],
    });
  });

  it('sets, overwrites and clears a day', async () => {
    const repo = open();
    await repo.saveCustomer(customer('a'), null);
    await repo.setEntry({ customerId: 'a', date: '2026-01-05', ml: 500 });
    await repo.setEntry({ customerId: 'a', date: '2026-01-05', ml: 0 });
    await repo.setEntry({ customerId: 'a', date: '2026-01-04', ml: 700 });
    expect((await repo.load()).entries).toEqual([
      { customerId: 'a', date: '2026-01-04', ml: 700 },
      { customerId: 'a', date: '2026-01-05', ml: 0 },
    ]);
    await repo.clearEntry('a', '2026-01-05');
    await repo.clearEntry('a', '2026-01-05');
    expect((await repo.load()).entries).toHaveLength(1);
  });

  it('adds and deletes payments, and refuses the same payment twice', async () => {
    const repo = open();
    await repo.saveCustomer(customer('a'), null);
    await repo.addPayment(payment('m1', 'a'));
    await expect(repo.addPayment(payment('m1', 'a'))).rejects.toThrow();
    await repo.addPayment(payment('m2', 'a'));
    expect((await repo.load()).payments.map((p) => p.id)).toEqual(['m1', 'm2']);
    await repo.deletePayment('m1');
    expect((await repo.load()).payments.map((p) => p.id)).toEqual(['m2']);
  });

  it('rejects invalid values and unknown customers without changing anything', async () => {
    const repo = open();
    await repo.saveCustomer(customer('a'), plan('p1', 'a'));
    const before = await repo.load();
    const bad: Promise<void>[] = [
      repo.setEntry({ customerId: 'a', date: '2026-01-01', ml: -1 }),
      repo.setEntry({ customerId: 'a', date: '2026-01-01', ml: 1.5 }),
      repo.setEntry({ customerId: 'a', date: '2026-01-01', ml: Number.NaN }),
      repo.setEntry({ customerId: 'a', date: '2026-02-29', ml: 1 }),
      repo.setEntry({ customerId: 'zz', date: '2026-01-01', ml: 1 }),
      repo.addPayment(payment('m', 'a', { amountPaise: 0 })),
      repo.addPayment(payment('m', 'zz')),
      repo.saveCustomer(customer('b', { phone: '12345' }), null),
      repo.saveCustomer(customer('b', { name: '  ' }), null),
      repo.saveCustomer(customer('b', { openingPaise: 1.5 }), null),
      repo.saveCustomer(customer('b'), plan('p2', 'b', { ratePaisePerLitre: -1 })),
    ];
    for (const r of await Promise.allSettled(bad)) expect(r.status).toBe('rejected');
    expect(await repo.load()).toEqual(before);
  });

  it('stores settings', async () => {
    const repo = open();
    expect(await repo.getSetting('lang')).toBeNull();
    expect(await repo.getSetting('toString')).toBeNull();
    await repo.setSetting('lang', 'mr');
    await repo.setSetting('lang', 'hi');
    expect(await repo.getSetting('lang')).toBe('hi');
  });

  it('keeps the voice log newest first and capped', async () => {
    const repo = open();
    const all = Array.from({ length: VOICE_LOG_LIMIT + 5 }, (_, i) => log(`v${i}`));
    await Promise.all(all.map((r) => repo.addVoiceLog(r)));
    const rows = await repo.listVoiceLog();
    expect(rows).toHaveLength(VOICE_LOG_LIMIT);
    expect(rows[0]).toEqual(all.at(-1));
    expect(rows.at(-1)!.id).toBe('v5');
    await repo.clearVoiceLog();
    expect(await repo.listVoiceLog()).toEqual([]);
  });

  it('replaces the ledger but not settings or voice log', async () => {
    const repo = open();
    await repo.saveCustomer(customer('old'), plan('p1', 'old'));
    await repo.setSetting('lang', 'mr');
    await repo.addVoiceLog(log('v1'));
    await repo.replaceAll(sample());
    expect(await repo.load()).toEqual(sample());
    expect(await repo.getSetting('lang')).toBe('mr');
    expect(await repo.listVoiceLog()).toHaveLength(1);
  });

  it('keeps the old ledger if the new one is invalid', async () => {
    const repo = open();
    await repo.replaceAll(sample());
    const bad = sample();
    bad.payments.push(payment('m3', 'nobody'));
    await expect(repo.replaceAll(bad)).rejects.toThrow('missing customer');
    expect(await repo.load()).toEqual(sample());
  });

  it('survives a backup round trip', async () => {
    const repo = open();
    await repo.replaceAll(sample());
    const result = readBackup(makeBackup(await repo.load(), new Date()));
    if (!result.ok) throw new Error(result.error);
    const other = open();
    await other.replaceAll(result.ledger);
    expect(await other.load()).toEqual(sample());
  });

  it('runs concurrent calls in order, and failures do not affect their neighbours', async () => {
    const repo = open();
    await repo.saveCustomer(customer('a'), null);
    const jobs: Promise<unknown>[] = [];
    for (let i = 1; i <= 50; i++) {
      jobs.push(repo.setEntry({ customerId: 'a', date: '2026-01-01', ml: i }));
      jobs.push(repo.addPayment(payment(`m${i}`, i % 10 === 0 ? 'nobody' : 'a')));
      jobs.push(repo.saveCustomer(customer(`c${i}`), plan(`p${i}`, `c${i}`)));
    }
    const results = await Promise.allSettled(jobs);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(5);
    const l = await repo.load();
    expect(l.entries).toEqual([{ customerId: 'a', date: '2026-01-01', ml: 50 }]);
    expect(l.payments).toHaveLength(45);
    expect(l.customers).toHaveLength(51);
    expect(l.plans).toHaveLength(50);
  });

  it('never shows a half finished restore to a concurrent reader', async () => {
    const repo = open();
    await repo.replaceAll(sample());
    const one: Ledger = { ...empty, customers: [customer('x')] };
    const [, during, , after] = await Promise.all([
      repo.replaceAll(one), repo.load(), repo.replaceAll(sample()), repo.load(),
    ]);
    expect(during).toEqual(one);
    expect(after).toEqual(sample());
  });
});

describe('SQLite storage', () => {
  it('migrates an empty file, and reopens it with data, WAL and foreign keys', async () => {
    const file = dbFile();
    const first = new Database(file);
    await createSqlRepo(driverFor(first)).replaceAll(sample());
    expect(first.pragma('user_version')).toBe(migrations.length);
    first.close();
    const second = new Database(file);
    expect(await createSqlRepo(driverFor(second)).load()).toEqual(sample());
    expect(second.pragma('journal_mode')).toBe('wal');
    expect(second.pragma('foreign_keys')).toBe(1);
    expect(second.pragma('synchronous')).toBe(2);
    second.close();
  });

  it('applies only new migrations and keeps the data', async () => {
    const db = memoryDb();
    await createSqlRepo(driverFor(db)).replaceAll(sample());
    await prepare(driverFor(db), [...migrations, 'ALTER TABLE customers ADD COLUMN note TEXT']);
    expect(db.pragma('user_version')).toBe(migrations.length + 1);
    expect(db.prepare('SELECT count(*) AS n FROM customers WHERE note IS NULL').get()).toEqual({ n: 2 });
  });

  it('rolls a failing migration back completely and can retry', async () => {
    const db = memoryDb();
    const driver = driverFor(db);
    await createSqlRepo(driver).replaceAll(sample());
    const broken = 'CREATE TABLE extra (x); DELETE FROM entries; SELECT * FROM missing;';
    await expect(prepare(driver, [...migrations, broken])).rejects.toThrow();
    expect(db.pragma('user_version')).toBe(migrations.length);
    expect(db.prepare("SELECT * FROM sqlite_master WHERE name = 'extra'").all()).toEqual([]);
    expect(await createSqlRepo(driver).load()).toEqual(sample());
  });

  it('refuses a database from a newer app and leaves it alone', async () => {
    const db = memoryDb();
    db.pragma(`user_version = ${migrations.length + 1}`);
    const repo = createSqlRepo(driverFor(db));
    await expect(repo.init()).rejects.toThrow('newer');
    await expect(repo.setSetting('a', 'b')).rejects.toThrow('newer');
    expect(db.prepare('SELECT * FROM sqlite_master').all()).toEqual([]);
  });

  it('can be used after a first init that failed', async () => {
    let broken = true;
    const repo = createSqlRepo(driverFor(memoryDb(), (sql) => {
      if (broken && sql.includes('CREATE TABLE')) throw new Error('disk full');
    }));
    await expect(repo.init()).rejects.toThrow('disk full');
    broken = false;
    expect(await repo.load()).toEqual(empty);
  });

  it.each([
    ['negative ml', "INSERT INTO entries VALUES ('a', '2026-01-09', -1)"],
    ['fractional ml', "INSERT INTO entries VALUES ('a', '2026-01-09', 1.5)"],
    ['text ml', "INSERT INTO entries VALUES ('a', '2026-01-09', 'many')"],
    ['impossible date', "INSERT INTO entries VALUES ('a', '2026-02-30', 1)"],
    ['badly formatted date', "INSERT INTO entries VALUES ('a', '2026-1-9', 1)"],
    ['second entry for a day', "INSERT INTO entries VALUES ('a', '2026-01-02', 1)"],
    ['entry of unknown customer', "INSERT INTO entries VALUES ('zz', '2026-01-09', 1)"],
    ['zero payment', "INSERT INTO payments (id, customer_id, pay_date, amount_paise) VALUES ('x', 'a', '2026-01-09', 0)"],
    ['second plan from a date', "INSERT INTO plans VALUES ('x', 'a', '2026-01-01', 1, 1)"],
    ['negative rate', "INSERT INTO plans VALUES ('x', 'a', '2026-05-01', 1, -1)"],
    ['fractional opening balance', 'UPDATE customers SET opening_paise = 1.5'],
    ['no opening balance', 'UPDATE customers SET opening_paise = NULL'],
    ['short phone', "UPDATE customers SET phone = '123'"],
    ['phone with letters', "UPDATE customers SET phone = '98765x3210'"],
    ['deleting a customer with history', "DELETE FROM customers WHERE id = 'a'"],
  ])('the schema itself refuses: %s', async (_what, sql) => {
    const db = memoryDb();
    await createSqlRepo(driverFor(db)).replaceAll(sample());
    expect(() => db.exec(sql)).toThrow(/constraint/i);
  });

  it.each(['INSERT INTO customers', 'INSERT INTO plans', 'INSERT INTO entries', 'INSERT INTO payments', 'COMMIT'])(
    'restores the old data if replaceAll fails at %s',
    async (step) => {
      let broken = false;
      const db = memoryDb();
      const repo = createSqlRepo(driverFor(db, (sql) => {
        if (broken && sql.startsWith(step)) throw new Error('disk full');
      }));
      await repo.replaceAll(sample());
      broken = true;
      const next = sample();
      next.customers[0]!.name = 'Changed';
      await expect(repo.replaceAll(next)).rejects.toThrow('disk full');
      expect(db.isTransaction).toBe(false);
      broken = false;
      expect(await repo.load()).toEqual(sample());
      await repo.setEntry({ customerId: 'a', date: '2026-01-10', ml: 5 });
      expect((await repo.load()).entries).toHaveLength(3);
    },
  );

  it.each(['INSERT INTO plans', 'DELETE FROM entries', 'UPDATE customers', 'COMMIT'])(
    'rolls a restart back if it fails at %s',
    async (step) => {
      let broken = false;
      const db = memoryDb();
      const repo = createSqlRepo(driverFor(db, (sql) => {
        if (broken && sql.startsWith(step)) throw new Error('disk full');
      }));
      await repo.replaceAll(sample());
      broken = true;
      const plans = [plan('z', 'b', { from: '2026-03-01', usualMl: 0 }), plan('n', 'b', { from: '2026-03-10' })];
      await expect(repo.restartCustomer('b', plans, ['2026-01-02'])).rejects.toThrow('disk full');
      expect(db.isTransaction).toBe(false);
      broken = false;
      expect(await repo.load()).toEqual(sample());
      await repo.restartCustomer('b', plans, ['2026-01-02']);
      expect((await repo.load()).customers[1]!.endDate).toBeNull();
    },
  );

  it.each(['DELETE FROM plans', 'COMMIT'])('rolls undoPlan back if it fails at %s', async (step) => {
    let broken = false;
    const repo = createSqlRepo(driverFor(memoryDb(), (sql) => {
      if (broken && sql.startsWith(step)) throw new Error('disk full');
    }));
    await repo.replaceAll(sample());
    broken = true;
    await expect(repo.undoPlan(customer('a', { name: 'X' }), '2026-02-01')).rejects.toThrow('disk full');
    broken = false;
    expect(await repo.load()).toEqual(sample());
  });

  it('restores a large ledger', async () => {
    const big: Ledger = { ...empty, customers: [], entries: [] };
    for (let c = 0; c < 300; c++) {
      const id = `c${String(c).padStart(3, '0')}`;
      big.customers.push(customer(id));
      for (let d = 1; d <= 28; d++) big.entries.push({ customerId: id, date: `2026-02-${String(d).padStart(2, '0')}`, ml: d });
    }
    const repo = createSqlRepo(driverFor(memoryDb()));
    await repo.replaceAll(big);
    expect(await repo.load()).toEqual(big);
  });

  it('keeps two connections to one file consistent', async () => {
    const file = dbFile();
    const [one, two] = [new Database(file), new Database(file)];
    const a = createSqlRepo(driverFor(one));
    const b = createSqlRepo(driverFor(two));
    await a.saveCustomer(customer('a'), null);
    await b.setEntry({ customerId: 'a', date: '2026-01-01', ml: 1 });
    expect((await a.load()).entries).toHaveLength(1);
    one.close();
    two.close();
  });
});

describe('web development fallback', () => {
  it('persists, and starts empty when the stored text is damaged', async () => {
    let text: string | null = null;
    const store = { read: () => text, write: (t: string) => { text = t; } };
    await createMemoryRepo(store).replaceAll(sample());
    expect(await createMemoryRepo(store).load()).toEqual(sample());
    text = '{"ledger":';
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await createMemoryRepo(store).load()).toEqual(empty);
  });

  it('openRepo works without localStorage and returns one shared repo', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('localStorage', undefined);
    const { openRepo } = await import('@/data');
    const repo = await openRepo();
    expect(await openRepo()).toBe(repo);
    await repo.saveCustomer(customer('a'), null);
    expect((await repo.load()).customers).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
