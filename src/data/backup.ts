import type { Ledger } from '@/domain/types';
import { checkLedger } from './validate';

const FORMAT = 'doodh-khata-backup';
const VERSION = 1;

export type BackupError = 'not_json' | 'wrong_format' | 'newer_version' | 'bad_data';
export type ReadBackupResult = { ok: true; ledger: Ledger; /** ISO instant, null if the file does not say. */ createdAt: string | null } | { ok: false; error: BackupError };

export function makeBackup(l: Ledger, now: Date): string {
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    createdAt: now.toISOString(), // an instant, not a calendar date
    ledger: { customers: l.customers, plans: l.plans, entries: l.entries, payments: l.payments },
  });
}

/** Only shown to the vendor, so a damaged one does not make the backup unusable. */
function readInstant(v: unknown): string | null {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
}

/** Never throws. A backup is accepted completely or not at all. */
export function readBackup(text: string): ReadBackupResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: 'not_json' };
  }
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'wrong_format' };
  const { format, version, ledger, createdAt } = raw as Record<string, unknown>;
  if (format !== FORMAT || typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'wrong_format' };
  }
  if (version > VERSION) return { ok: false, error: 'newer_version' };
  try {
    return { ok: true, ledger: checkLedger(ledger), createdAt: readInstant(createdAt) };
  } catch {
    return { ok: false, error: 'bad_data' };
  }
}
