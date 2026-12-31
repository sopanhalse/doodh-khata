import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Lang } from '@/domain';
import type { Speech, SpeechError, SpeechHandlers } from '@/ui/speechTypes';

/** Browser version, for development. The phone app uses useSpeech.native.ts. */
interface Recognition {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void; stop(): void; abort(): void;
}
const ERRORS: Record<string, SpeechError> = {
  'not-allowed': 'denied', 'service-not-allowed': 'no_recogniser', 'language-not-supported': 'language', network: 'network', 'no-speech': 'nothing',
};

export function useSpeech(handlers: SpeechHandlers): Speech {
  const active = useRef<Recognition | null>(null);
  const latest = useRef(handlers);
  useEffect(() => { latest.current = handlers; });

  const cancel = useCallback(() => {
    const r = active.current;
    active.current = null;
    r?.abort();
  }, []);
  useEffect(() => cancel, [cancel]);
  const start = useCallback((lang: Lang) => {
    cancel();
    const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
    const Api = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Api) return latest.current.onError('no_recogniser');
    const r = new Api();
    active.current = r;
    let heard: string[] = [];
    const finish = (outcome: string[] | SpeechError) => {
      if (active.current !== r) return;
      active.current = null;
      if (typeof outcome === 'string') latest.current.onError(outcome);
      else latest.current.onResult(outcome);
    };
    r.lang = `${lang}-IN`;
    r.interimResults = true;
    r.maxAlternatives = 5;
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      const texts = last ? Array.from(last).map((x) => x.transcript.trim()).filter(Boolean) : [];
      if (active.current !== r || !texts.length) return;
      heard = texts;
      if (last?.isFinal) finish(texts);
      else latest.current.onPartial(texts[0]!);
    };
    r.onerror = (e) => finish(ERRORS[e.error] ?? 'failed');
    r.onend = () => finish(heard.length ? heard : 'nothing');
    try {
      r.start();
    } catch {
      finish('failed');
    }
  }, [cancel]);
  const stop = useCallback(() => active.current?.stop(), []);
  return useMemo(() => ({ start, stop, cancel, getLanguage: async () => undefined }), [start, stop, cancel]);
}
