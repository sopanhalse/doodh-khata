import type { Lang } from '@/domain/types';
import { hi } from './hi';
import { mr } from './mr';

export type Strings = typeof mr;
export const strings: Record<Lang, Strings> = { mr, hi };
export const LANGS: { lang: Lang; label: string }[] = [
  { lang: 'mr', label: 'मराठी' },
  { lang: 'hi', label: 'हिंदी' },
];
/** Shown before a language is chosen, so it is in both. */
export const chooseLanguage = 'भाषा निवडा / भाषा चुनिए';
