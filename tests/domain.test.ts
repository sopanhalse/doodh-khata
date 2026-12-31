import { describe, expect, it } from 'vitest';
import {
  activeOn, addDays, addMonths, balancePaise, billStatus, dayAmountPaise, daysInMonth, firstDay, isChanged, lastDay, mlOn, monthBill,
  monthOf, openingMonth, planOn, resolveQuantity, toKey, totalMlOn, weekday,
} from '../src/domain';
import type { Customer, DayEntry, Ledger, Payment, Plan } from '../src/domain';

const customer = (id: string, startDate: string, endDate: string | null = null, openingPaise = 0): Customer => ({
  id, name: id, alias: '', house: '', phone: '', startDate, endDate, openingPaise,
});
const plan = (customerId: string, from: string, usualMl: number, ratePaisePerLitre: number): Plan => ({
  id: `${customerId}-${from}`, customerId, from, usualMl, ratePaisePerLitre,
});
const entry = (customerId: string, date: string, ml: number): DayEntry => ({ customerId, date, ml });
const payment = (customerId: string, date: string, amountPaise: number): Payment => ({
  id: `${customerId}-${date}-${amountPaise}`, customerId, date, amountPaise,
});
const ledger = (part: Partial<Ledger>): Ledger => ({ customers: [], plans: [], entries: [], payments: [], ...part });
/** One customer, 1 litre a day at 60 rupees. */
const simple = (part: Partial<Ledger> = {}, start = '2026-01-01', end: string | null = null) =>
  ledger({ customers: [customer('a', start, end)], plans: [plan('a', start, 1000, 6000)], ...part });
const LATE = '2030-12-31';

describe('dates', () => {
  it('uses the local calendar date', () => {
    expect(toKey(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05');
    expect(toKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });
  it('steps over months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-01-01', 365)).toBe('2027-01-01');
  });
  it('handles months', () => {
    expect(monthOf('2026-07-09')).toBe('2026-07');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-05', -29)).toBe('2023-12');
    expect(firstDay('2026-02')).toBe('2026-02-01');
    expect(lastDay('2026-02')).toBe('2026-02-28');
    expect([daysInMonth('2028-02'), daysInMonth('2100-02'), daysInMonth('2000-02'), daysInMonth('2026-12')]).toEqual([29, 28, 29, 31]);
  });
  it('gives the weekday with Sunday as 0', () => {
    expect(weekday('2026-12-31')).toBe(4);
    expect(weekday('2027-01-03')).toBe(0);
  });
});

describe('plans and days', () => {
  it('has a plan only between start and end, both included', () => {
    const l = simple({}, '2026-01-10', '2026-01-20');
    expect(['2026-01-09', '2026-01-10', '2026-01-20', '2026-01-21'].map((d) => mlOn(l, 'a', d))).toEqual([0, 1000, 1000, 0]);
    expect(planOn(l, 'a', '2026-01-21')).toBeNull();
    expect(planOn(l, 'nobody', '2026-01-15')).toBeNull();
  });
  it('a plan starting before the customer does not deliver early', () => {
    const l = ledger({ customers: [customer('a', '2026-01-10')], plans: [plan('a', '2026-01-01', 1000, 6000)] });
    expect(mlOn(l, 'a', '2026-01-05')).toBe(0);
    expect(monthBill(l, 'a', '2026-01', LATE).ml).toBe(22_000);
  });
  it('an entry equal to the usual is not a change, zero is', () => {
    const l = simple({ entries: [entry('a', '2026-01-02', 1000), entry('a', '2026-01-03', 0)] });
    expect(isChanged(l, 'a', '2026-01-01')).toBe(false);
    expect(isChanged(l, 'a', '2026-01-02')).toBe(false);
    expect(isChanged(l, 'a', '2026-01-03')).toBe(true);
    expect(mlOn(l, 'a', '2026-01-03')).toBe(0);
  });
  it('an entry keeps its exact quantity when the plan later changes', () => {
    const l = simple({ entries: [entry('a', '2026-01-20', 1000)] });
    const changed = { ...l, plans: [...l.plans, plan('a', '2026-01-15', 2000, 6000)] };
    expect(mlOn(changed, 'a', '2026-01-20')).toBe(1000);
    expect(isChanged(changed, 'a', '2026-01-20')).toBe(true);
  });
  it('lists active customers and totals their milk', () => {
    const l = ledger({
      customers: [customer('a', '2026-01-01'), customer('b', '2026-01-05'), customer('c', '2026-01-01', '2026-01-04')],
      plans: [plan('a', '2026-01-01', 1000, 6000), plan('b', '2026-01-05', 1500, 6000), plan('c', '2026-01-01', 500, 6000)],
      entries: [entry('a', '2026-01-05', 0), entry('c', '2026-01-05', 9000)],
    });
    expect(activeOn(l, '2026-01-04').map((c) => c.id)).toEqual(['a', 'c']);
    expect(activeOn(l, '2026-01-05').map((c) => c.id)).toEqual(['a', 'b']);
    expect(totalMlOn(l, '2026-01-05')).toBe(1500);
  });
});

describe('monthBill', () => {
  it('bills a full month and carries the balance', () => {
    const l = simple({ payments: [payment('a', '2026-02-03', 100_000)] });
    expect(monthBill(l, 'a', '2026-02', LATE)).toEqual({
      customerId: 'a', month: '2026-02', ml: 28_000, milkPaise: 168_000, previousPaise: 186_000, paidPaise: 100_000, duePaise: 254_000,
    });
  });
  it('starts and ends mid-month', () => {
    const l = simple({ entries: [entry('a', '2026-01-09', 5000), entry('a', '2026-03-06', 5000)] }, '2026-01-10', '2026-03-05');
    expect(['2025-12', '2026-01', '2026-02', '2026-03', '2026-04'].map((m) => monthBill(l, 'a', m, LATE).ml)).toEqual([0, 22_000, 28_000, 5000, 0]);
    expect(monthBill(l, 'a', '2026-04', LATE).duePaise).toBe(55 * 6000);
  });
  it('a plan change mid-month leaves earlier days alone', () => {
    const l = simple({ entries: [entry('a', '2026-01-05', 3000), entry('a', '2026-01-25', 3000)] });
    const changed = { ...l, plans: [plan('a', '2026-01-16', 2000, 7000), ...l.plans] };
    for (let d = '2026-01-01'; d < '2026-01-16'; d = addDays(d, 1)) expect(mlOn(changed, 'a', d)).toBe(mlOn(l, 'a', d));
    expect(monthBill(changed, 'a', '2026-01', '2026-01-15')).toEqual(monthBill(l, 'a', '2026-01', '2026-01-15'));
    expect(monthBill(changed, 'a', '2026-01', LATE).milkPaise).toBe(14 * 6000 + 18_000 + 15 * 14_000 + 21_000);
  });
  it('rounds each day, not the month', () => {
    expect(dayAmountPaise(250, 6250)).toBe(1563); // 1562.5
    const l = ledger({ customers: [customer('a', '2026-01-01')], plans: [plan('a', '2026-01-01', 250, 6250)] });
    expect(monthBill(l, 'a', '2026-01', LATE).milkPaise).toBe(31 * 1563);
  });
  it('counts February in leap and ordinary years', () => {
    const l = simple({}, '2027-01-01');
    expect(monthBill(l, 'a', '2027-02', LATE).ml).toBe(28_000);
    expect(monthBill(l, 'a', '2028-02', LATE).ml).toBe(29_000);
  });
  it('carries over the year boundary', () => {
    const l = simple({}, '2026-12-30');
    expect(monthBill(l, 'a', '2027-01', '2027-01-02')).toMatchObject({ previousPaise: 12_000, milkPaise: 12_000, duePaise: 24_000 });
  });
  it('shows an advance as a negative balance and uses it up', () => {
    const l = simple({ payments: [payment('a', '2026-01-01', 300_000)] });
    expect(monthBill(l, 'a', '2026-01', LATE).duePaise).toBe(-114_000);
    expect(monthBill(l, 'a', '2026-02', LATE)).toMatchObject({ previousPaise: -114_000, duePaise: 54_000 });
  });
  it('puts each payment in its own month, also before the start or after the end', () => {
    const l = simple(
      { payments: [payment('a', '2025-12-31', 1000), payment('a', '2026-01-31', 2000), payment('a', '2026-02-01', 3000), payment('a', '2026-04-01', 4000)] },
      '2026-01-01', '2026-02-28',
    );
    expect(['2025-12', '2026-01', '2026-02', '2026-03', '2026-04'].map((m) => monthBill(l, 'a', m, LATE).paidPaise)).toEqual([1000, 2000, 3000, 0, 4000]);
    expect(balancePaise(l, 'a', LATE)).toBe(59 * 6000 - 10_000);
  });
  it('ignores days, entries and payments after today', () => {
    const l = simple({ entries: [entry('a', '2026-01-11', 9000)], payments: [payment('a', '2026-01-11', 5000)] });
    expect(monthBill(l, 'a', '2026-01', '2026-01-10')).toMatchObject({ ml: 10_000, paidPaise: 0, duePaise: 60_000 });
    expect(monthBill(l, 'a', '2026-02', '2026-01-10')).toMatchObject({ ml: 0, previousPaise: 60_000, duePaise: 60_000 });
    expect(balancePaise(l, 'a', '2026-01-10')).toBe(60_000);
  });
  it('is zero for an unknown customer', () => {
    expect(monthBill(ledger({}), 'x', '2026-01', LATE)).toMatchObject({ ml: 0, duePaise: 0 });
  });
  it('sees changes made after an earlier bill', () => {
    const l = simple();
    expect(monthBill(l, 'a', '2026-01', LATE).ml).toBe(31_000);
    expect(monthBill({ ...l, entries: [entry('a', '2026-01-02', 0)] }, 'a', '2026-01', LATE).ml).toBe(30_000);
    l.entries.push(entry('a', '2026-01-02', 0));
    expect(monthBill(l, 'a', '2026-01', LATE).ml).toBe(30_000);
  });
});

describe('billStatus', () => {
  const status = (payments: Payment[], today: string, month = '2026-01') => {
    const l = simple({ payments });
    return billStatus(l, monthBill(l, 'a', month, today), today);
  };
  it('counts only payments after the month and up to today', () => {
    const payments = [payment('a', '2026-01-31', 6000), payment('a', '2026-02-01', 100_000), payment('a', '2026-03-05', 50_000)];
    expect(status(payments, '2026-02-20')).toEqual({ laterPaidPaise: 100_000, remainingPaise: 80_000 });
    expect(status(payments, '2026-03-05')).toEqual({ laterPaidPaise: 150_000, remainingPaise: 30_000 });
    expect(status(payments, '2026-01-31')).toEqual({ laterPaidPaise: 0, remainingPaise: 180_000 });
  });
  it('asks nothing of a household that has paid or is in advance', () => {
    expect(status([payment('a', '2026-02-02', 186_000)], '2026-02-20').remainingPaise).toBe(0);
    expect(status([payment('a', '2026-02-02', 900_000)], '2026-02-20').remainingPaise).toBe(0);
    expect(status([payment('a', '2026-01-02', 900_000)], '2026-02-20')).toEqual({ laterPaidPaise: 0, remainingPaise: 0 });
  });
});

describe('opening balance', () => {
  const opened = (paise: number, part: Partial<Ledger> = {}) => simple({ customers: [customer('a', '2026-03-10', null, paise)], plans: [plan('a', '2026-03-10', 1000, 6000)], ...part });
  it('is owed from the start month on, and is not milk', () => {
    const l = opened(50_000);
    expect(monthBill(l, 'a', '2026-03', '2026-03-12')).toEqual({
      customerId: 'a', month: '2026-03', ml: 3000, milkPaise: 18_000, previousPaise: 50_000, paidPaise: 0, duePaise: 68_000,
    });
    expect(monthBill(l, 'a', '2026-04', '2026-04-01').previousPaise).toBe(50_000 + 22 * 6000);
    expect(balancePaise(l, 'a', '2026-03-12')).toBe(68_000);
  });
  it('does not show in months before the start', () => {
    const l = opened(50_000, { payments: [payment('a', '2026-02-20', 1000)] });
    expect(monthBill(l, 'a', '2026-02', LATE)).toMatchObject({ previousPaise: 0, paidPaise: 1000, duePaise: -1000 });
    expect(monthBill(l, 'a', '2026-03', LATE).previousPaise).toBe(49_000);
  });
  it('can be an advance', () => {
    const l = opened(-20_000);
    expect(balancePaise(l, 'a', '2026-03-10')).toBe(-14_000);
  });
  it('is owed already while the first delivery is in a later month', () => {
    const l = opened(50_000);
    expect(openingMonth(l.customers[0]!, '2026-02-20')).toBe('2026-02');
    expect(balancePaise(l, 'a', '2026-02-20')).toBe(50_000);
    expect(monthBill(l, 'a', '2026-02', '2026-02-20').duePaise).toBe(50_000);
    expect(monthBill(l, 'a', '2026-01', '2026-02-20').duePaise).toBe(0);
  });
});

describe('resolveQuantity', () => {
  const l = simple({ entries: [entry('a', '2026-01-02', 4000)] }, '2026-01-01', '2026-01-31');
  const resolve = (mode: 'set' | 'more' | 'less', ml: number, date = '2026-01-02') => resolveQuantity(l, 'a', date, { type: 'quantity', mode, ml });
  it('is relative to the usual, not to an earlier entry', () => {
    expect([resolve('more', 500), resolve('less', 250), resolve('set', 3000)]).toEqual([1500, 750, 3000]);
    expect(resolveQuantity(l, 'a', '2026-01-02', { type: 'quantity', mode: 'usual' })).toBe(1000);
    expect(resolveQuantity(l, 'a', '2026-01-02', { type: 'quantity', mode: 'none' })).toBe(0);
  });
  it('stays between 0 and 50 litres and needs a plan', () => {
    expect([resolve('less', 3000), resolve('set', 50_000), resolve('set', 50_001), resolve('more', 49_001)]).toEqual([0, 50_000, null, null]);
    expect(resolve('set', 1000, '2026-02-01')).toBeNull();
  });
});

/** Small seeded generator, so a failure can be repeated. */
function random(seed: number) {
  let s = seed;
  return (max: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return Math.floor((s / 2 ** 32) * max);
  };
}

describe('randomised ledgers', () => {
  it('months add up to the balance and match a plain day-by-day calculation', () => {
    const r = random(20261231);
    for (let round = 0; round < 150; round++) {
      const day = () => addDays('2026-10-01', r(520));
      const customers = ['a', 'b', 'c'].map((id) => {
        const start = addDays('2026-10-01', r(200));
        return customer(id, start, r(3) === 0 ? addDays(start, r(250)) : null, r(4) === 0 ? 0 : r(2_000_000) - 1_000_000);
      });
      const plans = customers.flatMap((c) => [
        plan(c.id, c.startDate, r(20) * 125, 4000 + r(4000)),
        ...Array.from({ length: r(4) }, () => plan(c.id, addDays(c.startDate, r(300)), r(20) * 125, 4000 + r(4000))),
      ]);
      const entries = new Map(
        Array.from({ length: r(150) }, () => entry('abc'[r(3)] ?? 'a', day(), r(6000))).map((e) => [`${e.customerId}${e.date}`, e]),
      );
      const payments = Array.from({ length: r(20) }, () => payment('abc'[r(3)] ?? 'a', day(), 1 + r(500_000)));
      const l = ledger({ customers, plans, entries: [...entries.values()], payments });
      const today = day();

      for (const c of customers) {
        let milk = 0;
        let ml = 0;
        for (let d = '2026-10-01'; d <= today; d = addDays(d, 1)) {
          const p = planOn(l, c.id, d);
          if (!p) continue;
          ml += mlOn(l, c.id, d);
          milk += dayAmountPaise(mlOn(l, c.id, d), p.ratePaisePerLitre);
        }
        const paid = payments.filter((p) => p.customerId === c.id && p.date <= today).reduce((s, p) => s + p.amountPaise, 0);
        const months: ReturnType<typeof monthBill>[] = [];
        for (let m = '2026-10'; m <= monthOf(today); m = addMonths(m, 1)) months.push(monthBill(l, c.id, m, today));
        const sum = (f: (b: (typeof months)[number]) => number) => months.reduce((s, b) => s + f(b), 0);

        for (const b of months) {
          const later = payments.filter((p) => p.customerId === c.id && p.date.slice(0, 7) > b.month && p.date <= today).reduce((s, p) => s + p.amountPaise, 0);
          expect(billStatus(l, b, today)).toEqual({ laterPaidPaise: later, remainingPaise: Math.max(0, b.duePaise - later) });
        }
        expect(sum((b) => b.ml)).toBe(ml);
        expect(sum((b) => b.milkPaise)).toBe(milk);
        expect(sum((b) => b.paidPaise)).toBe(paid);
        expect(balancePaise(l, c.id, today)).toBe(c.openingPaise + milk - paid);
        expect(months.at(-1)?.duePaise).toBe(balancePaise(l, c.id, today));
        // Each month carries on from the one before; the opening balance comes in exactly once.
        const from = c.startDate.slice(0, 7) < today.slice(0, 7) ? c.startDate.slice(0, 7) : today.slice(0, 7);
        months.forEach((b, i) => expect(b.previousPaise).toBe((months[i - 1]?.duePaise ?? 0) + (b.month === from ? c.openingPaise : 0)));
      }
    }
  });

  it('bills 200 customers with 24 months of entries quickly', () => {
    const customers = Array.from({ length: 200 }, (_, i) => customer(`c${i}`, '2025-01-01'));
    const l = ledger({
      customers,
      plans: customers.map((c) => plan(c.id, '2025-01-01', 1000, 6000)),
      entries: customers.flatMap((c) => Array.from({ length: 730 }, (_, i) => entry(c.id, addDays('2025-01-01', i), i % 3000))),
    });
    const t = performance.now();
    customers.forEach((c) => monthBill(l, c.id, '2026-12', '2026-12-31'));
    const ms = performance.now() - t;
    console.log(`200 bills over ${l.entries.length} entries: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2000);
  });
});
