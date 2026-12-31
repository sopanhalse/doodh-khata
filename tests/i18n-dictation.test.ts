import { describe, expect, it } from 'vitest';
import { dictate, type DictatedField } from '@/ui/dictation';

const get = (f: DictatedField, ...a: string[]) => {
  const r = dictate(f, a);
  return r.ok ? r.value : `! ${r.problem}`;
};

describe('dictation into the customer form', () => {
  it('writes names in Devanagari, never silently in English letters', () => {
    expect(get('name', 'Sunita Sharma', 'सुनीता शर्मा')).toBe('सुनीता शर्मा');
    expect(get('name', ' विजय पाटील जी ')).toBe('विजय पाटील जी');
    expect(dictate('name', ['Sunita Sharma', 'Sunita'])).toEqual({ ok: false, problem: 'latin', heard: 'Sunita Sharma' });
    expect(get('name', 'सुनीता Sharma')).toBe('! latin');
  });
  it('reads quantities', () => {
    expect(['दीड', 'दीड लिटर', 'साडे तीन', 'ढाई लीटर', 'डेढ़', '1.5', '१.५', '500 मिली', 'दो', 'दोन', 'एक', 'अर्धा'].map((x) => get('qty', x)))
      .toEqual(['1.5', '1.5', '3.5', '2.5', '1.5', '1.5', '1.5', '0.5', '2', '2', '1', '0.5']);
    for (const bad of ['पाटील', 'दोन तीन', 'एक लिटर जास्त', 'उद्या दोन', 'शंभर']) expect(get('qty', bad), bad).toBe('! number');
  });
  it('reads rates', () => {
    expect(['64', '₹64', 'चौसष्ट रुपये', 'साठ रुपये लिटर', 'साठ रुपये प्रति लिटर', '62.50', 'साठ'].map((x) => get('rate', x)))
      .toEqual(['64', '64', '64', '60', '60', '62.5', '60']);
    for (const bad of ['पाटील', 'साठ पासष्ट', 'साठ जास्त']) expect(get('rate', bad), bad).toBe('! number');
  });
  it('reads old dues, also none', () => {
    expect(['पाचशे', 'पाँच सौ रुपये', '1,250', 'शून्य', '0'].map((x) => get('opening', x))).toEqual(['500', '500', '1250', '0', '0']);
    expect(get('rate', 'शून्य')).toBe('! number');
  });
  it('takes a number only from the most likely reading', () => {
    expect(get('rate', 'साठ पासष्ट', 'साठ')).toBe('! number');
    expect(get('qty', 'दीड', 'दोन')).toBe('1.5');
  });
  it('fills a phone only with exactly 10 digits', () => {
    expect(get('phone', '98765 43210')).toBe('9876543210');
    expect(get('phone', '९८७६५४३२१०')).toBe('9876543210');
    expect(get('phone', '+91 98765 43210')).toBe('9876543210');
    expect(get('phone', 'नऊ आठ सात सहा पाच चार तीन दोन एक शून्य')).toBe('9876543210');
    expect(get('phone', 'नौ आठ सात छह पाँच चार तीन दो एक शून्य')).toBe('9876543210');
    for (const bad of ['98765', '98765 43210 7', 'नऊ आठ पाटील', '98765 साडे 3210']) expect(get('phone', bad), bad).toBe('! phone');
  });
  it('reads houses', () => {
    expect(['घर नंबर बारा', '12', 'एकशे दोन', 'बी 4', 'B चार', 'गणेश कृपा'].map((x) => get('house', x))).toEqual(['12', '12', '102', 'बी 4', 'B 4', 'गणेश कृपा']);
  });
});
