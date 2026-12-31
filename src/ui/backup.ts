import { makeBackup, shareBackup } from '@/data';
import type { DateKey, Ledger } from '@/domain';

export const sendBackup = (l: Ledger, today: DateKey) => shareBackup(makeBackup(l, new Date()), `doodh-khata-${today}.json`);
