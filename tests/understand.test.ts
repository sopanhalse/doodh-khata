import { describe, expect, it } from 'vitest';
import type { Customer } from '@/domain/types';
import { understand } from '@/voice/understand';

const customer = (id: string, name: string, house: string): Customer => ({
  id, name, alias: '', house, phone: '', startDate: '2026-01-01', endDate: null, openingPaise: 0,
});
const people = [customer('p', 'विजय पाटील', '7'), customer('v', 'अनिल वर्मा', '9'), customer('s', 'सुनीता शर्मा', '4'), customer('r', 'राजेश शर्मा', '5')];
const without = (...ids: string[]) => people.filter((c) => !ids.includes(c.id));
const show = (alternatives: string[], customers = people, possible: (id: string) => boolean = () => true) => {
  const r = understand(alternatives, customers, (_c, id) => possible(id));
  if (!r.ok) return `! ${r.error}`;
  const { action: a, day, ids } = r.command;
  return `${ids.join('') || '?'} ${a.type === 'payment' ? a.amountPaise / 100 : `${a.mode} ${'ml' in a ? a.ml : ''}`.trim()} ${day}`;
};

describe('understand: the most likely reading decides', () => {
  it.each<[string, string[], string]>([
    ['money paid out is not money received', ['पाटील यांना पाचशे रुपये दिले', 'पाटील यांनी पाचशे रुपये दिले'], '! not_understood'],
    ['from tomorrow is not tomorrow', ['पाटील उद्यापासून नको', 'पाटील उद्या नको'], '! many_days'],
    ['a missing amount is asked for', ['पाटील जास्त', 'पाटील एक लिटर जास्त'], '! need_amount'],
    ['ambiguity is asked about, not solved by a guess', ['शर्मा दोन लिटर', 'सुनीता शर्मा दोन लिटर'], 'sr set 2000 unspecified'],
    ['a known name stays', ['वर्मा पाचशे रुपये दिले', 'पाटील पाचशे रुपये दिले'], 'v 500 unspecified'],
    ['a missing name is supplied', ['टाटील दोन लिटर उद्या', 'पाटील दोन लिटर उद्या'], 'p set 2000 tomorrow'],
    ['but not with another amount', ['कदम दोन लिटर', 'पाटील तीन लिटर'], '? set 2000 unspecified'],
    ['nor with another day', ['कदम दोन लिटर', 'पाटील उद्या दोन लिटर'], '? set 2000 unspecified'],
    ['nor with another direction', ['कदम एक लिटर जास्त', 'पाटील एक लिटर कमी'], '? more 1000 unspecified'],
    ['two supplied names are asked about', ['कदम दोन लिटर', 'पाटील दोन लिटर', 'वर्मा दोन लिटर'], 'pv set 2000 unspecified'],
    ['nothing heard', [], '! empty'],
  ])('%s', (_what, alternatives, want) => expect(show(alternatives)).toBe(want));

  it('शर्मा / वर्मा: keeps the known name, and supplies the other only if nobody is called शर्मा', () => {
    const said = ['शर्मा पाचशे रुपये दिले', 'वर्मा पाचशे रुपये दिले'];
    expect(show(said)).toBe('sr 500 unspecified');
    expect(show(said, without('r'))).toBe('s 500 unspecified');
    expect(show(said, without('r', 's'))).toMatch(/^[v?] 500 unspecified$/);
  });
  it('leaves out customers without delivery that day', () => {
    expect(show(['शर्मा दोन लिटर'], people, (id) => id !== 'r')).toBe('s set 2000 unspecified');
    expect(show(['पाटील दोन लिटर', 'वर्मा दोन लिटर'], people, (id) => id !== 'p')).toBe('! no_plan');
  });
});
