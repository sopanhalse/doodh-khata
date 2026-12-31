import type { Customer, Ledger, Plan, VoiceLogRow } from '@/domain/types';
import { createQueue, VOICE_LOG_LIMIT, type Repo } from './repo';
import {
  checkCustomer, checkDate, checkEntry, checkId, checkLedger, checkPayment, checkPlan, checkVoiceLog, DataError,
} from './validate';

interface State {
  ledger: Ledger;
  settings: Record<string, string>;
  voiceLog: VoiceLogRow[]; // oldest first
}

export interface TextStore {
  read(): string | null;
  write(text: string): void;
}

const emptyState = (): State => ({
  ledger: { customers: [], plans: [], entries: [], payments: [] },
  settings: {},
  voiceLog: [],
});

function parseState(text: string | null): State {
  if (text === null) return emptyState();
  const raw = JSON.parse(text) as Partial<State>;
  return {
    ledger: checkLedger(raw.ledger),
    settings: { ...raw.settings },
    voiceLog: (raw.voiceLog ?? []).map(checkVoiceLog),
  };
}

/** Web development fallback with the same rules as SqlRepo. Not used in the phone app. */
export function createMemoryRepo(store: TextStore): Repo {
  const enqueue = createQueue();
  let state: State | null = null;

  const current = (): State => {
    if (!state) {
      try {
        state = parseState(store.read());
      } catch (e) {
        console.warn('Stored development data is unreadable, starting empty', e);
        state = emptyState();
      }
    }
    return state;
  };
  const read = <T>(job: (s: State) => T): Promise<T> => enqueue(async () => structuredClone(job(current())));
  // Works on a copy that is only kept if the job and its checks succeed.
  const write = (job: (s: State) => void): Promise<void> =>
    enqueue(async () => {
      const next = structuredClone(current());
      job(next);
      next.ledger = checkLedger(next.ledger);
      state = next;
      try {
        store.write(JSON.stringify(next));
      } catch (e) {
        console.warn('Development data is only in memory', e);
      }
    });

  const updateEndDate = (l: Ledger, id: string, endDate: string | null) => {
    const c = l.customers.find((x) => x.id === id);
    if (!c) throw new DataError('Customer not found');
    c.endDate = endDate;
  };
  const putCustomer = (l: Ledger, c: Customer) => {
    const i = l.customers.findIndex((x) => x.id === c.id);
    if (i < 0) l.customers.push(c);
    else l.customers[i] = c;
  };
  const putPlan = (l: Ledger, p: Plan) => {
    // A reused id with another date stays in the list and fails the duplicate check in write().
    l.plans = l.plans.filter((x) => !(x.customerId === p.customerId && x.from === p.from));
    l.plans.push(p);
  };
  const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

  return {
    init: () => read(() => undefined),
    load: () =>
      read(({ ledger: l }) => ({
        customers: l.customers,
        plans: [...l.plans].sort((a, b) => byKey(a.customerId, b.customerId) || byKey(a.from, b.from)),
        entries: [...l.entries].sort((a, b) => byKey(a.customerId, b.customerId) || byKey(a.date, b.date)),
        payments: [...l.payments].sort((a, b) => byKey(a.date, b.date)),
      })),
    async saveCustomer(customer, plan) {
      const c = checkCustomer(customer);
      const p = plan === null ? null : checkPlan(plan);
      if (p && p.customerId !== c.id) throw new DataError('Plan belongs to another customer');
      await write(({ ledger: l }) => {
        putCustomer(l, c);
        if (p) putPlan(l, p);
      });
    },
    async undoPlan(customer, from) {
      const c = checkCustomer(customer);
      checkDate(from);
      await write(({ ledger: l }) => {
        putCustomer(l, c);
        l.plans = l.plans.filter((x) => !(x.customerId === c.id && x.from === from));
      });
    },
    async endCustomer(id, endDate) {
      const end = checkDate(endDate, 'endDate');
      await write((s) => updateEndDate(s.ledger, id, end));
    },
    async reactivateCustomer(id) {
      await write((s) => updateEndDate(s.ledger, id, null));
    },
    async restartCustomer(id, plans, clearDates) {
      const checked = plans.map(checkPlan);
      if (checked.some((p) => p.customerId !== id)) throw new DataError('Plan belongs to another customer');
      const dates = clearDates.map((d) => checkDate(d));
      await write(({ ledger: l }) => {
        for (const p of checked) putPlan(l, p);
        l.entries = l.entries.filter((e) => e.customerId !== id || !dates.includes(e.date));
        updateEndDate(l, id, null);
      });
    },
    async deleteCustomer(id) {
      checkId(id);
      await write(({ ledger: l }) => {
        l.customers = l.customers.filter((x) => x.id !== id);
        l.plans = l.plans.filter((x) => x.customerId !== id);
        l.entries = l.entries.filter((x) => x.customerId !== id);
        l.payments = l.payments.filter((x) => x.customerId !== id);
      });
    },
    async setEntry(entry) {
      const e = checkEntry(entry);
      await write(({ ledger: l }) => {
        l.entries = l.entries.filter((x) => !(x.customerId === e.customerId && x.date === e.date));
        l.entries.push(e);
      });
    },
    async clearEntry(customerId, date) {
      checkId(customerId);
      checkDate(date);
      await write(({ ledger: l }) => {
        l.entries = l.entries.filter((x) => !(x.customerId === customerId && x.date === date));
      });
    },
    async addPayment(payment) {
      const p = checkPayment(payment);
      await write(({ ledger: l }) => {
        l.payments.push(p);
      });
    },
    async deletePayment(id) {
      checkId(id);
      await write(({ ledger: l }) => {
        l.payments = l.payments.filter((x) => x.id !== id);
      });
    },
    async addVoiceLog(row) {
      const r = checkVoiceLog(row);
      await write((s) => {
        if (s.voiceLog.some((x) => x.id === r.id)) throw new DataError('Voice log id already used');
        s.voiceLog = [...s.voiceLog, r].slice(-VOICE_LOG_LIMIT);
      });
    },
    listVoiceLog: () => read((s) => [...s.voiceLog].reverse()),
    clearVoiceLog: () =>
      write((s) => {
        s.voiceLog = [];
      }),
    getSetting: (key) => read((s) => (Object.hasOwn(s.settings, key) ? s.settings[key]! : null)),
    setSetting: (key, value) =>
      write((s) => {
        s.settings[key] = value;
      }),
    async replaceAll(ledger) {
      const l = checkLedger(ledger);
      await write((s) => {
        s.ledger = l;
      });
    },
  };
}
