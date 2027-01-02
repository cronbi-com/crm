/**
 * Kabul cümlesi: Ortak bir adayın sıradaki adımlarını, görevlerini, notlarını ve geçmişini görür.
 * Durumu değiştirir, görevi tamamlar ve not ekler. Eski sürümle yazma kaydı bozmaz.
 */
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';

import { ILK_CIZIM_SINIRI, useAday } from './useAday';

const ciz = (kod: string, rol: Parameters<typeof hookCiz>[1] = 'ortak', istemci?: QueryClient) =>
  hookCiz(() => useAday(kod), rol, '/crm/adaylar/$adayKodu', `/crm/adaylar/${kod}`, istemci);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useAday', () => {
  it('adayın bilgisini, görevlerini, notlarını ve önerilerini verir', async () => {
    const m = await bekle(ciz('ADY-0002'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.aday?.ad).toBe('Mehmet Öztürk');
    expect(m.durumMetni).toBe('İlgi: Anlatılmadı');
    expect(m.telefon).toBe('tel:+905550000102');
    expect(m.eposta).toBe('mailto:aday02@ornek.test');
    expect(m.gorevler.map((g) => g.kod)).toEqual(['GRV-0002', 'GRV-0006']);
    expect(m.notlar).toHaveLength(2);
    expect(m.oneriler[0]?.metin).toBe('Geciken görevi bugün tamamlayın.');
    expect(m.hareketler.length).toBeGreaterThan(0);
  });

  it('telefonu olmayan adayda arama bağlantısı kurmaz', async () => {
    const m = await bekle(ciz('ADY-0007'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.telefon).toBeNull();
    expect(m.eposta).toBe('mailto:aday07@ornek.test');
  });

  it('biçimi yanlış kodu sunucuya sormadan bulunamadı sayar', async () => {
    let istek = 0;
    sunucu.use(
      http.get('*/api/v1/crm/adaylar/:kod', () => {
        istek += 1;
        return HttpResponse.json({ kod: 'kayit-yok', mesaj: 'Yok.' }, { status: 404 });
      }),
    );
    const m = await bekle(ciz('gecersiz'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('bulunamadi');
    expect(istek).toBe(0);
  });

  it('başka ortağın adayını bulunamadı gösterir', async () => {
    const m = await bekle(ciz('ADY-0008'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('bulunamadi');
  });

  it('durumu değiştirir ve sonucu cümleyle söyler', async () => {
    const kayit = ciz('ADY-0001');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    act(() => m.durumDegistir('gorusuluyor'));
    const sonra = await bekle(
      kayit,
      (x) => x.aday?.durum === 'gorusuluyor' && x.kayit.hal === 'oldu',
    );
    expect(sonra.kayit.sonuc).toBe('Adayın durumunu “İlgi: Anlatılmadı” yaptınız.');
    expect(sonra.hareketler[0]?.cumle).toBe('Durumu “Görüşülüyor” yaptınız.');
    expect(sonra.kayit.hata).toBeNull();
  });

  it('sürüm eskiyse sunucunun cümlesini gösterir ve kaydı değiştirmez', async () => {
    const kayit = ciz('ADY-0001');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    sunucu.use(
      http.patch('*/api/v1/crm/adaylar/:kod', () =>
        HttpResponse.json(
          {
            kod: 'surum-eski',
            mesaj: 'Bu kayıt siz bakarken değişti. Sayfayı yenileyin ve yeniden deneyin.',
          },
          { status: 409 },
        ),
      ),
    );
    act(() => m.durumDegistir('kayip'));
    const sonra = await bekle(kayit, (x) => x.kayit.hata !== null);
    expect(sonra.kayit.hata).toBe(
      'Durum değişmedi. Bu kayıt siz bakarken değişti. Sayfayı yenileyin ve yeniden deneyin.',
    );
    expect(sonra.aday?.durum).toBe('yeni');
  });

  it('görevi tamamlar ve sıradaki iş değişir', async () => {
    const kayit = ciz('ADY-0002');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    const gorev = m.gorevler.find((g) => g.kod === 'GRV-0002');
    if (!gorev) throw new Error('Görev yok');
    act(() => m.gorevIslemi.degistir(gorev));
    const sonra = await bekle(kayit, (x) => x.aday?.siradaki_is === null);
    expect(sonra.gorevler.every((g) => g.durum === 'tamamlandi')).toBe(true);
    expect(sonra.gorevIslemi.sonuc).toBe('Görevi tamamladınız.');
  });

  it('not ekler, taslağı temizler ve notu günlüğün sonuna koyar', async () => {
    const kayit = ciz('ADY-0001');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    act(() => m.notIslemi.taslakDegistir('Yarın sabah arayacağım.'));
    const yazili = await bekle(kayit, (x) => x.notIslemi.taslak.length > 0);
    act(() => yazili.notIslemi.kaydet());
    const sonra = await bekle(kayit, (x) => x.notlar.length === 1);
    expect(sonra.notlar[0]?.metin).toBe('Yarın sabah arayacağım.');
    expect(sonra.notlar[0]?.siz).toBe(true);
    expect(sonra.notIslemi.taslak).toBe('');
    expect(sonra.notIslemi.sonuc).toBe('Notunuz kaydedildi.');
  });

  it('kaydedilen not hemen görünür, sayfanın yeniden okunmasını beklemez', async () => {
    const kayit = ciz('ADY-0001');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.notIslemi.ben.ad.length).toBeGreaterThan(0);
    // Zayıf bağlantı: kayıttan sonraki okuma hiç bitmez.
    sunucu.use(http.get('*/api/v1/crm/adaylar/:kod', () => new Promise<never>(() => {})));
    act(() => m.notIslemi.taslakDegistir('Dükkân cuma açık.'));
    const yazili = await bekle(kayit, (x) => x.notIslemi.taslak.length > 0);
    act(() => yazili.notIslemi.kaydet());
    const sonra = await bekle(kayit, (x) => x.notlar.length === 1 && !x.notIslemi.kaydediyor);
    expect(sonra.notlar[0]?.metin).toBe('Dükkân cuma açık.');
    expect(sonra.notIslemi.taslak).toBe('');
  });

  it('kayıt sürerken yazılan ikinci not silinmez', async () => {
    let birak = () => {};
    const bekleme = new Promise<void>((coz) => {
      birak = coz;
    });
    sunucu.use(
      http.post('*/api/v1/crm/notlar', async () => {
        await bekleme;
        return undefined;
      }),
    );
    const kayit = ciz('ADY-0001');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    act(() => m.notIslemi.taslakDegistir('Birinci not.'));
    const yazili = await bekle(kayit, (x) => x.notIslemi.taslak.length > 0);
    act(() => yazili.notIslemi.kaydet());
    // Alan hemen boşalır. Kişi sıradaki nota beklemeden başlar.
    const suren = await bekle(kayit, (x) => x.notIslemi.kaydediyor);
    expect(suren.notIslemi.taslak).toBe('');
    act(() => suren.notIslemi.taslakDegistir('İkinci not.'));
    birak();
    const sonra = await bekle(kayit, (x) => x.notlar.length === 1 && !x.notIslemi.kaydediyor);
    expect(sonra.notlar[0]?.metin).toBe('Birinci not.');
    expect(sonra.notIslemi.taslak).toBe('İkinci not.');
  });

  it('art arda gönderilen notları bekletmeden alır ve sırayla kaydeder', async () => {
    let birak = () => {};
    const bekleme = new Promise<void>((coz) => {
      birak = coz;
    });
    sunucu.use(
      http.post('*/api/v1/crm/notlar', async () => {
        await bekleme;
        return undefined;
      }),
    );
    const kayit = ciz('ADY-0001');
    let m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    for (const [sira, metin] of ['Birinci not.', 'İkinci not.', 'Üçüncü not.'].entries()) {
      act(() => m.notIslemi.taslakDegistir(metin));
      m = await bekle(kayit, (x) => x.notIslemi.taslak === metin);
      act(() => m.notIslemi.kaydet());
      m = await bekle(kayit, (x) => x.notIslemi.bekleyenler.length === sira + 1);
      expect(m.notIslemi.taslak).toBe('');
    }
    birak();
    const sonra = await bekle(kayit, (x) => x.notlar.length === 3 && !x.notIslemi.kaydediyor);
    expect(sonra.notlar.map((n) => n.metin)).toEqual([
      'Birinci not.',
      'İkinci not.',
      'Üçüncü not.',
    ]);
    expect(sonra.notIslemi.bekleyenler).toEqual([]);
  });

  it('kaydedilemeyen not listede kalır ve yeniden gönderilir', async () => {
    sunucu.use(http.post('*/api/v1/crm/notlar', () => HttpResponse.error(), { once: true }));
    const kayit = ciz('ADY-0001');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    act(() => m.notIslemi.taslakDegistir('Rafta stok yok.'));
    const yazili = await bekle(kayit, (x) => x.notIslemi.taslak.length > 0);
    act(() => yazili.notIslemi.kaydet());
    const kalan = await bekle(kayit, (x) => Boolean(x.notIslemi.bekleyenler[0]?.hata));
    expect(kalan.notIslemi.bekleyenler[0]?.metin).toBe('Rafta stok yok.');
    expect(kalan.notIslemi.sonuc).toBeNull();
    act(() => kalan.notIslemi.yenidenGonder(kalan.notIslemi.bekleyenler[0].kimlik));
    const sonra = await bekle(kayit, (x) => x.notlar.length === 1 && !x.notIslemi.kaydediyor);
    expect(sonra.notlar[0]?.metin).toBe('Rafta stok yok.');
    expect(sonra.notIslemi.bekleyenler).toEqual([]);
  });

  it('kaydedilemeyen not, kişi sayfadan çıkıp dönünce de durur ve silinebilir', async () => {
    let birak = () => {};
    const bekleme = new Promise<void>((coz) => {
      birak = coz;
    });
    sunucu.use(
      http.post('*/api/v1/crm/notlar', async () => {
        await bekleme;
        return HttpResponse.json({ kod: 'hata', mesaj: 'Sunucu yanıt vermedi.' }, { status: 500 });
      }),
    );
    const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const kayit = ciz('ADY-0001', 'ortak', istemci);
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    act(() => m.notIslemi.taslakDegistir('Sahibi cuma geliyor.'));
    const yazili = await bekle(kayit, (x) => x.notIslemi.taslak.length > 0);
    act(() => yazili.notIslemi.kaydet());
    await bekle(kayit, (x) => x.notIslemi.kaydediyor);
    cleanup();
    birak();
    const donus = ciz('ADY-0001', 'ortak', istemci);
    const sonra = await bekle(donus, (x) => Boolean(x.notIslemi?.bekleyenler[0]?.hata));
    expect(sonra.notIslemi.bekleyenler[0]).toMatchObject({
      metin: 'Sahibi cuma geliyor.',
      hata: 'Sunucu yanıt vermedi.',
    });
    act(() => sonra.notIslemi.sil(sonra.notIslemi.bekleyenler[0].kimlik));
    await bekle(donus, (x) => x.notIslemi.bekleyenler.length === 0);
  });

  it('boş notu göndermez', async () => {
    let istek = 0;
    sunucu.use(
      http.post('*/api/v1/crm/notlar', () => {
        istek += 1;
        return HttpResponse.json({ kod: 'not-bos', mesaj: 'Notu yazın.' }, { status: 400 });
      }),
    );
    const kayit = ciz('ADY-0001');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    act(() => m.notIslemi.taslakDegistir('   '));
    const yazili = await bekle(kayit, (x) => x.notIslemi.taslak.length > 0);
    act(() => yazili.notIslemi.kaydet());
    expect(istek).toBe(0);
  });
});

describe('görev kutusunun anında görünen değeri', () => {
  it('istek sürerken seçilen değeri gösterir, hata olunca sunucudaki değere döner', async () => {
    let birak: () => void = () => undefined;
    const bekleme = new Promise<void>((coz) => {
      birak = coz;
    });
    sunucu.use(
      http.patch('*/api/v1/crm/gorevler/:kod', async () => {
        await bekleme;
        return HttpResponse.json(
          { kod: 'surum-eski', mesaj: 'Bu kayıt değişti.' },
          { status: 409 },
        );
      }),
    );
    const kayit = ciz('ADY-0002');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    const gorev = m.gorevler.find((g) => g.kod === 'GRV-0002');
    if (!gorev) throw new Error('Görev yok');
    expect(m.gorevIslemi.tamamMi(gorev)).toBe(false);
    act(() => m.gorevIslemi.degistir(gorev));
    const surerken = await bekle(kayit, (x) => x.gorevIslemi.bekliyorMu(gorev));
    expect(surerken.gorevIslemi.tamamMi(gorev)).toBe(true);
    birak();
    const sonra = await bekle(kayit, (x) => x.gorevIslemi.hata !== null);
    expect(sonra.gorevIslemi.hata).toBe('Bu kayıt değişti.');
    expect(sonra.gorevIslemi.tamamMi(gorev)).toBe(false);
  });

  it('görev isteğinin cevabı gelmezse "yapılamadı" demez', async () => {
    const kayit = ciz('ADY-0001');
    const m = await bekle(kayit, (x) => x.gorevler.length > 0 && x.izin.hazir);
    sunucu.use(http.patch('*/api/v1/crm/gorevler/:kod', () => HttpResponse.error()));
    act(() => m.gorevIslemi.degistir(m.gorevler[0] as never));
    const sonra = await bekle(kayit, (x) => x.gorevIslemi.hata !== null);
    expect(sonra.gorevIslemi.hata).toMatch(/^Cevap gelmedi\. Kayıt yapılmış olabilir\./);
  });
});

describe('useAday: sorumlu ve dönüştürme', () => {
  it('adayı fırsata dönüştürür ve açılan fırsatın kodunu verir', async () => {
    const kayit = ciz('ADY-0003');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.suruyor).toBe(true);
    let kod = '';
    await act(async () => {
      kod = await m.donustur({ firsat_adi: 'Şahin Ev Tekstili mağaza paketi', tutar: 75000 });
    });
    expect(kod).toMatch(/^FRS-\d{4}$/);
    const sonra = await bekle(kayit, (x) => x.donustu);
    expect(sonra.suruyor).toBe(false);
    expect(sonra.durumMetni).toBe('Fırsata dönüştü');
    expect(sonra.oneriler).toEqual([]);
  });

  it('yönetim ekibi sorumluyu değiştirir, ortak sorumlu listesini istemez', async () => {
    let istek = 0;
    sunucu.use(
      http.get('*/api/v1/crm/sorumlular', () => {
        istek += 1;
        return HttpResponse.json({ kod: 'yetki-yok', mesaj: 'Yok.' }, { status: 403 });
      }),
    );
    const ortak = await bekle(ciz('ADY-0001'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(ortak.personel).toBe(false);
    expect(ortak.sorumlular).toEqual([]);
    expect(istek).toBe(0);
    sunucu.resetHandlers();

    const kayit = ciz('ADY-0001', 'sahip');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.sorumlular.length > 0);
    act(() => m.sorumluDegistir('istoc-cozum-03'));
    const sonra = await bekle(
      kayit,
      (x) => x.aday?.sahip_kodu === 'istoc-cozum-03' && x.kayit.hal === 'oldu',
    );
    expect(sonra.kayit.sonuc).toBe('Satış temsilcisini değiştirdiniz.');
    expect(sonra.hareketler[0]?.tur).toBe('atama');
  });

  it('muhasebe adayı yalnız okur: durum değişmez, satış temsilcisi listesi istenmez', async () => {
    let istek = 0;
    sunucu.use(
      http.get('*/api/v1/crm/sorumlular', () => {
        istek += 1;
        return HttpResponse.json({ sorumlular: [] });
      }),
    );
    const kayit = ciz('ADY-0001', 'muhasebe');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.izin).toMatchObject({ yazabilir: false, saltOkur: true, sorumluAtayabilir: false });
    expect(m.gorevIslemi.yazabilir).toBe(false);
    expect(m.notIslemi.yazabilir).toBe(false);
    act(() => m.durumDegistir('uygun'));
    act(() => m.sorumluDegistir('istoc-cozum-03'));
    // İstek gitmez. Bu yüzden sonuç da hata da yazmaz ve aday değişmez.
    const sonra = await bekle(kayit, (x) => x.durum === 'hazir');
    expect([sonra.kayit.sonuc, sonra.kayit.hata]).toEqual([null, null]);
    expect(sonra.aday?.durum).toBe(m.aday?.durum);
    expect(istek).toBe(0);
  });

  it('operasyon satış temsilcisini değiştirebilir, ortak değiştiremez', async () => {
    const operasyon = await bekle(
      ciz('ADY-0001', 'operasyon'),
      (x) => x.durum === 'hazir' && x.sorumlular.length > 0,
    );
    expect(operasyon.izin).toMatchObject({ yazabilir: true, sorumluAtayabilir: true });
    const ortak = await bekle(ciz('ADY-0001'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(ortak.izin).toMatchObject({ yazabilir: true, sorumluAtayabilir: false });
  });
});

/**
 * Kabul cümlesi: Aday sayfasında not alanı "Müşterinin yolu" listesiyle birlikte çizilir.
 * Liste sonradan gelirse not alanı aşağı kayar ve kullanıcı yanlış yere basar.
 */
describe('useAday: sayfa durum listesini bekler', () => {
  const ADAY = 'ADY-0002';

  /** Bir ucun cevabını testin bıraktığı ana kadar tutar ve istekleri sayar. */
  function ucuTut(yol: string, cevap?: () => Response) {
    let birak = () => {};
    const kapi = new Promise<void>((coz) => {
      birak = coz;
    });
    const kayit = { istek: 0, birak: () => birak() };
    sunucu.use(
      http.get(`*/api/v1/crm/${yol}`, async () => {
        kayit.istek += 1;
        await kapi;
        // Cevap verilmezse örnek API'nin kendi cevabı gelir.
        return cevap?.();
      }),
    );
    return kayit;
  }
  const katalogTut = (cevap?: () => Response) => ucuTut('durum-gruplari', cevap);
  const bozuk = () => HttpResponse.json({ kod: 'x', mesaj: 'Liste okunamadı.' }, { status: 500 });

  /** Her çizimdeki durumu sırayla yazar. */
  function durumlariYaz(istemci?: QueryClient) {
    const durumlar: string[] = [];
    const kayit = hookCiz(
      () => {
        const model = useAday(ADAY);
        durumlar.push(model.durum);
        return model;
      },
      'ortak',
      '/crm/adaylar/$adayKodu',
      `/crm/adaylar/${ADAY}`,
      istemci,
    );
    return { durumlar, kayit };
  }

  it('liste gelene kadar yükleniyor kalır, gelince hazır olur', async () => {
    const katalog = katalogTut();
    const kayit = ciz(ADAY);
    const m = await bekle(kayit, (x) => x.aday !== null && x.izin.hazir);
    expect(m.durum).toBe('yukleniyor');
    katalog.birak();
    await bekle(kayit, (x) => x.durum === 'hazir');
    expect(katalog.istek).toBe(1);
  });

  it('listeyi adayın cevabını beklemeden ister', async () => {
    const katalog = katalogTut();
    sunucu.use(http.get('*/api/v1/crm/adaylar/:kod', () => new Promise<never>(() => {})));
    const kayit = ciz(ADAY);
    await bekle(kayit, () => katalog.istek === 1);
    expect(kayit.son?.aday).toBeNull();
    katalog.birak();
  });

  it('izin adaydan sonra gelirse de liste olmadan açılmaz', async () => {
    const izinler = ucuTut('izinler');
    const katalog = katalogTut();
    const { durumlar, kayit } = durumlariYaz();
    await bekle(kayit, (x) => x.aday !== null);
    izinler.birak();
    await bekle(kayit, (x) => x.izin.hazir && katalog.istek === 1);
    expect(durumlar).not.toContain('hazir');
    katalog.birak();
    await bekle(kayit, (x) => x.durum === 'hazir');
  });

  it('liste hata verirse sayfa açılır', async () => {
    const katalog = katalogTut(bozuk);
    const kayit = ciz(ADAY);
    const m = await bekle(kayit, (x) => x.aday !== null && x.izin.hazir);
    expect(m.durum).toBe('yukleniyor');
    katalog.birak();
    const sonra = await bekle(kayit, (x) => x.durum !== 'yukleniyor');
    expect(sonra.durum).toBe('hazir');
    expect(sonra.hataMesaji).toBeUndefined();
  });

  it('izin hata verirse sayfa açılır', async () => {
    const izinler = ucuTut('izinler', bozuk);
    const kayit = ciz(ADAY);
    const m = await bekle(kayit, (x) => x.aday !== null);
    expect(m.durum).toBe('yukleniyor');
    izinler.birak();
    await bekle(kayit, (x) => x.durum === 'hazir', 2_000);
  });

  it('liste hata verince sayfa ikinci denemeyi beklemez', async () => {
    // Uygulamada istemci hatalı isteği bir kez daha dener.
    const istemci = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 60_000 } },
    });
    const katalog = katalogTut(bozuk);
    const kayit = ciz(ADAY, 'ortak', istemci);
    const m = await bekle(kayit, (x) => x.aday !== null && x.izin.hazir);
    expect(m.durum).toBe('yukleniyor');
    katalog.birak();
    await bekle(kayit, (x) => x.durum === 'hazir');
    expect(katalog.istek).toBe(1);
    istemci.clear();
  });

  it.each(['durum-gruplari', 'izinler'])(
    '%s hiç cevap vermezse sayfa süre dolunca açılır',
    async (yol) => {
      const uc = ucuTut(yol);
      const kayit = ciz(ADAY);
      const m = await bekle(kayit, (x) => x.aday !== null);
      expect(m.durum).toBe('yukleniyor');
      await waitFor(() => expect(kayit.son?.durum).toBe('hazir'), {
        timeout: ILK_CIZIM_SINIRI + 2_000,
      });
      uc.birak();
    },
    15_000,
  );

  it('yazma izni olmayan kullanıcıda listeyi istemez ve beklemez', async () => {
    const katalog = katalogTut();
    const m = await bekle(ciz(ADAY, 'muhasebe'), (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.izin.yazabilir).toBe(false);
    expect(katalog.istek).toBe(0);
    katalog.birak();
  });

  it('biçimi yanlış kodda listeyi istemez', async () => {
    const katalog = katalogTut();
    const m = await bekle(ciz('gecersiz'), (x) => x.izin.hazir);
    expect(m.durum).toBe('bulunamadi');
    expect(katalog.istek).toBe(0);
    katalog.birak();
  });

  it('açılmış sayfa, liste yeniden istenince yükleniyor olmaz', async () => {
    const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { durumlar, kayit } = durumlariYaz(istemci);
    await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    const ilkHazir = durumlar.indexOf('hazir');
    const katalog = katalogTut();
    // Liste önbellekten silinir ve baştan istenir. Cevap yoldayken açık form korunur.
    act(() => void istemci.resetQueries({ queryKey: ['crm', 'durum-gruplari'] }));
    await bekle(kayit, () => katalog.istek === 1);
    katalog.birak();
    await bekle(kayit, () => istemci.isFetching() === 0);
    expect(durumlar.slice(ilkHazir)).not.toContain('yukleniyor');
  });
});
