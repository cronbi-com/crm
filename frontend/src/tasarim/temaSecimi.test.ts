import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  evSahibiTemaKaynagi,
  sistemTemaKaynagi,
  temayiSil,
  temayiYaz,
  TEMA_DEGISIM_OZNITELIGI,
  TEMA_OZNITELIGI,
} from './temaSecimi';

/**
 * Kabul cümlesi: Modül ev sahibinin temasını hemen izler. Tek başına çalışan uygulama sistemi izler.
 * Bu dosya kaynakları ve yazma işlevini sınar. Kaynağı dinleyip öğelere yazan yol
 * `TasarimSaglayici` parçasıdır. O yol `karanlikTema.test.tsx` ve `modul/bagla.test.tsx` içinde sınanır.
 */
function sahtePencere(karanlik: boolean) {
  const dinleyenler = new Set<() => void>();
  const liste = {
    matches: karanlik,
    addEventListener: (_olay: string, geri: () => void) => dinleyenler.add(geri),
    removeEventListener: (_olay: string, geri: () => void) => dinleyenler.delete(geri),
  };
  return {
    pencere: { matchMedia: () => liste } as unknown as Window,
    degistir(yeni: boolean) {
      liste.matches = yeni;
      for (const geri of dinleyenler) geri();
    },
    dinleyenSayisi: () => dinleyenler.size,
  };
}

afterEach(() => {
  document.documentElement.classList.remove('dark');
  document.body.replaceChildren();
});

describe('sistemTemaKaynagi', () => {
  it('sistemin tercihini okur', () => {
    expect(sistemTemaKaynagi(sahtePencere(false).pencere).oku()).toBe('aydinlik');
    expect(sistemTemaKaynagi(sahtePencere(true).pencere).oku()).toBe('karanlik');
  });

  it('tercih değişince hemen bildirir ve abonelik kapanınca susar', () => {
    const sahte = sahtePencere(false);
    const kaynak = sistemTemaKaynagi(sahte.pencere);
    const bildir = vi.fn();
    const birak = kaynak.aboneOl(bildir);
    sahte.degistir(true);
    expect(bildir).toHaveBeenCalledTimes(1);
    expect(kaynak.oku()).toBe('karanlik');
    birak();
    expect(sahte.dinleyenSayisi()).toBe(0);
  });
});

describe('evSahibiTemaKaynagi', () => {
  it('html öğesinde dark sınıfı varsa karanlık, yoksa aydınlık döner', () => {
    const kaynak = evSahibiTemaKaynagi(document);
    expect(kaynak.oku()).toBe('aydinlik');
    document.documentElement.classList.add('dark');
    expect(kaynak.oku()).toBe('karanlik');
  });

  it('sınıf değişince yeniden yükleme olmadan bildirir', async () => {
    const kaynak = evSahibiTemaKaynagi(document);
    const bildir = vi.fn();
    const birak = kaynak.aboneOl(bildir);
    document.documentElement.classList.add('dark');
    await vi.waitFor(() => expect(bildir).toHaveBeenCalledTimes(1));
    // Başka bir sınıf değişirse tema değişmez ve bildirim gelmez.
    document.documentElement.classList.add('baska');
    await new Promise((bitti) => setTimeout(bitti, 0));
    expect(bildir).toHaveBeenCalledTimes(1);
    document.documentElement.classList.remove('dark', 'baska');
    await vi.waitFor(() => expect(bildir).toHaveBeenCalledTimes(2));
    birak();
    document.documentElement.classList.add('dark');
    await new Promise((bitti) => setTimeout(bitti, 0));
    expect(bildir).toHaveBeenCalledTimes(2);
  });
});

describe('temayiYaz ve temayiSil', () => {
  it('temayı ve renk düzenini bütün hedeflere yazar ve siler', () => {
    const kok = document.createElement('div');
    const katman = document.createElement('div');
    temayiYaz('karanlik', [kok, katman]);
    expect(kok.getAttribute(TEMA_OZNITELIGI)).toBe('karanlik');
    expect(katman.getAttribute(TEMA_OZNITELIGI)).toBe('karanlik');
    // Tarayıcının kendi denetimleri ve kaydırma çubuğu da temaya uyar.
    expect(kok.style.colorScheme).toBe('dark');
    expect(katman.style.colorScheme).toBe('dark');
    temayiSil([kok, katman]);
    expect(kok.hasAttribute(TEMA_OZNITELIGI)).toBe(false);
    expect(katman.style.colorScheme).toBe('');
  });

  it('tema değişirken geçişleri iki kare boyunca kapatır', () => {
    const kareler: FrameRequestCallback[] = [];
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((geri) => {
      kareler.push(geri);
      return kareler.length;
    });
    const kok = document.createElement('div');
    temayiYaz('aydinlik', [kok]);
    // İlk yazma bir değişim değildir.
    expect(kok.hasAttribute(TEMA_DEGISIM_OZNITELIGI)).toBe(false);
    temayiYaz('aydinlik', [kok]);
    expect(kok.hasAttribute(TEMA_DEGISIM_OZNITELIGI)).toBe(false);

    temayiYaz('karanlik', [kok]);
    // Eski ve yeni renk üst üste solmasın diye geçişler kapanır.
    expect(kok.hasAttribute(TEMA_DEGISIM_OZNITELIGI)).toBe(true);
    kareler.shift()?.(0);
    expect(kok.hasAttribute(TEMA_DEGISIM_OZNITELIGI)).toBe(true);
    kareler.shift()?.(16);
    expect(kok.hasAttribute(TEMA_DEGISIM_OZNITELIGI)).toBe(false);
    expect(kok.getAttribute(TEMA_OZNITELIGI)).toBe('karanlik');
    vi.restoreAllMocks();
  });
});
