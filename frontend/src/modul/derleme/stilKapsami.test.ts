import { describe, expect, it } from 'vitest';
import {
  kapsanacakDosyaMi,
  seciciListesiniAyir,
  secicileriKapsa,
  seciciyiKapsa,
  stilKapsamiEklentisi,
} from './stilKapsami';

const K = ':where(.sp-crm-modulu)';

describe('seciciyiKapsa', () => {
  it('html, body ve :root seçicisini kök öğeye çevirir', () => {
    expect(seciciyiKapsa('html')).toBe(K);
    expect(seciciyiKapsa('body')).toBe(K);
    expect(seciciyiKapsa(':root')).toBe(K);
  });

  it('çıplak etiketi kök sınıfın içine alır ve özgüllüğü artırmaz', () => {
    expect(seciciyiKapsa('h1')).toBe(`${K} h1`);
    expect(seciciyiKapsa('a')).toBe(`${K} a`);
    expect(seciciyiKapsa(':focus-visible')).toBe(`${K} :focus-visible`);
    expect(seciciyiKapsa('.ant-wave')).toBe(`${K} .ant-wave`);
    expect(seciciyiKapsa('::selection')).toBe(`${K} ::selection`);
  });

  it('belgenin klavye durumunu korur', () => {
    expect(seciciyiKapsa("html[data-klavye='acik'] :focus-visible")).toBe(
      `html[data-klavye='acik'] ${K} :focus-visible`,
    );
  });

  it('evrensel seçici kök öğeyi ve içindekileri seçer', () => {
    expect(seciciyiKapsa('*')).toBe(`${K}, ${K} *`);
    expect(seciciyiKapsa('*::before')).toBe(`${K}::before, ${K} *::before`);
    expect(seciciyiKapsa(':where(*)')).toBe(':where(.sp-crm-modulu, .sp-crm-modulu *)');
  });

  it('ana içerik kuralını kök öğeye bağlar, açılır pencere katmanını dışarıda bırakır', () => {
    expect(seciciyiKapsa(':where(main) :where(section, li)')).toBe(
      ':where(.sp-crm-modulu:not(.sp-crm-modulu-katman)) :where(section, li)',
    );
  });

  it('kök sınıfı yazan seçiciyi değiştirmez', () => {
    expect(seciciyiKapsa('.sp-crm-modulu')).toBe('.sp-crm-modulu');
    expect(seciciyiKapsa('.sp-crm-modulu-katman')).toBe('.sp-crm-modulu-katman');
  });

  it('button ile başlayan seçiciyi body sanmaz', () => {
    expect(seciciyiKapsa('button::-moz-focus-inner')).toBe(`${K} button::-moz-focus-inner`);
    expect(seciciyiKapsa('body-kopyasi')).toBe(`${K} body-kopyasi`);
  });
});

describe('secicileriKapsa', () => {
  it('virgülleri yalnız parantezlerin dışında ayırır', () => {
    expect(seciciListesiniAyir(':is(.a, .b):focus, .c')).toEqual([':is(.a, .b):focus', '.c']);
    expect(secicileriKapsa('h1,\nh2')).toBe(`${K} h1, ${K} h2`);
  });
});

describe('stilKapsamiEklentisi', () => {
  const eklenti = stilKapsamiEklentisi();
  const kural = (selector: string, file: string, parent?: { type: string; name?: string }) => ({
    selector,
    parent,
    source: { input: { file } },
  });

  it('genel stil dosyasındaki kuralı kapsar', () => {
    const k = kural('body', '/src/tasarim/temel.css');
    eklenti.Rule(k);
    expect(k.selector).toBe(K);
  });

  it('CSS modülüne dokunmaz', () => {
    const k = kural('.kok', '/src/katalog/BosDurum/BosDurum.module.css');
    eklenti.Rule(k);
    expect(k.selector).toBe('.kok');
    expect(kapsanacakDosyaMi('/a/b.module.css?used')).toBe(false);
    expect(kapsanacakDosyaMi(undefined)).toBe(false);
  });

  it('keyframes ve font-face içindeki kurala dokunmaz', () => {
    const adim = kural('from', '/src/tasarim/hareket.css', { type: 'atrule', name: 'keyframes' });
    eklenti.Rule(adim);
    expect(adim.selector).toBe('from');
  });

  it('medya sorgusunun içindeki kuralı kapsar', () => {
    const k = kural('html', '/src/tasarim/temel.css', { type: 'atrule', name: 'media' });
    eklenti.Rule(k);
    expect(k.selector).toBe(K);
  });
});
