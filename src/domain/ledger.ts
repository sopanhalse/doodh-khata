import { addDays, daysInclusive, firstDay, lastDay, monthOf } from './dates';
import type { BillStatus, Customer, DateKey, DayEntry, Id, Ledger, MonthBill, MonthKey, ParsedAction, Payment, Plan } from './types';

/** Largest quantity accepted for one customer on one day. */
export const MAX_DAY_ML = 50_000;

/**
 * Builds an index of an array once and reuses it while that same array is passed in.
 * The ledger is treated as immutable: make a new array for every change. A changed length is still
 * noticed, and rows are held by reference, so a forgotten push or an edited `ml` cannot give an old bill.
 */
function indexed<T extends object, R>(build: (rows: readonly T[]) => R): (rows: readonly T[]) => R {
  const cache = new WeakMap<readonly T[], { length: number; index: R }>();
  return (rows) => {
    const hit = cache.get(rows);
    if (hit && hit.length === rows.length) return hit.index;
    const index = build(rows);
    cache.set(rows, { length: rows.length, index });
    return index;
  };
}

function groupByCustomer<T extends { customerId: Id }>(rows: readonly T[]): Map<Id, T[]> {
  const groups = new Map<Id, T[]>();
  for (const row of rows) {
    const group = groups.get(row.customerId);
    if (group) group.push(row);
    else groups.set(row.customerId, [row]);
  }
  return groups;
}

const customersById = indexed((rows: readonly Customer[]) => new Map(rows.map((c) => [c.id, c])));
const paymentsByCustomer = indexed((rows: readonly Payment[]) => groupByCustomer(rows));

/** Plans of each customer, oldest first. If two start on the same day the later row wins. */
const plansByCustomer = indexed((rows: readonly Plan[]) => {
  const result = new Map<Id, Plan[]>();
  for (const [id, plans] of groupByCustomer(rows)) {
    const byStart = new Map(plans.map((p) => [p.from, p]));
    result.set(id, [...byStart.values()].sort((a, b) => (a.from < b.from ? -1 : 1)));
  }
  return result;
});

const entriesByCustomer = indexed((rows: readonly DayEntry[]) => {
  const result = new Map<Id, Map<DateKey, DayEntry>>();
  for (const e of rows) {
    let days = result.get(e.customerId);
    if (!days) result.set(e.customerId, (days = new Map()));
    days.set(e.date, e);
  }
  return result;
});

function latestPlan(plans: readonly Plan[], date: DateKey): Plan | null {
  for (let i = plans.length - 1; i >= 0; i--) {
    const plan = plans[i];
    if (plan && plan.from <= date) return plan;
  }
  return null;
}

export function planOn(l: Ledger, customerId: Id, date: DateKey): Plan | null {
  const c = customersById(l.customers).get(customerId);
  if (!c || date < c.startDate || (c.endDate !== null && date > c.endDate)) return null;
  return latestPlan(plansByCustomer(l.plans).get(customerId) ?? [], date);
}

function entryOn(l: Ledger, customerId: Id, date: DateKey): DayEntry | undefined {
  return entriesByCustomer(l.entries).get(customerId)?.get(date);
}

export function mlOn(l: Ledger, customerId: Id, date: DateKey): number {
  const plan = planOn(l, customerId, date);
  return plan ? (entryOn(l, customerId, date)?.ml ?? plan.usualMl) : 0;
}

export function isChanged(l: Ledger, customerId: Id, date: DateKey): boolean {
  const plan = planOn(l, customerId, date);
  return plan !== null && mlOn(l, customerId, date) !== plan.usualMl;
}

export function dayAmountPaise(ml: number, ratePaisePerLitre: number): number {
  return Math.round((ml * ratePaisePerLitre) / 1000);
}

const earlier = (a: DateKey, b: DateKey) => (a < b ? a : b);
const later = (a: DateKey, b: DateKey) => (a > b ? a : b);

/**
 * Milk delivered up to and including `to`, optionally from `from`. Rather than visiting every day,
 * it bills each plan period at the usual quantity and then corrects the days that have an entry.
 * Every day in a period has the same rounded amount, so this equals adding day by day.
 */
function milkBetween(l: Ledger, customerId: Id, from: DateKey | null, to: DateKey): { ml: number; paise: number } {
  const total = { ml: 0, paise: 0 };
  const c = customersById(l.customers).get(customerId);
  if (!c) return total;
  const start = from === null ? c.startDate : later(from, c.startDate);
  const end = c.endDate === null ? to : earlier(to, c.endDate);
  if (start > end) return total;

  const plans = plansByCustomer(l.plans).get(customerId) ?? [];
  plans.forEach((plan, i) => {
    const next = plans[i + 1];
    const first = later(start, plan.from);
    const last = next ? earlier(end, addDays(next.from, -1)) : end;
    if (first > last) return;
    const days = daysInclusive(first, last);
    total.ml += days * plan.usualMl;
    total.paise += days * dayAmountPaise(plan.usualMl, plan.ratePaisePerLitre);
  });

  for (const e of entriesByCustomer(l.entries).get(customerId)?.values() ?? []) {
    if (e.date < start || e.date > end) continue;
    const plan = latestPlan(plans, e.date);
    if (!plan) continue;
    total.ml += e.ml - plan.usualMl;
    total.paise += dayAmountPaise(e.ml, plan.ratePaisePerLitre) - dayAmountPaise(plan.usualMl, plan.ratePaisePerLitre);
  }
  return total;
}

function paidBetween(l: Ledger, customerId: Id, from: DateKey | null, to: DateKey): number {
  let paise = 0;
  for (const p of paymentsByCustomer(l.payments).get(customerId) ?? []) {
    if ((from === null || p.date >= from) && p.date <= to) paise += p.amountPaise;
  }
  return paise;
}

/**
 * First month whose bill shows the opening balance: the start month. While the start is still in a
 * later month it is the current one, because the money is owed already and the balance shows it.
 */
export function openingMonth(c: Customer, today: DateKey): MonthKey {
  return monthOf(earlier(c.startDate, today));
}

function openingPaise(l: Ledger, customerId: Id): number {
  return customersById(l.customers).get(customerId)?.openingPaise ?? 0;
}

/** Milk minus payments up to the end of `date`, without the opening balance. */
function movedUntil(l: Ledger, customerId: Id, date: DateKey): number {
  return milkBetween(l, customerId, null, date).paise - paidBetween(l, customerId, null, date);
}

export function monthBill(l: Ledger, customerId: Id, month: MonthKey, today: DateKey): MonthBill {
  const start = firstDay(month);
  const end = earlier(lastDay(month), today);
  const milk = milkBetween(l, customerId, start, end);
  const paidPaise = paidBetween(l, customerId, start, end);
  const c = customersById(l.customers).get(customerId);
  const opening = c && month >= openingMonth(c, today) ? c.openingPaise : 0;
  const previousPaise = opening + movedUntil(l, customerId, earlier(addDays(start, -1), today));
  return {
    customerId,
    month,
    ml: milk.ml,
    milkPaise: milk.paise,
    previousPaise,
    paidPaise,
    duePaise: previousPaise + milk.paise - paidPaise,
  };
}

/** Payments since the month settle its bill first, so a household that has paid is not asked again. */
export function billStatus(l: Ledger, bill: MonthBill, today: DateKey): BillStatus {
  const after = addDays(lastDay(bill.month), 1);
  const laterPaidPaise = after <= today ? paidBetween(l, bill.customerId, after, today) : 0;
  return { laterPaidPaise, remainingPaise: Math.max(0, bill.duePaise - laterPaidPaise) };
}

export function balancePaise(l: Ledger, customerId: Id, today: DateKey): number {
  return openingPaise(l, customerId) + movedUntil(l, customerId, today);
}

/** Customers who get a delivery slot on this date, in ledger order. */
export function activeOn(l: Ledger, date: DateKey): Customer[] {
  return l.customers.filter((c) => planOn(l, c.id, date) !== null);
}

export function totalMlOn(l: Ledger, date: DateKey): number {
  return l.customers.reduce((sum, c) => sum + mlOn(l, c.id, date), 0);
}

export function resolveQuantity(
  l: Ledger,
  customerId: Id,
  date: DateKey,
  action: Extract<ParsedAction, { type: 'quantity' }>,
): number | null {
  const plan = planOn(l, customerId, date);
  if (!plan) return null;
  let ml: number;
  switch (action.mode) {
    case 'none':
      ml = 0;
      break;
    case 'usual':
      ml = plan.usualMl;
      break;
    case 'set':
      ml = action.ml;
      break;
    case 'more':
      ml = plan.usualMl + action.ml;
      break;
    case 'less':
      ml = Math.max(0, plan.usualMl - action.ml);
      break;
  }
  return ml > MAX_DAY_ML ? null : ml;
}
