import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Gecis } from './Gecis';

/**
 * Kabul cümlesi: İçeriğin kimliği değişince eski içerik hemen gider, yeni içerik hemen gelir.
 * Ekranda hiçbir zaman iki içerik birden durmaz. Hareket yalnız yeni içeriğin kısa girişidir.
 */
function Kart({ ad }: { ad: string }) {
  return (
    <article>
      <h2>{ad}</h2>
      <button type="button">Onaylayın</button>
    </article>
  );
}

function kap(): HTMLElement {
  return document.querySelector('[data-katalog="gecis"]') as HTMLElement;
}

const asilBoyutIzleyici = window.ResizeObserver;

/** Tarayıcının boyut bildirimini elle verir. jsdom yerleşim hesaplamaz. */
function boyutIzleyicisiKur(): { bildir: () => void } {
  let geriCagri: (() => void) | undefined;
  window.ResizeObserver = class {
    constructor(geri: () => void) {
      geriCagri = geri;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  return { bildir: () => geriCagri?.() };
}

/** Tarayıcıdaki giriş animasyonunu taklit eder. jsdom stil dosyası yüklemez. */
function girisAnimasyonunuAc() {
  const asil = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((oge, sozde) => {
    const stil = asil(oge, sozde);
    const giriyor = oge.getAttribute('data-gecis') === 'belir';
    return new Proxy(stil, {
      get: (hedef, ad) => {
        if (ad === 'animationName') return giriyor ? 'spBelir' : 'none';
        if (ad === 'animationDuration') return giriyor ? '0.16s' : '0s';
        const deger: unknown = Reflect.get(hedef, ad);
        return typeof deger === 'function' ? deger.bind(hedef) : deger;
      },
    });
  });
}

/**
 * Animasyonun bitiş olayını yollar. jsdom `animation` stilini tanımaz.
 * React bu yüzden olayı önekli adıyla dinler. İki ad da yollanır.
 */
function animasyonuBitir(oge: Element) {
  fireEvent.animationEnd(oge);
  fireEvent(oge, new Event('webkitAnimationEnd', { bubbles: true }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.ResizeObserver = asilBoyutIzleyici;
});

describe('Gecis', () => {
  it('ilk çizimde hareket işareti koymaz', () => {
    render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    expect(kap().children).toHaveLength(1);
    expect(kap().querySelector('[data-gecis]')).toBeNull();
  });

  it('kimlik değişince eski içerik hemen gider ve yalnız yeni içerik kalır', () => {
    vi.useFakeTimers();
    girisAnimasyonunuAc();
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    rerender(
      <Gecis anahtar="b">
        <Kart ad="B kararı" />
      </Gecis>,
    );
    // Zaman ilerlemeden bakılır. Anlam hemen güncellenir, hareketi beklemez.
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('heading')).toHaveTextContent('B kararı');
    expect(screen.getAllByRole('button', { name: 'Onaylayın' })).toHaveLength(1);
    expect(screen.queryByText('A kararı')).toBeNull();
    expect(kap().children).toHaveLength(1);
    expect(kap().querySelector('[inert], [aria-hidden="true"]')).toBeNull();
    expect(kap().firstElementChild).toHaveAttribute('data-gecis', 'belir');
    // Parça zamanlayıcı kurmaz. Sırada bekleyen iş yoktur.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('hızlı art arda değişimde son kimlik hemen kazanır ve sıra oluşmaz', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    for (const ad of ['b', 'c', 'a', 'd']) {
      rerender(
        <Gecis anahtar={ad}>
          <Kart ad={`${ad.toUpperCase()} kararı`} />
        </Gecis>,
      );
      expect(kap().children).toHaveLength(1);
      expect(screen.getAllByRole('heading')).toHaveLength(1);
    }
    expect(screen.getByRole('heading')).toHaveTextContent('D kararı');
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('heading')).toHaveTextContent('D kararı');
    expect(kap().children).toHaveLength(1);
  });

  it('kimlik aynı kalırsa içerik yeniden kurulmaz ve odak yerinde kalır', () => {
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    const dugme = screen.getByRole('button', { name: 'Onaylayın' });
    dugme.focus();
    rerender(
      <Gecis anahtar="a">
        <Kart ad="A kararı (güncel)" />
      </Gecis>,
    );
    expect(screen.getByRole('button', { name: 'Onaylayın' })).toBe(dugme);
    expect(document.activeElement).toBe(dugme);
    expect(kap().querySelector('[data-gecis]')).toBeNull();
  });

  it('sabit kabın sınıfını taşır. Yüzey bu kapta durur ve içerik değişince kıpırdamaz', () => {
    const { rerender } = render(
      <Gecis anahtar="a" className="yuzey">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    const ilkKap = kap();
    expect(ilkKap).toHaveClass('yuzey');
    rerender(
      <Gecis anahtar="b" className="yuzey">
        <Kart ad="B kararı" />
      </Gecis>,
    );
    expect(kap()).toBe(ilkKap);
  });

  it('yeni içerik yükleniyorsa kap eski yüksekliğini tutar ve içerik gelince bırakır', async () => {
    const boyut = boyutIzleyicisiKur();
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    const oge = kap();
    Object.defineProperty(oge, 'offsetHeight', { configurable: true, value: 480 });
    act(() => boyut.bildir());

    rerender(
      <Gecis anahtar="b">
        <div role="status" aria-busy="true">
          Yükleniyor
        </div>
      </Gecis>,
    );
    // Sayfa kısalıp uzamasın diye yer tutulur. Böylece kaydırma yeri ve tıklanan öğe oynamaz.
    expect(oge.style.minBlockSize).toBe('480px');
    expect(screen.getByRole('status')).toHaveTextContent('Yükleniyor');

    rerender(
      <Gecis anahtar="b">
        <Kart ad="B kararı" />
      </Gecis>,
    );
    await waitFor(() => expect(oge.style.minBlockSize).toBe(''));
  });

  it('yeni içerik hazırsa kap yer tutmaz', () => {
    const boyut = boyutIzleyicisiKur();
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    const oge = kap();
    Object.defineProperty(oge, 'offsetHeight', { configurable: true, value: 480 });
    act(() => boyut.bildir());
    rerender(
      <Gecis anahtar="b">
        <Kart ad="B kararı" />
      </Gecis>,
    );
    expect(oge.style.minBlockSize).toBe('');
  });

  it('giriş bitince hareket işareti kalkar. Gizlenip yeniden görünen içerik girişi tekrar oynamaz', () => {
    // İnceleme bulgusu: işaret öğede kalıyordu. Üst öğe display:none'dan dönünce animasyon yeniden oynuyordu.
    girisAnimasyonunuAc();
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    rerender(
      <Gecis anahtar="b">
        <Kart ad="B kararı" />
      </Gecis>,
    );
    const icerik = kap().firstElementChild as HTMLElement;
    expect(icerik).toHaveAttribute('data-gecis', 'belir');
    // İçteki bir öğenin animasyonu işareti kaldırmaz.
    animasyonuBitir(screen.getByRole('heading'));
    expect(icerik).toHaveAttribute('data-gecis', 'belir');
    animasyonuBitir(icerik);
    expect(icerik).not.toHaveAttribute('data-gecis');
    // Aynı içerik yeniden çizilince işaret geri gelmez.
    rerender(
      <Gecis anahtar="b">
        <Kart ad="B kararı (güncel)" />
      </Gecis>,
    );
    expect(kap().firstElementChild).not.toHaveAttribute('data-gecis');
  });

  it('animasyon yoksa (az hareket tercihi) hareket işareti hiç kalmaz', () => {
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    rerender(
      <Gecis anahtar="b">
        <Kart ad="B kararı" />
      </Gecis>,
    );
    expect(kap().firstElementChild).not.toHaveAttribute('data-gecis');
  });

  it('yer tutulurken içerik uzarsa saklanan yükseklik de güncellenir', () => {
    const boyut = boyutIzleyicisiKur();
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    const oge = kap();
    Object.defineProperty(oge, 'offsetHeight', { configurable: true, value: 300 });
    act(() => boyut.bildir());
    const yukleniyor = (
      <div role="status" aria-busy="true">
        Yükleniyor
      </div>
    );
    rerender(<Gecis anahtar="b">{yukleniyor}</Gecis>);
    expect(oge.style.minBlockSize).toBe('300px');
    // Yer tutulurken kap uzar (örneğin iskelet eski içerikten uzundur).
    Object.defineProperty(oge, 'offsetHeight', { configurable: true, value: 520 });
    act(() => boyut.bildir());
    rerender(<Gecis anahtar="c">{yukleniyor}</Gecis>);
    // İkinci değişim eski 300 pikseli değil, ekrandaki 520 pikseli tutar.
    expect(oge.style.minBlockSize).toBe('520px');
  });

  it('içeriğin derinindeki meşgul parça yeri tutmaz. Yalnız içeriğin kendisi yükleniyorsa yer tutulur', async () => {
    const boyut = boyutIzleyicisiKur();
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    const oge = kap();
    Object.defineProperty(oge, 'offsetHeight', { configurable: true, value: 480 });
    act(() => boyut.bildir());
    // İçerik hazırdır. İçindeki küçük bir liste kendi verisini bekler.
    rerender(
      <Gecis anahtar="b">
        <article>
          <h2>B kararı</h2>
          <ul aria-busy="true" aria-label="Geçmiş" />
        </article>
      </Gecis>,
    );
    expect(oge.style.minBlockSize).toBe('');

    // İçerik önce yükleniyor, sonra hazır. Hazır içeriğin derininde meşgul parça kalsa da yer bırakılır.
    rerender(
      <Gecis anahtar="c">
        <div role="status" aria-busy="true">
          Yükleniyor
        </div>
      </Gecis>,
    );
    expect(oge.style.minBlockSize).toBe('480px');
    rerender(
      <Gecis anahtar="c">
        <article>
          <h2>C kararı</h2>
          <ul aria-busy="true" aria-label="Geçmiş" />
        </article>
      </Gecis>,
    );
    await waitFor(() => expect(oge.style.minBlockSize).toBe(''));
  });

  it('odak değişen içeriğin içindeyse yeni içeriğin başlığına geçer, sessizce kaybolmaz', () => {
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    screen.getByRole('button', { name: 'Onaylayın' }).focus();
    rerender(
      <Gecis anahtar="b">
        <Kart ad="B kararı" />
      </Gecis>,
    );
    // Eski düğme ağaçtan çıktı. Odak gövdeye düşmez, yeni içeriğin başlığına geçer.
    const baslik = screen.getByRole('heading', { name: 'B kararı' });
    expect(document.activeElement).toBe(baslik);
    expect(baslik).toHaveAttribute('tabindex', '-1');
  });

  it('yeni içerikte başlık yoksa odak içeriğin kabına geçer', () => {
    const { rerender } = render(
      <Gecis anahtar="a">
        <Kart ad="A kararı" />
      </Gecis>,
    );
    screen.getByRole('button', { name: 'Onaylayın' }).focus();
    rerender(
      <Gecis anahtar="b">
        <p>Bir karar seçin.</p>
      </Gecis>,
    );
    expect(document.activeElement).toBe(kap().firstElementChild);
  });

  it('odak dışarıdaki düğmedeyse yerinde kalır', () => {
    const { rerender } = render(
      <>
        <button type="button">Listedeki karar</button>
        <Gecis anahtar="a">
          <Kart ad="A kararı" />
        </Gecis>
      </>,
    );
    const tetik = screen.getByRole('button', { name: 'Listedeki karar' });
    tetik.focus();
    rerender(
      <>
        <button type="button">Listedeki karar</button>
        <Gecis anahtar="b">
          <Kart ad="B kararı" />
        </Gecis>
      </>,
    );
    expect(document.activeElement).toBe(tetik);
    expect(screen.getByRole('heading', { name: 'B kararı' })).not.toHaveAttribute('tabindex');
  });
});
