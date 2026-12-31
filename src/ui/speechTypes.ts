import type { Lang } from '@/domain';

export type SpeechError = 'denied' | 'no_recogniser' | 'language' | 'network' | 'nothing' | 'failed';
export interface SpeechHandlers {
  onPartial: (text: string) => void;
  /** Alternatives, most likely first. Never empty. */
  onResult: (alternatives: string[]) => void;
  onError: (e: SpeechError) => void;
}
export interface Speech {
  /** Every start ends in exactly one onResult or onError, unless cancel is called first. */
  start: (lang: Lang, names: string[]) => void;
  /** Stop listening and use what was heard. */
  stop: () => void;
  cancel: () => void;
  /** Android 13+: fetch the missing recognition language. Opens the phone settings where that is not possible. */
  getLanguage: (lang: Lang) => Promise<void>;
}
