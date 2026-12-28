import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TemaKaynagi, TemaModu } from '@/tasarim';

const KAPALI = 'Sohbet şu anda kullanılamıyor. Birkaç dakika sonra yeniden deneyin.';
const AYAR_EKSIK =
  'Sohbet bu sitede henüz kurulmadı. Sistem yöneticisi “SP Sohbet Ayarlari” kaydını doldurur.';
const SITE_YONETICISI = 'Bu hesapla sohbete girilmez. Kendi hesabınızla girin.';

type Pencere = { CronbiSohbet?: unknown };

/** Testin elle değiştirdiği tema kaynağı. */
function elleTemaKaynagi(ilk: TemaModu) {
  let mod = ilk;
  const dinleyenler = new Set<() => void>();
  const kaynak: TemaKaynagi = {
    oku: () => mod,
    aboneOl(bildir) {
      dinleyenler.add(bildir);
      return () => dinleyenler.delete(bildir);
    },
  };
  return {
    kaynak,
    degistir(yeni: TemaModu) {
      mod = yeni;
      dinleyenler.forEach((bildir) => bildir());
    },
  };
}

/** Sunucunun kod yanıtını taklit eder. `null` verilirse uç 404 döner. */
function kodUcu(govde: { kod: string; adres?: string } | null) {
  const istekler: Request[] = [];
  vi.stubGlobal('fetch', async (istek: Request) => {
    istekler.push(istek);
    return govde ? Response.json(govde) : new Response(null, { status: 404 });
  });
  return istekler;
}

/** Kod ucu reddeder ve hata gövdesi döner. */
function kodUcuReddi(durum: number, kod: string) {
  const istekler: Request[] = [];
  vi.stubGlobal('fetch', async (istek: Request) => {
    istekler.push(istek);
    return Response.json({ kod, mesaj: 'sunucunun yazısı' }, { status: durum });
  });
  return istekler;
}

/** Sayfa ortam değişkenlerini yüklenirken okur. Bu yüzden her test modülleri yeniden yükler. */
async function sayfayiCiz(ilkTema: TemaModu = 'aydinlik', container?: HTMLElement) {
  vi.resetModules();
  vi.stubEnv('VITE_SOHBET_ADRESI', '');
  vi.stubEnv('VITE_SOHBET_KOD_UCU', '');
  const { TasarimSaglayici } = await import('@/tasarim');
  const { csrfAyarla } = await import('@/baglanti/api/istemci');
  csrfAyarla(() => 'belirtec-1');
  const { default: SohbetSayfasi } = await import('./index');
  const tema = elleTemaKaynagi(ilkTema);
  render(
    <TasarimSaglayici temaKaynagi={tema.kaynak}>
      <SohbetSayfasi adresKimligi="sohbet" />
    </TasarimSaglayici>,
    { container },
  );
  return tema;
}

type Secenekler = { tema: string; sohbetAdresi: string; kodAl: () => Promise<string | null> };
const secenekleri = (bagla: { mock: { calls: unknown[][] } }) =>
  bagla.mock.calls[0]?.[1] as Secenekler;

describe('SohbetSayfasi', () => {
  beforeEach(() => {
    delete (window as unknown as Pencere).CronbiSohbet;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    delete (window as unknown as Pencere).CronbiSohbet;
  });

  it('gömülü derlemede sohbet dosyalarını sayfanın değil modülün klasöründen yükler', async () => {
    vi.stubEnv('BASE_URL', './');
    vi.stubEnv('VITE_SOHBET_KLASORU', 'sohbet-modul-abc/');
    kodUcu({ kod: 'kod-1', adres: 'https://chat.ornek.test' });
    await sayfayiCiz();
    const betik = await waitFor(() => {
      const oge = document.querySelector<HTMLScriptElement>(
        'script[src*="sohbet-modul-abc/kayit.js"]',
      );
      if (!oge) throw new Error('betik yok');
      return oge;
    });
    expect(betik.src.startsWith(window.location.origin)).toBe(false);
    betik.remove();
  });

  it('panelin alt çubuğunun yerini sohbetin yüksekliğinden düşer', async () => {
    kodUcu({ kod: 'kod-1', adres: 'https://chat.ornek.test' });
    // Panelde pencere değil, içerik kolonu kayar. Kolonun kaydırma payı alt çubuğun yeridir.
    const kolon = document.createElement('div');
    kolon.style.overflowY = 'auto';
    Object.defineProperty(kolon.style, 'scrollPaddingBottom', { value: '72px' });
    const stil = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((oge, sozde) =>
      oge === kolon ? kolon.style : stil(oge, sozde),
    );
    Object.defineProperty(kolon, 'scrollTop', { value: 40 });
    document.body.append(kolon);
    await sayfayiCiz('aydinlik', kolon);
    const kap = await waitFor(() => {
      const oge = kolon.querySelector<HTMLElement>('[data-telefon]');
      if (!oge) throw new Error('kap yok');
      return oge;
    });
    expect(kap.style.getPropertyValue('--sohbet-alt')).toBe('72px');
    expect(kap.style.getPropertyValue('--sohbet-ust')).toBe('40px');
    vi.mocked(window.getComputedStyle).mockRestore();
    kolon.remove();
    document.querySelectorAll('script[src*="sohbet-modul"]').forEach((betik) => betik.remove());
  });

  it('sunucu kod vermezse yalın bir cümle yazar ve modülü yüklemez', async () => {
    kodUcu(null);
    await sayfayiCiz();
    expect(await screen.findByText(KAPALI)).toBeInTheDocument();
    expect(document.querySelector('script[src*="sohbet-modul"]')).toBeNull();
  });

  it('site yöneticisine nedeni yazar ve yeniden deneme düğmesi vermez', async () => {
    kodUcuReddi(403, 'site-yoneticisi');
    await sayfayiCiz();
    expect(await screen.findByText(SITE_YONETICISI)).toHaveAttribute('role', 'status');
    expect(screen.queryByText(KAPALI)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Yeniden deneyin' })).toBeNull();
    expect(document.querySelector('script[src*="sohbet-modul"]')).toBeNull();
  });

  it('ayar eksikse nedeni yazar ve yeniden deneme düğmesini bırakır', async () => {
    kodUcuReddi(403, 'ayar-eksik');
    await sayfayiCiz();
    expect(await screen.findByText(AYAR_EKSIK)).toHaveAttribute('role', 'status');
    expect(screen.queryByText(KAPALI)).toBeNull();
    expect(screen.getByRole('button', { name: 'Yeniden deneyin' })).toBeInTheDocument();
  });

  it('başka bir 403 yanıtında genel cümle ve düğme kalır', async () => {
    kodUcuReddi(403, 'yetki-yok');
    await sayfayiCiz();
    expect(await screen.findByText(KAPALI)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yeniden deneyin' })).toBeInTheDocument();
  });

  it('sohbet açılamazsa düğmeyle yeniden denenir ve açılınca düğme kalkar', async () => {
    kodUcu(null);
    const bagla = vi.fn<(...girdiler: unknown[]) => unknown>(() => ({
      kaldir: vi.fn(),
      temaAyarla: vi.fn(),
    }));
    (window as unknown as Pencere).CronbiSohbet = { sohbetModulunuBagla: bagla };
    await sayfayiCiz();
    const dugme = await screen.findByRole('button', { name: 'Yeniden deneyin' });
    expect(bagla).not.toHaveBeenCalled();
    kodUcu({ kod: 'kod-2', adres: 'https://chat.ornek.test' });
    await userEvent.click(dugme);
    await waitFor(() => expect(bagla).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('button', { name: 'Yeniden deneyin' })).toBeNull();
  });

  it('sunucu adresi vermezse ya da adres yanlışsa sohbeti açmaz', async () => {
    kodUcu({ kod: 'kod-1', adres: 'javascript:alert(1)' });
    await sayfayiCiz();
    expect(await screen.findByText(KAPALI)).toBeInTheDocument();
  });

  it('adresi ve kodu sunucudan alır, isteğe CSRF belirtecini ekler', async () => {
    const istekler = kodUcu({ kod: 'kod-1', adres: 'https://chat.ornek.test/raven' });
    const bagla = vi.fn<(...girdiler: unknown[]) => unknown>(() => ({
      kaldir: vi.fn(),
      temaAyarla: vi.fn(),
    }));
    (window as unknown as Pencere).CronbiSohbet = { sohbetModulunuBagla: bagla };
    await sayfayiCiz();
    await waitFor(() => expect(bagla).toHaveBeenCalledTimes(1));
    expect(istekler[0]?.method).toBe('POST');
    expect(new URL(istekler[0]?.url ?? '').pathname).toBe('/api/v1/sohbet/kod');
    expect(istekler[0]?.headers.get('X-Frappe-CSRF-Token')).toBe('belirtec-1');
    expect(secenekleri(bagla).sohbetAdresi).toBe('https://chat.ornek.test');
    // İlk kod yeniden istenmez. Sonraki istek yeni kod getirir.
    expect(await secenekleri(bagla).kodAl()).toBe('kod-1');
    expect(istekler).toHaveLength(1);
    await secenekleri(bagla).kodAl();
    expect(istekler).toHaveLength(2);
  });

  it('modülü panelin temasıyla bağlar ve tema değişince yeniden bağlamadan bildirir', async () => {
    kodUcu({ kod: 'kod-1', adres: 'https://chat.ornek.test' });
    const temaAyarla = vi.fn();
    const bagla = vi.fn<(...girdiler: unknown[]) => unknown>(() => ({
      kaldir: vi.fn(),
      temaAyarla,
    }));
    (window as unknown as Pencere).CronbiSohbet = { sohbetModulunuBagla: bagla };
    const tema = await sayfayiCiz('aydinlik');
    await waitFor(() => expect(bagla).toHaveBeenCalledTimes(1));
    expect(secenekleri(bagla).tema).toBe('acik');
    act(() => tema.degistir('karanlik'));
    await waitFor(() => expect(temaAyarla).toHaveBeenLastCalledWith('koyu'));
    expect(bagla).toHaveBeenCalledTimes(1);
  });

  describe('sohbet açıkken yeni kod istemek', () => {
    async function acikSohbet() {
      kodUcu({ kod: 'kod-1', adres: 'https://chat.ornek.test' });
      const bagla = vi.fn<(...girdiler: unknown[]) => unknown>(() => ({
        kaldir: vi.fn(),
        temaAyarla: vi.fn(),
      }));
      (window as unknown as Pencere).CronbiSohbet = { sohbetModulunuBagla: bagla };
      await sayfayiCiz();
      await waitFor(() => expect(bagla).toHaveBeenCalledTimes(1));
      const { kodAl } = secenekleri(bagla);
      await kodAl();
      return kodAl;
    }

    it('ağ kesilirse izin kalkmış gibi `null` dönmez, hatayı modüle bırakır', async () => {
      const kodAl = await acikSohbet();
      vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
      await expect(kodAl()).rejects.toBeInstanceOf(TypeError);
    });

    it.each([429, 500, 503])('sunucu %i dönerse durumu taşıyan hata fırlatır', async (durum) => {
      const kodAl = await acikSohbet();
      vi.stubGlobal('fetch', async () => new Response(null, { status: durum }));
      await expect(kodAl()).rejects.toMatchObject({ durum });
    });

    it.each([
      ['bakım sayfası', '<html></html>'],
      ['boş gövde', '{}'],
    ])('200 yanıtında kod yerine %s gelirse sohbeti kapatmaz', async (_ad, govde) => {
      const kodAl = await acikSohbet();
      vi.stubGlobal('fetch', async () => new Response(govde, { status: 200 }));
      await expect(kodAl()).rejects.toMatchObject({ durum: 502 });
    });

    it('sunucu hiç yanıt vermezse beklemeyi bırakır', async () => {
      const kodAl = await acikSohbet();
      vi.stubGlobal('fetch', () => new Promise(() => {}));
      vi.useFakeTimers();
      try {
        const sonuc = expect(kodAl()).rejects.toMatchObject({ name: 'TimeoutError' });
        await vi.advanceTimersByTimeAsync(15_000);
        await sonuc;
      } finally {
        vi.useRealTimers();
      }
    }, 3_000);

    it('403 yanıtı okunamıyorsa izin kalkmış saymaz', async () => {
      const kodAl = await acikSohbet();
      vi.stubGlobal('fetch', async () => new Response('<html></html>', { status: 403 }));
      await expect(kodAl()).rejects.toMatchObject({ durum: 502 });
    });

    it('yanıtın gövdesi yarıda kalırsa beklemeyi bırakır', async () => {
      const kodAl = await acikSohbet();
      vi.stubGlobal('fetch', async () => new Response(new ReadableStream(), { status: 200 }));
      vi.useFakeTimers();
      try {
        const sonuc = expect(kodAl()).rejects.toMatchObject({ name: 'TimeoutError' });
        await vi.advanceTimersByTimeAsync(15_000);
        await sonuc;
      } finally {
        vi.useRealTimers();
      }
    }, 3_000);

    it.each([401, 403, 404])('sunucu %i dönerse `null` verir ve sohbet kapanır', async (durum) => {
      const kodAl = await acikSohbet();
      vi.stubGlobal('fetch', async () => Response.json({ kod: 'yetki-yok' }, { status: durum }));
      await expect(kodAl()).resolves.toBeNull();
    });
  });

  describe('kapanan sohbet', () => {
    const DAKIKA = 60_000;
    beforeEach(() => {
      vi.useFakeTimers({
        shouldAdvanceTime: true,
        toFake: ['setInterval', 'clearInterval', 'Date'],
      });
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });
    const gorunur = (deger: boolean) => vi.spyOn(document, 'hidden', 'get').mockReturnValue(!deger);

    it('kişiye izin verilince sayfa yenilenmeden açılır', async () => {
      kodUcu(null);
      const bagla = vi.fn<(...girdiler: unknown[]) => unknown>(() => ({
        kaldir: vi.fn(),
        temaAyarla: vi.fn(),
      }));
      (window as unknown as Pencere).CronbiSohbet = { sohbetModulunuBagla: bagla };
      await sayfayiCiz();
      await screen.findByText(KAPALI);
      kodUcu({ kod: 'kod-2', adres: 'https://chat.ornek.test' });
      await act(() => vi.advanceTimersByTimeAsync(DAKIKA));
      await waitFor(() => expect(bagla).toHaveBeenCalledTimes(1));
      expect(screen.queryByText(KAPALI)).toBeNull();
    });

    it('site yöneticisi için yeniden sormaz', async () => {
      const istekler = kodUcuReddi(403, 'site-yoneticisi');
      await sayfayiCiz();
      await screen.findByText(SITE_YONETICISI);
      await act(() => vi.advanceTimersByTimeAsync(5 * DAKIKA));
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      expect(istekler).toHaveLength(1);
    });

    it('açıkken kapanırsa eski bağlantıyı kaldırır ve yeniden sorar', async () => {
      kodUcu({ kod: 'kod-1', adres: 'https://chat.ornek.test' });
      const kaldir = vi.fn();
      const bagla = vi.fn<(...girdiler: unknown[]) => unknown>(() => ({
        kaldir,
        temaAyarla: vi.fn(),
      }));
      (window as unknown as Pencere).CronbiSohbet = { sohbetModulunuBagla: bagla };
      await sayfayiCiz();
      await waitFor(() => expect(bagla).toHaveBeenCalledTimes(1));
      act(() => (bagla.mock.calls[0]?.[1] as { gizle: () => void }).gizle());
      expect(await screen.findByText(KAPALI)).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(DAKIKA));
      await waitFor(() => expect(bagla).toHaveBeenCalledTimes(2));
      expect(kaldir).toHaveBeenCalledTimes(1);
    });

    it('10 dakikada 20 istek sınırını aşmaz ve gizli sekmede sormaz', async () => {
      const istekler = kodUcu(null);
      await sayfayiCiz();
      await screen.findByText(KAPALI);
      gorunur(false);
      await act(() => vi.advanceTimersByTimeAsync(5 * DAKIKA));
      expect(istekler).toHaveLength(1);
      gorunur(true);
      // Kişi sekmeler arasında durmadan geçse de istekler arasında en az yarım dakika vardır.
      for (let i = 0; i < 60; i += 1) {
        act(() => void document.dispatchEvent(new Event('visibilitychange')));
        await act(() => vi.advanceTimersByTimeAsync(5_000));
      }
      expect(istekler.length).toBeGreaterThan(5);
      expect(istekler.length).toBeLessThanOrEqual(12);
    });
  });
});
