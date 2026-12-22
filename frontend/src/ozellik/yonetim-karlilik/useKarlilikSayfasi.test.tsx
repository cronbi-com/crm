/**
 * Kabul cümlesi:
 * Sahip Karlılık ekranını açınca projenin toplam cirosunu, ortaklara ödenen tutarı
 * ve şirkete kalan katkı payını sunucudan gelen tutarlarla cümle olarak görür.
 * En çok katkı payı bırakan türü tek cümlede görür. Ortakları türe göre süzer.
 * Önce en çok katkı payı bırakan 10 ortağı, isterse bütün ortakları görür.
 * Grafik son 12 ayı gösterir. Ortak rolü 403 alır ve sunucunun mesajını görür.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Karlilik } from './sorgular';
import { useKarlilikSayfasi, type KarlilikSayfasiModeli } from './useKarlilikSayfasi';

function satir(tur: string, tur_adi: string, sirkete_kalan: number) {
  return { tur, tur_adi, musteri_sayisi: 10, ciro: 1000, ortak_maliyeti: 400, sirkete_kalan };
}

const TURLER = [
  satir('cozum-ortagi', 'Çözüm ortağı', 600),
  satir('marka-elcisi', 'Marka elçisi', 900),
  satir('kadrolu-uzman', 'Kadrolu uzman', -50),
];

/** 13 ortak. Sunucu en çok katkı payı bırakanı önce gönderir. */
const ORTAKLAR = Array.from({ length: 13 }, (_, i) => {
  const tur = TURLER[i % 3] ?? TURLER[0];
  return {
    ortak_kodu: `istoc-ortak-${String(i + 1).padStart(2, '0')}`,
    ad: `Ortak ${i + 1}`,
    tur: tur?.tur ?? 'cozum-ortagi',
    tur_adi: tur?.tur_adi ?? 'Çözüm ortağı',
    musteri_sayisi: 3,
    ciro: 500,
    ortak_maliyeti: 100,
    sirkete_kalan: 1300 - i * 100,
  };
});

/** 14 ay. Eski ay önce gelir. İkinci ay ve son aydan önceki ay eksidir. */
const AYLAR = Array.from({ length: 14 }, (_, i) => {
  const yil = 2025 + Math.floor((i + 9) / 12);
  const ayNo = ((i + 9) % 12) + 1;
  return {
    ay: `${yil}-${String(ayNo).padStart(2, '0')}`,
    ciro: 1000,
    ortak_maliyeti: 300,
    sirkete_kalan: i === 1 || i === 12 ? -200 : 100 * (i + 1),
  };
});

const ORNEK: Karlilik = {
  proje: 'istoc',
  proje_adi: 'iStoc',
  donem_baslangic: '2024-05',
  donem_bitis: '2026-11',
  satirlar: TURLER,
  toplam: {
    tur: 'toplam',
    tur_adi: 'Toplam',
    musteri_sayisi: 30,
    ciro: 63065407.07,
    ortak_maliyeti: 21181280.35,
    sirkete_kalan: 41884126.72,
  },
  ortaklar: ORTAKLAR,
  aylar: AYLAR,
};

function ornekSunucu(govde: Karlilik = ORNEK) {
  sunucu.use(http.get('*/api/v1/karlilik', () => HttpResponse.json(govde)));
}

beforeAll(() => sunucu.listen());
afterEach(() => {
  sunucu.resetHandlers();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

/** Kancayı gerçek bir yönlendiricinin içinde çizer. Son sonucu döndürür. */
function vmCiz(yol = '/') {
  const kutu: { son: KarlilikSayfasiModeli | null } = { son: null };
  function Sonda() {
    kutu.son = useKarlilikSayfasi();
    return null;
  }
  const yonlendirici = createRouter({
    routeTree: createRootRoute({ component: Sonda }),
    history: createMemoryHistory({ initialEntries: [yol] }),
  });
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={istemci}>
      <RouterProvider router={yonlendirici} />
    </QueryClientProvider>,
  );
  return {
    get vm(): KarlilikSayfasiModeli {
      if (!kutu.son) throw new Error('Kanca henüz çizilmedi.');
      return kutu.son;
    },
  };
}

async function hazirVm(yol = '/') {
  const sonda = vmCiz(yol);
  await waitFor(() => expect(sonda.vm.durum).toBe('hazir'));
  return sonda;
}

describe('useKarlilikSayfasi', () => {
  it('veri gelirken yükleniyor durumundadır', async () => {
    sunucu.use(
      http.get('*/api/v1/karlilik', async () => {
        await delay('infinite');
        return HttpResponse.json(ORNEK);
      }),
    );
    const sonda = vmCiz();
    await waitFor(() => expect(sonda.vm.durum).toBe('yukleniyor'));
  });

  it('cevap cümlelerinin verisini sunucunun toplamından alır', async () => {
    ornekSunucu();
    const { vm } = await hazirVm();
    expect(vm.gorunum?.ozet).toEqual({
      projeAdi: 'iStoc',
      donemBaslangic: '2024-05',
      donemBitis: '2026-11',
      ciro: 63065407.07,
      ortakMaliyeti: 21181280.35,
      sirketeKalan: 41884126.72,
    });
  });

  it('en çok katkı payı bırakan türü seçer', async () => {
    ornekSunucu();
    const { vm } = await hazirVm();
    expect(vm.gorunum?.enCokKalanTur?.tur_adi).toBe('Marka elçisi');
    expect(vm.gorunum?.turSatirlari).toHaveLength(3);
  });

  it('varsayılan olarak ilk 10 ortağı sunucunun sırasıyla verir', async () => {
    ornekSunucu();
    const { vm } = await hazirVm();
    expect(vm.gorunum?.ortakSatirlari.map((o) => o.ortak_kodu)).toEqual(
      ORTAKLAR.slice(0, 10).map((o) => o.ortak_kodu),
    );
    expect(vm.gorunum?.ortakSayisi).toBe(13);
    expect(vm.gorunum?.dahaFazlaOrtakVar).toBe(true);
    expect(vm.hepsiGorunuyor).toBe(false);
  });

  it('ortaklar=hepsi adresinde bütün ortakları verir', async () => {
    ornekSunucu();
    const { vm } = await hazirVm('/?ortaklar=hepsi');
    expect(vm.gorunum?.ortakSatirlari).toHaveLength(13);
    expect(vm.gorunum?.dahaFazlaOrtakVar).toBe(false);
    expect(vm.hepsiGorunuyor).toBe(true);
  });

  it('bütün ortakları göster eylemi adresi ve satırları değiştirir', async () => {
    ornekSunucu();
    const sonda = await hazirVm();
    act(() => sonda.vm.hepsiniGoster());
    await waitFor(() => expect(sonda.vm.gorunum?.ortakSatirlari).toHaveLength(13));
    act(() => sonda.vm.ilkOnuGoster());
    await waitFor(() => expect(sonda.vm.gorunum?.ortakSatirlari).toHaveLength(10));
  });

  it('tur adresiyle ortakları türe göre süzer', async () => {
    ornekSunucu();
    const { vm } = await hazirVm('/?tur=marka-elcisi');
    expect(vm.seciliTur).toBe('marka-elcisi');
    const turler = new Set(vm.gorunum?.ortakSatirlari.map((o) => o.tur));
    expect(turler).toEqual(new Set(['marka-elcisi']));
    expect(vm.gorunum?.ortakSayisi).toBe(4);
    expect(vm.gorunum?.dahaFazlaOrtakVar).toBe(false);
  });

  it('tür seçimi süzgeci değiştirir, bütün türler süzgeci kaldırır', async () => {
    ornekSunucu();
    const sonda = await hazirVm();
    expect(sonda.vm.turSecenekleri.map((s) => s.tur)).toEqual([
      'cozum-ortagi',
      'marka-elcisi',
      'kadrolu-uzman',
    ]);
    act(() => sonda.vm.turSec('kadrolu-uzman'));
    await waitFor(() => expect(sonda.vm.seciliTur).toBe('kadrolu-uzman'));
    expect(new Set(sonda.vm.gorunum?.ortakSatirlari.map((o) => o.tur))).toEqual(
      new Set(['kadrolu-uzman']),
    );
    act(() => sonda.vm.turSec(null));
    await waitFor(() => expect(sonda.vm.seciliTur).toBeNull());
    expect(sonda.vm.gorunum?.ortakSayisi).toBe(13);
  });

  it('bilinmeyen türü yok sayar', async () => {
    ornekSunucu();
    const { vm } = await hazirVm('/?tur=yok-boyle');
    expect(vm.seciliTur).toBeNull();
    expect(vm.gorunum?.ortakSayisi).toBe(13);
  });

  it('aylık grafik son 12 ayı eski aydan yeniye verir', async () => {
    ornekSunucu();
    const { vm } = await hazirVm();
    const cubuklar = vm.gorunum?.aylikCubuklar ?? [];
    expect(cubuklar).toHaveLength(12);
    expect(cubuklar.map((c) => c.anahtar)).toEqual(AYLAR.slice(2).map((a) => a.ay));
    const eksi = cubuklar.find((c) => c.anahtar === AYLAR[12]?.ay);
    expect(eksi).toMatchObject({ deger: -200, negatif: true });
    // Çubuk boyu en büyük mutlak değere göre çizilir. Bu yalnız çizim oranıdır.
    expect(Math.max(...cubuklar.map((c) => c.oran))).toBe(1);
    expect(cubuklar.every((c) => c.oran >= 0 && c.oran <= 1)).toBe(true);
  });

  it('tür payı grafiği her türün katkı payını verir', async () => {
    ornekSunucu();
    const { vm } = await hazirVm();
    expect(vm.gorunum?.turCubuklari.map((c) => [c.etiket, c.deger, c.negatif])).toEqual([
      ['Çözüm ortağı', 600, false],
      ['Marka elçisi', 900, false],
      ['Kadrolu uzman', -50, true],
    ]);
  });

  it('ortak rolü 403 alır ve sunucunun mesajını taşır', async () => {
    ornekRolSec('ortak');
    const sonda = vmCiz();
    await waitFor(() => expect(sonda.vm.durum).toBe('yasak'));
    expect(sonda.vm.hataMesaji).toBe('Bu bilgiyi görme izniniz yok.');
    expect(sonda.vm.gorunum).toBeNull();
  });

  it('sunucu hatasında tekrar deneme durumuna geçer', async () => {
    sunucu.use(
      http.get('*/api/v1/karlilik', () =>
        HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun var.' }, { status: 500 }),
      ),
    );
    const sonda = vmCiz();
    await waitFor(() => expect(sonda.vm.durum).toBe('hata'));
  });

  it('örnek API ile Muhasebe rolü de ekranı açar', async () => {
    ornekRolSec('muhasebe');
    const { vm } = await hazirVm();
    expect(vm.gorunum?.ozet.projeAdi).toBe('iStoc');
    expect(vm.gorunum?.turSatirlari.length).toBeGreaterThan(0);
    expect(vm.gorunum?.ortakSatirlari.length).toBeGreaterThan(0);
    expect(vm.gorunum?.aylikCubuklar.length).toBeLessThanOrEqual(12);
  });
});
