import { createMemoryRepo } from './memoryRepo';
import type { Repo } from './repo';

const KEY = 'doodh-khata-dev';
let opened: Promise<Repo> | null = null;

/** Web, for development only. The phone app uses openRepo.native.ts. Resolves to one shared, ready Repo. */
export function openRepo(): Promise<Repo> {
  opened ??= (async () => {
    // localStorage can be missing or throw (private mode); createMemoryRepo catches that.
    const repo = createMemoryRepo({
      read: () => localStorage.getItem(KEY),
      write: (text) => localStorage.setItem(KEY, text),
    });
    await repo.init();
    return repo;
  })();
  return opened;
}
