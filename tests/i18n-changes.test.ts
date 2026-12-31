import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryRepo } from '@/data/memoryRepo';
import type { Repo } from '@/data';
import { balancePaise, mlOn, planOn, type Customer, type Ledger } from '@/domain';
import { addCustomer, addPayment, currentPlan, deletePayment, editCustomer, endCustomer, hasHistory, nextChange, removeCustomer, replaceAll, restartCustomer, setDay, stepDay, type Op } from '@/ui/changes';

const c: Customer = { id: 'a', name: 'मीना', alias: '', house: '9', phone: '', startDate: '2026-01-01', endDate: null, openingPaise: 0 };
const TODAY = '2026-01-20';
const sorted = (l: Ledger) => ({
  customers: [...l.customers].sort((x, y) => (x.id < y.id ? -1 : 1)),
  plans: l.plans.map((p) => `${p.customerId} ${p.from} ${p.usualMl} ${p.ratePaisePerLitre}`).sort(),
  entries: l.entries.map((e) => `${e.customerId} ${e.date} ${e.ml}`).sort(),
  payments: l.payments.map((p) => `${p.id} ${p.date} ${p.amountPaise}`).sort(),
});

let repo: Repo;
let l: Ledger;
let undo: Op | null;
/** Like the ledger provider: write, then update the loaded copy. The copy must equal what is stored. */
async function run(op: Op) {
  const change = op(l);
  if (!change) return false;
  await change.write(repo);
  l = change.apply(l);
  undo = change.inverse;
  expect(sorted(l)).toEqual(sorted(await repo.load()));
  return true;
}
beforeEach(async () => {
  repo = createMemoryRepo({ read: () => null, write: () => undefined });
  l = await repo.load();
  await run(addCustomer(c, 1000, 6000));
});

describe('changes made on the screens', () => {
  it('step from the stored quantity, stop at 0 and 50 litres, and undo', async () => {
    await run(stepDay('a', TODAY, 500));
    await run(stepDay('a', TODAY, 500));
    expect(mlOn(l, 'a', TODAY)).toBe(2000);
    await run(undo!);
    expect(mlOn(l, 'a', TODAY)).toBe(1500);
    await run(setDay('a', TODAY, 0));
    expect(await run(stepDay('a', TODAY, -500))).toBe(false);
    await run(setDay('a', TODAY, 50_000));
    expect(await run(stepDay('a', TODAY, 500))).toBe(false);
    await run(setDay('a', TODAY, 1000));
    expect(l.entries).toEqual([]);
    expect(await run(setDay('a', '2025-12-31', 1000))).toBe(false);
  });
  it('change quantity and rate from today only, and undo that', async () => {
    const before = balancePaise(l, 'a', TODAY);
    await run(editCustomer('a', { ...c, name: 'मीना जोशी' }, { from: TODAY, usualMl: 2000, ratePaisePerLitre: 7000 }));
    expect(balancePaise(l, 'a', TODAY)).toBe(before - 6000 + 14000);
    await run(undo!);
    expect(balancePaise(l, 'a', TODAY)).toBe(before);
    expect(l.customers[0]!.name).toBe('मीना');
  });
  it('correct a past day until the next recorded change, and undo exactly', async () => {
    await run(editCustomer('a', c, { from: '2026-01-15', usualMl: 2000, ratePaisePerLitre: 6000 }));
    const before = { ...l, plans: [...l.plans] };
    const balance = balancePaise(l, 'a', TODAY);
    expect(nextChange(l, 'a', '2026-01-10')).toBe('2026-01-15');
    await run(editCustomer('a', { ...c, name: 'नवीन' }, { from: '2026-01-10', usualMl: 1000, ratePaisePerLitre: 7000 }));
    expect(balancePaise(l, 'a', TODAY)).toBe(balance + 5 * 1000);
    expect(planOn(l, 'a', '2026-01-15')).toMatchObject({ usualMl: 2000, ratePaisePerLitre: 6000 });
    await run(undo!);
    expect(l.plans.map((p) => p.id).sort()).toEqual(before.plans.map((p) => p.id).sort());
    expect(sorted(l)).toEqual(sorted(before));
    // Replacing a plan of the same day brings the very same plan back.
    await run(editCustomer('a', c, { from: '2026-01-15', usualMl: 500, ratePaisePerLitre: 6000 }));
    await run(undo!);
    expect(l.plans.map((p) => p.id).sort()).toEqual(before.plans.map((p) => p.id).sort());
    expect(balancePaise(l, 'a', TODAY)).toBe(balance);
  });
  it('never bill inside a break when a past day is corrected', async () => {
    await run(endCustomer('a', '2026-01-05'));
    await run(restartCustomer('a', '2026-01-11'));
    await run(endCustomer('a', '2026-01-14'));
    await run(restartCustomer('a', '2026-01-18'));
    const balance = balancePaise(l, 'a', TODAY);
    expect(balance).toBe((5 + 4 + 3) * 6000);
    for (const [from, days] of [['2026-01-01', 5], ['2026-01-03', 3], ['2026-01-05', 1], ['2026-01-11', 4], ['2026-01-13', 2], ['2026-01-18', 3], ['2026-01-20', 1]] as const) {
      expect(await run(editCustomer('a', c, { from, usualMl: 2000, ratePaisePerLitre: 9000 }))).toBe(true);
      expect(balancePaise(l, 'a', TODAY), from).toBe(balance + days * (18_000 - 6000));
      for (const d of ['06', '08', '10', '15', '16', '17']) expect(mlOn(l, 'a', `2026-01-${d}`), `${from} ${d}`).toBe(0);
      await run(undo!);
      expect(balancePaise(l, 'a', TODAY)).toBe(balance);
    }
    for (const from of ['2026-01-06', '2026-01-10', '2026-01-15', '2026-01-17', '2025-12-31']) {
      expect(await run(editCustomer('a', c, { from, usualMl: 2000, ratePaisePerLitre: 9000 })), from).toBe(false);
    }
  });
  it('change the opening balance, and undo that', async () => {
    const before = balancePaise(l, 'a', TODAY);
    expect(hasHistory(l, l.customers[0]!, '2026-01-01')).toBe(false);
    await run(editCustomer('a', { ...c, openingPaise: -25_000 }, null));
    expect(balancePaise(l, 'a', TODAY)).toBe(before - 25_000);
    expect(hasHistory(l, l.customers[0]!, '2026-01-01')).toBe(true);
    await run(undo!);
    expect(balancePaise(l, 'a', TODAY)).toBe(before);
  });
  it('do not bill the break when a customer restarts, also after an undone restart', async () => {
    await run(setDay('a', '2026-01-08', 3000));
    await run(endCustomer('a', '2026-01-05'));
    expect(balancePaise(l, 'a', TODAY)).toBe(5 * 6000);
    await run(restartCustomer('a', '2026-01-10'));
    expect(balancePaise(l, 'a', '2026-01-10')).toBe(6 * 6000);
    await run(undo!);
    expect(balancePaise(l, 'a', TODAY)).toBe(5 * 6000);
    await run(restartCustomer('a', '2026-01-18'));
    expect(balancePaise(l, 'a', TODAY)).toBe(8 * 6000);
    expect(planOn(l, 'a', TODAY)).toMatchObject({ usualMl: 1000, ratePaisePerLitre: 6000 });
  });
  it('restart without a break, and in the future', async () => {
    await run(endCustomer('a', TODAY));
    expect(await run(restartCustomer('a', TODAY))).toBe(false);
    await run(restartCustomer('a', '2026-01-21'));
    expect(balancePaise(l, 'a', '2026-01-22')).toBe(22 * 6000);
    await run(endCustomer('a', TODAY));
    await run(restartCustomer('a', '2026-01-25'));
    expect(currentPlan(l, l.customers[0]!, '2026-01-22')).toMatchObject({ from: '2026-01-25', usualMl: 1000 });
    expect(balancePaise(l, 'a', '2026-01-25')).toBe(21 * 6000);
  });
  it('refuse an end before the start', async () => expect(await run(endCustomer('a', '2025-12-31'))).toBe(false));
  it('add, delete and bring back payments and customers, and undo a restore', async () => {
    await run(addPayment({ id: 'p', customerId: 'a', date: TODAY, amountPaise: 5000 }));
    await run(deletePayment('p'));
    await run(undo!);
    expect(l.payments).toHaveLength(1);
    const full = sorted(l);
    await run(replaceAll({ customers: [], plans: [], entries: [], payments: [] }));
    await run(undo!);
    expect(sorted(l)).toEqual(full);
    await run(deletePayment('p'));
    await run(removeCustomer('a'));
    expect(l.plans).toEqual([]);
    await run(undo!);
    expect(balancePaise(l, 'a', TODAY)).toBe(20 * 6000);
  });
});
