import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { openRepo, type Repo } from '@/data';
import { toKey, type DateKey, type Lang, type Ledger, type VoiceLogRow } from '@/domain';
import { strings, type Strings } from '@/i18n';
import { newId, type Change, type Op } from './changes';
import { useToast } from './toast';

/** A function sees the ledger after the change. */
type Message = string | ((l: Ledger) => string);
type Status = 'loading' | 'ready' | 'failed';
type VoiceAttempt = Pick<VoiceLogRow, 'heard' | 'understood' | 'outcome'>;
const KEYS = { lang: 'lang', lastBackup: 'lastBackupAt', since: 'firstUsedAt' } as const;
const WEEK = 7 * 24 * 60 * 60 * 1000;

interface LedgerValue {
  status: Status;
  retry: () => void;
  ledger: Ledger;
  today: DateKey;
  lang: Lang | null;
  t: Strings;
  setLang: (lang: Lang) => Promise<void>;
  /** Saves, then shows it. false = not saved (the error is already on screen). */
  run: (op: Op, message?: Message) => Promise<boolean>;
  logVoice: (row: VoiceAttempt) => void;
  listVoiceLog: () => Promise<VoiceLogRow[]>;
  lastBackup: string | null;
  backupDue: boolean;
  markBackup: () => Promise<void>;
}
const Ctx = createContext<LedgerValue | null>(null);
export const useLedger = () => use(Ctx)!;

const EMPTY: Ledger = { customers: [], plans: [], entries: [], payments: [] };

export function LedgerProvider({ children }: { children: ReactNode }) {
  const { show } = useToast();
  const [status, setStatus] = useState<Status>('loading');
  const [ledger, setLedgerState] = useState<Ledger>(EMPTY);
  const [lang, setLangState] = useState<Lang | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [since, setSince] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const repo = useRef<Repo | null>(null);
  const current = useRef<Ledger>(EMPTY); // always the last ledger known to be saved
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const undoable = useRef<Op | null>(null);
  const t = strings[lang ?? 'mr'];
  const tRef = useRef(t);
  useEffect(() => { tRef.current = t; }, [t]);

  const setLedger = useCallback((l: Ledger) => {
    current.current = l;
    setLedgerState(l);
  }, []);
  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const result = queue.current.then(job);
    queue.current = result.catch(() => undefined);
    return result;
  }, []);

  const open = useCallback(() => {
    setStatus('loading');
    void enqueue(async () => {
      try {
        const r = await openRepo();
        const l = await r.load();
        const savedLang = await r.getSetting(KEYS.lang);
        setLastBackup(await r.getSetting(KEYS.lastBackup));
        setSince(await r.getSetting(KEYS.since));
        repo.current = r;
        setLedger(l);
        setLangState(savedLang === 'mr' || savedLang === 'hi' ? savedLang : null);
        setStatus('ready');
      } catch (e) {
        console.error(e);
        setStatus('failed');
      }
    });
  }, [enqueue, setLedger]);
  useEffect(open, [open]);

  // Midnight: checked when the app comes back, and every half minute while it stays open.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 30_000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') tick(); });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  const today = toKey(new Date(now));

  /** After a failed write the screen must show what is really stored. */
  const recover = useCallback(async () => {
    undoable.current = null;
    try {
      setLedger(await repo.current!.load());
      show({ text: tRef.current.saveFail, error: true });
    } catch (e) {
      console.error(e);
      setStatus('failed');
    }
  }, [setLedger, show]);

  const perform = useCallback(async (op: Op): Promise<Change | null | false> => {
    try {
      const change = op(current.current);
      if (!change) return null;
      await change.write(repo.current!);
      setLedger(change.apply(current.current));
      return change;
    } catch (e) {
      console.error(e);
      await recover();
      return false;
    }
  }, [recover, setLedger]);

  const undo = useCallback(() => {
    void enqueue(async () => {
      const op = undoable.current;
      undoable.current = null;
      if (op && (await perform(op))) show({ text: tRef.current.undone });
    });
  }, [enqueue, perform, show]);

  const run = useCallback((op: Op, message?: Message) => enqueue(async () => {
    const change = await perform(op);
    if (change === false) return false;
    const text = typeof message === 'function' ? message(current.current) : message;
    if (change) {
      undoable.current = change.inverse;
      show({ text: text ?? tRef.current.saved, action: { label: tRef.current.undo, run: undo } });
    } else if (text) {
      show({ text }); // it was already so
    }
    return true;
  }), [enqueue, perform, show, undo]);

  const setting = useCallback((key: string, value: string, done: () => void) => enqueue(async () => {
    try {
      await repo.current!.setSetting(key, value);
      done();
    } catch (e) {
      console.error(e);
      await recover();
    }
  }), [enqueue, recover]);

  const setLang = useCallback(async (next: Lang) => {
    if (!since) {
      const at = new Date().toISOString();
      await setting(KEYS.since, at, () => setSince(at));
    }
    await setting(KEYS.lang, next, () => setLangState(next));
  }, [setting, since]);
  const markBackup = useCallback(() => {
    const at = new Date().toISOString();
    return setting(KEYS.lastBackup, at, () => setLastBackup(at));
  }, [setting]);

  const logVoice = useCallback((row: VoiceAttempt) => {
    void enqueue(async () => {
      try {
        await repo.current!.addVoiceLog({ ...row, id: newId(), at: new Date().toISOString(), lang: lang ?? 'mr' });
      } catch (e) {
        console.error(e); // only a help for improving recognition: the ledger itself is not affected
      }
    });
  }, [enqueue, lang]);
  const listVoiceLog = useCallback(() => enqueue(() => repo.current!.listVoiceLog()), [enqueue]);

  const reference = lastBackup ?? since;
  const backupDue = ledger.customers.length > 0 && !!reference && now - Date.parse(reference) > WEEK;

  const value = useMemo<LedgerValue>(
    () => ({ status, retry: open, ledger, today, lang, t, setLang, run, logVoice, listVoiceLog, lastBackup, backupDue, markBackup }),
    [status, open, ledger, today, lang, t, setLang, run, logVoice, listVoiceLog, lastBackup, backupDue, markBackup],
  );
  return <Ctx value={value}>{children}</Ctx>;
}
