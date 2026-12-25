import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { odakModunuBaslat, useKlavyeModu } from './odakModu';

const kok = () => document.documentElement;
const tus = (key: string, shiftKey = false) =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
const isaret = (tur: 'pointerdown' | 'touchstart') =>
  document.dispatchEvent(new Event(tur, { bubbles: true }));

let temizle: (() => void) | null = null;

afterEach(() => {
  temizle?.();
  temizle = null;
  kok().removeAttribute('data-klavye');
});

describe('odakModunuBaslat', () => {
  it('kapalı başlar', () => {
    kok().setAttribute('data-klavye', 'acik');
    temizle = odakModunuBaslat(document);
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('Tab modu açar', () => {
    temizle = odakModunuBaslat(document);
    tus('Tab');
    expect(kok()).toHaveAttribute('data-klavye', 'acik');
  });

  it('Shift+Tab modu açar', () => {
    temizle = odakModunuBaslat(document);
    tus('Tab', true);
    expect(kok()).toHaveAttribute('data-klavye', 'acik');
  });

  it.each(['ArrowDown', 'ArrowUp', 'Escape', 'a', 'Enter', ' '])('%s modu açmaz', (key) => {
    temizle = odakModunuBaslat(document);
    tus(key);
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('ok ve Escape açık modu kapatmaz', () => {
    temizle = odakModunuBaslat(document);
    tus('Tab');
    tus('ArrowDown');
    tus('Escape');
    expect(kok()).toHaveAttribute('data-klavye', 'acik');
  });

  it.each(['pointerdown', 'touchstart'] as const)('%s modu kapatır', (tur) => {
    temizle = odakModunuBaslat(document);
    tus('Tab');
    isaret(tur);
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('iki kez çağrılınca dinleyici çoğalmaz ve son temizlik kaldırır', () => {
    const birinci = odakModunuBaslat(document);
    const ikinci = odakModunuBaslat(document);
    birinci();
    tus('Tab');
    expect(kok()).toHaveAttribute('data-klavye', 'acik');
    ikinci();
    expect(kok()).not.toHaveAttribute('data-klavye');
    tus('Tab');
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('temizlik dinleyicileri kaldırır', () => {
    const kapat = odakModunuBaslat(document);
    kapat();
    tus('Tab');
    expect(kok()).not.toHaveAttribute('data-klavye');
  });

  it('odağı kaldırmaz', () => {
    const girdi = document.createElement('input');
    document.body.append(girdi);
    temizle = odakModunuBaslat(document);
    girdi.focus();
    tus('Tab');
    isaret('pointerdown');
    expect(document.activeElement).toBe(girdi);
    girdi.remove();
  });
});

describe('odaklanan öğeyi ekrana getirme', () => {
  // Tarayıcı kısmen görünen öğeyi her zaman kaydırmaz (WebKit, metin girdisi).
  // Çizgi öğenin altındadır. Öğe ekranın altına taşarsa çizgi görünmez.
  it('klavye modunda odaklanan öğeyi en yakın kenara getirir', () => {
    const birak = odakModunuBaslat(document);
    const dugme = document.createElement('button');
    document.body.append(dugme);
    const getir = vi.fn();
    dugme.scrollIntoView = getir;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    dugme.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(getir).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    dugme.remove();
    birak();
  });

  it('fare ya da dokunma ile odaklanan öğeyi kaydırmaz', () => {
    const birak = odakModunuBaslat(document);
    const dugme = document.createElement('button');
    document.body.append(dugme);
    const getir = vi.fn();
    dugme.scrollIntoView = getir;
    dugme.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(getir).not.toHaveBeenCalled();
    dugme.remove();
    birak();
    // Bağlantı bırakılınca dinleyici kalkar.
    document.documentElement.setAttribute('data-klavye', 'acik');
    dugme.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(getir).not.toHaveBeenCalled();
    document.documentElement.removeAttribute('data-klavye');
  });
});

describe('kaydırma payı', () => {
  /*
   * Kök `scroll-padding` yalnız odaklanan öğe ekrana getirilirken yazılıdır.
   * Pay kalıcı olursa çubuğun içindeki denetim her odak aldığında sayfa zıplar:
   * denetim payın içinde durur, tarayıcı onu dışarı taşımak ister ama çubuk sayfayla gelir.
   * Ölçüm: Chromium 400 pikselden 198 piksele, WebKit 400 pikselden 348 piksele kayıyordu.
   */
  function cubukEkle(yukseklik: number): HTMLElement {
    const cubuk = document.createElement('div');
    cubuk.setAttribute('data-kabuk-cubugu', 'ust');
    cubuk.style.position = 'sticky';
    cubuk.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: yukseklik,
        left: 0,
        right: 320,
        width: 320,
        height: yukseklik,
      }) as DOMRect;
    document.body.append(cubuk);
    return cubuk;
  }
  const tab = () =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

  it('pay öğe ekrana getirilirken yazılıdır ve bir sonraki görevde kalkar', () => {
    vi.useFakeTimers();
    const birak = odakModunuBaslat(document);
    const cubuk = cubukEkle(60);
    const dugme = document.createElement('button');
    document.body.append(dugme);
    let kaydirmaSirasinda = '';
    dugme.scrollIntoView = () => {
      kaydirmaSirasinda = kok().style.scrollPaddingTop;
    };
    tab();
    // Tab tuşu payı yazmaz: odağın nereye gideceği henüz bilinmez.
    expect(kok().style.scrollPaddingTop).toBe('');
    dugme.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(kaydirmaSirasinda).toBe('60px');
    // WebKit kendi kaydırmasını olaydan sonra yapar. Pay o kaydırma bitene kadar durur.
    expect(kok().style.scrollPaddingTop).toBe('60px');
    vi.runAllTimers();
    expect(kok().style.scrollPaddingTop).toBe('');
    dugme.remove();
    cubuk.remove();
    birak();
    vi.useRealTimers();
  });

  it('çubuğun içindeki denetim odak alınca pay yazılmaz, bekleyen pay hemen kalkar', () => {
    vi.useFakeTimers();
    const birak = odakModunuBaslat(document);
    const cubuk = cubukEkle(60);
    const sayfaDugmesi = document.createElement('button');
    document.body.append(sayfaDugmesi);
    sayfaDugmesi.scrollIntoView = () => undefined;
    const dugme = document.createElement('button');
    cubuk.append(dugme);
    const getir = vi.fn();
    dugme.scrollIntoView = getir;
    tab();
    // Önce sayfadaki bir öğe odak alır: pay yazılır ve kalkmayı bekler.
    sayfaDugmesi.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(kok().style.scrollPaddingTop).toBe('60px');
    // Hemen ardından çubuktaki denetim odak alır. Pay o anda kalkar, zamanlayıcı beklenmez.
    dugme.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(getir).not.toHaveBeenCalled();
    expect(kok().style.scrollPaddingTop).toBe('');
    vi.runAllTimers();
    expect(kok().style.scrollPaddingTop).toBe('');
    sayfaDugmesi.remove();
    cubuk.remove();
    birak();
    vi.useRealTimers();
  });

  it('ekran dönünce pay eski boyda kalmaz: her odakta yeniden ölçülür', () => {
    const birak = odakModunuBaslat(document);
    const cubuk = cubukEkle(60);
    const dugme = document.createElement('button');
    document.body.append(dugme);
    const olculen: string[] = [];
    dugme.scrollIntoView = () => {
      olculen.push(kok().style.scrollPaddingTop);
    };
    tab();
    dugme.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    // Telefon yatay döndü: çubuk inceldi.
    cubuk.getBoundingClientRect = () =>
      ({ top: 0, bottom: 44, left: 0, right: 480, width: 480, height: 44 }) as DOMRect;
    dugme.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(olculen).toEqual(['60px', '44px']);
    dugme.remove();
    cubuk.remove();
    birak();
  });

  it('bağlantı bırakılınca köke yazdığı pay kalmaz', () => {
    const birak = odakModunuBaslat(document);
    const cubuk = cubukEkle(60);
    const dugme = document.createElement('button');
    document.body.append(dugme);
    dugme.scrollIntoView = () => undefined;
    tab();
    dugme.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(kok().style.scrollPaddingTop).toBe('60px');
    birak();
    expect(kok().style.scrollPaddingTop).toBe('');
    dugme.remove();
    cubuk.remove();
  });
});

describe('panelin içinde çalışan modül', () => {
  it('panelin kendi öğesini kaydırmaz, modülün öğesini kaydırır', () => {
    // Modül panelin belgesinde çalışır. Panelin öğeleri bizim değildir.
    const birak = odakModunuBaslat(document);
    const modul = document.createElement('div');
    modul.className = 'sp-crm-modulu';
    const icerideki = document.createElement('button');
    modul.append(icerideki);
    const paneldeki = document.createElement('button');
    document.body.append(modul, paneldeki);
    const iceriGetir = vi.fn();
    const panelGetir = vi.fn();
    icerideki.scrollIntoView = iceriGetir;
    paneldeki.scrollIntoView = panelGetir;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    paneldeki.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    icerideki.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(panelGetir).not.toHaveBeenCalled();
    expect(iceriGetir).toHaveBeenCalledTimes(1);
    modul.remove();
    paneldeki.remove();
    birak();
  });
});

describe('useKlavyeModu', () => {
  it('mod değişince yeni değeri verir', () => {
    temizle = odakModunuBaslat(document);
    const { result } = renderHook(() => useKlavyeModu());
    expect(result.current).toBe(false);
    act(() => tus('Tab'));
    expect(result.current).toBe(true);
    act(() => isaret('pointerdown'));
    expect(result.current).toBe(false);
  });
});

describe('tıklanan düğmenin odağı', () => {
  /** Safari tıklanan düğmeye odak vermez. jsdom da kendiliğinden vermez. */
  function tikla(dugme: Element) {
    dugme.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    dugme.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }

  function oge(secici: string): HTMLElement {
    const bulunan = document.querySelector<HTMLElement>(secici);
    if (!bulunan) throw new Error(`${secici} bulunamadı`);
    return bulunan;
  }

  it('düğme tıklama işlenmeden önce odağı alır', () => {
    document.body.innerHTML = '<main tabindex="-1"><button><span>Aç</span></button></main>';
    const birak = odakModunuBaslat();
    const dugme = oge('button');
    let islerkenOdak: Element | null = null;
    dugme.addEventListener('click', () => (islerkenOdak = document.activeElement));
    tikla(oge('span'));
    expect(islerkenOdak).toBe(dugme);
    birak();
  });

  it('basmayı kendisi yöneten düğme odağı yazı kutusundan almaz', () => {
    document.body.innerHTML = '<input /><button>Temizle</button>';
    const birak = odakModunuBaslat();
    const dugme = oge('button');
    dugme.addEventListener('mousedown', (olay) => olay.preventDefault());
    const kutu = oge('input');
    kutu.focus();
    tikla(dugme);
    expect(document.activeElement).toBe(kutu);
    birak();
  });

  it('panelin kendi düğmesine dokunmaz', () => {
    document.body.innerHTML = '<button>Panel</button><div class="sp-crm-modulu"></div>';
    const birak = odakModunuBaslat();
    tikla(oge('button'));
    expect(document.activeElement).toBe(document.body);
    birak();
  });
});
