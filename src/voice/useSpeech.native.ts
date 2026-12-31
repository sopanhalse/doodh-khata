import * as Linking from 'expo-linking';
import { ExpoSpeechRecognitionModule as Recogniser, useSpeechRecognitionEvent, type ExpoSpeechRecognitionErrorCode } from 'expo-speech-recognition';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import type { Lang } from '@/domain';
import type { Speech, SpeechError, SpeechHandlers } from '@/ui/speechTypes';

const ERRORS: Partial<Record<ExpoSpeechRecognitionErrorCode, SpeechError>> = {
  'not-allowed': 'denied',
  'service-not-allowed': 'no_recogniser',
  'language-not-supported': 'language',
  network: 'network',
  'no-speech': 'nothing',
  'speech-timeout': 'nothing',
};
const LONGEST_MS = 20_000;

/**
 * Module events carry no session id, and abort() still sends 'aborted' and 'end' for the old session.
 * They arrive before the new session's 'audiostart', so nothing but an error counts until that has come.
 */
interface Session { lang: Lang; names: string[]; onDevice: boolean; live: boolean; heard: string[]; retrying?: boolean }

export function useSpeech(handlers: SpeechHandlers): Speech {
  const session = useRef<Session | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(handlers);
  useEffect(() => { latest.current = handlers; });

  const finish = useCallback((outcome: string[] | SpeechError) => {
    if (!session.current) return;
    session.current = null;
    clearTimeout(timer.current);
    if (typeof outcome === 'string') latest.current.onError(outcome);
    else latest.current.onResult(outcome);
  }, []);

  const begin = useCallback((s: Session) => {
    session.current = s;
    clearTimeout(timer.current);
    // Some recognisers go silent without ever reporting an end.
    timer.current = setTimeout(() => {
      if (session.current !== s) return;
      finish(s.heard.length ? s.heard : 'nothing');
      Recogniser.abort();
    }, LONGEST_MS);
    try {
      Recogniser.start({
        lang: `${s.lang}-IN`,
        interimResults: true,
        maxAlternatives: 5,
        contextualStrings: s.names,
        requiresOnDeviceRecognition: s.onDevice,
        // Looked up by name in RecognizerIntent, where it exists from Android 13 on. Older phones would refuse to start.
        // The other options are plain extras that the native code itself skips on older versions.
        ...(Platform.OS === 'android' && Number(Platform.Version) >= 33 ? { androidIntentOptions: { EXTRA_MASK_OFFENSIVE_WORDS: false } } : {}),
      });
    } catch {
      finish('failed');
    }
  }, [finish]);

  const live = () => { if (session.current) session.current.live = true; };
  useSpeechRecognitionEvent('audiostart', live);
  useSpeechRecognitionEvent('start', live);
  useSpeechRecognitionEvent('result', (e) => {
    const s = session.current;
    if (!s?.live) return;
    const texts = e.results.map((r) => r.transcript.trim()).filter(Boolean);
    if (!texts.length) return;
    s.heard = texts;
    if (e.isFinal) finish(texts);
    else latest.current.onPartial(texts[0]!);
  });
  useSpeechRecognitionEvent('error', (e) => {
    const s = session.current;
    if (!s || e.error === 'aborted') return;
    const error = ERRORS[e.error] ?? 'failed';
    if (error === 'network' && !s.onDevice) {
      // No internet: use the offline language pack if this phone has it.
      s.retrying = true;
      void hasOfflinePack(s.lang).then((has) => {
        if (session.current !== s) return;
        if (has) begin({ lang: s.lang, names: s.names, onDevice: true, live: false, heard: [] });
        else finish('network');
      });
      return;
    }
    finish(error);
  });
  useSpeechRecognitionEvent('end', () => {
    const s = session.current;
    if (s?.live && !s.retrying) finish(s.heard.length ? s.heard : 'nothing');
  });

  const cancel = useCallback(() => {
    if (!session.current) return;
    session.current = null;
    clearTimeout(timer.current);
    Recogniser.abort();
  }, []);
  useEffect(() => cancel, [cancel]);

  const start = useCallback((lang: Lang, names: string[]) => {
    cancel();
    const s: Session = { lang, names, onDevice: false, live: false, heard: [] };
    session.current = s;
    void (async () => {
      try {
        if (!Recogniser.isRecognitionAvailable()) return finish('no_recogniser');
        const permission = await Recogniser.requestPermissionsAsync();
        if (session.current !== s) return;
        if (!permission.granted) return finish('denied');
        begin(s);
      } catch {
        if (session.current === s) finish('failed');
      }
    })();
  }, [begin, cancel, finish]);

  // A call or another app in front: stop using the microphone.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      // The permission question itself makes the app inactive, so only a running session counts.
      if (state === 'background' && session.current?.live) {
        const s = session.current;
        Recogniser.abort();
        finish(s.heard.length ? s.heard : 'nothing');
      }
    });
    return () => sub.remove();
  }, [finish]);

  const stop = useCallback(() => {
    const s = session.current;
    if (!s) return;
    Recogniser.stop();
    setTimeout(() => {
      if (session.current !== s) return;
      finish(s.heard.length ? s.heard : 'nothing');
      Recogniser.abort();
    }, 4000);
  }, [finish]);

  return useMemo(() => ({ start, stop, cancel, getLanguage }), [start, stop, cancel]);
}

async function hasOfflinePack(lang: Lang): Promise<boolean> {
  try {
    if (!Recogniser.supportsOnDeviceRecognition()) return false;
    const { installedLocales } = await Recogniser.getSupportedLocales({});
    return installedLocales.some((l) => l.replace('_', '-').toLowerCase().startsWith(`${lang}-`));
  } catch {
    return false;
  }
}

async function getLanguage(lang: Lang): Promise<void> {
  try {
    if (Platform.OS !== 'android' || Number(Platform.Version) < 33) throw new Error('not supported');
    await Recogniser.androidTriggerOfflineModelDownload({ locale: `${lang}-IN` });
  } catch {
    if (Platform.OS !== 'android') return Linking.openSettings();
    await Linking.sendIntent('android.settings.VOICE_INPUT_SETTINGS').catch(() => Linking.openSettings());
  }
}
