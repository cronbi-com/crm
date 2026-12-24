import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dogalGenislik, sarmaKarari, SARMA_PAYI, useSarma } from './useSarma';

/**
 * Kabul cümlesi: Şerit kabına sığmazsa alt satıra geçer ve sınırda gidip gelmez.
 * jsdom yerleşim yapmaz. Bu yüzden ölçüler elle verilir:
 * - Seçeneğin doğal genişliği `data-dogal` özniteliğinden okunur (metnin gerçek genişliği).
 * - Kabın genişliği `clientWidth` ile verilir.
 */
describe('sarmaKarari', () => {
  it('sığmayan şeridi sarar, sığanı sarmaz', () => {
    expect(sarmaKarari(false, 372, 288)).toBe(true);
    expect(sarmaKarari(false, 261, 288)).toBe(false);
  });

  it('sınırda gidip gelmez: sarılı şerit ancak rahat sığınca açılır', () => {
    // Doğal genişlik 288, kap 288. Şerit sarılı değilse sarılmaz.
    expect(sarmaKarari(false, 288, 288)).toBe(false);
    // Sarılıysa, kap yalnız birkaç piksel genişledi diye açılmaz.
    expect(sarmaKarari(true, 288, 288)).toBe(true);
    expect(sarmaKarari(true, 288, 288 + SARMA_PAYI - 1)).toBe(true);
    expect(sarmaKarari(true, 288, 288 + SARMA_PAYI)).toBe(false);
  });

  it('yuvarlama farkını sığmama saymaz', () => {
    // Kap şeridin kendisi kadardır: metin 263,66 piksel, kabın genişliği 264 ya da 263 okunur.
    expect(sarmaKarari(false, 263.66, 264)).toBe(false);
    expect(sarmaKarari(false, 263.66, 263)).toBe(false);
    expect(sarmaKarari(false, 265.2, 264)).toBe(true);
  });

  it('ölçülemeyen şeritte eski kararı korur', () => {
    expect(sarmaKarari(true, 0, 288)).toBe(true);
    expect(sarmaKarari(false, 300, 0)).toBe(false);
  });
});

/** Öğenin içeriğinin doğal genişliği. Gerçek tarayıcıda bunu metnin kutusu verir. */
function icerikGenisligiVer() {
  const asil = Range.prototype.getBoundingClientRect;
  Range.prototype.getBoundingClientRect = function olc(this: Range) {
    const kap = this.commonAncestorContainer;
    const oge = kap instanceof Element ? kap : kap.parentElement;
    const genislik = Number(oge?.getAttribute('data-dogal') ?? 0);
    return { width: genislik, height: 20, top: 0, left: 0, right: genislik, bottom: 20 } as DOMRect;
  };
  return () => {
    Range.prototype.getBoundingClientRect = asil;
  };
}

function genislikVer(oge: Element, genislik: number): void {
  Object.defineProperty(oge, 'clientWidth', { configurable: true, value: genislik });
}

describe('dogalGenislik', () => {
  let geriAl: () => void;
  beforeEach(() => {
    geriAl = icerikGenisligiVer();
  });
  afterEach(() => geriAl());

  it('metnin genişliğini ölçer, esnemiş kutunun genişliğini ölçmez', () => {
    const kok = document.createElement('div');
    kok.innerHTML =
      '<label><div class="etiket" data-dogal="60" style="padding-left:16px;padding-right:16px">Hepsi</div></label>' +
      '<label><div class="etiket" data-dogal="80" style="padding-left:16px;padding-right:16px">Ödeme</div></label>';
    document.body.append(kok);
    // Blok kipinde kutular kabı eşit paylaşır. `scrollWidth` o zaman esnemiş genişliği verir.
    for (const etiket of Array.from(kok.querySelectorAll('.etiket'))) {
      Object.defineProperty(etiket, 'scrollWidth', { configurable: true, value: 400 });
    }
    expect(dogalGenislik(kok, '.etiket')).toBe(60 + 32 + 80 + 32);
    kok.remove();
  });

  it('dolgu taşıyan üst öğenin dolgusunu da ekler', () => {
    const kok = document.createElement('div');
    kok.innerHTML =
      '<div class="sekme" style="padding-left:12px;padding-right:12px"><div class="dugme" data-dogal="70">Özet</div></div>';
    document.body.append(kok);
    expect(dogalGenislik(kok, '.dugme', '.sekme')).toBe(70 + 24);
    kok.remove();
  });
});

interface SahteGozlemci {
  geriCagir: ResizeObserverCallback;
  izlenen: Element[];
  kapali: boolean;
}

describe('useSarma', () => {
  let geriAl: () => void;
  let gozlemciler: SahteGozlemci[];
  let yaziHazir: () => void;
  let asilGozlemci: typeof ResizeObserver;
  const asilFontlar = Object.getOwnPropertyDescriptor(document, 'fonts');

  beforeEach(() => {
    geriAl = icerikGenisligiVer();
    gozlemciler = [];
    class Sahte {
      kayit: SahteGozlemci;
      constructor(geriCagir: ResizeObserverCallback) {
        this.kayit = { geriCagir, izlenen: [], kapali: false };
        gozlemciler.push(this.kayit);
      }
      observe(oge: Element) {
        this.kayit.izlenen.push(oge);
      }
      unobserve() {}
      disconnect() {
        this.kayit.kapali = true;
      }
    }
    // Test kurulumu ResizeObserver'ı yazılabilir ama yeniden tanımlanamaz kurar. Değer atanır.
    asilGozlemci = window.ResizeObserver;
    window.ResizeObserver = Sahte as unknown as typeof ResizeObserver;
    const hazir = new Promise<void>((coz) => {
      yaziHazir = coz;
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: Object.assign(new EventTarget(), { ready: hazir }),
    });
  });

  afterEach(() => {
    geriAl();
    window.ResizeObserver = asilGozlemci;
    if (asilFontlar) Object.defineProperty(document, 'fonts', asilFontlar);
    else Reflect.deleteProperty(document, 'fonts');
    document.body.replaceChildren();
  });

  /** Kabı ve şeridi çizer. Seçenekler her çizimde yeni dizidir: gerçek sayfalar böyle yazar. */
  function Serit({ genislikler, etkin = true }: { genislikler: number[]; etkin?: boolean }) {
    const kok = useRef<HTMLDivElement>(null);
    const secenekler = genislikler.map((g, sira) => ({ g, sira }));
    const sarili = useSarma(() => kok.current, '.etiket', { etkin });
    return (
      <div data-testid="kap">
        <div ref={kok} data-testid="serit" data-sarili={sarili || undefined}>
          {secenekler.map((s) => (
            <span key={s.sira} className="etiket" data-dogal={s.g}>
              seçenek
            </span>
          ))}
        </div>
      </div>
    );
  }

  const olcumYap = () =>
    act(() => {
      for (const g of gozlemciler.filter((x) => !x.kapali)) {
        g.geriCagir([], g as unknown as ResizeObserver);
      }
    });

  it('seçenekler kaba sığmazsa sarar, kap genişleyince açar', () => {
    const { getByTestId } = render(<Serit genislikler={[120, 120, 120]} />);
    const kap = getByTestId('kap');
    genislikVer(kap, 288);
    olcumYap();
    expect(getByTestId('serit')).toHaveAttribute('data-sarili');
    genislikVer(kap, 480);
    olcumYap();
    expect(getByTestId('serit')).not.toHaveAttribute('data-sarili');
  });

  it('sınır genişlikte her ölçümde yön değiştirmez', () => {
    const { getByTestId } = render(<Serit genislikler={[100, 100, 90]} />);
    const kap = getByTestId('kap');
    const serit = getByTestId('serit');
    genislikVer(kap, 288);
    olcumYap();
    expect(serit).toHaveAttribute('data-sarili');
    const durumlar: boolean[] = [];
    // Sarılınca kap birkaç piksel oynar (kaydırma çubuğu, yuvarlama). Karar değişmez.
    for (const genislik of [291, 289, 292, 290, 293]) {
      genislikVer(kap, genislik);
      olcumYap();
      durumlar.push(serit.hasAttribute('data-sarili'));
    }
    expect(durumlar).toEqual([true, true, true, true, true]);
  });

  it('üst bileşen yeniden çizilince yeni gözlemci kurmaz', () => {
    const { rerender, getByTestId } = render(<Serit genislikler={[120, 120, 120]} />);
    genislikVer(getByTestId('kap'), 288);
    olcumYap();
    const ilk = gozlemciler.length;
    expect(ilk).toBe(1);
    // Aynı içerik, yeni dizi: örneğin sayfa bir tıklamada yeniden çizilir.
    for (let tur = 0; tur < 5; tur++) rerender(<Serit genislikler={[120, 120, 120]} />);
    expect(gozlemciler.length).toBe(ilk);
    expect(gozlemciler[0]?.kapali).toBe(false);
    expect(getByTestId('serit')).toHaveAttribute('data-sarili');
  });

  it('seçenekler değişince yeniden ölçer', async () => {
    const { rerender, getByTestId } = render(<Serit genislikler={[80, 80]} />);
    genislikVer(getByTestId('kap'), 288);
    olcumYap();
    expect(getByTestId('serit')).not.toHaveAttribute('data-sarili');
    // Yeni seçenek eklendi: şerit artık sığmıyor. Kabın boyu değişmedi.
    await act(async () => {
      rerender(<Serit genislikler={[80, 80, 80, 80]} />);
      await Promise.resolve();
    });
    expect(getByTestId('serit')).toHaveAttribute('data-sarili');
  });

  it('yazı tipi yüklenince yeniden ölçer', async () => {
    const { getByTestId } = render(<Serit genislikler={[90, 90, 90]} />);
    const serit = getByTestId('serit');
    genislikVer(getByTestId('kap'), 288);
    olcumYap();
    // Yedek yazı tipiyle şerit sığıyor.
    expect(serit).not.toHaveAttribute('data-sarili');
    // Roboto geldi: metin genişledi. Kabın boyu değişmedi, gözlemci çalışmadı.
    for (const etiket of Array.from(serit.querySelectorAll('.etiket'))) {
      etiket.setAttribute('data-dogal', '110');
    }
    await act(async () => {
      yaziHazir();
      await Promise.resolve();
    });
    expect(serit).toHaveAttribute('data-sarili');
  });

  it('etkin değilken sarmaz ve gözlemci kurmaz', () => {
    const { getByTestId } = render(<Serit genislikler={[200, 200]} etkin={false} />);
    genislikVer(getByTestId('kap'), 288);
    olcumYap();
    expect(gozlemciler.length).toBe(0);
    expect(getByTestId('serit')).not.toHaveAttribute('data-sarili');
  });
});
