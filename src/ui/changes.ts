import {
  addDays, mlOn, planOn,
  type Customer, type DateKey, type Id, type Ledger, type Payment, type Plan,
} from '@/domain';
import type { Repo } from '@/data';

/** One user action: how to write it, what it does to the loaded ledger, and how to take it back. */
export interface Change {
  write: (repo: Repo) => Promise<void>;
  apply: (l: Ledger) => Ledger;
  inverse: Op;
}
/** Decided when its turn in the queue comes, from the ledger as it is then. null = nothing to do. */
export type Op = (l: Ledger) => Change | null;

export const MAX_ML = 50_000;
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
export const maxDate = (a: DateKey, b: DateKey) => (a > b ? a : b);

// ---------- in-memory versions of the Repo writes ----------
const putCustomer = (l: Ledger, c: Customer): Ledger => ({
  ...l,
  customers: l.customers.some((x) => x.id === c.id) ? l.customers.map((x) => (x.id === c.id ? c : x)) : [...l.customers, c],
});
const putPlans = (l: Ledger, plans: Plan[]): Ledger => ({
  ...l,
  plans: [...l.plans.filter((p) => !plans.some((n) => n.customerId === p.customerId && n.from === p.from)), ...plans],
});
const putEntry = (l: Ledger, customerId: Id, date: DateKey, ml: number | null): Ledger => {
  const entries = l.entries.filter((e) => e.customerId !== customerId || e.date !== date);
  if (ml !== null) entries.push({ customerId, date, ml });
  return { ...l, entries };
};
const withEnd = (l: Ledger, id: Id, endDate: DateKey | null): Ledger => ({
  ...l,
  customers: l.customers.map((c) => (c.id === id ? { ...c, endDate } : c)),
});

// ---------- reading helpers ----------
/**
 * The plan that counts now: today's, the first one of a customer who has not started, or the last one of an
 * ended customer. During a break before a planned restart it is the plan of the restart.
 */
export function currentPlan(l: Ledger, c: Customer, today: DateKey): Plan | null {
  const from = maxDate(today, c.startDate);
  const plan = planOn(l, c.id, c.endDate && c.endDate < from ? c.endDate : from);
  if (plan?.usualMl !== 0) return plan;
  const next = l.plans.filter((p) => p.customerId === c.id && p.from > from && p.usualMl > 0).sort((a, b) => (a.from < b.from ? -1 : 1))[0];
  return (next && planOn(l, c.id, next.from)) ?? plan;
}
/** Without history nothing is lost by removing: no days before today, nothing entered by hand, no money, no old dues. */
export const hasHistory = (l: Ledger, c: Customer, today: DateKey) =>
  c.openingPaise !== 0 || c.startDate < today || l.entries.some((e) => e.customerId === c.id) || l.payments.some((p) => p.customerId === c.id);

// ---------- days ----------
function rawEntry(customerId: Id, date: DateKey, ml: number | null): Op {
  return (l) => {
    const old = l.entries.find((e) => e.customerId === customerId && e.date === date)?.ml ?? null;
    if (old === ml) return null;
    return {
      write: (r) => (ml === null ? r.clearEntry(customerId, date) : r.setEntry({ customerId, date, ml })),
      apply: (x) => putEntry(x, customerId, date, ml),
      inverse: rawEntry(customerId, date, old),
    };
  };
}
/** Sets the day to an exact quantity. The usual quantity needs no entry of its own. */
export const setDay = (customerId: Id, date: DateKey, ml: number | 'usual'): Op => (l) => {
  const plan = planOn(l, customerId, date);
  if (!plan) return null;
  return rawEntry(customerId, date, ml === 'usual' || ml === plan.usualMl ? null : ml)(l);
};
/** + and -. Works from the stored quantity when its turn comes, so fast taps add up. */
export const stepDay = (customerId: Id, date: DateKey, by: number): Op => (l) =>
  setDay(customerId, date, Math.min(MAX_ML, Math.max(0, mlOn(l, customerId, date) + by)))(l);

// ---------- customers ----------
export const removeCustomer = (id: Id): Op => (l) => {
  const c = l.customers.find((x) => x.id === id);
  if (!c) return null;
  const plans = l.plans.filter((p) => p.customerId === id);
  return {
    write: (r) => r.deleteCustomer(id),
    apply: (x) => ({
      customers: x.customers.filter((k) => k.id !== id),
      plans: x.plans.filter((p) => p.customerId !== id),
      entries: x.entries.filter((e) => e.customerId !== id),
      payments: x.payments.filter((p) => p.customerId !== id),
    }),
    inverse: putBack(c, plans),
  };
};
const putBack = (c: Customer, plans: Plan[]): Op => () => ({
  write: async (r) => {
    for (const p of plans) await r.saveCustomer(c, p);
  },
  apply: (x) => putPlans(putCustomer(x, c), plans),
  inverse: removeCustomer(c.id),
});
export const addCustomer = (c: Customer, usualMl: number, ratePaisePerLitre: number): Op =>
  putBack(c, [{ id: newId(), customerId: c.id, from: c.startDate, usualMl, ratePaisePerLitre }]);

export type Details = Pick<Customer, 'name' | 'alias' | 'house' | 'phone' | 'openingPaise'>;
const detailsOf = (c: Customer): Details => ({ name: c.name, alias: c.alias, house: c.house, phone: c.phone, openingPaise: c.openingPaise });
type NewPlan = Pick<Plan, 'from' | 'usualMl' | 'ratePaisePerLitre'>;
/** Milk was stopped between stop and restart: such days have a plan of 0 litres. */
export const isBreak = (l: Ledger, customerId: Id, date: DateKey) => planOn(l, customerId, date)?.usualMl === 0;
/** First later day whose plan was already recorded: a change made for `from` ends the day before. */
export const nextChange = (l: Ledger, customerId: Id, from: DateKey): DateKey | null =>
  l.plans.filter((p) => p.customerId === customerId && p.from > from).map((p) => p.from).sort()[0] ?? null;

/**
 * plan = null keeps quantity and rate. Otherwise they apply from `from` until the next change already
 * recorded; later plans stay. Refused for a day without delivery, so a break is never billed.
 */
export const editCustomer = (id: Id, details: Details, plan: NewPlan | null): Op => (l) => {
  const old = l.customers.find((x) => x.id === id);
  if (!old || (plan && (!planOn(l, id, plan.from) || isBreak(l, id, plan.from)))) return null;
  const c = { ...old, ...details };
  if (!plan) {
    return { write: (r) => r.saveCustomer(c, null), apply: (x) => putCustomer(x, c), inverse: editCustomer(id, detailsOf(old), null) };
  }
  const next: Plan = { ...plan, id: newId(), customerId: id };
  const replaced = l.plans.find((p) => p.customerId === id && p.from === plan.from);
  return {
    write: (r) => r.saveCustomer(c, next),
    apply: (x) => putPlans(putCustomer(x, c), [next]),
    inverse: (x) => {
      const now = x.customers.find((k) => k.id === id);
      if (!now) return null;
      const back = { ...now, ...detailsOf(old) };
      const without = { ...putCustomer(x, back), plans: x.plans.filter((p) => p.customerId !== id || p.from !== plan.from) };
      return {
        write: (r) => (replaced ? r.saveCustomer(back, replaced) : r.undoPlan(back, plan.from)),
        apply: () => (replaced ? putPlans(without, [replaced]) : without),
        inverse: editCustomer(id, details, plan),
      };
    },
  };
};

export const endCustomer = (id: Id, endDate: DateKey): Op => (l) => {
  const c = l.customers.find((x) => x.id === id);
  if (!c || endDate < c.startDate) return null;
  return {
    write: (r) => r.endCustomer(id, endDate),
    apply: (x) => withEnd(x, id, endDate),
    inverse: () => ({ write: (r) => r.reactivateCustomer(id), apply: (y) => withEnd(y, id, null), inverse: endCustomer(id, endDate) }),
  };
};
/**
 * Clearing endDate alone would bill every day of the break. So the break gets a plan of 0 litres first.
 */
export const restartCustomer = (id: Id, from: DateKey): Op => (l) => {
  const c = l.customers.find((x) => x.id === id);
  if (!c?.endDate || from <= c.endDate) return null;
  const end = c.endDate;
  const own = l.plans.filter((p) => p.customerId === id).sort((a, b) => (a.from < b.from ? 1 : -1));
  const last = own.find((p) => p.from <= end && p.usualMl > 0) ?? own.find((p) => p.usualMl > 0);
  if (!last) return null;
  const rows = new Map<DateKey, Plan>();
  const put = (date: DateKey) =>
    rows.set(date, { id: newId(), customerId: id, from: date, usualMl: date < from ? 0 : last.usualMl, ratePaisePerLitre: last.ratePaisePerLitre });
  // Plans left over from an earlier restart that was undone must not bring back milk inside the break.
  for (const p of own) if (p.from > end) put(p.from);
  put(addDays(end, 1));
  put(from);
  const plans = [...rows.values()];
  const stale = l.entries.filter((e) => e.customerId === id && e.date > end && e.date < from);
  return {
    write: (r) => r.restartCustomer(id, plans, stale.map((e) => e.date)),
    apply: (x) => withEnd({ ...putPlans(x, plans), entries: x.entries.filter((e) => !stale.includes(e)) }, id, null),
    inverse: endCustomer(id, end),
  };
};

// ---------- money ----------
export const addPayment = (p: Payment): Op => () => ({
  write: (r) => r.addPayment(p),
  apply: (x) => ({ ...x, payments: [...x.payments, p] }),
  inverse: deletePayment(p.id),
});
export const deletePayment = (id: Id): Op => (l) => {
  const p = l.payments.find((x) => x.id === id);
  if (!p) return null;
  return {
    write: (r) => r.deletePayment(id),
    apply: (x) => ({ ...x, payments: x.payments.filter((y) => y.id !== id) }),
    inverse: addPayment(p),
  };
};

export const replaceAll = (next: Ledger): Op => (l) => ({
  write: (r) => r.replaceAll(next),
  apply: () => next,
  inverse: replaceAll(l),
});
