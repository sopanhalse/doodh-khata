import type { Customer, DayEntry, Ledger, Payment, Plan, VoiceLogRow } from '@/domain/types';
import type { Driver, SqlValue } from './driver';
import { createQueue, VOICE_LOG_LIMIT, type Repo } from './repo';
import { prepare } from './schema';
import {
  checkCustomer, checkDate, checkEntry, checkId, checkLedger, checkPayment, checkPlan, checkVoiceLog, DataError,
} from './validate';

const MAX_PARAMS = 900;

/** Multi-row inserts: a year of entries would be far too slow one row at a time over the native bridge. */
async function insertRows(db: Driver, table: string, columns: string[], rows: SqlValue[][]): Promise<void> {
  const perStatement = Math.floor(MAX_PARAMS / columns.length);
  const tuple = `(${columns.map(() => '?').join(', ')})`;
  for (let i = 0; i < rows.length; i += perStatement) {
    const part = rows.slice(i, i + perStatement);
    await db.run(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${part.map(() => tuple).join(', ')}`,
      part.flat(),
    );
  }
}

async function selectLedger(db: Driver): Promise<Ledger> {
  return {
    customers: await db.all<Customer>(
      'SELECT id, name, alias, house, phone, start_date AS startDate, end_date AS endDate, opening_paise AS openingPaise FROM customers ORDER BY rowid',
    ),
    plans: await db.all<Plan>(
      `SELECT id, customer_id AS customerId, from_date AS "from", usual_ml AS usualMl, rate_paise AS ratePaisePerLitre
       FROM plans ORDER BY customer_id, from_date`,
    ),
    entries: await db.all<DayEntry>(
      'SELECT customer_id AS customerId, entry_date AS date, ml FROM entries ORDER BY customer_id, entry_date',
    ),
    payments: await db.all<Payment>(
      'SELECT id, customer_id AS customerId, pay_date AS date, amount_paise AS amountPaise FROM payments ORDER BY pay_date, seq',
    ),
  };
}

export function createSqlRepo(db: Driver): Repo {
  const enqueue = createQueue();
  let ready = false;

  // Reads and writes share one queue, so nothing can slip into another call's open transaction.
  const read = <T>(job: () => Promise<T>): Promise<T> =>
    enqueue(async () => {
      if (!ready) {
        await prepare(db);
        ready = true;
      }
      return job();
    });
  // Single statements use a transaction too: if a connection were ever stuck in an old
  // transaction, BEGIN fails loudly instead of the write being lost quietly later.
  const write = (job: () => Promise<void>): Promise<void> => read(() => db.transaction(job));

  // These three run inside a transaction.
  const putCustomer = async (c: Customer) => {
    // Not INSERT OR REPLACE: that deletes the old row first.
    await db.run(
      `INSERT INTO customers (id, name, alias, house, phone, start_date, end_date, opening_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, alias = excluded.alias, house = excluded.house,
         phone = excluded.phone, start_date = excluded.start_date, end_date = excluded.end_date,
         opening_paise = excluded.opening_paise`,
      [c.id, c.name, c.alias, c.house, c.phone, c.startDate, c.endDate, c.openingPaise],
    );
  };
  const putPlan = async (p: Plan) => {
    const [sameId] = await db.all<{ customerId: string; from: string }>(
      'SELECT customer_id AS customerId, from_date AS "from" FROM plans WHERE id = ?',
      [p.id],
    );
    if (sameId && (sameId.customerId !== p.customerId || sameId.from !== p.from)) {
      throw new DataError('Plan id already used for another customer or date');
    }
    await db.run('DELETE FROM plans WHERE customer_id = ? AND from_date = ?', [p.customerId, p.from]);
    await db.run(
      'INSERT INTO plans (id, customer_id, from_date, usual_ml, rate_paise) VALUES (?, ?, ?, ?, ?)',
      [p.id, p.customerId, p.from, p.usualMl, p.ratePaisePerLitre],
    );
  };
  const updateEndDate = async (id: string, endDate: string | null) => {
    const changed = await db.run('UPDATE customers SET end_date = ? WHERE id = ?', [endDate, checkId(id)]);
    if (changed !== 1) throw new DataError('Customer not found');
  };

  return {
    init: () => read(async () => undefined),
    load: () => read(() => selectLedger(db)),

    async saveCustomer(customer, plan) {
      const c = checkCustomer(customer);
      const p = plan === null ? null : checkPlan(plan);
      if (p && p.customerId !== c.id) throw new DataError('Plan belongs to another customer');
      await write(async () => {
        await putCustomer(c);
        if (p) await putPlan(p);
      });
    },

    async undoPlan(customer, from) {
      const c = checkCustomer(customer);
      checkDate(from);
      await write(async () => {
        await putCustomer(c);
        await db.run('DELETE FROM plans WHERE customer_id = ? AND from_date = ?', [c.id, from]);
      });
    },

    async endCustomer(id, endDate) {
      const end = checkDate(endDate, 'endDate');
      await write(() => updateEndDate(id, end));
    },
    async reactivateCustomer(id) {
      await write(() => updateEndDate(id, null));
    },
    async restartCustomer(id, plans, clearDates) {
      const checked = plans.map(checkPlan);
      if (checked.some((p) => p.customerId !== id)) throw new DataError('Plan belongs to another customer');
      const dates = clearDates.map((d) => checkDate(d));
      await write(async () => {
        for (const p of checked) await putPlan(p);
        for (const d of dates) await db.run('DELETE FROM entries WHERE customer_id = ? AND entry_date = ?', [id, d]);
        await updateEndDate(id, null);
      });
    },
    async deleteCustomer(id) {
      checkId(id);
      await write(async () => {
        await db.run('DELETE FROM entries WHERE customer_id = ?', [id]);
        await db.run('DELETE FROM payments WHERE customer_id = ?', [id]);
        await db.run('DELETE FROM plans WHERE customer_id = ?', [id]);
        await db.run('DELETE FROM customers WHERE id = ?', [id]);
      });
    },

    async setEntry(entry) {
      const e = checkEntry(entry);
      await write(async () => {
        await db.run(
          `INSERT INTO entries (customer_id, entry_date, ml) VALUES (?, ?, ?)
           ON CONFLICT (customer_id, entry_date) DO UPDATE SET ml = excluded.ml`,
          [e.customerId, e.date, e.ml],
        );
      });
    },
    async clearEntry(customerId, date) {
      checkId(customerId);
      checkDate(date);
      await write(async () => {
        await db.run('DELETE FROM entries WHERE customer_id = ? AND entry_date = ?', [customerId, date]);
      });
    },

    async addPayment(payment) {
      const p = checkPayment(payment);
      await write(async () => {
        await db.run('INSERT INTO payments (id, customer_id, pay_date, amount_paise) VALUES (?, ?, ?, ?)', [
          p.id, p.customerId, p.date, p.amountPaise,
        ]);
      });
    },
    async deletePayment(id) {
      checkId(id);
      await write(async () => {
        await db.run('DELETE FROM payments WHERE id = ?', [id]);
      });
    },

    async addVoiceLog(row) {
      const r = checkVoiceLog(row);
      await write(async () => {
        await db.run('INSERT INTO voice_log (id, at, lang, heard, understood, outcome) VALUES (?, ?, ?, ?, ?, ?)', [
          r.id, r.at, r.lang, r.heard, r.understood, r.outcome,
        ]);
        await db.run(
          'DELETE FROM voice_log WHERE seq NOT IN (SELECT seq FROM voice_log ORDER BY seq DESC LIMIT ?)',
          [VOICE_LOG_LIMIT],
        );
      });
    },
    listVoiceLog: () =>
      read(() => db.all<VoiceLogRow>('SELECT id, at, lang, heard, understood, outcome FROM voice_log ORDER BY seq DESC')),
    clearVoiceLog: () =>
      write(async () => {
        await db.run('DELETE FROM voice_log');
      }),

    getSetting: (key) =>
      read(async () => {
        const [row] = await db.all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
        return row ? row.value : null;
      }),
    setSetting: (key, value) =>
      write(async () => {
        await db.run(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
          [key, value],
        );
      }),

    async replaceAll(ledger) {
      const l = checkLedger(ledger); // throws before anything is touched
      await write(async () => {
        await db.run('DELETE FROM entries');
        await db.run('DELETE FROM payments');
        await db.run('DELETE FROM plans');
        await db.run('DELETE FROM customers');
        await insertRows(db, 'customers', ['id', 'name', 'alias', 'house', 'phone', 'start_date', 'end_date', 'opening_paise'],
          l.customers.map((c) => [c.id, c.name, c.alias, c.house, c.phone, c.startDate, c.endDate, c.openingPaise]));
        await insertRows(db, 'plans', ['id', 'customer_id', 'from_date', 'usual_ml', 'rate_paise'],
          l.plans.map((p) => [p.id, p.customerId, p.from, p.usualMl, p.ratePaisePerLitre]));
        await insertRows(db, 'entries', ['customer_id', 'entry_date', 'ml'],
          l.entries.map((e) => [e.customerId, e.date, e.ml]));
        await insertRows(db, 'payments', ['id', 'customer_id', 'pay_date', 'amount_paise'],
          l.payments.map((p) => [p.id, p.customerId, p.date, p.amountPaise]));
        // Last look before the old data is gone for good.
        const stored = await selectLedger(db);
        for (const key of ['customers', 'plans', 'entries', 'payments'] as const) {
          if (stored[key].length !== l[key].length) throw new DataError(`Restore incomplete: ${key}`);
        }
      });
    },
  };
}
