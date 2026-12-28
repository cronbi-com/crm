/**
 * Kabul cümlesi: Ortak adayına tanıtım e-postasını önizler ve gönderir. Alıcıyı ve metni sunucu
 * hazırlar. İşletme sahibi e-posta ayarlarını görür, kaydeder ve bağlantıyı sınar.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useEpostaAyarlari } from './useEpostaAyarlari';
import { useEpostaGonderimi, type EpostaHedefi } from './useEpostaGonderimi';

const gonderim = (hedef: EpostaHedefi | null, rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(() => useEpostaGonderimi(hedef, true), rol, '/crm/eposta', '/crm/eposta');
const ayarlar = (rol: Parameters<typeof hookCiz>[1]) =>
  hookCiz(useEpostaAyarlari, rol, '/crm/ayarlar/eposta', '/crm/ayarlar/eposta');

const ADAY: EpostaHedefi = { tur: 'tanitim', kayitTuru: 'aday', kayitKodu: 'ADY-0001' };

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useEpostaGonderimi', () => {
  it('alıcıyı ve hazır metni sunucudan alır, kitle değişince önizlemeyi yeniler', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    expect(ilk.durum).toBe('hazir');
    expect(ilk.secenekVar).toBe(true);
    expect(ilk.aliciCumlesi).toBe(
      'E-posta Ayşe Korkmaz adlı kişiye gidecek. Adresi aday01@ornek.test.',
    );
    expect(ilk.onizleme?.konu).toBe('Müşterilerinizin SGK teşvikleri tek panelde');
    await act(() => ilk.secenekYaz({ kitle: 'ik-calisan', kartlar: [] }));
    const sonra = await bekle(
      kayit,
      (m) => m.onizleme?.konu === 'Sağlık raporu ve İŞKUR işleri için kısa bir not',
    );
    expect(sonra.onizlemeHatasi).toBeNull();
  });

  it('projenin hazır metni yoksa beklemez, sunucunun cümlesini gösterir', async () => {
    const cumle = 'Bu projenin teklif belgesi ve e-posta metni henüz hazır değil.';
    sunucu.use(
      http.get('*/api/v1/crm/eposta/secenekler', () =>
        HttpResponse.json({
          kitleler: [],
          kartlar: [],
          urunler: [],
          en_cok_kart: 3,
          gonderim_hazir: false,
          gonderim_cumlesi: cumle,
        }),
      ),
      http.post('*/api/v1/crm/eposta/onizle', () =>
        HttpResponse.json({ kod: 'hazir-metin-yok', mesaj: cumle }, { status: 409 }),
      ),
    );
    const m = await bekle(gonderim(ADAY), (x) => x.onizlemeHatasi !== null);
    expect(m.durum).toBe('hazir');
    expect(m.hazir).toBe(false);
    expect(m.onizleme).toBeNull();
    expect(m.onizlemeHatasi).toBe(cumle);
  });

  it('sunucu bir alanı reddedince son önizleme kalır, alan düzelince uyarı kalkar', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    const cumle = 'Bu metin en çok 400 karakter olabilir.';
    sunucu.use(
      http.post('*/api/v1/crm/eposta/onizle', () =>
        HttpResponse.json({ kod: 'alan-gecersiz', mesaj: cumle }, { status: 400 }),
      ),
      http.put('*/api/v1/crm/eposta/taslak', () =>
        HttpResponse.json({ kod: 'alan-gecersiz', mesaj: cumle }, { status: 400 }),
      ),
    );
    act(() => ilk.metinYaz('selam', 'Çok uzun metin'));
    const hatali = await bekle(kayit, (m) => m.onizlemeHatasi !== null);
    expect(hatali.onizlemeHatasi).toBe(cumle);
    expect(hatali.durum).toBe('hazir');
    expect(hatali.onizleme).toEqual(ilk.onizleme);
    // Kaydedilmeyen metin gönderilmez. Yoksa müşteriye ekrandakinden başka bir e-posta gider.
    await act(() => hatali.gonder());
    expect(kayit.son?.hata).toBe(
      'Son değişikliğiniz kaydedilmedi. Bu yüzden e-postayı göndermedik.',
    );
    expect(kayit.son?.kilitli).toBe(false);
    sunucu.resetHandlers();
    act(() => hatali.metinYaz('selam', 'Merhaba,'));
    const sonra = await bekle(kayit, (m) => m.kayit.durum === 'kaydedildi');
    expect(sonra.onizlemeHatasi).toBeNull();
    expect(sonra.hata).toBeNull();
  });

  it('e-postayı gönderir, sonucu cümleyle söyler ve ikinci kez göndermez', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    await act(() => ilk.gonder());
    const sonra = await bekle(kayit, (m) => m.gonderim !== null);
    // Sıradaki e-posta gönderildi diye yazılmaz.
    expect(sonra.gonderim).toMatchObject({
      durum: 'kuyrukta',
      cumle: 'E-posta gönderim sırasında bekliyor.',
    });
    expect(sonra.kilitli).toBe(true);
  });

  it('teklif e-postasında eki ve belge önizlemesini verir', async () => {
    const kayit = gonderim({
      tur: 'teklif',
      kayitTuru: 'firsat',
      kayitKodu: 'FRS-0001',
      teklifKodu: 'TKL-0001',
    });
    const m = await bekle(kayit, (x) => x.onizleme !== null);
    expect(m.secenekVar).toBe(false);
    expect(m.onizleme?.ekler.map((ek) => ek.ad)).toEqual(['Teklif-TKL-0001.pdf']);
    expect(m.onizleme?.belge_html).toContain('Genel toplam');
  });

  it('başka ortağın adayını bulunamadı sayar, hedef yokken bekler', async () => {
    const yok = await bekle(
      gonderim({ ...ADAY, kayitKodu: 'ADY-0008' }),
      (m) => m.durum !== 'yukleniyor',
    );
    expect(yok.durum).toBe('bulunamadi');
    expect((await bekle(gonderim(null), () => true)).durum).toBe('yukleniyor');
  });
});

describe('useEpostaGonderimi: imza', () => {
  it('imza değişikliği istenirse yalnız bu e-postada kalır, vazgeçince kayıtlı imza döner', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    expect(ilk.imzaBuEpostada).toBe(false);
    act(() => ilk.imzaKapsamiSec(true));
    act(() => kayit.son?.metinYaz('imza:unvan', 'Proje sorumlusu'));
    const ozel = await bekle(kayit, (m) => m.onizleme?.html.includes('Proje sorumlusu') ?? false);
    expect(ozel.imzaBuEpostada).toBe(true);
    // Kayıtlı imza değişmedi. Başka e-postada eski imza durur.
    expect(crmDeposu().eposta.imzalar).toEqual({});
    act(() => ozel.imzaKapsamiSec(false));
    const sonra = await bekle(
      kayit,
      (m) => m.onizlemeGuncel && !(m.onizleme?.html.includes('Proje sorumlusu') ?? true),
    );
    expect(sonra.imzaBuEpostada).toBe(false);
  });

  it('kullanıcı imzasını kaydeder ve teklif belgesi yeni imzayı taşır', async () => {
    const kayit = gonderim({
      tur: 'teklif',
      kayitTuru: 'firsat',
      kayitKodu: 'FRS-0001',
      teklifKodu: 'TKL-0001',
    });
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    act(() => ilk.metinYaz('imza:unvan', 'Kıdemli satış danışmanı', false));
    act(() => ilk.metinYaz('imza:telefon', '0 (532) 000 00 00'));
    const sonra = await bekle(
      kayit,
      (m) => m.onizleme?.belge_html?.includes('Kıdemli satış danışmanı') ?? false,
    );
    expect(sonra.kayit.durum).toBe('kaydedildi');
    expect(sonra.onizleme?.belge_html).toContain('0 (532) 000 00 00');
  });
});

describe('useEpostaGonderimi: otomatik kayıt', () => {
  it('hızlı değişen iki metni birlikte kaydeder, sayfa yeniden açılınca metin yerindedir', async () => {
    const istekler: unknown[] = [];
    sunucu.events.on('request:start', ({ request }) => {
      if (request.method === 'PUT')
        void request
          .clone()
          .json()
          .then((g) => istekler.push(g));
    });
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    act(() => {
      ilk.metinYaz('selam', 'Merhaba,', false);
      ilk.metinYaz('urun-basligi', 'Neler yapabilirsiniz?', false);
    });
    expect(kayit.son?.kayit.durum).toBe('kaydediliyor');
    await bekle(kayit, (m) => m.kayit.durum === 'kaydedildi');
    sunucu.events.removeAllListeners();
    expect(istekler).toHaveLength(1);
    const yeniden = await bekle(gonderim(ADAY), (m) => m.onizleme !== null);
    expect(yeniden.onizleme?.html).toContain('Merhaba,');
    expect(yeniden.onizleme?.html).toContain('Neler yapabilirsiniz?');
    expect(yeniden.metinDegisti).toBe(true);
  });

  it('beklemeden gönderince son yazılan metin gider', async () => {
    let giden: { metinler?: Record<string, string> } = {};
    sunucu.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/eposta/gonder')) {
        void request
          .clone()
          .json()
          .then((g) => (giden = g as typeof giden));
      }
    });
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    act(() => ilk.metinYaz('selam', 'Son yazılan,', false));
    await act(async () => kayit.son?.gonder());
    sunucu.events.removeAllListeners();
    expect(kayit.son?.kilitli).toBe(true);
    expect(giden.metinler).toEqual({ selam: 'Son yazılan,' });
  });

  it('hazır metne döner ve yazılanları geri getirir', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    act(() => ilk.metinYaz('selam', 'Merhaba,'));
    act(() => kayit.son?.hazirMetneDon());
    expect(kayit.son?.metinDegisti).toBe(false);
    expect(kayit.son?.geriGetirilebilir).toBe(true);
    act(() => kayit.son?.metinleriGeriGetir());
    const son = await bekle(kayit, (m) => m.onizleme?.html.includes('Merhaba,') ?? false);
    expect(son.metinDegisti).toBe(true);
    expect(son.geriGetirilebilir).toBe(false);
  });

  it('yarım yazılan e-posta adresini kaydetmeye çalışmaz', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    act(() => ilk.metinYaz('imza:eposta', 'seda@', false));
    expect(kayit.son?.kayit.durum).toBe('bos');
    act(() => ilk.metinYaz('imza:eposta', 'seda@ornek.test', false));
    const son = await bekle(kayit, (m) => m.onizleme?.html.includes('seda@ornek.test') ?? false);
    expect(son.kayit.durum).toBe('kaydedildi');
  });
});

describe('useEpostaGonderimi: ekrandaki ile giden aynı kalır', () => {
  const ret = (yol: string, kod: string, mesaj: string, durum = 400) =>
    http[yol.endsWith('gonder') || yol.endsWith('onizle') ? 'post' : 'put'](
      `*/api/v1/crm/eposta/${yol}`,
      () => HttpResponse.json({ kod, mesaj }, { status: durum }),
    );

  it('hazır metne dönünce belge aynı olsa da şablon yeniden çizilir', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    sunucu.use(ret('onizle', 'alan-gecersiz', 'Uzun.'), ret('taslak', 'alan-gecersiz', 'Uzun.'));
    act(() => ilk.metinYaz('selam', 'x'.repeat(401)));
    const hatali = await bekle(kayit, (m) => m.kayit.durum === 'hata');
    // Reddedilen metin ekranda kalır. Eski belge onun yerine geçmez.
    expect(hatali.onizlemeGuncel).toBe(false);
    sunucu.resetHandlers();
    act(() => hatali.hazirMetneDon());
    const son = await bekle(kayit, (m) => m.onizlemeGuncel);
    expect(son.onizleme?.duzenleme_html).toBe(ilk.onizleme?.duzenleme_html);
    expect(son.belgeSurumu).toBeGreaterThan(ilk.belgeSurumu);
  });

  it('reddedilen imza ekranda kalır, hazır metne dönünce bırakılır', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    act(() => ilk.metinYaz('imza:unvan', 'x'.repeat(81)));
    const hatali = await bekle(kayit, (m) => m.kayit.durum === 'hata');
    expect(hatali.onizlemeGuncel).toBe(false);
    act(() => hatali.hazirMetneDon());
    await bekle(kayit, (m) => m.onizlemeGuncel);
    act(() => kayit.son?.metinYaz('imza:telefon', '0 (532) 000 00 00'));
    await bekle(kayit, (m) => m.onizleme?.html.includes('0 (532) 000 00 00') ?? false);
    expect(kayit.son?.kayit.durum).toBe('kaydedildi');
  });

  it('taslak okunamazsa hatayı söyler, hazır metni taslağın üstüne yazmaz', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/eposta/taslak', () => HttpResponse.json({}, { status: 500 }), {
        once: true,
      }),
    );
    const kayit = gonderim(ADAY);
    const hatali = await bekle(kayit, (m) => m.durum !== 'yukleniyor');
    expect(hatali.durum).toBe('hata');
    expect(hatali.onizleme).toBeNull();
    act(() => hatali.tekrarDene());
    expect((await bekle(kayit, (m) => m.onizleme !== null)).durum).toBe('hazir');
  });

  it('gördüğü önizlemenin izini yollar, önizleme eskiyse yenisini getirir', async () => {
    const izler: unknown[] = [];
    const cumle = 'Önizleme siz bakarken değişti.';
    sunucu.use(
      http.post('*/api/v1/crm/eposta/gonder', async ({ request }) => {
        izler.push(((await request.json()) as { kaynak_izi?: string }).kaynak_izi);
        return HttpResponse.json({ kod: 'onizleme-eski', mesaj: cumle }, { status: 409 });
      }),
    );
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    await act(() => ilk.gonder());
    expect(izler).toEqual([ilk.onizleme?.kaynak_izi]);
    expect(kayit.son?.hata).toBe(cumle);
    expect(kayit.son?.kilitli).toBe(false);
  });

  it('önceki hâli giden e-postanın yeni hâli yeni anahtarla gider', async () => {
    const anahtarlar: (string | null)[] = [];
    sunucu.use(
      http.post('*/api/v1/crm/eposta/gonder', ({ request }) => {
        anahtarlar.push(request.headers.get('Idempotency-Key'));
        return anahtarlar.length === 1
          ? HttpResponse.json(
              { kod: 'onceki-gonderildi', mesaj: 'Önceki hâli gitti.' },
              { status: 409 },
            )
          : undefined;
      }),
    );
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    await act(() => ilk.gonder());
    await act(async () => kayit.son?.gonder());
    expect(kayit.son?.kilitli).toBe(true);
    expect(new Set(anahtarlar).size).toBe(2);
  });

  it('yarım kalan adres gönderirken kaydedilir, sunucu reddederse e-posta gitmez', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    act(() => ilk.metinYaz('imza:eposta', 'seda@', false));
    await act(async () => kayit.son?.gonder());
    expect(kayit.son?.kilitli).toBe(false);
    expect(kayit.son?.kayit.durum).toBe('hata');
  });
});

describe('useEpostaAyarlari', () => {
  it('ayarları, anahtar durumunu ve uç noktalarını verir', async () => {
    const m = await bekle(ayarlar('sahip'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('hazir');
    expect(m.durumCumlesi).toBe('E-posta gönderimi hazır.');
    expect(m.anahtarCumleleri).toEqual([
      'Mailgun gönderim anahtarı kayıtlı değil.',
      'Mailgun bildirim anahtarı kayıtlı değil.',
    ]);
    expect(m.ucNoktalari).toHaveLength(5);
    expect(m.baslangic).not.toHaveProperty('api_anahtari');
  });

  it('kaydedilemezse nedenini söyler ve formu yeniden kurmaz', async () => {
    sunucu.use(
      http.put('*/crm/eposta/ayarlar', () =>
        HttpResponse.json({ kod: 'hata', mesaj: 'Ayarlar kaydedilemedi.' }, { status: 500 }),
      ),
    );
    const kayit = ayarlar('sahip');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() => ilk.kaydet({ ...ilk.baslangic, gonderen_adi: 'Yeni ad' }));
    const sonra = await bekle(kayit, (x) => x.hata !== null);
    expect(sonra.hata).toBeTruthy();
    expect(sonra.sonuc).toBeNull();
    // Form anahtarı değişirse form yeniden kurulur ve yazılanlar silinir.
    expect(sonra.formSurumu).toBe(ilk.formSurumu);
  });

  it('ayarı kaydeder ve bağlantıyı sınar', async () => {
    const kayit = ayarlar('sahip');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() => ilk.kaydet({ ...ilk.baslangic, api_anahtari: 'key-gizli' }));
    const sonra = await bekle(kayit, (x) => x.sonuc !== null);
    expect(sonra.sonuc).toBe('Ayarları kaydettiniz.');
    expect(sonra.anahtarCumleleri[0]).toBe('Mailgun gönderim anahtarı kayıtlı.');
    act(() => sonra.sina());
    const sinanmis = await bekle(kayit, (x) => x.sinama !== null);
    expect(sinanmis.sinama?.cumle).toBe('Bağlantı sınaması geçti.');
    expect(sinanmis.sinama?.adimlar.map((a) => a.durumAdi)).toEqual(['Geçti', 'Geçti', 'Geçti']);
  });

  it('işletme sahibi olmayan kullanıcıya ayarları göstermez', async () => {
    expect((await bekle(ayarlar('ortak'), (x) => x.durum !== 'yukleniyor')).durum).toBe('yasak');
  });
});
