import { describe, expect, it } from 'vitest';
import { csvMetni, csvTablosu } from './csvOku';

describe('csvOku', () => {
  it('ayırıcıyı ilk satırdan bulur', () => {
    expect(csvTablosu('\ufeffAd;Kurum\r\nA, B;C')).toEqual([
      ['Ad', 'Kurum'],
      ['A, B', 'C'],
    ]);
    expect(csvTablosu('Ad,Kurum\nA;B,C')).toEqual([
      ['Ad', 'Kurum'],
      ['A;B', 'C'],
    ]);
    expect(csvTablosu('Ad\tKurum\nA\tC')[1]).toEqual(['A', 'C']);
    expect(csvTablosu('Ad\nA')).toEqual([['Ad'], ['A']]);
  });

  it('tırnaklı hücreyi okur ve boş satırı atar', () => {
    expect(csvTablosu('Ad;Not\n"A;B";"iki ""söz""\nalt satır"\n;\n\nC;')).toEqual([
      ['Ad', 'Not'],
      ['A;B', 'iki "söz"\nalt satır'],
      ['C', ''],
    ]);
  });

  it('eski Excel dosyasındaki Türkçe harfleri bozmaz', () => {
    // windows-1254: Ş = 0xDE, i = 0x69, ş = 0xFE, ı = 0xFD
    expect(csvMetni(new Uint8Array([0xde, 0x69, 0xfe, 0xfd]).buffer)).toBe('Şişı');
    expect(csvMetni(new TextEncoder().encode('Şişı').buffer)).toBe('Şişı');
  });
});
