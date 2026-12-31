import { describe, expect, it } from 'vitest';
import type { Customer, ParseResult } from '../src/domain/types';
import { numberWords, parseCommand } from '../src/voice/parser';

const person = (id: string, name: string, alias = '', house = ''): Customer => ({
  id, name, alias, house, phone: '', startDate: '2026-01-01', endDate: null, openingPaise: 0,
});
const BASE = [
  person('a', 'सुनीता शर्मा', 'sunita sharma', '4'),
  person('b', 'विजय पाटील', 'vijay patil', '7'),
  person('c', 'मीना जोशी', 'meena joshi', '9'),
  person('d', 'अनिल कुलकर्णी', 'anil kulkarni', '12'),
  person('e', 'राजेश शर्मा', 'rajesh sharma', '15'),
  person('f', 'फातिमा शेख', '', '18'),
  person('g', 'सुरेश मोरे', '', '21'),
];

/** "ids action [amount] [day]", amounts in ml or paise; errors as "E name". */
function show(r: ParseResult): string {
  if (!r.ok) return `E ${r.error}`;
  const a = r.action;
  const what = a.type === 'payment' ? `pay ${a.amountPaise}` : 'ml' in a ? `${a.mode} ${a.ml}` : a.mode;
  return `${r.customerIds.join('') || '-'} ${what}${r.day === 'unspecified' ? '' : ` ${r.day}`}`;
}
const NO = 'E not_understood';
function table(title: string, rows: [string, string][], customers = BASE) {
  describe(title, () => {
    it.each(rows)('%s => %s', (text, want) => expect(show(parseCommand(text, customers))).toBe(want));
  });
}

table('prototype cases', [
  ['पाटलांना आज दूध नको', 'b none today'],
  ['शर्मा एक लिटर जास्त', 'ae more 1000'],
  ['घर नंबर 12 दीड लिटर', 'd set 1500'],
  ['जोशींनी पाचशे रुपये दिले', 'c pay 50000'],
  ['उद्या कुलकर्णी दोन लिटर', 'd set 2000 tomorrow'],
  ['पाटिल जी को आज दूध नहीं चाहिए', 'b none today'],
  ['शर्मा जी एक लीटर ज़्यादा', 'ae more 1000'],
  ['घर नंबर 12 डेढ़ लीटर', 'd set 1500'],
  ['जोशी जी ने पाँच सौ रुपये दिए', 'c pay 50000'],
  ['कल कुलकर्णी जी को दो लीटर', 'd set 2000 kal'],
  ['सुनीता शर्मा अर्धा लिटर कमी', 'a less 500'],
  ['मोरे साडेतीन लिटर', 'g set 3500'],
  ['शेख दोनशे सव्वीस रुपये', 'f pay 22600'], // the prototype refused; now read in full
  ['मोरे साडे तीन लिटर', 'g set 3500'],
  ['शेख ५०० मिली', 'f set 500'],
  ['मोरे जी ₹1,250 जमा', 'g pay 125000'],
  ['जोशी एक लीटर दो', 'c set 1000'],
  ['पाटील दोन दिवस दूध नको', 'E many_days'],
  ['पाटील जास्त', 'E need_amount'],
  ['देसाई दोन लिटर', '- set 2000'],
  ['शर्मा एक लिटर नको', NO],
  ['राजेश शर्मा 2 लिटर', 'e set 2000'],
  ['कुलकर्णी एक हजार दो सौ रुपये', 'd pay 120000'],
  ['पाटील नेहमीप्रमाणे', 'b usual'],
  ['patil 2 litre', 'b set 2000'],
  ['सुरेश दोनशे पन्नास रुपये', 'g pay 25000'],
]);

table('amounts of money', [
  ['शेख दीडशे रुपये', 'f pay 15000'],
  ['शेख अडीचशे रुपये', 'f pay 25000'],
  ['शेख सव्वाशे रुपये', 'f pay 12500'],
  ['शेख सव्वा दोनशे रुपये', 'f pay 22500'],
  ['शेख साडेतीनशे रुपये', 'f pay 35000'],
  ['शेख साडे तीनशे रुपये', 'f pay 35000'],
  ['शेख पावणे दोनशे रुपये', 'f pay 17500'],
  ['शेख दीड हजार रुपये', 'f pay 150000'],
  ['शेख साडेतीन हजार रुपये', 'f pay 350000'],
  ['शेख एकशे दहा रुपये', 'f pay 11000'],
  ['शेख शंभर रुपये', 'f pay 10000'],
  ['शेख पंधराशे रुपये', 'f pay 150000'],
  ['शेख बारा हजार तीनशे पंचेचाळीस रुपये', 'f pay 1234500'],
  ['शेख नऊशे नव्व्याण्णव रुपये', 'f pay 99900'],
  ['शेख जी ने डेढ़ सौ रुपये दिए', 'f pay 15000'],
  ['शेख जी ने ढाई सौ रुपये दिए', 'f pay 25000'],
  ['शेख सवा सौ रुपये', 'f pay 12500'],
  ['शेख सवा दो सौ रुपये', 'f pay 22500'],
  ['शेख पौने दो सौ रुपये', 'f pay 17500'],
  ['शेख साढ़े तीन सौ रुपये', 'f pay 35000'],
  ['शेख सौ रुपये', 'f pay 10000'],
  ['शेख हज़ार रुपये', 'f pay 100000'],
  ['शेख पाँच सौ दो रुपये', 'f pay 50200'],
  ['शेख दो हज़ार पाँच सौ निन्यानवे रुपये', 'f pay 259900'],
  ['शेख पंद्रह सौ रुपये जमा', 'f pay 150000'],
  ['शेख 2 हजार 500 रुपये', 'f pay 250000'],
  ['शेख १,२५० रुपये', 'f pay 125000'],
  ['शेख 12,500 रुपये', 'f pay 1250000'],
  ['शेख 500/- रुपये', 'f pay 50000'],
  ['शेख रु.500 दिले', 'f pay 50000'],
  ['शेख Rs. 500', 'f pay 50000'],
  ['शेख 62.50 रुपये', 'f pay 6250'],
  ['शेख पाचशे दिले', 'f pay 50000'],
  ['रुपये पाचशे शेख', 'f pay 50000'],
  ['काल जोशींनी पाचशे रुपये दिले', 'c pay 50000 yesterday'],
  ['कल जोशी जी ने पाँच सौ रुपये दिए', 'c pay 50000 kal'],
  ['शेख पाचशे रोख दिले', 'f pay 50000'],
  ['विजय पाटील यांनी तीनशे रुपये दिले आहेत', 'b pay 30000'],
  ['मोरेंचे पाचशे रुपये जमा झाले', 'g pay 50000'],
  ['मोरे जी के पाँच सौ रुपये आए', 'g pay 50000'],
  ['मोरेंकडून पाचशे रुपये मिळाले', 'g pay 50000'],
  ['जोशींनी पैसे दिले', 'E need_amount'],
]);

table('money that must be refused', [
  ['शेख दोनशे सव्वस रुपये', NO],
  ['शेख दोनशे अबक रुपये', NO],
  ['शेख दोनशे करा रुपये', NO], // अकरा cut short
  ['शेख अबकशे पन्नास रुपये', NO],
  ['शेख अबक दोनशे रुपये', NO],
  ['शेख अबक सौ रुपये', NO],
  ['शेख एकहजर दोनशे रुपये', NO],
  ['शेख दोनशे तीनशे रुपये', NO],
  ['शेख पाचशे ते सहाशे रुपये', NO],
  ['शेख सव्वा दोनशे पन्नास रुपये', NO],
  ['शेख हजार दोनशे रुपये', NO],
  ['शेख एक लाख रुपये', NO],
  ['शेख शे रुपये', NO],
  ['शेख 1,2 रुपये', NO],
  ['शेख 1 250 रुपये', NO],
  ['शेख 1.250 रुपये', NO],
  ['शेख -500 रुपये', NO],
  ['शेख 0 रुपये', NO],
  ['शेख पन्नास पैसे', NO],
  ['शेख पाँच सौ रुपये पचास पैसे', NO],
  ['जमा शेख पाँच सौ दो', NO], // 502, or "give five hundred"
  ['शेख पाचशे रुपये नाही दिले', NO],
  ['शेख पाचशे रुपये कमी दिले', NO],
  ['शेख पाचशे रुपये उधार', NO],
  ['शेख पाचशे रुपये बाकी', NO],
  ['शेख पाचशे रुपये पाहिजे', NO],
  ['शर्मा को पाँच सौ रुपये दिए', NO], // paid out, not received
  ['शर्मांना पाचशे रुपये दिले', NO],
  ['उद्या शेख पाचशे रुपये', NO],
  ['शेख दोन लिटर जमा', NO],
  ['शेख दोन लिटर पाचशे रुपये', NO],
  ['शर्मा ने पचास दिए', NO], // rupees or litres
  ['भाव साठ रुपये', NO],
]);

table('quantities', [
  ['मोरे पाव लिटर', 'g set 250'],
  ['मोरे अर्धा लिटर', 'g set 500'],
  ['मोरे पाऊण लिटर', 'g set 750'],
  ['मोरे सव्वा लिटर', 'g set 1250'],
  ['मोरे सव्वा दोन लिटर', 'g set 2250'],
  ['मोरे पावणे दोन लिटर', 'g set 1750'],
  ['मोरे अडीच लिटर', 'g set 2500'],
  ['मोरे एकच लिटर', 'g set 1000'],
  ['मोरे साडेबारा लिटर', 'g set 12500'],
  ['मोरे जी आधा लीटर', 'g set 500'],
  ['मोरे जी पौना लीटर', 'g set 750'],
  ['मोरे जी पौने दो लीटर', 'g set 1750'],
  ['मोरे जी ढाई लीटर', 'g set 2500'],
  ['मोरे जी साढ़े चार लीटर', 'g set 4500'],
  ['मोरे जी एक पाव दूध', 'g set 250'],
  ['मोरे जी पाँच सौ मिली दो', 'g set 500'],
  ['मोरे 500ml', 'g set 500'],
  ['मोरे 750 मि.ली.', 'g set 750'],
  ['मोरे 1.5 लिटर', 'g set 1500'],
  ['मोरे १.५ लिटर', 'g set 1500'],
  ['मोरे 1/2 लिटर', 'g set 500'],
  ['मोरे 1½ लिटर', 'g set 1500'],
  ['मोरे दोन', 'g set 2000'],
  ['दोन लिटर मोरे', 'g set 2000'],
  ['मोरे जी को दो लीटर कर दो', 'g set 2000'],
  ['मोरेंना दोन लिटर दिले', 'g set 2000'],
  ['मोरे जी को दो लीटर दिया', 'g set 2000'],
  ['मोरे शून्य लिटर', 'g set 0'],
  ['मोरे अजून एक लिटर', 'g more 1000'],
  ['मोरे जी एक लीटर और', 'g more 1000'],
  ['मोरे जी एक लीटर ज्यादा दो', 'g more 1000'],
  ['मोरे नेहमीपेक्षा अर्धा लिटर जास्त', 'g more 500'],
  ['मोरे जी हमेशा से आधा लीटर कम', 'g less 500'],
  ['मोरे कम', 'E need_amount'],
  ['मोरे बंद', 'g none'],
  ['मोरे जी की छुट्टी', 'g none'],
  ['मोरे जी को दूध मत दो', 'g none'],
  ['मोरे दूध देऊ नका', 'g none'],
  ['मोरे जी हमेशा जैसा दो', 'g usual'],
  ['मोरे आज दूध घेणार नाहीत', 'g none today'],
  ['मोरे रोजचे', 'g usual'],
  ['आज मोरे दोन लिटर', 'g set 2000 today'],
  ['काल मोरे दोन लिटर', 'g set 2000 yesterday'],
  ['कालचे मोरे दोन लिटर', 'g set 2000 yesterday'],
]);

table('quantities that must be refused', [
  ['', 'E empty'],
  [' ।, ', 'E empty'],
  ['मोरे', NO],
  ['मोरे जी को दो', NO], // two, or "give"
  ['मोरे एक दोन लिटर', NO],
  ['मोरे एक ते दीड लिटर', NO],
  ['मोरे 1-2 लिटर', NO],
  ['मोरे 5:30 लिटर', NO],
  ['मोरे साठ लिटर', NO],
  ['मोरे 500', NO],
  ['मोरे 1 लिटर 500 मिली', NO],
  ['मोरे 2 मिली', NO],
  ['मोरे साडे लिटर', NO],
  ['मोरे सडे तीन लिटर', NO],
  ['मोरे जास्त नको', NO],
  ['मोरे कमी जास्त एक लिटर', NO],
  ['मोरे दूध बंद मत करो', NO],
  ['मोरे रोज दूध नको', NO],
  ['मोरे रोज दोन लिटर', NO],
  ['मोरे ने नहीं दिए', NO],
  ['मोरे एक लीटर बढ़ा दो', NO],
  ['मोरे दोन लिटर परत', NO],
  ['मोरे दोन किलो', NO],
  ['मोरे दोन पिशव्या', NO],
  ['मोरे दूध आधा कर दो', NO],
  ['मोरे संध्याकाळी एक लिटर', NO],
  ['मोरे जासत एक लिटर', NO],
]);

table('milk worth an amount is not a payment', [
  ['पाटील दोनशे रुपयांचे दूध', NO],
  ['पाटील दोनशे रुपयांचे दूध दिले', NO],
  ['पाटील यांना पन्नास रुपयांचे दूध द्या', NO],
  ['पाटील दोनशे रुपयांचे', NO],
  ['पाटील दूध पाचशे रुपये दिले', NO],
  ['पाटील दुधाचे पाचशे रुपये दिले', NO],
  ['पाटील दूध 200 दिले', NO],
  ['पाटील पन्नासचे दूध', NO],
  ['मोरे जी को दो सौ रुपये का दूध', NO],
  ['मोरे जी दो सौ रुपये का दूध दिया', NO],
  ['मोरे जी को ₹100 का दूध', NO],
  ['मोरे जी दो सौ रुपये का दिया', NO],
  ['मोरे जी को पचास का दूध', NO],
  ['मोरे जी ने दूध के पाँच सौ रुपये दिए', NO],
  ['patil 200 rupees milk', NO],
  ['पाटील यांनी दोनशे रुपये दिले', 'b pay 20000'],
  ['मोरे जी ने पाँच सौ रुपये दिए', 'g pay 50000'],
  ['मोरे जी के पाँच सौ रुपये जमा', 'g pay 50000'],
  ['मोरे जी का दूध दो लीटर', 'g set 2000'],
  ['घर नंबर 4 का एक लीटर', 'a set 1000'],
  ['पाटील दोन लिटर दूध', 'b set 2000'],
]);

table('more than one day', [
  ['मोरे तीन दिन दूध नहीं', 'E many_days'],
  ['मोरे एक आठवडा नको', 'E many_days'],
  ['मोरे सोमवारी नको', 'E many_days'],
  ['मोरे परवा नको', 'E many_days'],
  ['मोरे उद्यापासून दोन लिटर', 'E many_days'],
  ['मोरे जी कल से दो लीटर', 'E many_days'],
  ['मोरे आज आणि उद्या नको', 'E many_days'],
  ['मोरे 5 तारखेला नको', 'E many_days'],
]);

table('house numbers', [
  ['घर नंबर बारा दोन लिटर', 'd set 2000'],
  ['घर नंबर १२ पाचशे रुपये', 'd pay 50000'],
  ['घर क्रमांक 7 नको', 'b none'],
  ['12 नंबर 5 लीटर', 'd set 5000'],
  ['बारा नंबरला दोन लिटर', 'd set 2000'],
  ['घर नंबर 99 दोन लिटर', '- set 2000'],
  ['घर नंबर 4 शर्मा दोन लिटर', 'a set 2000'],
  ['घर नंबर 4 पाटील दोन लिटर', 'ab set 2000'],
  ['मोरे जी के घर दो लीटर', 'g set 2000'],
  ['घर नंबर पाच लिटर', NO],
  ['घर नंबर एकशे दोन लिटर', NO],
  ['घर नंबर दोन लिटर', NO],
  ['घर नंबर 12', NO],
]);
table('house numbers with letters', [
  ['घर नंबर 12 A दोन लिटर', 'a set 2000'],
  ['घर नंबर 12 बी दो लीटर', 'b set 2000'],
  ['फ्लॅट B-4 दोन लिटर', 'c set 2000'],
  ['घर नंबर 12 दोन लिटर', '- set 2000'],
  ['घर नंबर 5 दोन लिटर', 'de set 2000'],
], [person('a', 'राम', '', '12A'), person('b', 'श्याम', '', '12-b'), person('c', 'गीता', '', 'B/4'), person('d', 'सीता', '', '५'), person('e', 'नीता', '', '5')]);

table('names: never one silently out of two', [
  ['सुनीता शर्मा आणि पाटील दोन लिटर', NO],
  ['शर्मा और पाटील दो लीटर', NO],
  ['सुनीता शर्मा पाटील दोन लिटर', 'ab set 2000'],
  ['सुनीता पाटील दोन लिटर', 'ab set 2000'],
  ['अनिता शर्मा दोन लिटर', '- set 2000'], // some other शर्मा
  ['शरमा दोन लिटर', 'ae set 2000'],
  ['पाटीलला दोन लिटर', 'b set 2000'],
  ['कुलकर्ण्यांना दोन लिटर', 'd set 2000'],
  ['मोऱ्यांना दोन लिटर', 'g set 2000'],
  ['मीना दोन लिटर', 'c set 2000'],
  ['और मोरे जी को दो लीटर', 'g set 2000'],
  ['सौ. पाटील दोन लिटर', 'b set 2000'],
  ['सौ पाटील रुपये दिले', 'E need_amount'],
  ['पटेल दोन लिटर', '- set 2000'],
]);

table('names that look like vocabulary or numbers', [
  ['आठवले दोन लिटर', 'a set 2000'],
  ['आठवले आठ लिटर', 'a set 8000'],
  ['आठवलेंना दूध नको', 'a none'],
  ['सरोज दोन लिटर', 'b set 2000'],
  ['सरोज नेहमीप्रमाणे', 'b usual'],
  ['हजारे पाचशे रुपये', 'c pay 50000'],
  ['हजारेंनी एक हजार रुपये दिले', 'c pay 100000'],
  ['साठे साठ रुपये जमा', 'd pay 6000'],
  ['साठ्यांना दोन लिटर', 'd set 2000'],
  ['दिनेश दोन लिटर', 'e set 2000'],
  ['सातपुते सात लिटर', 'f set 7000'],
  ['एकनाथ एक लिटर', 'g set 1000'],
  ['काळे काल दोन लिटर', 'h set 2000 yesterday'],
  ['मिली 500 मिली', 'i set 500'],
], [person('a', 'राम आठवले'), person('b', 'सरोज'), person('c', 'हजारे'), person('d', 'साठे'), person('e', 'दिनेश'), person('f', 'सातपुते'), person('g', 'एकनाथ'), person('h', 'काळे'), person('i', 'मिली')]);

describe('names equal to a deciding word', () => {
  it('refuses rather than choosing the name or the word', () => {
    expect(show(parseCommand('रोज दोन लिटर', [person('a', 'रोज')]))).toBe(NO);
    expect(show(parseCommand('सात लिटर', [person('a', 'सात')]))).toBe(NO);
  });
  it('treats दादा as a title when another name was said', () => {
    const l = [person('a', 'दादा पवार'), person('b', 'अनिल पवार')];
    expect(show(parseCommand('पवार दादा दोन लिटर', l))).toBe('ab set 2000');
  });
  it('still finds a customer known only by a title', () => {
    expect(show(parseCommand('काकांना दोन लिटर', [person('a', 'काका')]))).toBe('a set 2000');
  });
  it('prefers the exact name over a similar one', () => {
    const l = [person('a', 'मोरे'), person('b', 'मोरा')];
    expect(show(parseCommand('मोरे दोन लिटर', l))).toBe('a set 2000');
  });
  it('works with no customers and with nameless rows', () => {
    expect(show(parseCommand('मोरे दोन लिटर', []))).toBe('- set 2000');
    expect(show(parseCommand('मोरे दोन लिटर', [person('a', '')]))).toBe('- set 2000');
  });
});

describe('number words', () => {
  it('cover 0-99 in both languages, each word with one value', () => {
    expect(new Set(numberWords.values()).size).toBe(101); // and शंभर
  });
  it('are read alone, after a hundred and after a thousand', () => {
    for (const [word, value] of numberWords) {
      if (value === 0 || value === 100) continue;
      const pay = (s: string) => show(parseCommand(`शेख ${s} रुपये`, BASE));
      expect(pay(word), word).toBe(`f pay ${value * 100}`);
      expect(pay(`दोनशे ${word}`), word).toBe(`f pay ${(200 + value) * 100}`);
      expect(pay(`तीन हजार ${word}`), word).toBe(`f pay ${(3000 + value) * 100}`);
      expect(pay(`चार हज़ार पाँच सौ ${word}`), word).toBe(`f pay ${(4500 + value) * 100}`);
    }
  });
  it('one letter lost from a number never gives another amount', () => {
    // Real number words can differ by one letter; anything else must be refused, not shortened.
    for (const [word, value] of numberWords) {
      if (value === 0 || value === 100) continue;
      for (let i = 0; i < word.length; i++) {
        const broken = word.slice(0, i) + word.slice(i + 1);
        if (broken.length === 0) continue;
        const got = show(parseCommand(`शेख दोनशे ${broken} रुपये`, BASE));
        const real = numberWords.get(broken);
        const allowed = [NO, `f pay ${(200 + value) * 100}`, real === undefined ? NO : `f pay ${(200 + real) * 100}`];
        expect(allowed, `${word} -> ${broken}`).toContain(got);
      }
    }
  });
  it('NFC and NFD, precomposed and combining nukta give the same result', () => {
    for (const s of ['शेख डेढ़ सौ रुपये', 'मोरे एक लीटर ज़्यादा', 'मोऱ्यांना साढ़े तीन लीटर', 'शेख चौऱ्याण्णव रुपये']) {
      const want = show(parseCommand(s, BASE));
      expect(want).not.toMatch(/^E/);
      expect(show(parseCommand(s.normalize('NFD'), BASE))).toBe(want);
      expect(show(parseCommand(s.normalize('NFC'), BASE))).toBe(want);
      expect(show(parseCommand(s.replace(/\u095d/g, 'ढ\u093c').replace(/\u095b/g, 'ज\u093c'), BASE))).toBe(want);
    }
  });
});
