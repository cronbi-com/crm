/**
 * Kabul cümlesi: Ortak, paylaşacağı bağlantıyı tek dokunuşla kopyalar ve bağlantının
 * ne kadar süre geçerli olduğunu anlar.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { OturumPortuSaglayici, type Oturum, type OturumPortu, type Rol } from '@/baglanti/oturum';
import { useBaglantilar, type Pano } from './useBaglantilar';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const ORTAK_KODLARI: Partial<Record<Rol, string>> = {
  ortak: 'istoc-cozum-05',
  'ag-lideri': 'istoc-cozum-03',
};

function oturum(rol: Rol): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.com' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: ORTAK_KODLARI[rol] ?? null,
    proje: 'istoc',
  };
}

/** Bellekte çalışan oturum portu. Özellik klasörü uygulama test yardımcılarını kullanamaz. */
function sahteOturumPortu(o: Oturum): OturumPortu {
  return {
    mevcutOturum: () => Promise.resolve(o),
    girisYap: () => Promise.resolve(o),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
}

function basariliPano(): Pano & { yaz: ReturnType<typeof vi.fn> } {
  return { yaz: vi.fn(() => Promise.resolve()) };
}

function ciz(rol: Rol, pano: Pano = basariliPano()) {
  ornekRolSec(rol);
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const sarmalayici = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici port={sahteOturumPortu(oturum(rol))}>{children}</OturumPortuSaglayici>
    </QueryClientProvider>
  );
  return renderHook(() => useBaglantilar({ pano }), { wrapper: sarmalayici });
}

async function hazir(sonuc: { current: ReturnType<typeof useBaglantilar> }) {
  await waitFor(() => expect(sonuc.current.yukleniyor).toBe(false));
}

describe('useBaglantilar', () => {
  it('ortak kendi tek bağlantısını, süresini ve sayıları cümleyle alır', async () => {
    const { result } = ciz('ortak');
    await hazir(result);
    const v = result.current;
    expect(v.hata).toBe(false);
    expect(v.cevap).toBe('Paylaşacağınız bağlantı aşağıda.');
    expect(v.tekBaglanti).toBe(true);
    expect(v.satirlar).toHaveLength(1);
    const s = v.satirlar[0];
    expect(s?.baslik).toBe('Sizin bağlantınız');
    expect(s?.adres).toBe('https://istoc.ornek.test/r/istoc-cozum-05');
    expect(s?.gecerlilik).toBe('Bu bağlantı 6 ay geçerlidir.');
    expect(s?.tiklama).toBe('Tıklama sayısı henüz ölçülmüyor.');
    expect(s?.paylasimMetni).toContain('https://istoc.ornek.test/r/istoc-cozum-05');
    expect(s?.olusturma).toMatch(/^Bu bağlantı \d+ \S+ \d{4} \S+ günü oluşturuldu\.$/);
    expect(v.cerezAciklamasi).toEqual([
      'Biri bağlantınıza tıklayınca tarayıcısına küçük bir not kaydedilir.',
      'Bu nota çerez denir.',
      'Kişi 6 ay içinde satın alırsa satış size yazılır.',
    ]);
    expect(v.dahaFazlaVar).toBe(false);
  });

  it('bağlantıyı panoya kopyalar ve onay cümlesi verir', async () => {
    const pano = basariliPano();
    const { result } = ciz('ortak', pano);
    await hazir(result);
    const kod = result.current.satirlar[0]?.kod ?? '';
    await act(() => result.current.kopyala(kod, 'adres'));
    expect(pano.yaz).toHaveBeenCalledWith('https://istoc.ornek.test/r/istoc-cozum-05');
    expect(result.current.satirlar[0]?.duyuru).toBe('Bağlantı kopyalandı.');

    await act(() => result.current.kopyala(kod, 'metin'));
    expect(pano.yaz).toHaveBeenLastCalledWith(result.current.satirlar[0]?.paylasimMetni);
    expect(result.current.satirlar[0]?.duyuru).toBe('Metin kopyalandı.');
  });

  it('pano kapalıysa elle kopyalamayı söyler', async () => {
    const pano: Pano = { yaz: () => Promise.reject(new Error('izin yok')) };
    const { result } = ciz('ortak', pano);
    await hazir(result);
    const kod = result.current.satirlar[0]?.kod ?? '';
    await act(() => result.current.kopyala(kod, 'adres'));
    expect(result.current.satirlar[0]?.duyuru).toBe(
      'Bağlantı kopyalanamadı. Bağlantıyı seçip elle kopyalayın.',
    );
    await act(() => result.current.kopyala(kod, 'metin'));
    expect(result.current.satirlar[0]?.duyuru).toBe(
      'Metin kopyalanamadı. Metni seçip elle kopyalayın.',
    );
  });

  it('ağ lideri yalnız kendi bağlantısını alır', async () => {
    const { result } = ciz('ag-lideri');
    await hazir(result);
    expect(result.current.satirlar.map((s) => s.adres)).toEqual([
      'https://istoc.ornek.test/r/istoc-cozum-03',
    ]);
    expect(result.current.tekBaglanti).toBe(true);
  });

  it('personel projedeki bağlantıları ortak koduyla görür, ilk 10 tanesi açılır', async () => {
    const { result } = ciz('sahip');
    await hazir(result);
    const v = result.current;
    expect(v.toplam).toBeGreaterThan(10);
    expect(v.cevap).toBe(`Projede ${v.toplam} bağlantı var.`);
    expect(v.tekBaglanti).toBe(false);
    expect(v.satirlar).toHaveLength(10);
    expect(v.satirlar[0]?.baslik).toMatch(/^istoc-\S+ kodlu ortağın bağlantısı$/);
    expect(v.cerezAciklamasi.at(-1)).toBe(
      'Kişi 6 ay içinde satın alırsa satış bağlantının sahibine yazılır.',
    );
    expect(v.dahaFazlaVar).toBe(true);
    act(() => v.dahaFazlaGoster());
    expect(result.current.satirlar.length).toBe(Math.min(20, v.toplam));
  });

  it('sayıları cümleyle yazar ve süre birimini okur', async () => {
    sunucu.use(
      http.get('*/api/v1/baglantilar', () =>
        HttpResponse.json({
          baglantilar: [
            {
              kod: 'B-1',
              ortak_kodu: 'istoc-cozum-05',
              adres: 'https://istoc.ornek.test/r/istoc-cozum-05',
              olusturma_tarihi: '2026-11-30',
              tiklama_sayisi: 40,
              tanistirma_sayisi: 36,
              satis_sayisi: 33,
              takip_suresi: { deger: 120, birim: 'gun' },
            },
          ],
        }),
      ),
    );
    const { result } = ciz('ortak');
    await hazir(result);
    const s = result.current.satirlar[0];
    expect(s?.gecerlilik).toBe('Bu bağlantı 120 gün geçerlidir.');
    expect(s?.tiklama).toBe('Bağlantınıza 40 kez tıklandı.');
    expect(s?.tanistirma).toBe('Bu bağlantıyla 36 müşteri tanıştırdınız.');
    expect(s?.satis).toBe('Bunlardan 33 müşteri satın aldı.');
    expect(s?.olusturma).toBe('Bu bağlantı 30 Kasım 2026 Pazartesi günü oluşturuldu.');
  });

  it('bağlantı yoksa boş durum cümlesi verir', async () => {
    sunucu.use(http.get('*/api/v1/baglantilar', () => HttpResponse.json({ baglantilar: [] })));
    const { result } = ciz('ortak');
    await hazir(result);
    expect(result.current.bos).toBe(true);
    expect(result.current.bosBaslik).toBe('Henüz bağlantınız yok.');
  });

  it('sunucu hatasında hata durumu verir ve yeniden dener', async () => {
    let sayac = 0;
    sunucu.use(
      http.get('*/api/v1/baglantilar', () => {
        sayac += 1;
        return HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun' }, { status: 500 });
      }),
    );
    const { result } = ciz('ortak');
    await hazir(result);
    expect(result.current.hata).toBe(true);
    act(() => result.current.tekrarDene());
    await waitFor(() => expect(sayac).toBe(2));
  });
});
