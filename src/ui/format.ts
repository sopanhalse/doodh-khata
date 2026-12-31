import type { BillStatus, Customer, DateKey, MonthBill, MonthKey } from '@/domain/types';
import type { Strings } from '@/i18n';

const trim = (n: number, scale: number, digits: number) => String(+(n / scale).toFixed(digits));

/** 1500 -> '1.5' */
export const litres = (ml: number) => trim(ml, 1000, 3);
export const qty = (ml: number, t: Strings) => `${litres(ml)} ${t.lit}`;

/** Indian digit grouping without Intl, which is incomplete on some old phones. Shows the size only, never a sign. */
export function rupees(paise: number): string {
  const p = Math.abs(paise);
  const whole = String(Math.floor(p / 100));
  const rest = p % 100;
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',');
  return `₹${head ? `${head},` : ''}${whole.slice(-3)}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}
/** Who owes whom, in words. A minus sign is easily missed. */
export const owes = (paise: number, t: Strings) => (paise > 0 ? t.due : paise < 0 ? t.adv : t.clear);

export const dayMonth = (k: DateKey, t: Strings) => `${+k.slice(8)} ${t.months[+k.slice(5, 7) - 1]}`;
export const monthYear = (m: MonthKey, t: Strings) => `${t.months[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;

/** Reads '1.5', '१.५', '1,250' as an integer of the given scale (1000 = ml, 100 = paise). null if it is not a plain number. */
export function parseScaled(text: string, scale: 100 | 1000): number | null {
  const s = text.trim().replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/(\d),(?=\d{2,3}(\D|$))/g, '$1');
  const m = /^(\d{0,7})(?:\.(\d*))?$/.exec(s);
  if (!m || !(m[1] || m[2])) return null;
  const digits = scale === 100 ? 2 : 3;
  const frac = m[2] ?? '';
  if (frac.length > digits) return null;
  return Number(m[1] || 0) * scale + Number(frac.padEnd(digits, '0') || 0);
}

/** '' stays '', otherwise exactly 10 digits, or null if it cannot be a mobile number. */
export function parsePhone(text: string): string | null {
  const d = text.replace(/[०-९]/g, (x) => String(x.charCodeAt(0) - 0x966)).replace(/[\s()\-.]/g, '');
  if (!d) return '';
  const m = /^(?:\+?91|0)?(\d{10})$/.exec(d);
  return m ? m[1]! : null;
}

/** The way people say it: दीड, अडीच, साडे 3. */
export function spokenLitres(ml: number, t: Strings): string {
  const named: Record<number, string> = { 250: t.quarter, 500: t.half, 750: t.threeQuarter, 1250: t.plusQuarter, 1500: t.oneHalf, 2500: t.twoHalf };
  if (named[ml]) return named[ml];
  const whole = Math.floor(ml / 1000);
  if (ml % 1000 === 500) return `${t.plusHalf} ${whole}`;
  if (ml % 1000 === 250) return `${t.plusQuarter} ${whole}`;
  if (ml % 1000 === 750) return `${t.lessQuarter} ${whole + 1}`;
  return litres(ml);
}

export interface BillLine { label: string; value: string; total?: boolean }
/** One bill for the screen and for WhatsApp. The last line asks only for what is still open today. */
export function billLines(b: MonthBill, s: BillStatus, t: Strings): BillLine[] {
  const later = s.laterPaidPaise > 0;
  const total = later || b.duePaise === 0
    ? { label: s.remainingPaise > 0 ? t.due : t.clear, value: rupees(s.remainingPaise) }
    : { label: owes(b.duePaise, t), value: rupees(b.duePaise) };
  return [
    { label: t.milk, value: qty(b.ml, t) },
    { label: t.month, value: rupees(b.milkPaise) },
    { label: b.previousPaise < 0 ? t.prevAdv : t.prev, value: rupees(b.previousPaise) },
    { label: t.paid, value: rupees(b.paidPaise) },
    ...(later ? [
      { label: b.duePaise < 0 ? t.endAdv : t.endDue, value: rupees(b.duePaise) },
      { label: t.laterPaid, value: rupees(s.laterPaidPaise) },
    ] : []),
    { ...total, total: true },
  ];
}
export const billText = (c: Customer, b: MonthBill, s: BillStatus, t: Strings): string =>
  [`${t.bill}, ${monthYear(b.month, t)}`, c.name, ...billLines(b, s, t).map((x) => `${x.label}: ${x.value}`)].join('\n');
