import { numberWords, parseCommand } from '@/voice/parser';
import { litres, parsePhone } from './format';

export type DictatedField = 'name' | 'house' | 'phone' | 'qty' | 'rate' | 'opening';
export type DictationProblem = 'latin' | 'number' | 'phone';
export type Dictated = { ok: true; value: string } | { ok: false; problem: DictationProblem; heard: string };

const LITRE = /(?:^|\s)(?:लिटर|लीटर|लि|ली|litres?|liters?)(?=\s|$)/gi;
const MONEY = /(?:^|\s)(?:रुपये|रुपए|रुपया|रु|rupees?)(?=\s|$)|₹/i;
/** The parser's table is without nukta and chandrabindu, which recognisers write in more than one way. */
const wordValue = (w: string) => numberWords.get(w) ?? numberWords.get(w.normalize('NFD').replace(/\u093c/g, '').replace(/\u0901/g, '\u0902').normalize('NFC'));
const HUNDREDS = /^(?:सौ|शे|शंभर|हजार|हज़ार)$|शे$/;
const digits = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));

// The parser reads one complete number or refuses, so numbers go through it as a small command without a customer.
function readMl(text: string): number | null {
  const r = parseCommand(/मिली|ml|लि|ली|lit/i.test(text) ? text : `${text} लिटर`, []);
  return r.ok && r.day === 'unspecified' && r.action.type === 'quantity' && r.action.mode === 'set' && r.action.ml > 0 ? r.action.ml : null;
}
function readPaise(text: string): number | null {
  const plain = text.replace(/(^|\s)प्रति(?=\s|$)/g, ' ').replace(LITRE, ' ').trim();
  const r = parseCommand(MONEY.test(plain) ? plain : `${plain} रुपये`, []);
  return r.ok && r.day === 'unspecified' && r.action.type === 'payment' ? r.action.amountPaise : null;
}
/** Spoken digit by digit or in pairs: "अठ्ठ्याण्णव सात शून्य" is 98 7 0. */
function readPhone(text: string): string | null {
  let out = '';
  for (const w of digits(text).replace(/[+\-().,]/g, ' ').split(/\s+/).filter(Boolean)) {
    const part = /^\d+$/.test(w) ? w : wordValue(w);
    if (part === undefined || !/^\d+$/.test(String(part))) return null;
    out += String(part);
  }
  return parsePhone(out) || null;
}
function readHouse(text: string): string | null {
  const s = text.trim().replace(/^(?:(?:घर|मकान|नंबर|नम्बर|क्रमांक)\s+)+/, '');
  if (!s) return null;
  const parts = digits(s).split(/\s+/);
  if (parts.some((w) => HUNDREDS.test(w))) {
    // "एकशे दोन" is one number. Beside other words it might be half read, which would be a wrong house.
    const whole = parts.every((w) => HUNDREDS.test(w) || wordValue(w) !== undefined || /^\d+$/.test(w)) ? readPaise(s) : null;
    return whole !== null && whole % 100 === 0 ? String(whole / 100) : null;
  }
  return parts.map((w) => wordValue(w) ?? w).join(' ');
}

/** Turns what the recogniser heard into the text of one form field, or says why it cannot. Never a guess. */
export function dictate(field: DictatedField, alternatives: string[]): Dictated {
  const heard = alternatives[0] ?? '';
  const first = <T,>(read: (s: string) => T | null): T | null => {
    for (const a of alternatives) {
      const v = read(a);
      if (v !== null) return v;
    }
    return null;
  };
  let value: string | null;
  switch (field) {
    case 'name':
      value = alternatives.find((a) => /[\u0904-\u0939]/.test(a) && !/[a-z]/i.test(a))?.trim() ?? null;
      break;
    case 'house': value = first(readHouse); break;
    case 'phone': value = first(readPhone); break;
    case 'qty': {
      const ml = first(readMl);
      value = ml === null ? null : litres(ml);
      break;
    }
    case 'opening':
    case 'rate': {
      const paise = first((s) => (field === 'opening' && (wordValue(s.trim()) === 0 || digits(s.trim()) === '0') ? 0 : readPaise(s)));
      value = paise === null ? null : String(paise / 100);
      break;
    }
  }
  if (value !== null) return { ok: true, value };
  return { ok: false, heard, problem: field === 'name' ? 'latin' : field === 'phone' ? 'phone' : 'number' };
}
