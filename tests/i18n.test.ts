import { describe, expect, it } from 'vitest';
import { strings } from '@/i18n';
import { billText, dayMonth, litres, parsePhone, parseScaled, rupees, owes, spokenLitres } from '@/ui/format';

function flat(x: unknown, path = ''): Record<string, string> {
  if (typeof x === 'string') return { [path]: x };
  if (typeof x === 'function') return { [path]: String((x as (...a: unknown[]) => unknown)('1', '2', '3')) };
  if (x && typeof x === 'object') return Object.assign({}, ...Object.entries(x).map(([k, v]) => flat(v, path ? `${path}.${k}` : k)));
  throw new Error(`unexpected value at ${path}`);
}

describe('dictionaries', () => {
  const mr = flat(strings.mr), hi = flat(strings.hi);
  it('have the same keys', () => expect(Object.keys(hi).sort()).toEqual(Object.keys(mr).sort()));
  it('have no empty strings', () => {
    for (const d of [mr, hi]) for (const [k, v] of Object.entries(d)) expect(v.trim(), k).not.toBe('');
  });
  it('have 12 months and 7 days', () => {
    for (const s of Object.values(strings)) expect([s.months.length, s.weekdays.length, s.days.length]).toEqual([12, 7, 7]);
  });
  it('put the arguments into the text', () => {
    for (const s of Object.values(strings)) {
      expect(s.sayPay('अ', 'ब', 'क')).toMatch(/अ.*ब.*क/);
      expect(s.logCount(3, 9)).toMatch(/9.*3/);
    }
  });
});

describe('formats', () => {
  it('groups rupees the Indian way', () => {
    expect(['0', '99900', '100000', '12345650', '1234567800'].map((p) => rupees(+p))).toEqual(['₹0', '₹999', '₹1,000', '₹1,23,456.50', '₹1,23,45,678']);
    expect(rupees(5)).toBe('₹0.05');
    expect([500, -500, 0].map((p) => owes(p, strings.mr))).toEqual(['ग्राहकाने द्यायचे', 'आगाऊ जमा', 'बाकी नाही']);
  });
  it('shows litres and dates', () => {
    expect([0, 500, 1250, 2000].map(litres)).toEqual(['0', '0.5', '1.25', '2']);
    expect(dayMonth('2026-02-05', strings.hi)).toBe('5 फ़रवरी');
  });
  it('reads typed numbers, also in Devanagari', () => {
    expect(parseScaled('1.5', 1000)).toBe(1500);
    expect(parseScaled('१.५', 1000)).toBe(1500);
    expect(parseScaled('1,250', 100)).toBe(125000);
    expect(parseScaled('1,25,000', 100)).toBe(12500000);
    expect(parseScaled('64.5', 100)).toBe(6450);
    for (const bad of ['', '.', 'abc', '1.2.3', '-5', '1.234', '1e3']) expect(parseScaled(bad, 100), bad).toBeNull();
  });
  it('reads phone numbers', () => {
    expect(['', '98765 43210', '+91 9876543210', '09876543210', '12345'].map(parsePhone)).toEqual(['', '9876543210', '9876543210', '9876543210', null]);
  });
  it('says quantities the way people do', () => {
    expect([500, 1500, 2500, 3500, 3250, 2750, 2000, 1100].map((q) => spokenLitres(q, strings.mr))).toEqual(['अर्धा', 'दीड', 'अडीच', 'साडे 3', 'सव्वा 3', 'पावणे 3', '2', '1.1']);
  });
  it('writes bills without minus signs, and never asks for money that came later', () => {
    const c = { id: 'a', name: 'मीना', alias: '', house: '', phone: '', startDate: '2026-01-01', endDate: null, openingPaise: 0 };
    const bill = { customerId: 'a', month: '2026-01', ml: 31000, milkPaise: 198400, previousPaise: -10000, paidPaise: 200000, duePaise: -11600 };
    const text = (b: typeof bill, laterPaidPaise: number, remainingPaise: number, t = strings.mr) => billText(c, b, { laterPaidPaise, remainingPaise }, t);
    expect(text(bill, 0, 0)).toContain('मागील आगाऊ जमा: ₹100');
    expect(text(bill, 0, 0).endsWith('आगाऊ जमा: ₹116')).toBe(true);
    const owed = { ...bill, previousPaise: 10000, paidPaise: 0, duePaise: 208400 };
    expect(text(owed, 0, 208400).endsWith('मागील बाकी: ₹100\nजमा: ₹0\nग्राहकाने द्यायचे: ₹2,084')).toBe(true);
    expect(text(owed, 200000, 8400).endsWith('महिनाअखेर बाकी: ₹2,084\nनंतर जमा: ₹2,000\nग्राहकाने द्यायचे: ₹84')).toBe(true);
    for (const t of [strings.mr, strings.hi]) {
      const paid = text(owed, 300000, 0, t);
      expect(paid.endsWith(`${t.clear}: ₹0`)).toBe(true);
      expect(paid).not.toContain(t.due);
      expect(text(bill, 5000, 0, t)).not.toMatch(/[−-]/);
    }
  });
});
