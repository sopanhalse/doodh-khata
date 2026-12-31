import type { Customer, DateKey, DayEntry, Id, Ledger, Payment, Plan, VoiceLogRow } from '@/domain/types';

/**
 * One set of rules for everything that is stored. Repo writes and backup restore both use it, so
 * whatever the app was able to save can always be restored from its own backup.
 * The upper limits only stop nonsense (and keep ml * rate far inside safe integers).
 */
export const MAX_ML = 1_000_000; // 1000 litres
export const MAX_RATE_PAISE = 10_000_000; // Rs 1 lakh per litre
export const MAX_PAYMENT_PAISE = 100_000_000_000; // Rs 100 crore

export class DataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataError';
  }
}

function fail(message: string): never {
  throw new DataError(message);
}

type Raw = Record<string, unknown>;

function record(v: unknown, what: string): Raw {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(`${what}: not an object`);
  return v as Raw;
}

function str(v: unknown, what: string): string {
  if (typeof v !== 'string') fail(`${what}: not a string`);
  return v;
}

export function checkId(v: unknown, what = 'id'): Id {
  const s = str(v, what);
  if (s === '') fail(`${what}: empty`);
  return s;
}

function int(v: unknown, min: number, max: number, what: string): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) {
    fail(`${what}: not an integer from ${min} to ${max}`);
  }
  return v === 0 ? 0 : v; // turns -0 into 0
}

export function isRealDate(v: unknown): v is DateKey {
  if (typeof v !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m || v.length !== 10) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = mo === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(mo) ? 30 : 31;
  return d <= days;
}

export function checkDate(v: unknown, what = 'date'): DateKey {
  if (!isRealDate(v)) fail(`${what}: not a real YYYY-MM-DD date`);
  return v;
}

// Each check returns a fresh object holding only the known fields.

export function checkCustomer(v: unknown): Customer {
  const r = record(v, 'customer');
  const name = str(r.name, 'customer.name');
  if (name.trim() === '') fail('customer.name: empty');
  const phone = str(r.phone, 'customer.phone');
  if (phone !== '' && !(phone.length === 10 && /^[0-9]{10}$/.test(phone))) fail('customer.phone: not 10 digits');
  return {
    id: checkId(r.id, 'customer.id'),
    name,
    alias: str(r.alias, 'customer.alias'),
    house: str(r.house, 'customer.house'),
    phone,
    startDate: checkDate(r.startDate, 'customer.startDate'),
    endDate: r.endDate === null ? null : checkDate(r.endDate, 'customer.endDate'),
    openingPaise: int(r.openingPaise, -MAX_PAYMENT_PAISE, MAX_PAYMENT_PAISE, 'customer.openingPaise'),
  };
}

export function checkPlan(v: unknown): Plan {
  const r = record(v, 'plan');
  return {
    id: checkId(r.id, 'plan.id'),
    customerId: checkId(r.customerId, 'plan.customerId'),
    from: checkDate(r.from, 'plan.from'),
    usualMl: int(r.usualMl, 0, MAX_ML, 'plan.usualMl'),
    ratePaisePerLitre: int(r.ratePaisePerLitre, 0, MAX_RATE_PAISE, 'plan.ratePaisePerLitre'),
  };
}

export function checkEntry(v: unknown): DayEntry {
  const r = record(v, 'entry');
  return {
    customerId: checkId(r.customerId, 'entry.customerId'),
    date: checkDate(r.date, 'entry.date'),
    ml: int(r.ml, 0, MAX_ML, 'entry.ml'),
  };
}

export function checkPayment(v: unknown): Payment {
  const r = record(v, 'payment');
  return {
    id: checkId(r.id, 'payment.id'),
    customerId: checkId(r.customerId, 'payment.customerId'),
    date: checkDate(r.date, 'payment.date'),
    amountPaise: int(r.amountPaise, 1, MAX_PAYMENT_PAISE, 'payment.amountPaise'),
  };
}

export function checkVoiceLog(v: unknown): VoiceLogRow {
  const r = record(v, 'voiceLog');
  if (r.lang !== 'mr' && r.lang !== 'hi') fail('voiceLog.lang');
  if (r.outcome !== 'confirmed' && r.outcome !== 'rejected' && r.outcome !== 'not_understood') fail('voiceLog.outcome');
  return {
    id: checkId(r.id, 'voiceLog.id'),
    at: str(r.at, 'voiceLog.at'),
    lang: r.lang,
    heard: str(r.heard, 'voiceLog.heard'),
    understood: str(r.understood, 'voiceLog.understood'),
    outcome: r.outcome,
  };
}

function list<T>(v: unknown, what: string, check: (x: unknown) => T): T[] {
  if (!Array.isArray(v)) fail(`${what}: not a list`);
  return Array.from(v as unknown[], check);
}

function unique<T>(rows: T[], key: (row: T) => string, what: string): Set<string> {
  const seen = new Set<string>();
  for (const row of rows) {
    const k = key(row);
    if (seen.has(k)) fail(`${what}: duplicate`);
    seen.add(k);
  }
  return seen;
}

/** Checks every row, duplicates and references. Returns a clean copy or throws DataError. */
export function checkLedger(v: unknown): Ledger {
  const r = record(v, 'ledger');
  const ledger: Ledger = {
    customers: list(r.customers, 'customers', checkCustomer),
    plans: list(r.plans, 'plans', checkPlan),
    entries: list(r.entries, 'entries', checkEntry),
    payments: list(r.payments, 'payments', checkPayment),
  };
  const ids = unique(ledger.customers, (c) => c.id, 'customers');
  unique(ledger.plans, (p) => p.id, 'plans');
  // The date has a fixed length, so date + id cannot collide.
  unique(ledger.plans, (p) => p.from + p.customerId, 'plans per customer and date');
  unique(ledger.entries, (e) => e.date + e.customerId, 'entries per customer and date');
  unique(ledger.payments, (p) => p.id, 'payments');
  for (const row of [...ledger.plans, ...ledger.entries, ...ledger.payments]) {
    if (!ids.has(row.customerId)) fail('reference to a missing customer');
  }
  return ledger;
}
