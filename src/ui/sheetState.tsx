import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DateKey, Id, Ledger, MonthKey } from '@/domain';
import { useLedger } from './ledger';
import { useToast } from './toast';

export type Sheet =
  | { k: 'voice' }
  | { k: 'day'; id: Id; date: DateKey }
  | { k: 'edit'; id: Id | null }
  | { k: 'stop'; id: Id }
  | { k: 'restart'; id: Id }
  | { k: 'bill'; id: Id; month: MonthKey }
  | { k: 'backupSent' }
  | { k: 'restore'; ledger: Ledger; createdAt: string | null };

interface Value {
  sheet: Sheet | null;
  open: (s: Sheet) => void;
  close: () => void;
  /** Day shown on the Today screen. Follows the calendar unless the arrows were used. */
  viewDate: DateKey;
  setViewDate: (d: DateKey) => void;
}
const Ctx = createContext<Value | null>(null);
export const useSheets = () => use(Ctx)!;

export function SheetProvider({ children }: { children: ReactNode }) {
  const { today } = useLedger();
  const { hide } = useToast();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [picked, setPicked] = useState<DateKey | null>(null);
  useEffect(() => setPicked(null), [today]); // a new day always opens on the new day
  // An old message must not cover the buttons of a new sheet.
  const open = useCallback((s: Sheet) => { hide(); setSheet(s); }, [hide]);
  const close = useCallback(() => setSheet(null), []);
  const setViewDate = useCallback((d: DateKey) => setPicked(d === today ? null : d), [today]);
  const value = useMemo(() => ({ sheet, open, close, viewDate: picked ?? today, setViewDate }), [sheet, open, close, picked, today, setViewDate]);
  return <Ctx value={value}>{children}</Ctx>;
}
