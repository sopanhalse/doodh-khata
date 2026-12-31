import * as Speech from 'expo-speech';
import type { Lang } from '@/domain';

let turn = 0;

/** Reads the text aloud. Silent if the phone has no Marathi or Hindi voice: the text is on screen anyway. */
export async function speak(text: string, lang: Lang): Promise<void> {
  const mine = ++turn;
  try {
    await Speech.stop();
    const voices = await Speech.getAvailableVoicesAsync();
    const find = (l: string) => voices.find((v) => v.language.replace('_', '-').toLowerCase().split('-')[0] === l);
    // A Hindi voice reads Marathi understandably; an English one does not read Devanagari at all.
    const voice = find(lang) ?? find('hi');
    if (!voice || mine !== turn) return;
    // Android accepts only a bare language code here ('mr', not 'mr-IN'), otherwise it falls back to the phone's language.
    Speech.speak(text, { language: voice.language.replace('_', '-').split('-')[0], voice: voice.identifier });
  } catch {
    // Speech is an extra. The confirmation does not depend on it.
  }
}
export function stopSpeaking(): void {
  turn++;
  void Speech.stop().catch(() => undefined);
}
