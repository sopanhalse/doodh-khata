/**
 * Shared contract. Owned by the lead: agents must not change this file.
 * Money is integer paise, milk is integer millilitres, dates are local 'YYYY-MM-DD' strings.
 */
export type Id = string;
export type DateKey = string; // 'YYYY-MM-DD', local calendar date, compares correctly as a string
export type MonthKey = string; // 'YYYY-MM'
export type Lang = 'mr' | 'hi';

export interface Customer {
  id: Id;
  name: string;
  /** Optional other spelling (Latin script, nickname) used only for matching speech. */
  alias: string;
  house: string;
  /** '' or exactly 10 digits. */
  phone: string;
  startDate: DateKey;
  /** Last delivery day, inclusive. null while active. Customers with history are ended, never deleted. */
  endDate: DateKey | null;
  /** Owed before startDate, from the paper khata. Negative = advance. Never counted as milk. */
  openingPaise: number;
}
/** Usual quantity and rate from a date onwards. A new plan never alters earlier days. */
export interface Plan {
  id: Id;
  customerId: Id;
  from: DateKey;
  usualMl: number;
  ratePaisePerLitre: number;
}
/** Exact quantity for one day when it was entered by hand or voice. At most one per customer and day. */
export interface DayEntry {
  customerId: Id;
  date: DateKey;
  ml: number;
}
export interface Payment {
  id: Id;
  customerId: Id;
  date: DateKey;
  amountPaise: number; // > 0
}
export interface VoiceLogRow {
  id: Id;
  at: string; // ISO timestamp
  lang: Lang;
  heard: string;
  understood: string;
  outcome: 'confirmed' | 'rejected' | 'not_understood';
}
/** Everything except the voice log. */
export interface Ledger {
  customers: Customer[];
  plans: Plan[];
  entries: DayEntry[];
  payments: Payment[];
}
export interface MonthBill {
  customerId: Id;
  month: MonthKey;
  ml: number;
  milkPaise: number;
  /** Balance at the end of the previous month, with the opening balance from openingMonth on. Negative = advance. */
  previousPaise: number;
  paidPaise: number;
  /** previous + milk - paid. Negative = advance. */
  duePaise: number;
}
/** What happened to a month's bill after the month ended. */
export interface BillStatus {
  /** Received after the month, up to today. */
  laterPaidPaise: number;
  /** Still to collect for this bill, never negative. Later milk is not part of it. */
  remainingPaise: number;
}
/** Parser output. Never a guess: ambiguity is returned, not resolved. */
export type ParseError = 'empty' | 'not_understood' | 'many_days' | 'need_amount';
export type ParsedAction =
  | { type: 'quantity'; mode: 'set' | 'more' | 'less'; ml: number }
  | { type: 'quantity'; mode: 'none' | 'usual' }
  | { type: 'payment'; amountPaise: number };
/** 'kal' = Hindi "कल", which can mean yesterday or tomorrow, so the UI must ask. */
export type ParsedDay = 'unspecified' | 'today' | 'tomorrow' | 'yesterday' | 'kal';
export type ParseResult =
  | { ok: false; error: ParseError }
  | { ok: true; action: ParsedAction; day: ParsedDay; customerIds: Id[] }; // 0 = no match, 2+ = ask
