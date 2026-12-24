/**
 * Kabul cümlesi: Sistem yöneticisi yapay zekâ sağlayıcılarını, sırasını ve anahtarlarını yönetir.
 * Başka kullanıcı ekranı açamaz. Anahtarın değeri ekranın hiçbir durumunda kalmaz.
 * Her yazma işlemi sunucunun gerçek cevabını gösterir. Cümleleri sunucu yazar.
 */
import { useQueryClient } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { ornekSistemYoneticisiSec } from '@/baglanti/api/mock/oturumYoneticiSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yapayZekaDeposu, yapayZekaSifirla } from '@/baglanti/api/mock/yapayZeka';
import { bekle, hookCiz } from '../test/hookCiz';
import { useYapayZeka } from './useYapayZeka';

const YOL = '/crm/ayarlar/yapay-zeka';
/** Örnek değer. Gerçek bir anahtar değildir. */
const ORNEK_DEGER = 'ornek-deger-abcd-9876';

/** Sunucuya giden istekler: yöntem, yol ve gövde. */
interface Istek {
  yontem: string;
  yol: string;
  govde: string;
}
let istekler: Istek[] = [];

function ciz(yonetici = true) {
  ornekSistemYoneticisiSec(yonetici);
  return hookCiz(useYapayZeka, 'sahip', YOL, YOL);
}

/** Bütün model nesnesini metne çevirir. İşlevler atlanır. */
const metin = (deger: unknown): string => JSON.stringify(deger);

beforeAll(() => {
  sunucu.listen({ onUnhandledFrame: 'error' });
  sunucu.events.on('request:start', ({ request }) => {
    const kopya = request.clone();
    void kopya.text().then((govde) => {
      istekler.push({ yontem: request.method, yol: new URL(request.url).pathname, govde });
    });
  });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  yapayZekaSifirla();
  ornekRolSec('sahip');
  ornekSistemYoneticisiSec(false);
  istekler = [];
});
afterAll(() => sunucu.close());

const yazilanlar = () => istekler.filter((i) => i.yontem !== 'GET');

describe('useYapayZeka: yetki', () => {
  it('sistem yöneticisi olmayan kullanıcı sunucunun cümlesini görür, veri istenmez', async () => {
    const m = await bekle(ciz(false), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('yasak');
    expect(m.hataMesaji).toBe('Bu ekranı yalnız sistem yöneticisi açabilir.');
    expect(m.saglayicilar).toEqual([]);
    expect(m.kullanim.durum).toBe('bekliyor');
    expect(m.gecisler.durum).toBe('bekliyor');
    expect(istekler.map((i) => i.yol)).toEqual(['/api/v1/yapay-zeka/ayarlar']);
  });
});

describe('useYapayZeka: yetki sonradan kalkarsa', () => {
  it('önbellekteki veriyi göstermez, sunucunun cümlesini yazar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(ilk.saglayicilar).toHaveLength(3);
    // Kullanıcının sistem yöneticisi rolü oturum sürerken kaldırılır.
    ornekSistemYoneticisiSec(false);
    act(() => ilk.tekrarDene());
    const sonra = await bekle(kayit, (x) => x.durum === 'yasak');
    expect(sonra.hataMesaji).toBe('Bu ekranı yalnız sistem yöneticisi açabilir.');
    expect(sonra.saglayicilar).toEqual([]);
    expect(sonra.genel.cumle).toBe('');
    expect(sonra.kullanim.durum).toBe('bekliyor');
    expect(sonra.gecisler.durum).toBe('bekliyor');
  });
});

describe('useYapayZeka: aynı anda tek işlem', () => {
  it('işlem sürerken ikinci isteği göndermez ve bunu söyler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    let sonuc = { tamam: true, metin: '' };
    await act(async () => {
      ilk.dene('yz-0a1b2c3d4e5f');
      sonuc = await ilk.anahtarEkle('openai', 'Yeni anahtar', ORNEK_DEGER);
    });
    expect(sonuc).toEqual({
      tamam: false,
      metin: 'Başka bir işlem sürüyor. Lütfen işlem bitince yeniden deneyin.',
    });
    await bekle(kayit, (x) => x.sonuc !== null && x.bekleyen === null);
    expect(yazilanlar().map((i) => `${i.yontem} ${i.yol}`)).toEqual([
      'POST /api/v1/yapay-zeka/anahtarlar/yz-0a1b2c3d4e5f/dene',
    ]);
  });

  it('işlem sürerken verilen onay düşmez, işlem bitince çalışır', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.anahtarSilmeyiSor('yz-3d4e5f6a7b8c'));
    const soruldu = await bekle(kayit, (x) => x.onay !== null);
    act(() => {
      soruldu.dene('yz-0a1b2c3d4e5f');
      soruldu.onayla();
    });
    // Onay yerinde bekler. Silme isteği gitmedi.
    expect(kayit.son?.onay?.tur).toBe('anahtar-sil');
    const bitti = await bekle(kayit, (x) => x.sonuc !== null && x.bekleyen === null);
    expect(bitti.onay?.tur).toBe('anahtar-sil');
    expect(yazilanlar().some((i) => i.yontem === 'DELETE')).toBe(false);
    act(() => bitti.onayla());
    await bekle(kayit, (x) => x.saglayicilar[1]?.anahtarlar.length === 1);
    expect(yazilanlar().filter((i) => i.yontem === 'DELETE')).toHaveLength(1);
  });
});

describe('useYapayZeka: görünüm', () => {
  it('genel durumu, sırayı ve birincil sağlayıcıyı verir', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.genel).toMatchObject({
      cumle: 'Yapay zekâ kullanıma hazır.',
      acik: true,
      etiket: { metin: 'Hazır' },
    });
    expect(m.saglayicilar.map((s) => [s.siraNo, s.ad, s.birincil])).toEqual([
      [1, 'Claude (Anthropic)', true],
      [2, 'ChatGPT (OpenAI)', false],
      [3, 'Gemini (Google)', false],
    ]);
    expect(m.saglayicilar.map((s) => s.oncelikCumlesi)).toEqual([
      'Sistem önce bu sağlayıcıyı kullanır.',
      'Bu sağlayıcı 2. sırada.',
      'Bu sağlayıcı 3. sırada.',
    ]);
    expect(m.saglayicilar.map((s) => s.hazirCumlesi)).toEqual([
      'Bu sağlayıcıda 2 anahtar hazır.',
      'Bu sağlayıcıda hazır anahtar yok.',
      'Bu sağlayıcıda hazır anahtar yok.',
    ]);
    expect(m.saglayicilar.map((s) => [s.yukari, s.asagi])).toEqual([
      [false, true],
      [true, true],
      [true, false],
    ]);
    expect(m.saglayicilar[0]?.modeller).toEqual([
      { kod: 'hizli', ad: 'Hızlı', model: 'claude-haiku-5-5' },
      { kod: 'dengeli', ad: 'Dengeli', model: 'claude-sonnet-5-6' },
      { kod: 'guclu', ad: 'Güçlü', model: 'claude-opus-5-6' },
    ]);
  });

  it('her anahtarın durumunu kelimeyle ve sunucunun cümlesiyle verir', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    const anahtarlar = m.saglayicilar.flatMap((s) => s.anahtarlar);
    expect(anahtarlar.map((a) => [a.etiket, a.durumAdi, a.sonDort])).toEqual([
      ['Frappe ekranındaki anahtar', 'Hazır', '•••• 7c3e'],
      ['Ana anahtar', 'Hazır', '•••• 1111'],
      ['Yedek anahtar', 'Bekliyor', '•••• 2222'],
      ['Ekip anahtarı', 'Tükendi', '•••• 3333'],
      ['Eski anahtar', 'Geçersiz', '•••• 4444'],
      ['Deneme anahtarı', 'Kapalı', '•••• 5555'],
      ['Ön ödemeli anahtar', 'Tükendi', '•••• 6666'],
    ]);
    const yedek = anahtarlar[2];
    expect(yedek).toMatchObject({
      durumCumlesi:
        'Bu anahtar kısa süreli sınıra takıldı. Sistem anahtarı 18 Kasım 2026 Çarşamba günü saat 14.05 yeniden dener.',
      sonHataCumlesi: 'Anahtar en son şu hatayı verdi: Sağlayıcı kısa süreli sınır bildirdi.',
      yenidenAcilir: true,
      saltOkunur: false,
    });
    expect(anahtarlar[1]).toMatchObject({ sonHataCumlesi: null, yenidenAcilir: false });
    expect(anahtarlar[5]).toMatchObject({
      durumCumlesi: 'Bu anahtar kapalı. Sistem bu anahtarı kullanmaz.',
      etkin: false,
      yenidenAcilir: false,
    });
  });

  it("Frappe'nin kendi ekranındaki anahtarı salt okunur verir", async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    const frappe = m.saglayicilar[0]?.anahtarlar[0];
    expect(frappe).toMatchObject({ kimlik: 'flow:anthropic', saltOkunur: true });
    expect(m.saglayicilar[0]?.frappeDe).toBe(true);
    expect(m.saglayicilar[1]?.frappeDe).toBe(false);
  });

  it('günlük sınırları kelimeyle söyler', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.sinirlar).toMatchObject({
      proje: 500,
      kullanici: 0,
      projeCumlesi: 'Bir proje günde en çok 500 istek yapar.',
      kullaniciCumlesi: 'Kullanıcıların günlük sınırı yok.',
    });
  });

  it('kullanım özetini ve son geçişleri verir', async () => {
    const m = await bekle(
      ciz(),
      (x) => x.kullanim.durum === 'hazir' && x.gecisler.durum === 'hazir',
    );
    expect(m.kullanim.cumle).toBe('Son 7 günde 63 deneme yapıldı.');
    expect(m.kullanim.toplamCumleleri).toEqual([
      'Sağlayıcılar 59 isteği yanıtladı.',
      'Modeller 84.200 belirteç okudu ve 20.300 belirteç yazdı.',
    ]);
    expect(m.kullanim.satirlar).toHaveLength(5);
    expect(m.kullanim.satirlar[0]).toMatchObject({
      saglayici: 'Claude (Anthropic)',
      model: 'claude-sonnet-5-6',
      sonuc: 'İstek yanıtlandı.',
      istek: '42',
    });
    expect(m.gecisler.satirlar[0]).toEqual({
      kod: 'YZG-0003',
      zaman: '18 Kasım 2026 Çarşamba günü saat 13.55',
      cumle:
        'Anahtar kısa süreli sınıra takıldı. İstek “Yedek anahtar” (Claude (Anthropic)) anahtarından “Ana anahtar” (Claude (Anthropic)) anahtarına geçti.',
    });
    expect(m.gecisler.toplamCumlesi).toBe('Sistem toplam 3 geçiş kaydetti.');
  });

  it('boş kullanımı ve boş geçiş listesini dürüstçe söyler', async () => {
    const depo = yapayZekaDeposu();
    depo.kullanim = [];
    depo.gecisler = [];
    const m = await bekle(
      ciz(),
      (x) => x.kullanim.durum === 'hazir' && x.gecisler.durum === 'hazir',
    );
    expect(m.kullanim).toMatchObject({ bos: true, cumle: 'Bu günlerde yapay zekâ isteği yok.' });
    expect(m.kullanim.toplamCumleleri).toEqual([]);
    expect(m.gecisler).toMatchObject({ bos: true, satirlar: [] });
  });

  it('sağlayıcı yokken bağlı olmadığını söyler ve on sağlayıcıyı önerir', async () => {
    const depo = yapayZekaDeposu();
    depo.saglayicilar = [];
    depo.anahtarlar = [];
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.genel).toMatchObject({
      cumle: 'Bu sitede yapay zekâ henüz bağlanmadı.',
      etiket: { metin: 'Bağlı değil' },
    });
    expect(m.saglayicilar).toEqual([]);
    expect(m.eklenebilir).toHaveLength(10);
    expect(m.eklenebilir.find((s) => s.kod === 'azure')).toMatchObject({ adresGerekli: true });
  });
});

describe('useYapayZeka: sıra', () => {
  it('sağlayıcıyı yukarı taşır ve sunucuya bütün sırayı yazar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.saglayiciTasi('openai', -1));
    const sonra = await bekle(kayit, (x) => x.sonuc !== null);
    expect(yazilanlar()).toEqual([
      {
        yontem: 'PUT',
        yol: '/api/v1/yapay-zeka/saglayicilar/sira',
        govde: '{"sira":["openai","anthropic","gemini"]}',
      },
    ]);
    expect(sonra.saglayicilar.map((s) => [s.kod, s.birincil])).toEqual([
      ['openai', true],
      ['anthropic', false],
      ['gemini', false],
    ]);
    expect(sonra.sonuc).toEqual({
      hedef: 'saglayici:openai',
      tur: 'tamam',
      metin: 'Sırayı değiştirdiniz. Sistem önce ChatGPT (OpenAI) sağlayıcısını kullanır.',
    });
  });

  it('en üstteki sağlayıcıyı yukarı taşımaz ve istek göndermez', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.saglayiciTasi('anthropic', -1));
    act(() => ilk.saglayiciTasi('gemini', 1));
    expect(yazilanlar()).toEqual([]);
  });

  it('sunucu sırayı reddederse sunucunun cümlesini yazar ve sırayı değiştirmez', async () => {
    sunucu.use(
      http.put('*/api/v1/yapay-zeka/saglayicilar/sira', () =>
        HttpResponse.json(
          { kod: 'sira-gecersiz', mesaj: 'Sıra listesi bütün sağlayıcıları birer kez taşımalı.' },
          { status: 400 },
        ),
      ),
    );
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.saglayiciTasi('gemini', -1));
    const sonra = await bekle(kayit, (x) => x.sonuc !== null && x.bekleyen === null);
    expect(sonra.sonuc).toEqual({
      hedef: 'saglayici:gemini',
      tur: 'hata',
      metin: 'Sıra listesi bütün sağlayıcıları birer kez taşımalı.',
    });
    expect(sonra.saglayicilar.map((s) => s.kod)).toEqual(['anthropic', 'openai', 'gemini']);
  });
});

describe('useYapayZeka: anahtarın değeri', () => {
  it('değeri yalnız isteğin gövdesinde gönderir ve hiçbir durumda tutmaz', async () => {
    // Kancanın her çizimi kaydedilir. Değer bir an bile duruma girerse bu listede görünür.
    const gorulen: string[] = [];
    ornekSistemYoneticisiSec(true);
    const kayit = hookCiz(
      () => {
        const m = useYapayZeka();
        gorulen.push(metin(m));
        return { m, istemci: useQueryClient() };
      },
      'sahip',
      YOL,
      YOL,
    );
    const ilk = await bekle(kayit, (x) => x.m.durum === 'hazir');
    let sonuc = { tamam: false, metin: '' };
    let soz: Promise<typeof sonuc> = Promise.resolve(sonuc);
    // İş başlar ve ekran bir kez çizilir. İstek henüz bitmedi.
    act(() => {
      soz = ilk.m.anahtarEkle('openai', 'Yeni anahtar', ORNEK_DEGER);
    });
    await act(async () => {
      sonuc = await soz;
    });
    const sonra = await bekle(
      kayit,
      (x) => x.m.saglayicilar[1]?.anahtarlar.some((a) => a.etiket === 'Yeni anahtar') === true,
    );
    // İş sürerken de çizim oldu: "bekleyen" durumu en az bir çizimde doluydu.
    expect(gorulen.some((cizim) => cizim.includes('"is":"anahtar-ekle"'))).toBe(true);
    expect(sonuc).toEqual({ tamam: true, metin: '“Yeni anahtar” anahtarını eklediniz.' });
    const yazilan = yazilanlar();
    expect(yazilan).toHaveLength(1);
    expect(yazilan[0]).toMatchObject({
      yontem: 'POST',
      yol: '/api/v1/yapay-zeka/saglayicilar/openai/anahtarlar',
    });
    expect(JSON.parse(yazilan[0]?.govde ?? '{}')).toEqual({
      etiket: 'Yeni anahtar',
      api_key: ORNEK_DEGER,
    });
    // Değer adreste yoktur.
    expect(istekler.map((i) => i.yol).join(' ')).not.toContain(ORNEK_DEGER);
    // Değer modelde, sorgu önbelleğinde ve yazma önbelleğinde yoktur.
    expect(gorulen.join(' ')).not.toContain(ORNEK_DEGER);
    const onbellek = metin([
      sonra.istemci
        .getQueryCache()
        .getAll()
        .map((s) => s.state),
      sonra.istemci
        .getMutationCache()
        .getAll()
        .map((y) => y.state),
    ]);
    expect(onbellek).not.toContain(ORNEK_DEGER);
    expect(onbellek).not.toContain('api_key');
    const eklenen = sonra.m.saglayicilar[1]?.anahtarlar.find((a) => a.etiket === 'Yeni anahtar');
    expect(eklenen).toMatchObject({ sonDort: '•••• 9876', durumAdi: 'Hazır' });
  });

  it('değeri yenilerken de değeri tutmaz ve durumu sunucudan okur', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    let sonuc = { tamam: false, metin: '' };
    await act(async () => {
      sonuc = await ilk.degeriYenile('yz-3d4e5f6a7b8c', `${ORNEK_DEGER}-5432`);
    });
    expect(sonuc).toEqual({
      tamam: true,
      metin: '“Eski anahtar” anahtarının değerini değiştirdiniz.',
    });
    const sonra = await bekle(
      kayit,
      (x) => x.saglayicilar[1]?.anahtarlar[1]?.sonDort === '•••• 5432',
    );
    expect(sonra.saglayicilar[1]?.anahtarlar[1]).toMatchObject({
      durumAdi: 'Hazır',
      durumCumlesi: 'Bu anahtar kullanıma hazır.',
    });
    expect(metin(sonra)).not.toContain(ORNEK_DEGER);
  });

  it('sunucu anahtarı reddederse sunucunun cümlesini döner', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    let sonuc = { tamam: true, metin: '' };
    await act(async () => {
      sonuc = await ilk.anahtarEkle('openai', 'Ekip anahtarı', ORNEK_DEGER);
    });
    expect(sonuc).toEqual({
      tamam: false,
      metin: 'Bu sağlayıcıda aynı etiketle başka bir anahtar var.',
    });
    await act(async () => {
      sonuc = await ilk.anahtarEkle('openai', 'Kısa değer', 'kisa');
    });
    expect(sonuc).toEqual({
      tamam: false,
      metin: 'Anahtar boşluksuz olmalı ve 8 ile 500 harf arasında olmalı.',
    });
    expect(metin(kayit.son)).not.toContain(ORNEK_DEGER);
  });
});

describe('useYapayZeka: anahtar işlemleri', () => {
  it('silmeden önce onay ister, onaydan sonra siler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.anahtarSilmeyiSor('yz-3d4e5f6a7b8c'));
    const soruldu = await bekle(kayit, (x) => x.onay !== null);
    expect(soruldu.onay).toEqual({
      tur: 'anahtar-sil',
      kimlik: 'yz-3d4e5f6a7b8c',
      hedef: 'anahtar:yz-3d4e5f6a7b8c',
    });
    expect(yazilanlar()).toEqual([]);
    act(() => soruldu.vazgec());
    const vazgecildi = await bekle(kayit, (x) => x.onay === null);
    expect(yazilanlar()).toEqual([]);
    act(() => vazgecildi.anahtarSilmeyiSor('yz-3d4e5f6a7b8c'));
    const yeniden = await bekle(kayit, (x) => x.onay !== null);
    act(() => yeniden.onayla());
    const silindi = await bekle(kayit, (x) => x.saglayicilar[1]?.anahtarlar.length === 1);
    expect(silindi.sonuc).toEqual({
      hedef: 'saglayici:openai',
      tur: 'tamam',
      metin: '“Eski anahtar” anahtarını sildiniz.',
    });
    expect(yazilanlar().map((i) => `${i.yontem} ${i.yol}`)).toEqual([
      'DELETE /api/v1/yapay-zeka/anahtarlar/yz-3d4e5f6a7b8c',
    ]);
  });

  it('kapatmadan önce onay ister, açarken istemez', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.anahtarEtkin('yz-0a1b2c3d4e5f', false));
    const soruldu = await bekle(kayit, (x) => x.onay !== null);
    expect(soruldu.onay?.tur).toBe('anahtar-kapat');
    expect(yazilanlar()).toEqual([]);
    act(() => soruldu.onayla());
    const kapandi = await bekle(
      kayit,
      (x) => x.saglayicilar[0]?.anahtarlar[1]?.durumAdi === 'Kapalı',
    );
    expect(kapandi.sonuc?.metin).toBe('“Ana anahtar” anahtarını kapattınız.');
    act(() => kapandi.anahtarEtkin('yz-0a1b2c3d4e5f', true));
    const acildi = await bekle(
      kayit,
      (x) => x.saglayicilar[0]?.anahtarlar[1]?.durumAdi === 'Hazır',
    );
    expect(acildi.onay).toBeNull();
    expect(acildi.sonuc?.metin).toBe('“Ana anahtar” anahtarını açtınız.');
  });

  it('anahtarı dener ve sunucunun sonuç cümlesini yazar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.dene('yz-0a1b2c3d4e5f'));
    const iyi = await bekle(kayit, (x) => x.sonuc !== null && x.bekleyen === null);
    expect(iyi.sonuc).toEqual({
      hedef: 'anahtar:yz-0a1b2c3d4e5f',
      tur: 'tamam',
      metin: 'Anahtar çalışıyor. Sağlayıcı deneme isteğini yanıtladı.',
    });
    act(() => iyi.dene('yz-3d4e5f6a7b8c'));
    const kotu = await bekle(
      kayit,
      (x) => x.sonuc?.hedef === 'anahtar:yz-3d4e5f6a7b8c' && x.bekleyen === null,
    );
    expect(kotu.sonuc).toMatchObject({ tur: 'hata', metin: 'Sağlayıcı bu anahtarı kabul etmedi.' });
  });

  it('tükenen anahtarı yeniden açar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.yenidenAc('yz-2c3d4e5f6a7b'));
    const sonra = await bekle(kayit, (x) => x.saglayicilar[1]?.anahtarlar[0]?.durumAdi === 'Hazır');
    expect(sonra.sonuc?.metin).toBe('“Ekip anahtarı” anahtarını yeniden açtınız.');
    expect(JSON.parse(yazilanlar()[0]?.govde ?? '{}')).toEqual({ yeniden_ac: true });
  });

  it('Frappe ekranındaki anahtarı silmeye çalışınca sunucunun cümlesini yazar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.anahtarSilmeyiSor('flow:anthropic'));
    act(() => kayit.son?.onayla());
    const sonra = await bekle(kayit, (x) => x.sonuc !== null && x.bekleyen === null);
    expect(sonra.sonuc).toMatchObject({
      tur: 'hata',
      metin:
        "Bu anahtar Frappe ekranında yönetilir. Değişikliği Frappe'nin sağlayıcı ekranında yapın.",
    });
    expect(sonra.saglayicilar[0]?.anahtarlar).toHaveLength(3);
  });
});

describe('useYapayZeka: sağlayıcı ve genel ayar', () => {
  it('ana şalteri onayla kapatır ve sunucunun durum cümlesini gösterir', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.salteriDegistir(false));
    const soruldu = await bekle(kayit, (x) => x.onay !== null);
    expect(soruldu.onay?.tur).toBe('salter-kapat');
    expect(soruldu.genel.acik).toBe(true);
    act(() => soruldu.onayla());
    const kapandi = await bekle(kayit, (x) => !x.genel.acik);
    expect(kapandi.genel).toMatchObject({
      cumle: 'Bu sitede yapay zekâ kapalı.',
      etiket: { metin: 'Kapalı' },
    });
    expect(kapandi.sonuc).toEqual({
      hedef: 'genel',
      tur: 'tamam',
      metin: 'Yapay zekâyı kapattınız.',
    });
  });

  it('günlük sınırları kaydeder, değişmeyen sınırı göndermez', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    let sonuc = { tamam: false, metin: '' };
    await act(async () => {
      sonuc = await ilk.sinirlariKaydet({ proje: 500, kullanici: 40 });
    });
    expect(sonuc).toEqual({ tamam: true, metin: 'Günlük sınırları kaydettiniz.' });
    expect(JSON.parse(yazilanlar()[0]?.govde ?? '{}')).toEqual({ gunluk_kullanici_siniri: 40 });
    const sonra = await bekle(kayit, (x) => x.sinirlar.kullanici === 40);
    expect(sonra.sinirlar.kullaniciCumlesi).toBe('Bir kullanıcı günde en çok 40 istek yapar.');
    await act(async () => {
      sonuc = await sonra.sinirlariKaydet({ proje: 500, kullanici: 40 });
    });
    expect(sonuc).toEqual({ tamam: true, metin: 'Sınırlar zaten böyle. Değişiklik yok.' });
    expect(yazilanlar()).toHaveLength(1);
  });

  it('sağlayıcıyı onayla kapatır, birincil sağlayıcı değişir', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.saglayiciEtkin('anthropic', false));
    const soruldu = await bekle(kayit, (x) => x.onay !== null);
    expect(soruldu.onay).toMatchObject({ tur: 'saglayici-kapat', kimlik: 'anthropic' });
    act(() => soruldu.onayla());
    const sonra = await bekle(kayit, (x) => x.saglayicilar[0]?.etkin === false);
    expect(sonra.saglayicilar.map((s) => [s.kod, s.birincil])).toEqual([
      ['anthropic', false],
      ['openai', true],
      ['gemini', false],
    ]);
    expect(sonra.saglayicilar[0]?.oncelikCumlesi).toBe(
      'Bu sağlayıcı kapalı. Sistem bu sağlayıcıyı kullanmaz.',
    );
    expect(sonra.sonuc?.metin).toBe('Claude (Anthropic) sağlayıcısını kapattınız.');
  });

  it('sağlayıcı ekler, modellerini kaydeder ve anahtarsız sağlayıcıyı siler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    let sonuc = { tamam: false, metin: '' };
    await act(async () => {
      sonuc = await ilk.saglayiciEkle({ kod: 'azure' });
    });
    expect(sonuc).toEqual({ tamam: false, metin: 'Sağlayıcının adresi `https://` ile başlamalı.' });
    await act(async () => {
      sonuc = await ilk.saglayiciEkle({ kod: 'mistral' });
    });
    expect(sonuc.metin).toBe('Mistral sağlayıcısını eklediniz. Şimdi bir anahtar ekleyin.');
    const eklendi = await bekle(kayit, (x) => x.saglayicilar.length === 4);
    expect(eklendi.saglayicilar[3]).toMatchObject({ kod: 'mistral', silinebilir: true });
    expect(eklendi.saglayicilar[0]?.silinebilir).toBe(false);
    await act(async () => {
      sonuc = await eklendi.modelleriKaydet('mistral', {
        hizli: 'mistral-kucuk',
        dengeli: 'mistral-orta',
        guclu: null,
      });
    });
    expect(sonuc).toEqual({ tamam: true, metin: 'Mistral modellerini kaydettiniz.' });
    const modelli = await bekle(
      kayit,
      (x) => x.saglayicilar[3]?.modeller[0]?.model === 'mistral-kucuk',
    );
    act(() => modelli.saglayiciSilmeyiSor('mistral'));
    act(() => kayit.son?.onayla());
    const silindi = await bekle(kayit, (x) => x.saglayicilar.length === 3);
    expect(silindi.sonuc).toEqual({
      hedef: 'saglayicilar',
      tur: 'tamam',
      metin: 'Mistral sağlayıcısını sildiniz.',
    });
  });
});
