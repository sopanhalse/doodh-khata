/**
 * Turns one spoken or typed Marathi/Hindi sentence into one ledger change.
 *
 * Rule for every branch below: money and milk are never guessed. A sentence is accepted only when
 * exactly one number (or none, where none is needed) was read completely and no leftover word could
 * change its meaning. Everything else is refused, and the vendor says it again.
 */
import type { Customer, Id, ParseError, ParseResult, ParsedAction, ParsedDay } from '../domain/types';

const MAX_ML = 50_000;
const MAX_RUPEES = 99_999;

// ---------------------------------------------------------------- text

/** A digit group that cannot be read safely, such as "1,2", "5:30" or "3/8". */
const BAD_NUMBER = '#bad';
const FRACTIONS: Record<string, string> = { '1/2': '½', '1/4': '¼', '3/4': '¾' };

function readDigits(raw: string): string {
  const s = raw.replace(/[,.:/]+$/, '');
  if (FRACTIONS[s]) return FRACTIONS[s];
  if (/^\d*(\.\d+)?$/.test(s)) return s;
  if (/^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(s)) return s.replace(/,/g, '');
  return BAD_NUMBER;
}

/** Same letters for the same sound: no nukta or joiners, one nasal sign, ASCII digits, lower case. */
function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u093c\u200b-\u200d\ufeff]/g, '')
    .normalize('NFC')
    .replace(/\u0901/g, '\u0902')
    .replace(/[\u0972\u090d]/g, '\u0905\u0945')
    .toLowerCase()
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
}

function tokenise(text: string): string[] {
  return normalise(text)
    .replace(/(^|\s)[-−]\s*(?=\.?\d)/g, `$1 ${BAD_NUMBER} `)
    .replace(/([^\s\d])\.(?=\d)/g, '$1 ') // "रु.500" is not 0.5
    .replace(/\.?\d[\d,.:/]*/g, (m) => ` ${readDigits(m)} `)
    .replace(/[½¼¾₹&]/g, ' $& ')
    .replace(/\.(?!\d)/g, ' ')
    .split(/[\s।॥,!?;:"'“”‘’()\-–—/|*]+/)
    .filter(Boolean);
}

/** Splits a word list and normalises it exactly like speech. */
const words = (list: string): string[] => normalise(list).trim().split(/\s+/);
const wordSet = (list: string): Set<string> => new Set(words(list));

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      row.push(Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, swap));
    }
    prev = row;
  }
  return prev[b.length] ?? 0;
}

// ---------------------------------------------------------------- number words

/** Index = value. Marathi and Hindi spellings together; no spelling means two numbers. */
const NUMBER_WORDS: readonly string[] = [
  'शून्य शुन्य',
  'एक',
  'दोन दो',
  'तीन',
  'चार',
  'पाच पाँच',
  'सहा छह छः छे छ',
  'सात',
  'आठ',
  'नऊ नौ',
  'दहा दस',
  'अकरा ग्यारह',
  'बारा बारह',
  'तेरा तेरह',
  'चौदा चौदह',
  'पंधरा पंद्रह पन्द्रह',
  'सोळा सोला सोलह',
  'सतरा सत्रह सतरह',
  'अठरा अठारह अट्ठारह',
  'एकोणीस एकोणवीस उन्नीस',
  'वीस बीस',
  'एकवीस इक्कीस',
  'बावीस बाईस बाइस',
  'तेवीस तेईस तेइस',
  'चोवीस चौवीस चौबीस',
  'पंचवीस पच्चीस',
  'सव्वीस छब्बीस',
  'सत्तावीस सत्ताईस सत्ताइस',
  'अठ्ठावीस अठ्ठाईस अट्ठाईस अट्ठाइस',
  'एकोणतीस उनतीस उन्तीस',
  'तीस',
  'एकतीस इकतीस इकत्तीस',
  'बत्तीस',
  'तेहतीस तेहेतीस तेतीस तैंतीस',
  'चौतीस चौंतीस',
  'पस्तीस पैंतीस',
  'छत्तीस',
  'सदतीस सदोतीस सैंतीस',
  'अडतीस अडोतीस अड़तीस',
  'एकोणचाळीस उनतालीस उन्तालीस उनचालीस',
  'चाळीस चालीस',
  'एकेचाळीस एक्केचाळीस इकतालीस',
  'बेचाळीस बयालीस ब्यालीस',
  'त्रेचाळीस तैंतालीस',
  'चव्वेचाळीस चवेचाळीस चौवालीस चवालीस चौंवालीस',
  'पंचेचाळीस पैंतालीस',
  'सेहेचाळीस शेहेचाळीस सेहचाळीस छियालीस छयालीस',
  'सत्तेचाळीस सैंतालीस',
  'अठ्ठेचाळीस अड़तालीस',
  'एकोणपन्नास उनचास उन्चास',
  'पन्नास पचास',
  'एक्कावन्न एकावन्न इक्यावन इक्कावन',
  'बावन्न बावन',
  'त्रेपन्न तिरपन तिरेपन',
  'चोपन्न चौपन्न चौवन चौअन',
  'पंचावन्न पचपन',
  'छप्पन्न छप्पन',
  'सत्तावन्न सत्तावन',
  'अठ्ठावन्न अट्ठावन अठावन',
  'एकोणसाठ उनसठ',
  'साठ',
  'एकसष्ट एकसष्ठ इकसठ',
  'बासष्ट बासष्ठ बासठ',
  'त्रेसष्ट त्रेसष्ठ तिरसठ तिरेसठ',
  'चौसष्ट चौसष्ठ चौंसठ',
  'पासष्ट पासष्ठ पैंसठ',
  'सहासष्ट सहासष्ठ छियासठ छयासठ',
  'सदुसष्ट सदुसष्ठ सड़सठ',
  'अडुसष्ट अडुसष्ठ अड़सठ',
  'एकोणसत्तर उनहत्तर उनसत्तर',
  'सत्तर',
  'एकाहत्तर इकहत्तर',
  'बाहत्तर बहत्तर',
  'त्र्याहत्तर तिहत्तर तिरहत्तर',
  'चौऱ्याहत्तर चौर्‍याहत्तर चौहत्तर',
  'पंचाहत्तर पंच्याहत्तर पचहत्तर',
  'शहात्तर शहाहत्तर छिहत्तर छियत्तर',
  'सत्त्याहत्तर सत्याहत्तर सतहत्तर',
  'अठ्ठ्याहत्तर अठ्याहत्तर अठहत्तर',
  'एकोणऐंशी एकोणएेंशी उनासी उन्यासी',
  'ऐंशी ऐशी एंशी अस्सी',
  'एक्क्याऐंशी एक्याऐंशी इक्यासी',
  'ब्याऐंशी बयासी',
  'त्र्याऐंशी तिरासी',
  'चौऱ्याऐंशी चौरासी',
  'पंच्याऐंशी पंचाऐंशी पचासी',
  'शहाऐंशी छियासी',
  'सत्त्याऐंशी सत्याऐंशी सतासी सत्तासी',
  'अठ्ठ्याऐंशी अठ्याऐंशी अठासी अट्ठासी',
  'एकोणनव्वद नवासी',
  'नव्वद नब्बे',
  'एक्क्याण्णव एक्याण्णव इक्यानवे इक्यानबे',
  'ब्याण्णव बानवे बानबे',
  'त्र्याण्णव तिरानवे तिरानबे',
  'चौऱ्याण्णव चौरानवे चौरानबे',
  'पंच्याण्णव पंचाण्णव पचानवे पचानबे पंचानवे',
  'शहाण्णव छियानवे छियानबे',
  'सत्त्याण्णव सत्याण्णव सत्तानवे सत्तानबे',
  'अठ्ठ्याण्णव अठ्याण्णव अट्ठानवे अट्ठानबे अठानवे',
  'नव्व्याण्णव नव्याण्णव निन्यानवे निन्यानबे',
];

const WHOLE = new Map<string, number>();
NUMBER_WORDS.forEach((list, value) => words(list).forEach((w) => WHOLE.set(w, value)));
words('शंभर').forEach((w) => WHOLE.set(w, 100));

const PART = new Map<string, number>([
  ...words('अर्धा अर्धी अर्धे अर्धं आधा आधी आधे ½').map((w) => [w, 0.5] as const),
  ...words('पाव ¼').map((w) => [w, 0.25] as const),
  ...words('पाऊण पाउण पौन पौना ¾').map((w) => [w, 0.75] as const),
  ...words('दीड दिड डेढ़').map((w) => [w, 1.5] as const),
  ...words('अडीच अडिच ढाई अढ़ाई').map((w) => [w, 2.5] as const),
]);

/** Words that shift the next number: साडेतीन = 3.5, सव्वा दोन = 2.25, पावणे दोन = 1.75. */
const SHIFT = new Map<string, number>([
  ...words('साडे साढ़े').map((w) => [w, 0.5] as const),
  ...words('सव्वा सवा').map((w) => [w, 0.25] as const),
  ...words('पावणे पाऊणे पाउणे पौने').map((w) => [w, -0.25] as const),
]);
const HUNDRED = wordSet('शे सौ');
const THOUSAND = wordSet('हजार हज़ार');

/** Spelling differences that never separate two numbers: doubled letters, vowel length, nasals. */
const foldNumber = (w: string): string =>
  w
    .replace(/ट्ठ|ठ्ठ/g, 'ठ')
    .replace(/([क-ह])्\1/g, '$1')
    .replace(/ी/g, 'ि')
    .replace(/ू/g, 'ु')
    .replace(/ं/g, '')
    .replace(/ण/g, 'न')
    .replace(/ळ/g, 'ल');

const WHOLE_FOLDED = new Map<string, number | null>();
for (const [w, v] of WHOLE) {
  const f = foldNumber(w);
  const seen = WHOLE_FOLDED.get(f);
  WHOLE_FOLDED.set(f, seen === undefined || seen === v ? v : null); // null: two meanings, unusable
}

const isDigits = (t: string): boolean => /^(\d+(\.\d+)?|\.\d+)$/.test(t);

function wholeWord(t: string): number | null {
  const exact = WHOLE.get(t);
  if (exact !== undefined) return exact;
  const loose = WHOLE_FOLDED.get(foldNumber(t)) ?? null;
  // "सतर" is as close to सतरा (17) as to सत्तर (70), so it is neither.
  if (loose !== null && [...WHOLE].some(([w, v]) => v !== loose && editDistance(t, w) <= 1)) return null;
  return loose;
}

function isNumberPiece(t: string): boolean {
  return t === BAD_NUMBER || isDigits(t) || PART.has(t) || SHIFT.has(t) || HUNDRED.has(t) || THOUSAND.has(t) || wholeWord(t) !== null;
}

/** "साडेतीनशे" -> साडे तीन शे. Returns null unless every piece is known. */
function splitNumber(t: string): string[] | null {
  if (isNumberPiece(t)) return [t];
  for (const start of SHIFT.keys()) {
    const rest = t.startsWith(start) ? splitNumber(t.slice(start.length)) : null;
    if (rest) return [start, ...rest];
  }
  for (const end of [...HUNDRED, ...THOUSAND]) {
    const rest = t.endsWith(end) ? splitNumber(t.slice(0, -end.length)) : null;
    if (rest) return [...rest, end];
  }
  if (t.endsWith('च')) return splitNumber(t.slice(0, -1)); // Marathi emphasis: "एकच लिटर"
  return null;
}

interface NumberSpan {
  value: number;
  /** Index just past the last piece. */
  end: number;
  /** A lone "सौ" or "हजार", which might be the tail of a number that was not heard. */
  bare: boolean;
  /** "पाँच सौ दो": 502, or "give five hundred"? */
  endsInDo: boolean;
  decimals: number;
}

/** Reads the longest valid number starting at i. null when the pieces do not form a number. */
function readNumber(ts: readonly string[], i: number): NumberSpan | null {
  const at = (j: number): string => ts[j] ?? '';
  const span = (value: number, end: number, decimals = 0): NumberSpan => ({
    value,
    end,
    decimals,
    bare: false,
    endsInDo: at(end - 1) === 'दो' && end - 1 > i,
  });
  /** A plain whole number in one piece. */
  const whole = (j: number): number | null => (/^\d+$/.test(at(j)) ? Number(at(j)) : wholeWord(at(j)));

  if (HUNDRED.has(at(i)) || THOUSAND.has(at(i))) {
    if (at(i) === 'शे') return null;
    return { ...span(HUNDRED.has(at(i)) ? 100 : 1000, i + 1), bare: true };
  }

  let base: number;
  let next = i + 1;
  let decimals = 0;
  const shift = SHIFT.get(at(i));
  const shifted = shift === undefined ? null : whole(next);
  if (shift !== undefined && shifted !== null) {
    if (shifted < 1 || shifted > 99) return null;
    base = shifted + shift;
    next++;
  } else if (shift !== undefined) {
    if (shift !== 0.25) return null; // only सव्वा can stand alone (1.25)
    base = 1.25;
  } else {
    const part = PART.get(at(i));
    const w = whole(i);
    if (part !== undefined) base = part;
    else if (w !== null) base = w;
    else if (isDigits(at(i))) {
      base = Number(at(i));
      decimals = at(i).split('.')[1]?.length ?? 0;
    } else return null;
    if (/^\d+$/.test(at(i)) && /^[½¼¾]$/.test(at(next))) return span(base + (PART.get(at(next)) ?? 0), next + 1); // 1½
    if ((base === 1 || base === 3) && at(next) === 'पाव') return span(base / 4, next + 1); // एक पाव, तीन पाव
  }

  const times = HUNDRED.has(at(next)) ? 100 : THOUSAND.has(at(next)) ? 1000 : 1;
  if (times === 1) return span(base, next, decimals);
  if (base < 0.75 || base > 99.75) return null;
  let value = Math.round(base * times);
  next++;
  if (!Number.isInteger(base)) return span(value, next); // दीडशे, सव्वा दोनशे: nothing may follow

  const digits = /^\d+$/.test(at(next)) ? Number(at(next)) : 0;
  if (times === 1000 && digits >= 100 && digits < 1000) return span(value + digits, next + 1); // 1 हजार 200
  let rest = whole(next);
  if (times === 1000 && rest !== null && rest >= 1 && rest <= 9 && HUNDRED.has(at(next + 1))) {
    value += rest * 100;
    next += 2;
    rest = whole(next);
  }
  if (rest !== null && rest >= 1 && rest <= 99) {
    value += rest;
    next++;
  }
  return span(value, next);
}

// ---------------------------------------------------------------- vocabulary

type Role = 'money' | 'gave' | 'no' | 'off' | 'more' | 'less' | 'usual' | 'than' | 'manyDays' | 'refuse';

/** Words that decide the meaning. One of these is never ignored. */
const ROLES: Record<Role, Set<string>> = {
  money: wordSet('रुपये रुपए रुपया रुपयांचे रुपयाचे रुपयांची रुपे रु रू ₹ rs rupee rupees जमा पैसे पैसा पेमेंट payment'),
  gave: wordSet('दिले दिला दिली दिलेत दिए दिये दिया दी मिळाले मिळाला मिले मिला भरले आए आये आले'),
  no: wordSet('नको नकोय नका नाही नाहीये नाहीत नहीं नही ना मत no'),
  off: wordSet('बंद सुट्टी सुटी छुट्टी'),
  more: wordSet('जास्त जास्ती जादा ज्यादा ज़्यादा एक्स्ट्रा एक्सट्रा अधिक अजून आणखी आणखीन extra more'),
  less: wordSet('कमी कम less'),
  usual: wordSet(
    'नेहमी नेहमीप्रमाणे नेहमीसारखे नेहमीसारखं नेहमीचे नेहमीचं हमेशा रोज रोजचे रोजचं रोजच्यासारखे रोजच्याप्रमाणे रोजप्रमाणे दररोज रोजाना usual daily',
  ),
  than: wordSet('नेहमीपेक्षा रोजपेक्षा रोजच्यापेक्षा पेक्षा'),
  manyDays: wordSet('परवा परसों पासून पर्यंत तक'),
  // They change what a number means, and the ledger has no place for them.
  refuse: wordSet(
    `उधार उधारी बाकी वापस परत लाख टक्के दर भाव रेट rate किंवा या अथवा ऐवजी डबल दुप्पट दुगना दुगुना
     वाढवा वाढव वाढवून बढ़ा बढ़ाओ बढ़ाकर घटा घटाओ घटाकर घटवा सकाळी संध्याकाळी सायंकाळी सुबह शाम
     दही तूप घी पनीर ताक छाछ half one two three four five six seven eight nine ten hundred thousand`,
  ),
};

const MANY_DAYS =
  /^(दिवस|दिवसां|दिन|दिनों|आठवडा|आठवडे|आठवड्या|हफ्ता|हफ्ते|हफ्तों|महिना|महिने|महिन्या|महीना|महीने|महीनों|तारीख|तारखे|सोमवार|मंगळवार|मंगलवार|बुधवार|गुरुवार|गुरूवार|शुक्रवार|शनिवार|रविवार|इतवार)(ी|ला|भर|चे|चं|साठी|पासून|पर्यंत)?$/;

const DAY = new Map<string, ParsedDay>([
  ...words('आज आजचे आजचं आजच्या आजला today').map((w) => [w, 'today'] as const),
  ...words('उद्या उद्याचे उद्याचं उद्याला उद्याच्या tomorrow').map((w) => [w, 'tomorrow'] as const),
  ...words('काल कालचे कालचं कालच्या yesterday').map((w) => [w, 'yesterday'] as const),
  ...words('कल').map((w) => [w, 'kal'] as const),
]);
const UNTIL_OR_FROM = wordSet('से पासून पर्यंत तक');

const LITRE = wordSet('लिटर लीटर लिटरचे लि ली litre litres liter liters ltr l');
const MILLILITRE = wordSet('मिली मिलि मिलीलिटर मिलिलिटर मिलीलीटर मिलिलीटर एमएल ml');
const NUMBER_LABEL = wordSet('नंबर नंबरला नंबरच्या नंबरचे नंबरवाले क्रमांक नं no');
const HOUSE = wordSet('घर घरी मकान फ्लॅट फ्लैट house flat');
/** Asking for money is not receiving it. */
const WANT = wordSet('हवे हवं हवेत पाहिजे पाहिजेत चाहिए चाहिये द्या दे देना द्यायचे द्यायचे मांगे');
/** Verb stems before "दो" (give), as in "कर दो", and comparison words, as in "हमेशा जैसा दो". */
const BEFORE_GIVE = wordSet('दे कर भेज डाल रख लिख जैसा जितना');
const CHANGE_VERB = wordSet('कर करा करो करना केले');
const AND = wordSet('आणि व तसेच and &');
const TITLES = wordSet(
  `जी साहेब साहब काकू काका ताई भाऊ भैया भाई दादा सर मॅडम मैडम आजी आजोबा मावशी आंटी अंकल बाई श्री श्रीमती
   वहिनी भाभी मामा मामी चाचा चाची दीदी आई ji sir madam`,
);
const CASH = wordSet('रोख नगद कैश कॅश ऑनलाइन');
const FILLER = new Set([
  ...CASH,
  ...words(`दूध दुध milk को के का की ने ला से कडून कडे आहेत झाले हुए यांना त्यांना यांनी त्यांनी यांच्याकडे यांचे साठी लिए आहे है हैं हो हे
   ही भी पण फक्त सिर्फ केवल किए गए गये प्रमाणे सारखे सारखं तरह देऊ देणे घेणार लागणार लेंगे करें`),
  ...LITRE,
  ...MILLILITRE,
  ...NUMBER_LABEL,
  ...HOUSE,
  ...WANT,
  ...BEFORE_GIVE,
  ...CHANGE_VERB,
]);

function rolesOf(t: string): Role[] {
  const found = (Object.keys(ROLES) as Role[]).filter((r) => ROLES[r].has(t));
  if (MANY_DAYS.test(t) || /^(आज|उद्या|काल)(पासून|पर्यंत)$/.test(t)) found.push('manyDays');
  return found;
}
const isMeaningful = (t: string): boolean => rolesOf(t).length > 0 || DAY.has(t) || AND.has(t) || t === 'और';

const LONG_ROLE_WORDS = Object.values(ROLES).flatMap((s) => [...s]).filter((w) => w.length >= 4);
const LONG_NUMBER_WORDS = [...WHOLE.keys(), ...PART.keys(), ...SHIFT.keys(), ...THOUSAND].filter((w) => w.length >= 3);

const looksLikeAction = (t: string): boolean => t.length >= 4 && LONG_ROLE_WORDS.some((w) => editDistance(t, w) <= 1);
const looksLikeNumber = (t: string): boolean =>
  /(शे|सौ)$|हज/.test(t) || (t.length >= 3 && LONG_NUMBER_WORDS.some((w) => editDistance(t, w) <= 1));

// ---------------------------------------------------------------- names

/** Spellings of one name that speech recognition mixes up: पाटील/पाटिल, शर्मा/शरमा, जोशी/जोषी. */
const foldName = (w: string): string =>
  w
    .replace(/[्ंः]/g, '')
    .replace(/ी/g, 'ि')
    .replace(/ू/g, 'ु')
    .replace(/ई/g, 'इ')
    .replace(/ऊ/g, 'उ')
    .replace(/ष/g, 'श')
    .replace(/ण/g, 'न')
    .replace(/ळ/g, 'ल');
const consonants = (folded: string): string => folded.replace(/[ा-ौ]/g, '');

const SUFFIX = /^(.+?)(ंना|ंनी|ंचे|ंचा|ंची|ंच्या|ंकडे|ंकडून|ंसाठी|ना|नी|ला|ने|चे|चा|ची|च्या|कडे|कडून|साठी)$/;

/** Possible dictionary forms of an inflected Marathi name: साठ्यांना -> साठे, पाटलांना -> पाटील. */
function stems(t: string): string[] {
  const stem = SUFFIX.exec(t)?.[1];
  if (!stem) return [];
  const forms = [stem];
  if (/्या$/.test(stem)) forms.push(...['े', 'ी', 'ा'].map((v) => stem.slice(0, -3) + v));
  else if (/ा$/.test(stem)) {
    const bare = stem.slice(0, -1);
    forms.push(bare, `${bare.slice(0, -1)}ी${bare.slice(-1)}`);
  }
  return forms.filter((f) => consonants(foldName(f)).length >= 2);
}

/** 0 = same word, 1 = same word with a case ending, 2 = one letter off, null = different. */
function nameTier(t: string, part: string): 0 | 1 | 2 | null {
  const target = foldName(part);
  const own = foldName(t);
  if (own === target) return 0;
  const forms = stems(t);
  if (forms.some((f) => foldName(f) === target)) return 1;
  if (target.length < 4) return null;
  const latin = /[a-z]/.test(target);
  const close = [own, ...forms.map(foldName)].some((f) => {
    if (f[0] !== target[0] || editDistance(f, target) > 1) return false;
    return latin ? target.length >= 5 : consonants(f) === consonants(target) || consonants(target).length >= 4;
  });
  return close ? 2 : null;
}

interface NameBook {
  id: Id;
  house: string;
  /** Name and alias, each as its identifying words. */
  variants: string[][];
  /** Words such as काका that are usually a title but belong to this customer's name. */
  weak: string[];
}

function nameBook(c: Customer): NameBook {
  const all = [c.name, c.alias].map((n) => tokenise(n ?? ''));
  const isWeak = (p: string) => FILLER.has(p) || TITLES.has(p);
  return {
    id: c.id,
    house: tokenise(c.house).join(''),
    variants: all.map((ps) => ps.filter((p) => !isWeak(p) && !isDigits(p) && p.length >= 2)).filter((ps) => ps.length > 0),
    weak: all.flat().filter((p) => isWeak(p) && p.length >= 2),
  };
}

interface NameMatch {
  ids: Id[];
  /** Tokens explained by some customer's name, with the closeness of the match. */
  tokens: Map<number, 0 | 1 | 2>;
}

/**
 * Finds every customer the sentence could mean. `candidates` are the tokens that are not vocabulary.
 * A customer is left out only if another one explains the same words and more ("सुनीता शर्मा" beats
 * "राजेश शर्मा"), so two different people named together are both returned.
 */
function matchNames(ts: readonly string[], candidates: readonly number[], books: readonly NameBook[], weakAt: readonly number[]): NameMatch {
  const tokens = new Map<number, 0 | 1 | 2>();
  const matched = new Map<NameBook, Set<number>>();
  const partial = new Map<NameBook, boolean>();

  for (const i of candidates) {
    const t = ts[i] ?? '';
    const tiers = books.map((b) => {
      const parts = b.variants.flatMap((v) => (v.length > 1 ? [...v, v.join('')] : v));
      return parts.reduce<0 | 1 | 2 | null>((best, p) => {
        const tier = nameTier(t, p);
        return tier === null || (best !== null && best <= tier) ? best : tier;
      }, null);
    });
    const best = tiers.reduce<0 | 1 | 2 | null>((a, b) => (a === null || (b !== null && b < a) ? b : a), null);
    if (best === null) continue;
    tokens.set(i, best);
    books.forEach((b, k) => {
      if (tiers[k] === best) matched.set(b, (matched.get(b) ?? new Set()).add(i));
    });
  }

  if (matched.size === 0) {
    const ids = books.filter((b) => b.weak.some((w) => weakAt.some((i) => nameTier(ts[i] ?? '', w) !== null))).map((b) => b.id);
    return { ids, tokens };
  }

  for (const [b, at] of matched) {
    const said = [...at].map((i) => ts[i] ?? '');
    const complete = b.variants.some(
      (v) => v.every((p) => said.some((t) => nameTier(t, p) !== null)) || said.some((t) => nameTier(t, v.join('')) !== null),
    );
    partial.set(b, !complete);
  }
  // "अनिता शर्मा" must not become सुनीता शर्मा just because she is the only शर्मा.
  const unknown = new Set(candidates.filter((i) => !tokens.has(i)));
  const contradicted = (b: NameBook, at: Set<number>) =>
    partial.get(b) === true && [...at].some((i) => unknown.has(i - 1) || unknown.has(i + 1));
  const ids = [...matched]
    .filter(([b, at]) => {
      const covered = [...matched].some(([o, more]) => o !== b && more.size > at.size && [...at].every((i) => more.has(i)));
      return !covered && !contradicted(b, at);
    })
    .map(([b]) => b.id);
  return { ids, tokens };
}

// ---------------------------------------------------------------- house number

const SPOKEN_LETTERS = new Map(
  words('ए:a बी:b सी:c डी:d ई:e एफ:f a:a b:b c:c d:d e:e f:f').map((p) => p.split(':') as [string, string]),
);

/** Finds "घर नंबर 12", "फ्लॅट B 4" or "12 नंबर". 'unclear' when a house was meant but cannot be read. */
function findHouse(ts: readonly string[]): { house: string; from: number; to: number } | 'unclear' | null {
  const isUnit = (t: string | undefined) => t !== undefined && (LITRE.has(t) || MILLILITRE.has(t) || ROLES.money.has(t) || ROLES.gave.has(t));
  const from = ts.findIndex((t) => HOUSE.has(t) || (NUMBER_LABEL.has(t) && t !== 'no'));
  if (from < 0) return null;
  let i = from;
  let labelled = false;
  while (HOUSE.has(ts[i] ?? '') || NUMBER_LABEL.has(ts[i] ?? '')) labelled = NUMBER_LABEL.has(ts[i++] ?? '') || labelled;

  const before = SPOKEN_LETTERS.get(ts[i] ?? '');
  const start = before ? i + 1 : i;
  const n = isNumberPiece(ts[start] ?? '') ? readNumber(ts, start) : null;
  const follows = n !== null && !isUnit(ts[n.end]);

  // "12 नंबर": the number stands in front of the label.
  if (labelled && !follows && !HOUSE.has(ts[from] ?? '')) {
    let s = from;
    while (s > 0 && isNumberPiece(ts[s - 1] ?? '')) s--;
    const front = s < from ? readNumber(ts, s) : null;
    if (front && front.end === from && Number.isInteger(front.value) && !front.bare) return { house: String(front.value), from: s, to: i };
  }
  if (!follows) return labelled || before ? 'unclear' : null; // "शर्मा के घर दो लीटर"
  if (!Number.isInteger(n.value) || n.bare) return 'unclear';
  if (labelled && from > 0 && isNumberPiece(ts[from - 1] ?? '')) return 'unclear'; // "5 नंबर 12"
  const after = before ? undefined : SPOKEN_LETTERS.get(ts[n.end] ?? '');
  return { house: `${before ?? ''}${n.value}${after ?? ''}`, from, to: after ? n.end + 1 : n.end };
}

// ---------------------------------------------------------------- the sentence

const refuse = (error: ParseError): ParseResult => ({ ok: false, error });

/** Joins abbreviations that punctuation split: "मि.ली." and "एम एल". */
function joinUnits(ts: readonly string[]): string[] {
  const out: string[] = [];
  for (const t of ts) {
    const prev = out[out.length - 1];
    if ((prev === 'मि' && (t === 'ली' || t === 'लि')) || (prev === 'एम' && t === 'एल')) out[out.length - 1] = 'मिली';
    else out.push(t);
  }
  return out;
}

/** "नकोच", "आजच": drops the Marathi emphasis ending from vocabulary words. */
const plain = (t: string): string => (!isMeaningful(t) && t.endsWith('च') && isMeaningful(t.slice(0, -1)) ? t.slice(0, -1) : t);

/** "दो" is Hindi for both "two" and "give". Marks the ones that mean give; null when it cannot be told. */
function markGive(ts: string[]): string[] | null {
  const out = [...ts];
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== 'दो') continue;
    const prev = out[i - 1] ?? '';
    const next = out[i + 1] ?? '';
    if (BEFORE_GIVE.has(prev)) {
      out[i] = 'देना';
      continue;
    }
    const countsSomething =
      isNumberPiece(next) || LITRE.has(next) || MILLILITRE.has(next) || next === 'और' ||
      rolesOf(next).some((r) => r === 'money' || r === 'gave' || r === 'more' || r === 'less' || r === 'manyDays');
    if (countsSomething || isNumberPiece(prev) || SHIFT.has(prev)) continue;
    const earlier = out.slice(0, i);
    if (earlier.some(isNumberPiece) || earlier.some((t) => ROLES.no.has(t))) out[i] = 'देना';
    else return null; // "शर्मा जी को दो"
  }
  return out;
}

export function parseCommand(text: string, customers: Customer[]): ParseResult {
  const spoken = joinUnits(tokenise(text));
  if (spoken.length === 0) return refuse('empty');
  const books = customers.map(nameBook);

  // A name that is also a deciding word or a number ("रोज") cannot be told apart by ear.
  const nameParts = new Set(books.flatMap((b) => b.variants.flat()));
  const isDeciding = (t: string) => isMeaningful(t) || splitNumber(t) !== null;
  if (spoken.some((t) => nameParts.has(t) && isDeciding(t))) return refuse('not_understood');

  let ts = spoken.flatMap((raw) => {
    const t = plain(raw);
    return isMeaningful(t) || FILLER.has(t) || TITLES.has(t) ? [t] : (splitNumber(t) ?? [t]);
  });

  // "सौ. पाटील" is Mrs Patil, not a hundred.
  const first = ts.findIndex((t) => !DAY.has(t) && t !== 'दूध');
  if (ts[first] === 'सौ' && ts[first + 1] !== undefined && matchNames(ts, [first + 1], books, []).ids.length > 0) ts.splice(first, 1);
  if (AND.has(ts[0] ?? '') || (ts[0] === 'और' && !isNumberPiece(ts[1] ?? ''))) ts.shift();

  // Which day.
  const has = (role: Role) => ts.some((t) => ROLES[role].has(t));
  if (ts.some((t, i) => rolesOf(t).includes('manyDays') || (DAY.has(t) && UNTIL_OR_FROM.has(ts[i + 1] ?? '')))) return refuse('many_days');
  const days = new Set(ts.flatMap((t) => DAY.get(t) ?? []));
  if (days.size > 1) return refuse('many_days');
  const day: ParsedDay = [...days][0] ?? 'unspecified';
  ts = ts.filter((t) => !DAY.has(t));

  // Which house, if said by number.
  const found = findHouse(ts);
  if (found === 'unclear') return refuse('not_understood');
  // The gap keeps a number before the house apart from one after it.
  if (found) ts.splice(found.from, found.to - found.from, 'घर');

  const given = markGive(ts);
  if (!given) return refuse('not_understood');
  ts = given;

  // The number: at most one, read completely.
  const spans: (NumberSpan & { start: number })[] = [];
  for (let i = 0; i < ts.length; ) {
    if (!isNumberPiece(ts[i] ?? '')) {
      i++;
      continue;
    }
    const n = readNumber(ts, i);
    if (!n) return refuse('not_understood');
    spans.push({ ...n, start: i });
    i = n.end;
  }
  if (spans.length > 1 || has('refuse')) return refuse('not_understood');
  const n = spans[0];
  const inNumber = (i: number) => n !== undefined && i >= n.start && i < n.end;
  const next = n ? (ts[n.end] ?? '') : '';

  // "और" beside the quantity means "more", between names it means "and".
  const afterUnit = n && (LITRE.has(next) || MILLILITRE.has(next)) ? n.end + 1 : n?.end;
  let hasMore = has('more');
  for (const [i, t] of ts.entries()) {
    if (AND.has(t)) return refuse('not_understood');
    if (t !== 'और') continue;
    if (n && (i === n.start - 1 || i === afterUnit)) hasMore = true;
    else return refuse('not_understood');
  }

  // Names, and what is left over.
  const known = (i: number) => {
    const t = ts[i] ?? '';
    return inNumber(i) || isMeaningful(t) || FILLER.has(t);
  };
  const isTitle = (t: string) => TITLES.has(t) || stems(t).some((s) => TITLES.has(s));
  const indexes = ts.map((_, i) => i);
  const candidates = indexes.filter((i) => !known(i) && !isTitle(ts[i] ?? ''));
  const weakAt = indexes.filter((i) => !inNumber(i) && !(n && i === n.end) && !candidates.includes(i));
  const names = matchNames(ts, candidates, books, weakAt);
  const unknown = candidates.filter((i) => !names.tokens.has(i));

  const isCore = (i: number) => inNumber(i) || (rolesOf(ts[i] ?? '').length > 0 && !ROLES.usual.has(ts[i] ?? '') && !ROLES.than.has(ts[i] ?? ''));
  const coreStart = indexes.find(isCore) ?? ts.length;
  if (unknown.length > 3 || unknown.some((i) => i > coreStart || looksLikeAction(ts[i] ?? ''))) return refuse('not_understood');
  if (n) {
    // The words touching the number may be a part of it that was misheard.
    for (const i of [n.start - 1, n.end]) {
      if ((unknown.includes(i) || names.tokens.get(i) === 2) && looksLikeNumber(ts[i] ?? '')) return refuse('not_understood');
    }
    if (n.endsInDo && !isMeaningful(next) && !LITRE.has(next) && !MILLILITRE.has(next)) return refuse('not_understood');
    if (n.bare && (unknown.includes(n.start - 1) || !(ROLES.money.has(next) || ROLES.gave.has(next)))) return refuse('not_understood');
  }

  // What to do.
  const hasLess = has('less');
  const hasNo = has('no') || has('off');
  const money = has('money');
  const inMl = MILLILITRE.has(next);
  const inLitres = LITRE.has(next);
  const quantityMl = (): number | null => {
    if (!n) return null;
    const ml = Math.round(n.value * (inMl ? 1 : 1000) * 1e6) / 1e6;
    if (!Number.isInteger(ml) || ml > MAX_ML || (inMl && ml < 50)) return null;
    return ml;
  };
  let action: ParsedAction;

  // "दिले" alone fits milk and money. Only an amount too large for milk settles it.
  const paidWithoutUnit = !money && has('gave') && n !== undefined && !inMl && !inLitres && !hasMore && !hasLess;
  if (paidWithoutUnit && n.value * 1000 <= MAX_ML) return refuse('not_understood');

  // "दोनशे रुपयांचे दूध" and "दो सौ रुपये का दूध" order milk worth that much; "पन्नासचे", "पचास का" likewise.
  // The rate is not known here and "दुधाचे पाचशे रुपये" looks nearly the same, so milk and money together are refused.
  const milkSaid = ts.some((t) => /^(दूध|दुध|milk)/.test(t));
  const worth = (i: number) => /^(का|की|के)$/.test(ts[i] ?? '');
  if ((money || paidWithoutUnit) && milkSaid) return refuse('not_understood');
  if (ts.some((t) => /^(रुपयांच|रुपयाच|पैशांच|पैशाच)/.test(t))) return refuse('not_understood');
  if (n && (worth(n.end) || (ROLES.money.has(next) && worth(n.end + 1)))) return refuse('not_understood');

  if (money || paidWithoutUnit) {
    if (hasNo || hasMore || hasLess || has('usual') || has('than') || inMl || inLitres) return refuse('not_understood');
    if (ts.some((t) => WANT.has(t)) || day === 'tomorrow') return refuse('not_understood');
    // "शर्मा को 500 रुपये दिए": the vendor paid, not the customer.
    const toCustomer = ts.includes('को') || [...names.tokens].some(([i, tier]) => tier > 0 && /(ना|ला)$/.test(ts[i] ?? '')) || ts.some((t) => /^(यां|त्यां)ना$/.test(t));
    if (toCustomer && has('gave')) return refuse('not_understood');
    if (!n) return refuse('need_amount');
    // "पन्नास पैसे" is half a rupee, or fifty rupees said loosely.
    if (next === 'पैसे' || next === 'पैसा') return refuse('not_understood');
    // Even a common word here ("दोनशे करा रुपये") may be the misheard rest of the number (अकरा).
    const amountClosed =
      next === '' || ROLES.money.has(next) || CASH.has(next) || names.tokens.has(n.end) ||
      (ROLES.gave.has(next) && !ts.slice(n.end).some((t) => ROLES.money.has(t)));
    if (!amountClosed) return refuse('not_understood');
    if (names.tokens.size > 0 && unknown.includes(n.start - 1)) return refuse('not_understood');
    const amountPaise = Math.round(n.value * 100);
    if (n.decimals > 2 || Math.abs(n.value * 100 - amountPaise) > 1e-6) return refuse('not_understood');
    if (n.value < 1 || n.value > MAX_RUPEES) return refuse('not_understood');
    action = { type: 'payment', amountPaise };
  } else if (hasNo) {
    if (n || hasMore || hasLess || has('usual') || has('than')) return refuse('not_understood');
    if (has('no') && has('off')) return refuse('not_understood'); // "बंद मत करो"
    if (has('gave') && !ts.some((t) => t === 'दूध' || t === 'दुध')) return refuse('not_understood'); // milk or money?
    action = { type: 'quantity', mode: 'none' };
  } else if (hasMore || hasLess) {
    if (hasMore && hasLess) return refuse('not_understood');
    if (!n) return refuse('need_amount');
    const ml = quantityMl();
    if (!ml) return refuse('not_understood');
    action = { type: 'quantity', mode: hasMore ? 'more' : 'less', ml };
  } else if (n) {
    if (has('usual') || has('than')) return refuse('not_understood'); // "रोज दोन लिटर" changes the plan, not one day
    // "आधा कर दो" may mean half a litre or half of the usual.
    if (n.value < 1 && !inMl && !inLitres && ts.some((t) => CHANGE_VERB.has(t))) return refuse('not_understood');
    const ml = quantityMl();
    if (ml === null) return refuse('not_understood');
    action = { type: 'quantity', mode: 'set', ml };
  } else if (has('usual')) {
    action = { type: 'quantity', mode: 'usual' };
  } else {
    return refuse('not_understood');
  }

  // Whose.
  let customerIds = names.ids;
  if (found) {
    const atHouse = books.filter((b) => b.house === found.house).map((b) => b.id);
    const both = atHouse.filter((id) => names.ids.includes(id));
    // House and name disagree: return everyone named either way, so the vendor chooses.
    customerIds = names.ids.length === 0 ? atHouse : both.length > 0 ? both : [...atHouse, ...names.ids];
  }
  return { ok: true, action, day, customerIds: customers.map((c) => c.id).filter((id) => customerIds.includes(id)) };
}

/** For tests: every number word with its value. */
export const numberWords: ReadonlyMap<string, number> = WHOLE;
