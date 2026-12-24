import { afterEach, describe, expect, it } from 'vitest';
import {
  gorunenAlan,
  gorunenAlaniIzle,
  KISA_ALAN_OZNITELIGI,
  KLAVYE_PAYI_DEGISKENI,
} from './gorunenAlan';

describe('gorunenAlan', () => {
  const olc = (yukseklik: number, ustKayma = 0, olcek = 1, yerlesimYuksekligi = 480) =>
    gorunenAlan({ yerlesimYuksekligi, yukseklik, ustKayma, olcek });

  it('klavye yokken pay sıfırdır', () => {
    expect(olc(480)).toEqual({ pay: 0, kisa: false });
  });

  it('klavye açılınca kapladığı yüksekliği verir', () => {
    expect(olc(260).pay).toBe(220);
  });

  it('küçük farkı klavye saymaz (adres çubuğu küçülür)', () => {
    expect(olc(430).pay).toBe(0);
  });

  it('görünen alan kayınca pay sürekli azalır, sıfıra atlamaz', () => {
    // iOS klavye açıkken görünen alanı kaydırır. Klavye 300 pikseldir.
    // Eşik kaymadan sonra uygulanırsa 79 pikselin altındaki pay sıfıra atlar ve
    // alt alan klavyenin altında kalır.
    expect(olc(180, 0).pay).toBe(300);
    expect(olc(180, 200).pay).toBe(100);
    expect(olc(180, 250).pay).toBe(50);
    expect(olc(180, 299).pay).toBe(1);
    expect(olc(180, 300).pay).toBe(0);
  });

  it('pay eksiye düşmez', () => {
    expect(olc(180, 340).pay).toBe(0);
  });

  it('parmakla büyütme tek başına klavye sayılmaz', () => {
    // İki kat büyütme: görünen alan yerleşim alanının yarısıdır, klavye yoktur.
    expect(olc(240, 0, 2).pay).toBe(0);
    expect(olc(240, 120, 2).pay).toBe(0);
  });

  it('büyütme varken klavye açılırsa pay kaybolmaz', () => {
    // İki kat büyütme ve 200 piksellik klavye: görünen alan (480 - 200) / 2 = 140 pikseldir.
    expect(olc(140, 0, 2).pay).toBe(340);
    // Kullanıcı görünen alanı yerleşimin altına kaydırdı: alt alan zaten görünür.
    expect(olc(140, 340, 2).pay).toBe(0);
  });

  it('klavyenin üstünde kalan alan kısaysa bunu söyler', () => {
    // Yatay telefon, 320 piksel. Klavye 180 piksel: 140 piksel kalır.
    expect(olc(140, 0, 1, 320)).toEqual({ pay: 180, kisa: true });
    // Dik telefon, 480 piksel. Klavye 220 piksel: 260 piksel kalır, başlık ve alt alan sığar.
    expect(olc(260).kisa).toBe(false);
    // Klavye yokken ekran kısa sayılmaz.
    expect(olc(320, 0, 1, 320).kisa).toBe(false);
  });
});

describe('gorunenAlaniIzle', () => {
  const asil = Object.getOwnPropertyDescriptor(window, 'visualViewport');

  afterEach(() => {
    if (asil) Object.defineProperty(window, 'visualViewport', asil);
    else Reflect.deleteProperty(window, 'visualViewport');
    document.body.replaceChildren();
  });

  function sahteAlan(yukseklik: number) {
    const alan = Object.assign(new EventTarget(), {
      height: yukseklik,
      offsetTop: 0,
      scale: 1,
    });
    Object.defineProperty(window, 'visualViewport', { value: alan, configurable: true });
    return alan;
  }

  function altSayfaEkle(): HTMLElement {
    const sayfa = document.createElement('div');
    sayfa.className = 'ant-drawer ant-drawer-bottom';
    document.body.append(sayfa);
    return sayfa;
  }

  it('payı yalnız alt sayfaya yazar, belgenin köküne yazmaz', () => {
    const alan = sahteAlan(window.innerHeight);
    const sayfa = altSayfaEkle();
    const durdur = gorunenAlaniIzle([document.documentElement]);
    alan.height = window.innerHeight - 300;
    alan.dispatchEvent(new Event('resize'));
    expect(sayfa.style.getPropertyValue(KLAVYE_PAYI_DEGISKENI)).toBe('300px');
    // Kökte miras alınan değişken her değiştiğinde bütün sayfanın stili yeniden hesaplanır.
    expect(document.documentElement.style.getPropertyValue(KLAVYE_PAYI_DEGISKENI)).toBe('');
    durdur();
    expect(sayfa.style.getPropertyValue(KLAVYE_PAYI_DEGISKENI)).toBe('');
  });

  it('yuvarlanmış değer değişmedikçe yeniden yazmaz', () => {
    const alan = sahteAlan(window.innerHeight);
    const sayfa = altSayfaEkle();
    let yazma = 0;
    const asilYaz = sayfa.style.setProperty.bind(sayfa.style);
    sayfa.style.setProperty = (...girdi: Parameters<CSSStyleDeclaration['setProperty']>) => {
      yazma += 1;
      asilYaz(...girdi);
    };
    const durdur = gorunenAlaniIzle([document.documentElement]);
    alan.height = window.innerHeight - 300;
    alan.dispatchEvent(new Event('resize'));
    const ilk = yazma;
    expect(ilk).toBeGreaterThan(0);
    // Görünen alan yarım pikselden az oynadı: yuvarlanmış pay aynıdır.
    alan.height = window.innerHeight - 300.3;
    alan.dispatchEvent(new Event('resize'));
    alan.dispatchEvent(new Event('scroll'));
    expect(yazma).toBe(ilk);
    alan.offsetTop = 100;
    alan.dispatchEvent(new Event('scroll'));
    expect(yazma).toBe(ilk + 1);
    expect(sayfa.style.getPropertyValue(KLAVYE_PAYI_DEGISKENI)).toBe('200px');
    durdur();
  });

  it('klavye açıkken sonradan açılan alt sayfa da payı alır', () => {
    const alan = sahteAlan(window.innerHeight);
    const durdur = gorunenAlaniIzle([document.documentElement]);
    alan.height = window.innerHeight - 300;
    alan.dispatchEvent(new Event('resize'));
    const sayfa = altSayfaEkle();
    const alanKutusu = document.createElement('input');
    sayfa.append(alanKutusu);
    alanKutusu.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(sayfa.style.getPropertyValue(KLAVYE_PAYI_DEGISKENI)).toBe('300px');
    durdur();
  });

  it('kalan alan kısaysa alt sayfayı işaretler, klavye kapanınca işareti kaldırır', () => {
    const alan = sahteAlan(window.innerHeight);
    const sayfa = altSayfaEkle();
    const durdur = gorunenAlaniIzle([document.documentElement]);
    alan.height = 140;
    alan.dispatchEvent(new Event('resize'));
    expect(sayfa.getAttribute(KISA_ALAN_OZNITELIGI)).toBe('kisa');
    alan.height = window.innerHeight;
    alan.dispatchEvent(new Event('resize'));
    expect(sayfa.hasAttribute(KISA_ALAN_OZNITELIGI)).toBe(false);
    expect(sayfa.style.getPropertyValue(KLAVYE_PAYI_DEGISKENI)).toBe('0px');
    durdur();
  });

  it('tarayıcı görünen alanı bildirmiyorsa hiçbir şey yazmaz', () => {
    Object.defineProperty(window, 'visualViewport', { value: null, configurable: true });
    const sayfa = altSayfaEkle();
    const durdur = gorunenAlaniIzle([document.documentElement]);
    expect(sayfa.style.getPropertyValue(KLAVYE_PAYI_DEGISKENI)).toBe('');
    durdur();
  });
});
