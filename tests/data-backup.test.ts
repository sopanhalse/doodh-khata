import { describe, expect, it } from 'vitest';
import type { Ledger } from '@/domain/types';
import { makeBackup, readBackup } from '@/data/backup';

const now = new Date('2026-03-01T06:00:00Z');
const ledger = (): Ledger => ({
  customers: [
    { id: 'a', name: 'सुनीता "ताई" 🥛', alias: '', house: '12/3', phone: '', startDate: '2024-02-29', endDate: null, openingPaise: 75_050 },
    { id: 'b', name: 'Ramesh', alias: 'रमेश', house: '', phone: '9876543210', startDate: '2026-01-01', endDate: '2026-02-28', openingPaise: -100 },
  ],
  plans: [{ id: 'p', customerId: 'a', from: '2026-01-01', usualMl: 1500, ratePaisePerLitre: 6050 }],
  entries: [{ customerId: 'a', date: '2026-01-02', ml: 0 }],
  payments: [{ id: 'm', customerId: 'b', date: '2026-01-31', amountPaise: 1 }],
});
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const edited = (change: (b: Json) => void): string => {
  const b = JSON.parse(makeBackup(ledger(), now));
  change(b);
  return JSON.stringify(b);
};

describe('backup', () => {
  it('round trips, also empty and with a byte order mark', () => {
    expect(readBackup(makeBackup(ledger(), now))).toEqual({ ok: true, ledger: ledger(), createdAt: now.toISOString() });
    expect(readBackup('\uFEFF' + makeBackup(ledger(), now)).ok).toBe(true);
    const none = { customers: [], plans: [], entries: [], payments: [] };
    expect(readBackup(makeBackup(none, now))).toEqual({ ok: true, ledger: none, createdAt: now.toISOString() });
  });

  it.each([['missing', undefined], ['a number', 5], ['nonsense', 'yesterday'], ['impossible', '2026-99-99T00:00:00Z']])(
    'still reads a backup whose creation date is %s', (_what, value) => {
      expect(readBackup(edited((b) => { b.createdAt = value; }))).toEqual({ ok: true, ledger: ledger(), createdAt: null });
    },
  );

  it('drops unknown fields', () => {
    const text = edited((b) => { b.extra = 1; b.ledger.customers[0].extra = 1; });
    expect(readBackup(text)).toEqual({ ok: true, ledger: ledger(), createdAt: now.toISOString() });
  });

  it.each([
    ['empty text', ''],
    ['plain text', 'hello'],
    ['truncated file', makeBackup(ledger(), now).slice(0, -20)],
    ['not a string', undefined as unknown as string],
  ])('not_json: %s', (_what, text) => {
    expect(readBackup(text)).toEqual({ ok: false, error: 'not_json' });
  });

  it.each([
    ['null', 'null'],
    ['a list', '[]'],
    ['a number', '5'],
    ['another app', '{"format":"x","version":1}'],
    ['version missing', edited((b) => { delete b.version; })],
    ['version as text', edited((b) => { b.version = '1'; })],
    ['version zero', edited((b) => { b.version = 0; })],
  ])('wrong_format: %s', (_what, text) => {
    expect(readBackup(text)).toEqual({ ok: false, error: 'wrong_format' });
  });

  it('newer_version, whatever its ledger looks like', () => {
    expect(readBackup(edited((b) => { b.version = 2; b.ledger = 'new'; }))).toEqual({ ok: false, error: 'newer_version' });
  });

  it.each<[string, (l: Json, b: Json) => void]>([
    ['no ledger', (_l, b) => { delete b.ledger; }],
    ['a list is missing', (l) => { delete l.payments; }],
    ['a list is an object', (l) => { l.entries = {}; }],
    ['a row is null', (l) => { l.entries.push(null); }],
    ['name is a number', (l) => { l.customers[0].name = 5; }],
    ['name is blank', (l) => { l.customers[0].name = ' '; }],
    ['alias is missing', (l) => { delete l.customers[0].alias; }],
    ['id is empty', (l) => { l.customers.push({ ...l.customers[0], id: '' }); }],
    ['phone has 9 digits', (l) => { l.customers[1].phone = '987654321'; }],
    ['phone ends with a newline', (l) => { l.customers[1].phone = '9876543210\n'; }],
    ['endDate is missing', (l) => { delete l.customers[0].endDate; }],
    ['opening balance is missing', (l) => { delete l.customers[0].openingPaise; }],
    ['opening balance is fractional', (l) => { l.customers[0].openingPaise = 0.5; }],
    ['absurdly large advance', (l) => { l.customers[0].openingPaise = -1e300; }],
    ['30 February', (l) => { l.payments[0].date = '2026-02-30'; }],
    ['29 February in a common year', (l) => { l.customers[0].startDate = '2025-02-29'; }],
    ['month 13', (l) => { l.plans[0].from = '2026-13-01'; }],
    ['a date with a time', (l) => { l.entries[0].date = '2026-01-02T00:00'; }],
    ['negative ml', (l) => { l.entries[0].ml = -1; }],
    ['fractional ml', (l) => { l.plans[0].usualMl = 0.5; }],
    ['ml as text', (l) => { l.entries[0].ml = '500'; }],
    ['ml is null', (l) => { l.entries[0].ml = null; }],
    ['negative rate', (l) => { l.plans[0].ratePaisePerLitre = -1; }],
    ['payment of zero', (l) => { l.payments[0].amountPaise = 0; }],
    ['absurdly large payment', (l) => { l.payments[0].amountPaise = 1e300; }],
    ['duplicate customer', (l) => { l.customers.push(l.customers[0]); }],
    ['duplicate plan id', (l) => { l.plans.push({ ...l.plans[0], from: '2026-02-01' }); }],
    ['two plans from one date', (l) => { l.plans.push({ ...l.plans[0], id: 'q' }); }],
    ['two entries for one day', (l) => { l.entries.push({ ...l.entries[0], ml: 9 }); }],
    ['duplicate payment id', (l) => { l.payments.push(l.payments[0]); }],
    ['plan of a missing customer', (l) => { l.plans[0].customerId = 'x'; }],
    ['entry of a missing customer', (l) => { l.entries[0].customerId = 'x'; }],
    ['payment of a missing customer', (l) => { l.customers.pop(); }],
  ])('bad_data: %s', (_what, change) => {
    expect(readBackup(edited((b) => change(b.ledger, b)))).toEqual({ ok: false, error: 'bad_data' });
  });
});
