import type { Customer, DateKey, DayEntry, Id, Ledger, Payment, Plan, VoiceLogRow } from '@/domain/types';

/** Every write either happens completely or rejects and changes nothing. Calls run in the order they are made. */
export interface Repo {
  /** Opens and migrates. Optional: every other method does it first if needed. Safe to call again. */
  init(): Promise<void>;
  load(): Promise<Ledger>;
  /**
   * Adds or updates a customer. A plan with the same customer and start date replaces the old one.
   * A changed quantity or rate from a new date needs a NEW plan id: reusing an id with another date
   * is refused, because it would silently change earlier bills.
   */
  saveCustomer(c: Customer, plan: Plan | null): Promise<void>;
  /** Undo of a new plan: saves the customer and deletes its plan that starts on that day, together. */
  undoPlan(c: Customer, from: DateKey): Promise<void>;
  /** Rejects if the customer does not exist. */
  endCustomer(id: Id, endDate: DateKey): Promise<void>;
  /** Removes endDate and nothing else: the undo of endCustomer. Rejects if the customer does not exist. */
  reactivateCustomer(id: Id): Promise<void>;
  /**
   * After a break: saves the plans, clears these days and removes endDate, all or nothing.
   * The plans must cover the break with 0 ml, because every day after endDate counts again.
   * Rejects if the customer does not exist.
   */
  restartCustomer(id: Id, plans: Plan[], clearDates: DateKey[]): Promise<void>;
  /** Hard delete with all plans, entries and payments. Only for undo or a customer with no history. */
  deleteCustomer(id: Id): Promise<void>;
  setEntry(e: DayEntry): Promise<void>;
  clearEntry(customerId: Id, date: DateKey): Promise<void>;
  /** Rejects if the id was already used, so a double tap cannot record the money twice. */
  addPayment(p: Payment): Promise<void>;
  deletePayment(id: Id): Promise<void>;
  /** Keeps the newest VOICE_LOG_LIMIT rows. */
  addVoiceLog(r: VoiceLogRow): Promise<void>;
  /** Newest first. */
  listVoiceLog(): Promise<VoiceLogRow[]>;
  clearVoiceLog(): Promise<void>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
  /** Replaces the whole ledger. Settings and the voice log stay. */
  replaceAll(l: Ledger): Promise<void>;
}

export const VOICE_LOG_LIMIT = 1000;

/** Runs async jobs strictly one after another; a failed job does not stop the next one. */
export function createQueue(): <T>(job: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return (job) => {
    const result = tail.then(job);
    tail = result.catch(() => undefined);
    return result;
  };
}
