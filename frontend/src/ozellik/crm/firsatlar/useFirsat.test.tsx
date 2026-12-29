/**
 * Kabul cümlesi: Ortak, fırsatlarını satış aşamasına göre görür. Her aşamanın sayısı ve toplamı
 * sunucudan gelir. Fırsatı sonraki aşamaya taşır.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';

import { useFirsat } from './useFirsat';
import { useFirsatPanosu } from './useFirsatPanosu';

const pano = (rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(useFirsatPanosu, rol, '/crm/firsatlar', '/crm/firsatlar');
const firsat = (kod: string, rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(() => useFirsat(kod), rol, '/crm/firsatlar/$firsatKodu', `/crm/firsatlar/${kod}`);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useFirsatPanosu', () => {
  it('özeti cümleyle ve sunucunun toplamlarıyla verir', async () => {
    const m = await bekle(pano(), (x) => !x.yukleniyor);
    expect(m.ozetBasligi).toBe('Fırsatlarınızın özeti');
    expect(m.ozet.cumleler).toEqual(['4 açık fırsatınız var.', '1 fırsatı kazandınız.']);
    expect(m.ozet.acikTutar).toBe(330500);
    expect(m.ozet.kazanilanTutar).toBe(18750.5);
  });

  it('aşamaları sırayla, sayısı, toplamı ve fırsatlarıyla verir', async () => {
    const m = await bekle(pano(), (x) => !x.yukleniyor);
    expect(m.asamalar.map((a) => [a.ad, a.firsatSayisi, a.toplamTutar])).toEqual([
      ['Görüşme', 2, 106000],
      ['Teklif', 1, 96000],
      ['Pazarlık', 1, 128500],
      ['Kazanıldı', 1, 18750.5],
      ['Kaybedildi', 1, 31000],
    ]);
    const gorusme = m.asamalar[0];
    expect(gorusme?.sayiCumlesi).toBe('Bu aşamada 2 fırsat var.');
    expect(gorusme?.kartlar.map((k) => k.kod)).toEqual(['FRS-0002', 'FRS-0006']);
    expect(gorusme?.kartlar[0]?.kurumAdi).toBe('Demirtaş Lojistik');
    expect(gorusme?.kartlar[0]?.adres).toBe('/crm/firsatlar/FRS-0002?sutun=gorusme');
  });

  it('yönetim ekibine projenin fırsatlarını söyler', async () => {
    const m = await bekle(pano('sahip'), (x) => !x.yukleniyor);
    expect(m.ozetBasligi).toBe('Projedeki fırsatların özeti');
    expect(m.ozet.cumleler).toEqual(['Projede 7 açık fırsat var.', 'Ortaklar 2 fırsat kazandı.']);
  });
});

describe('useFirsat', () => {
  it('fırsatın aşama adımlarını ve sonraki aşamayı verir', async () => {
    const m = await bekle(firsat('FRS-0002'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.firsat?.ad).toBe('Demirtaş Lojistik başlangıç paketi');
    expect(m.adimlar).toEqual([
      { metin: 'Görüşme', durum: 'siradaki' },
      { metin: 'Teklif', durum: 'bekliyor' },
      { metin: 'Pazarlık', durum: 'bekliyor' },
    ]);
    expect(m.sonrakiAsama).toEqual({ kod: 'teklif', ad: 'Teklif' });
    expect(m.kapali).toBeNull();
  });

  it('fırsatı sonraki aşamaya taşır ve sonucu cümleyle söyler', async () => {
    const kayit = firsat('FRS-0002');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    act(() => m.asamaDegistir('teklif'));
    const sonra = await bekle(kayit, (x) => x.firsat?.asama === 'teklif' && !x.asamaBekliyor);
    expect(sonra.asamaSonucu).toBe('Fırsatı “Teklif” aşamasına taşıdınız.');
    expect(sonra.adimlar[0]).toEqual({ metin: 'Görüşme', durum: 'yapildi' });
    expect(sonra.sonrakiAsama).toEqual({ kod: 'pazarlik', ad: 'Pazarlık' });
  });

  it('kazanılan fırsatta sonraki aşama yoktur', async () => {
    const m = await bekle(firsat('FRS-0004'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.kapali).toBe('kazanildi');
    expect(m.sonrakiAsama).toBeNull();
    expect(m.adimlar.every((a) => a.durum === 'yapildi')).toBe(true);
  });

  it('eski sürümde sunucunun cümlesini gösterir', async () => {
    const kayit = firsat('FRS-0002');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    sunucu.use(
      http.patch('*/api/v1/crm/firsatlar/:kod', () =>
        HttpResponse.json(
          { kod: 'surum-eski', mesaj: 'Bu kayıt siz bakarken değişti.' },
          { status: 409 },
        ),
      ),
    );
    act(() => m.asamaDegistir('teklif'));
    const sonra = await bekle(kayit, (x) => x.asamaHatasi !== null);
    expect(sonra.asamaHatasi).toBe('Bu kayıt siz bakarken değişti.');
    expect(sonra.firsat?.asama).toBe('gorusme');
  });
});

describe('useFirsat: temel sorular, kayıp nedeni ve düzenleme', () => {
  it('eksik bilgiyi ne yapılacağını söyleyen cümlelerle verir', async () => {
    const m = await bekle(firsat('FRS-0002'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.eksikler).toEqual(['Müşterinin ihtiyacını yazın.', 'Bir görüşme kaydedin.']);
    expect(m.firsat?.sahip_adi.length).toBeGreaterThan(0);
    const tam = await bekle(firsat('FRS-0003'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(tam.eksikler).toEqual([]);
  });

  it('kayıp nedeni seçilmeden fırsatı kaybedildi yapmaz', async () => {
    let istek = 0;
    const kayit = firsat('FRS-0002');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    sunucu.use(
      http.patch('*/api/v1/crm/firsatlar/:kod', () => {
        istek += 1;
        return HttpResponse.json({ kod: 'x', mesaj: 'x' }, { status: 400 });
      }),
    );
    act(() => m.asamaDegistir('kaybedildi'));
    expect(istek).toBe(0);
    expect(kayit.son?.firsat?.asama).toBe('gorusme');
  });

  it('nedenle birlikte fırsatı kaybedildi yapar ve nedeni gösterir', async () => {
    const kayit = firsat('FRS-0002');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    await act(() => m.kaybet({ kayip_nedeni: 'rakip' }));
    const sonra = await bekle(kayit, (x) => x.kapali === 'kaybedildi' && !x.asamaBekliyor);
    expect(sonra.firsat?.kayip_nedeni_adi).toBe('Rakibi seçti');
    expect(sonra.sonrakiAsama).toBeNull();
    expect(sonra.eksikler).toEqual([]);
    expect(sonra.asamaSonucu).toBe('Fırsatı “Kaybedildi” aşamasına taşıdınız.');
  });

  it('tutarı ve ihtiyacı değiştirir, beklenen değeri sunucudan alır', async () => {
    const kayit = firsat('FRS-0002');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    await act(() =>
      m.duzenle(
        {
          tutar: 50000,
          beklenen_kapanis: '2026-12-15',
          ihtiyac: 'Depo takibi istiyor.',
        },
        m.firsat?.surum ?? '',
      ),
    );
    const sonra = await bekle(kayit, (x) => x.firsat?.tutar === 50000);
    expect(sonra.firsat?.beklenen_tutar).toBe(10000);
    expect(sonra.asamaSonucu).toBe('Bilgileri kaydettiniz.');
    expect(sonra.eksikler).toEqual(['Bir görüşme kaydedin.']);
  });

  it('muhasebe fırsatı yalnız okur: aşama değişmez', async () => {
    const kayit = firsat('FRS-0002', 'muhasebe');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.izin).toMatchObject({ yazabilir: false, saltOkur: true });
    act(() => m.asamaDegistir('teklif'));
    // İstek gitmez. Bu yüzden sonuç da hata da yazmaz ve aşama değişmez.
    const sonra = await bekle(kayit, (x) => x.durum === 'hazir');
    expect([sonra.asamaSonucu, sonra.asamaHatasi]).toEqual([null, null]);
    expect(sonra.firsat?.asama).toBe('gorusme');
  });
});

describe('fırsatın devri', () => {
  it('yetkili kullanıcı satış temsilcisini değiştirir, sunucunun hatası görünür', async () => {
    const kayit = firsat('FRS-0002', 'sahip');
    const m = await bekle(kayit, (x) => x.firsat !== null && x.sorumlular.length > 0);
    act(() => m.sorumluDegistir('istoc-cozum-03'));
    const sonra = await bekle(kayit, (x) => x.firsat?.sahip_kodu === 'istoc-cozum-03');
    expect(sonra.sorumluSonucu).toBe('Satış temsilcisini değiştirdiniz.');
    sunucu.use(
      http.patch('*/api/v1/crm/firsatlar/:kod', () =>
        HttpResponse.json({ kod: 'surum-eski', mesaj: 'Bu kayıt değişti.' }, { status: 409 }),
      ),
    );
    act(() => sonra.sorumluDegistir('istoc-cozum-05'));
    const hatali = await bekle(kayit, (x) => x.sorumluHatasi !== null);
    expect(hatali.sorumluHatasi).toBe('Bu kayıt değişti.');
    expect(hatali.firsat?.sahip_kodu).toBe('istoc-cozum-03');
  });

  it('satış temsilcisi seçimi görmez', async () => {
    const m = await bekle(firsat('FRS-0002'), (x) => x.firsat !== null && x.izin.hazir);
    expect(m.sorumlular).toEqual([]);
    expect(m.izin.sorumluAtayabilir).toBe(false);
  });
});

/**
 * Kabul cümlesi: "Teklif" aşamasında kart tek seferde ve son boyunda çizilir.
 * Teklif sonradan gelirse kartın altındaki eylem düğmeleri yerinden oynar.
 */
describe('useFirsat: teklif aşamasında kart teklifi bekler', () => {
  const TEKLIFTE = 'FRS-0001';
  const GORUSMEDE = 'FRS-0002';

  /** Teklif cevabını testin bıraktığı ana kadar tutar ve istekleri sayar. */
  function teklifiTut(cevap: () => Response) {
    let birak = () => {};
    const kapi = new Promise<void>((coz) => {
      birak = coz;
    });
    const kayit = { istek: 0, birak: () => birak() };
    sunucu.use(
      http.get('*/api/v1/crm/teklifler', async () => {
        kayit.istek += 1;
        await kapi;
        return cevap();
      }),
    );
    return kayit;
  }
  const bos = () => HttpResponse.json({ teklifler: [] });
  const bozuk = () =>
    HttpResponse.json({ kod: 'x', mesaj: 'Teklifler okunamadı.' }, { status: 500 });

  it('teklif gelene kadar yükleniyor kalır, gelince hazır olur', async () => {
    const teklif = teklifiTut(bos);
    const kayit = firsat(TEKLIFTE);
    const m = await bekle(kayit, (x) => x.firsat !== null);
    expect(m.firsat?.asama).toBe('teklif');
    expect(m.durum).toBe('yukleniyor');
    teklif.birak();
    await bekle(kayit, (x) => x.durum === 'hazir');
    expect(teklif.istek).toBe(1);
  });

  it('teklifi fırsatın cevabını beklemeden ister', async () => {
    const teklif = teklifiTut(bos);
    sunucu.use(http.get('*/api/v1/crm/firsatlar/:kod', () => new Promise<never>(() => {})));
    const kayit = firsat(TEKLIFTE);
    await bekle(kayit, () => teklif.istek === 1);
    expect(kayit.son?.firsat).toBeNull();
    teklif.birak();
  });

  it('teklif hata verirse sayfa kilitlenmez', async () => {
    const teklif = teklifiTut(bozuk);
    const kayit = firsat(TEKLIFTE);
    const m = await bekle(kayit, (x) => x.firsat !== null);
    expect(m.durum).toBe('yukleniyor');
    teklif.birak();
    const sonra = await bekle(kayit, (x) => x.durum !== 'yukleniyor');
    expect(sonra.durum).toBe('hazir');
    expect(sonra.hataMesaji).toBeUndefined();
  });

  it('başka aşamada teklifi beklemez', async () => {
    const teklif = teklifiTut(bos);
    const m = await bekle(firsat(GORUSMEDE), (x) => x.firsat !== null);
    expect(m.durum).toBe('hazir');
    teklif.birak();
  });

  it('açık sayfa aşama "Teklif" olunca yeniden yükleniyor olmaz', async () => {
    // Teklif cevabı hâlâ yoldadır. Kullanıcı aşamayı ondan önce değiştirir.
    const teklif = teklifiTut(bos);
    const durumlar: string[] = [];
    const kayit = hookCiz(
      () => {
        const model = useFirsat(GORUSMEDE);
        durumlar.push(model.durum);
        return model;
      },
      'ortak',
      '/crm/firsatlar/$firsatKodu',
      `/crm/firsatlar/${GORUSMEDE}`,
    );
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    const ilkHazir = durumlar.indexOf('hazir');
    act(() => m.asamaDegistir('teklif'));
    await bekle(kayit, (x) => x.firsat?.asama === 'teklif');
    teklif.birak();
    // Kayıt işi, bütün CRM sorguları yenilenince biter.
    await bekle(kayit, (x) => x.durum === 'hazir' && !x.asamaBekliyor);
    expect(durumlar.slice(ilkHazir)).not.toContain('yukleniyor');
  });

  it('teklifi çizmeyen pencere teklifi istemez ve beklemez', async () => {
    const teklif = teklifiTut(bos);
    const kayit = hookCiz(
      () => useFirsat(TEKLIFTE, { teklifCizilir: false }),
      'ortak',
      '/crm/firsatlar/$firsatKodu',
      `/crm/firsatlar/${TEKLIFTE}`,
    );
    const m = await bekle(kayit, (x) => x.firsat !== null);
    expect(m.durum).toBe('hazir');
    expect(teklif.istek).toBe(0);
    teklif.birak();
  });
});
