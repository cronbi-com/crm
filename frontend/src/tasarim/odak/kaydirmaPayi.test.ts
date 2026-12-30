import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  CIZGI_KABUKLARI,
  cizgiSahibi,
  cubukPaylari,
  kaydirmaPayiniKaldir,
  kaydirmaPayiniYaz,
  odaktaGetir,
} from './kaydirmaPayi';

/**
 * Kabul cümlesi: Klavyeyle odaklanan öğe kabuğun çubuklarının altında kalmaz.
 * Tarayıcı öğeyi ekrana getirirken çubukların kapladığı yeri bilmez.
 * Bu modül çubukları ölçer ve yeri belgenin kaydırma payına yazar.
 */
function kutuVer(oge: Element, kutu: Partial<DOMRect>): void {
  oge.getBoundingClientRect = () =>
    ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, ...kutu }) as DOMRect;
}

function cubukEkle(tur: 'ust' | 'alt', konum: string, kutu: Partial<DOMRect>): HTMLElement {
  const cubuk = document.createElement('div');
  cubuk.setAttribute('data-kabuk-cubugu', tur);
  cubuk.style.position = konum;
  kutuVer(cubuk, kutu);
  document.body.append(cubuk);
  return cubuk;
}

afterEach(() => {
  document.body.replaceChildren();
  // Çubuk kalmayınca modül kendi yazdığı payı kaldırır. Sonraki test temiz başlar.
  kaydirmaPayiniYaz(document, 480);
  document.documentElement.removeAttribute('style');
});

describe('cubukPaylari', () => {
  it('yapışık üst çubuğun ve sabit alt çubuğun kapladığı yeri verir', () => {
    cubukEkle('ust', 'sticky', { top: 0, bottom: 57, height: 57 });
    cubukEkle('alt', 'fixed', { top: 424, bottom: 480, height: 56 });
    expect(cubukPaylari(document, 480)).toEqual({ ust: 57, alt: 56, cubukVar: true });
  });

  it('yapışmayan çubuğu saymaz (kısa ekranda çubuk akışta durur)', () => {
    cubukEkle('ust', 'static', { top: 0, bottom: 57, height: 57 });
    cubukEkle('alt', 'static', { top: 900, bottom: 956, height: 56 });
    expect(cubukPaylari(document, 480)).toEqual({ ust: 0, alt: 0, cubukVar: true });
  });

  it('çubuk yoksa pay sıfırdır', () => {
    expect(cubukPaylari(document, 480)).toEqual({ ust: 0, alt: 0, cubukVar: false });
  });
});

describe('kaydirmaPayiniYaz', () => {
  it('payı belgenin köküne yazar', () => {
    cubukEkle('ust', 'sticky', { top: 0, bottom: 57, height: 57 });
    cubukEkle('alt', 'fixed', { top: 424, bottom: 480, height: 56 });
    kaydirmaPayiniYaz(document, 480);
    expect(document.documentElement.style.scrollPaddingTop).toBe('57px');
    expect(document.documentElement.style.scrollPaddingBottom).toBe('56px');
  });

  it('çubuk yoksa köke dokunmaz ve kendi yazdığını kaldırır', () => {
    // Modül panelin belgesinde çalışır. Orada bizim çubuğumuz yoktur. Panelin kökü panelindir.
    document.documentElement.style.scrollPaddingTop = '12px';
    kaydirmaPayiniYaz(document, 480);
    expect(document.documentElement.style.scrollPaddingTop).toBe('12px');
    const cubuk = cubukEkle('ust', 'sticky', { top: 0, bottom: 57, height: 57 });
    kaydirmaPayiniYaz(document, 480);
    expect(document.documentElement.style.scrollPaddingTop).toBe('57px');
    cubuk.remove();
    kaydirmaPayiniYaz(document, 480);
    expect(document.documentElement.style.scrollPaddingTop).toBe('');
  });
});

describe('odaktaGetir', () => {
  const cagrilar = (oge: HTMLElement) => {
    const liste: ScrollIntoViewOptions[] = [];
    oge.scrollIntoView = (secenek?: boolean | ScrollIntoViewOptions) => {
      liste.push(secenek as ScrollIntoViewOptions);
    };
    return liste;
  };

  it('ekrana sığan öğeyi en yakın kenara getirir', () => {
    const dugme = document.createElement('button');
    kutuVer(dugme, { top: 870, bottom: 914, height: 44 });
    const liste = cagrilar(dugme);
    odaktaGetir(dugme, 900);
    expect(liste).toEqual([{ block: 'nearest', inline: 'nearest' }]);
  });

  it('görünen alandan uzun bölgeyi başından getirir', () => {
    // Chromium uzun öğede en yakın kenarı seçince bölgenin başı üst çubuğun altında kalır.
    cubukEkle('ust', 'sticky', { top: 0, bottom: 57, height: 57 });
    const bolge = document.createElement('div');
    kutuVer(bolge, { top: 7, bottom: 1014, height: 1007 });
    const liste = cagrilar(bolge);
    odaktaGetir(bolge, 900);
    expect(liste).toEqual([{ block: 'start', inline: 'nearest' }]);
  });

  it('başı zaten görünen uzun bölgeyi yerinden oynatmaz', () => {
    cubukEkle('ust', 'sticky', { top: 0, bottom: 57, height: 57 });
    const bolge = document.createElement('div');
    kutuVer(bolge, { top: 300, bottom: 1307, height: 1007 });
    const liste = cagrilar(bolge);
    odaktaGetir(bolge, 900);
    expect(liste).toEqual([]);
  });

  it('çubuğun içindeki denetimi kaydırmaz: çubuk zaten ekranda durur', () => {
    // Yapışık çubuk kaydırma payının içindedir. Tarayıcı içindeki öğeyi payın dışına taşımaya
    // çalışır ama çubuk sayfayla birlikte kayar. Sonuç: sayfa her odakta yüzlerce piksel zıplar.
    const cubuk = cubukEkle('ust', 'sticky', { top: 0, bottom: 60, height: 60 });
    const dugme = document.createElement('button');
    cubuk.append(dugme);
    kutuVer(dugme, { top: 8, bottom: 52, height: 44 });
    const liste = cagrilar(dugme);
    odaktaGetir(dugme, 480);
    expect(liste).toEqual([]);
  });
});

describe('odak çizgisinin sahibi', () => {
  it('bileşik denetimde çizgi en dıştaki kabuktadır, kabuk da ekrana getirilir', () => {
    document.body.innerHTML =
      '<label class="ant-checkbox-wrapper"><span class="ant-checkbox"><input type="checkbox" /></span></label>';
    const kabuk = document.querySelector('label') as HTMLElement;
    const girdi = document.querySelector('input') as HTMLElement;
    expect(cizgiSahibi(girdi)).toBe(kabuk);
    const gelen: Element[] = [];
    for (const oge of [kabuk, girdi]) {
      oge.scrollIntoView = function (this: Element) {
        gelen.push(this);
      };
    }
    odaktaGetir(girdi, 900);
    expect(gelen).toEqual([girdi, kabuk]);
  });

  it('kabuk başka bir kabuğun içindeyse dıştakini seçer', () => {
    document.body.innerHTML =
      '<div class="ant-select"><span class="ant-input-affix-wrapper"><input /></span></div>';
    expect(cizgiSahibi(document.querySelector('input') as Element).className).toBe('ant-select');
  });

  it('düz öğede çizgi öğenin kendisindedir', () => {
    const dugme = document.createElement('button');
    expect(cizgiSahibi(dugme)).toBe(dugme);
  });

  it('kabuk listesi odak.css ile aynıdır', () => {
    const css = readFileSync('src/tasarim/odak/odak.css', 'utf8');
    const kural = /:where\(\s*a,([^)]*)\)/.exec(css)?.[1] ?? '';
    const siniflar = kural
      .split(',')
      .map((parca) => parca.trim())
      .filter((parca) => parca.startsWith('.'));
    expect(siniflar).toEqual([...CIZGI_KABUKLARI]);
  });
});

describe('kaydirmaPayiniKaldir', () => {
  it('yazılan payı kaldırır, başkasının payına dokunmaz', () => {
    cubukEkle('ust', 'sticky', { top: 0, bottom: 57, height: 57 });
    kaydirmaPayiniYaz(document, 480);
    expect(document.documentElement.style.scrollPaddingTop).toBe('57px');
    kaydirmaPayiniKaldir(document);
    expect(document.documentElement.style.scrollPaddingTop).toBe('');
    // Modülün yazmadığı pay yerinde kalır.
    document.documentElement.style.scrollPaddingTop = '12px';
    kaydirmaPayiniKaldir(document);
    expect(document.documentElement.style.scrollPaddingTop).toBe('12px');
  });
});
