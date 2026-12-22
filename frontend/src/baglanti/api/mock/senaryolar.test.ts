// @vitest-environment node
/**
 * Kabul cümlesi: Sahip taslakla senaryo çalıştırır. Senaryo her türün eski ve yeni toplamını,
 * ayları ve en büyük değişiklikleri verir. Örnek hesap tohum senaryolarını kuruşu kuruşuna üretir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { kuralDurumunuSifirla, senaryoHesapla } from './kurallar';
import { senaryolar } from './veri';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
  kuralDurumunuSifirla();
});
afterAll(() => sunucu.close());

describe('senaryo hesabı', () => {
  it.each([
    ['S-0001', 'istoc'],
    ['S-0002', 'segika'],
  ] as const)('%s satırlarını ve toplamını kuruşu kuruşuna üretir', (no, proje) => {
    const tohum = senaryolar.find((s) => s.no === no);
    const hesap = senaryoHesapla(proje, 'kadrolu-uzman', 2);
    expect(
      hesap.satirlar.map(({ etiket, eski_tutar, yeni_tutar, fark }) => ({
        etiket,
        eski_tutar,
        yeni_tutar,
        fark,
      })),
    ).toEqual(tohum?.satirlar);
    expect(hesap.toplam).toEqual(tohum?.toplam);
    expect(hesap.notlar).toEqual([]);
  });
});

describe('senaryolar', () => {
  it('tohum senaryoları zenginleşmiş gelir', async () => {
    const { data } = await api.GET('/senaryolar/{no}', { params: { path: { no: 'S-0001' } } });
    const tohum = senaryolar.find((s) => s.no === 'S-0001');
    expect(data?.kural_surumu).toBe(2);
    expect(data?.ozet_cumlesi).toBe(tohum?.ozet_cumlesi);
    expect(data?.satirlar[0]?.kod).toBe('istoc-kadrolu-01');
    expect(data?.turler.map((t) => t.kod)).toEqual([
      'cozum-ortagi',
      'kadrolu-uzman',
      'mevcut-musteri',
      'marka-elcisi',
    ]);
    const kadrolu = data?.turler.find((t) => t.kod === 'kadrolu-uzman');
    expect(kadrolu?.fark).toBe(tohum?.toplam.fark);
    expect(data?.turler.filter((t) => t.fark !== 0)).toHaveLength(1);
    expect(data?.sirket_toplami.fark).toBe(tohum?.toplam.fark);
    expect(data?.sirket_toplami.etiket).toBe('Bütün türler');
    expect(data?.aylar[0]?.ay).toBe('2024-05');
    expect(data?.aylar.at(-1)?.ay).toBe('2026-11');
    expect(data?.aylar).toHaveLength(31);
    const ayFarki = (data?.aylar ?? []).reduce((t, a) => t + a.fark, 0);
    expect(ayFarki).toBeCloseTo(tohum?.toplam.fark ?? 0, 1);
    expect(data?.en_buyuk_degisiklikler).toHaveLength(5);
    expect(data?.en_buyuk_degisiklikler[0]?.etiket).toBe('Ebru Aslan');
    expect(data?.notlar).toEqual([]);

    const { data: liste } = await api.GET('/senaryolar');
    expect(liste?.senaryolar[0]).toMatchObject({ no: 'S-0001', kural_surumu: 2 });
  });

  it('muhasebe senaryoları okur ama başlatamaz, ortak 403 alır', async () => {
    ornekRolSec('muhasebe');
    const { data } = await api.GET('/senaryolar');
    expect(data?.senaryolar.length).toBeGreaterThan(0);
    const yasak = await hataAl(
      api.POST('/senaryolar', { body: { tur: 'kadrolu-uzman', surum: 2 } }),
    );
    expect(yasak.durum).toBe(403);
    expect(yasak.mesaj).toBe('Bu işlemi yalnız işletme sahibi yapabilir.');
    ornekRolSec('ortak');
    expect((await hataAl(api.GET('/senaryolar'))).durum).toBe(403);
  });

  it('taslak olmayan sürüm 409, olmayan sürüm 404 döner', async () => {
    const onayli = await hataAl(
      api.POST('/senaryolar', { body: { tur: 'kadrolu-uzman', surum: 1 } }),
    );
    expect(onayli.durum).toBe(409);
    expect(onayli.kod).toBe('taslak-degil');
    expect(onayli.mesaj).toBe('Senaryo yalnız taslakla çalışır.');
    const yok = await hataAl(api.POST('/senaryolar', { body: { tur: 'kadrolu-uzman', surum: 7 } }));
    expect(yok.durum).toBe(404);
  });

  it('ödeme takvimi taslağı toplamı değiştirmez ve notları yazar', async () => {
    const { data, response } = await api.POST('/senaryolar', {
      body: { tur: 'cozum-ortagi', surum: 2 },
    });
    expect(response.status).toBe(202);
    expect(data).toMatchObject({
      no: 'S-0003',
      baslik: 'Çözüm ortağı sürüm 2 taslağı',
      durum: 'tamamlandi',
      tur: 'cozum-ortagi',
      kural_surumu: 2,
      donem_baslangic: '2024-05',
      donem_bitis: '2026-11',
      ozet_cumlesi: 'Bu taslak Mayıs 2024 ile Kasım 2026 arasında ödenen toplamı değiştirmezdi.',
    });
    expect(data?.eski_kural).toMatch(/^Sürüm 1: /);
    expect(data?.yeni_kural).toMatch(/^Sürüm 2 taslağı: /);
    expect(data?.toplam.fark).toBe(0);
    expect(data?.toplam.eski_tutar).toBeGreaterThan(0);
    expect(data?.satirlar).toHaveLength(12);
    expect(data?.en_buyuk_degisiklikler).toEqual([]);
    expect(data?.notlar).toEqual([
      'Örnek veride hesap motoru yoktur.',
      'Örnek sunucu yalnız maaş ve prim ayarlarının etkisini hesaplar.',
      'Bu taslağın öteki ayarları tutarı değiştirmez.',
      'Ödeme takvimi yalnız ödeme gününü değiştirir. Toplam tutar değişmez.',
    ]);

    const { data: kural } = await api.GET('/turler/{tur}/kurallar/{surum}', {
      params: { path: { tur: 'cozum-ortagi', surum: 2 } },
    });
    expect(kural?.son_senaryo_no).toBe('S-0003');
    const { data: liste } = await api.GET('/senaryolar');
    expect(liste?.senaryolar[0]).toMatchObject({ no: 'S-0003', kural_surumu: 2 });
  });

  it('prim oranı değişen kadrolu taslağı toplamı değiştirir', async () => {
    await api.PUT('/turler/{tur}/kurallar/{surum}', {
      params: { path: { tur: 'kadrolu-uzman', surum: 2 } },
      body: {
        yururluk_tarihi: null,
        bloklar: [
          {
            tur: 'maas-prim',
            ayarlar: { maas_alt: 50000, maas_ust: 60000, kota_carpani: 2.5, prim_orani: 0.3 },
          },
        ],
      },
    });
    const { data } = await api.POST('/senaryolar', { body: { tur: 'kadrolu-uzman', surum: 2 } });
    const tohum = senaryolar.find((s) => s.no === 'S-0001');
    expect(data?.toplam.eski_tutar).toBe(tohum?.toplam.eski_tutar);
    expect(data?.toplam.yeni_tutar).toBeCloseTo((tohum?.toplam.eski_tutar ?? 0) * 2, -1);
    expect(data?.toplam.fark).toBeGreaterThan(0);
    expect(data?.ozet_cumlesi).toMatch(
      /^Bu taslakla Mayıs 2024 ile Kasım 2026 arasında kadrolu uzman ortaklarına .+ daha fazla ödenirdi\.$/,
    );
    expect(data?.notlar).toEqual([]);
    expect(data?.sirket_toplami.fark).toBe(data?.toplam.fark);
  });
});
