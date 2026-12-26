/**
 * Kabul cümlesi: İnternet kesilince yazılan kaybolmaz. Bağlantı gelince bir kez gider, çift kayıt açılmaz.
 */
import { Blob as NodeBlobu, File as NodeDosyasi } from 'node:buffer';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { sahaAc, sahaBaglantisi, sahaKapat, sahaYerYok } from './depo';
import {
  fotoEkle,
  fotoOku,
  isEkle,
  isleriGonder,
  isSonucu,
  musteriAc,
  musteriYaz,
  notuGeriAl,
  sahaDurumu,
  sahaSil,
  taslakYaz,
  yenidenGonder,
  yeniTaslak,
} from '.';

const KISI = { proje: 'istoc', eposta: 'ortak@ornek.com' };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const ALANLAR = { ad: 'Deniz Örnek', telefon: '+90 555 010 20 30', kaynak: 'fuar' };

beforeAll(async () => {
  sunucu.listen({ onUnhandledFrame: 'error' });
  // jsdom sınıflarını Node fetch çok parçalı gövdeye çeviremez. Node'un kendi sınıfları kullanılır.
  const yerelFormData = (await new Response(new URLSearchParams('a=b')).formData()).constructor;
  vi.stubGlobal('FormData', yerelFormData);
  vi.stubGlobal('File', NodeDosyasi);
  vi.stubGlobal('Blob', NodeBlobu);
});
beforeEach(() => {
  ornekRolSec('ortak');
  sahaAc(KISI);
});
afterEach(() => {
  kapat();
  sunucu.resetHandlers();
  sahaSil();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
  vi.restoreAllMocks();
});
afterAll(() => sunucu.close());

const notlar = () => crmDeposu().notlar.filter((n) => n.metin === 'Fiyat sordu.');
let kapat: () => void = () => undefined;
const mevcut = () => {
  kapat = musteriAc('m1', { tur: 'aday', kod: 'ADY-0001', ad: 'Örnek' });
};
const notYaz = () => isEkle('m1', { tur: 'not', metin: 'Fiyat sordu.' });
/** Sunucu isteği işler ama yanıt telefona ulaşmaz. */
function yanitiKopar(yol: string, kez: number) {
  let sayi = 0;
  const asil = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (istek, ayar) => {
    const yanit = await asil(istek, ayar);
    const adres = istek instanceof Request ? istek.url : String(istek);
    if (adres.includes(yol) && sayi < kez) {
      sayi += 1;
      throw new TypeError('Failed to fetch');
    }
    return yanit;
  });
}

describe('sahadaki kayıtların gönderilmesi', () => {
  it('önce aday, sonra notları ve randevusu gider', async () => {
    isEkle('m1', { tur: 'not', metin: 'Fiyat sordu.' });
    isEkle('m1', {
      tur: 'randevu',
      randevu: { tur: 'ziyaret', tarih: '2026-11-19', saat: '14:30' },
    });
    isEkle('m1', { tur: 'aday', alanlar: ALANLAR, mukerrer_onayi: false });
    await isleriGonder();
    const aday = crmDeposu().adaylar.at(-1);
    expect(aday?.ad).toBe('Deniz Örnek');
    expect(notlar().map((n) => n.kayit_kodu)).toEqual([aday?.kod]);
    expect(crmDeposu().randevular.at(-1)?.aday_kodu).toBe(aday?.kod);
    // Tamamlanan kaydın hiçbir bilgisi cihazda kalmaz.
    expect(sahaDurumu()).toEqual({ taslak: null, musteriler: {}, isler: [] });
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('Deniz');
  });

  it('yanıt yolda kaybolursa aynı kayıt ikinci kez açılmaz', async () => {
    const once = crmDeposu().adaylar.length;
    yanitiKopar('/crm/adaylar', 1);
    isEkle('m1', { tur: 'aday', alanlar: ALANLAR, mukerrer_onayi: false });
    await isleriGonder();
    expect(sahaBaglantisi()).toBe('yok');
    expect(sahaDurumu().isler).toHaveLength(1);
    await isleriGonder();
    expect(sahaBaglantisi()).toBe('var');
    expect(crmDeposu().adaylar).toHaveLength(once + 1);
  });

  it('internet yokken hiçbir istek gitmez ve kayıt cihazda durur', async () => {
    mevcut();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const sonuc = await isSonucu(notYaz(), 1000);
    expect(sonuc).toBe('bekliyor');
    expect(notlar()).toHaveLength(0);
    expect(JSON.stringify({ ...window.localStorage })).toContain('Fiyat sordu.');
  });

  it('sunucu hatası geçicidir, kural hatası iş bekletmez', async () => {
    mevcut();
    sunucu.use(
      http.post('*/crm/notlar', () => HttpResponse.json({}, { status: 503 }), { once: true }),
    );
    notYaz();
    await isleriGonder();
    expect(sahaBaglantisi()).toBe('sunucu-yok');
    await isleriGonder();
    expect(notlar()).toHaveLength(1);
    const kimlik = isEkle('m1', { tur: 'not', metin: '' });
    const sonuc = await isSonucu(kimlik, 1000);
    expect(sonuc).toMatchObject({ durum: 'hata', hata: { durum: 400, mesaj: 'Notu yazın.' } });
    yenidenGonder(kimlik);
    await isleriGonder();
    expect(sahaDurumu().isler.filter((i) => i.durum === 'hata')).toHaveLength(1);
    kapat();
    expect(sahaDurumu().isler).toHaveLength(1);
  });

  it('geri alınan not gitmediyse hiç gitmez, gittiyse sunucudan da silinir', async () => {
    mevcut();
    notuGeriAl(notYaz());
    await isleriGonder();
    expect(notlar()).toHaveLength(0);

    mevcut();
    const giden = notYaz();
    await isleriGonder();
    expect(notlar()).toHaveLength(1);
    notuGeriAl(giden);
    await isleriGonder();
    expect(notlar()).toHaveLength(0);

    // Yanıtı kaybolan not sunucuda olabilir. Önce kodu öğrenilir, sonra silinir.
    yanitiKopar('/crm/notlar', 1);
    const supheli = notYaz();
    await isleriGonder();
    notuGeriAl(supheli);
    await isleriGonder();
    expect(notlar()).toHaveLength(0);
    expect(sahaDurumu().isler.filter((i) => i.durum !== 'bitti')).toEqual([]);
  });

  it('kaydedilen aday düzeltilince ikinci aday açılmaz', async () => {
    taslakYaz({ ...yeniTaslak(), musteri: 'm1' });
    isEkle('m1', {
      tur: 'aday',
      alanlar: { ...ALANLAR, sehir: 'Bursa' },
      mukerrer_onayi: false,
    });
    await isleriGonder();
    const sayi = crmDeposu().adaylar.length;
    isEkle('m1', { tur: 'aday-duzelt', alanlar: { ...ALANLAR, ad: 'Deniz Yeni', sehir: '' } });
    await isleriGonder();
    expect(crmDeposu().adaylar).toHaveLength(sayi);
    expect(crmDeposu().adaylar.at(-1)).toMatchObject({ ad: 'Deniz Yeni', sehir: null });
  });
});

describe('cihazda saklama', () => {
  it('yenilenen sayfa taslağı bulur, başka kişi bulamaz', () => {
    taslakYaz({ ...yeniTaslak(), telefon: '+90 555 010 20 30' });
    const saklanan = { ...window.localStorage };
    sahaSil();
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith('sp:saha:'))).toEqual([]);
    for (const [ad, deger] of Object.entries(saklanan))
      window.localStorage.setItem(ad, String(deger));
    sahaAc(KISI);
    expect(sahaDurumu().taslak?.telefon).toBe('+90 555 010 20 30');
    sahaAc({ ...KISI, eposta: 'baska@ornek.com' });
    expect(sahaDurumu().taslak).toBeNull();
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('555');
  });

  it('oturum kapanınca taslak silinir, gitmeyen kayıt aynı kişiyi bekler', () => {
    mevcut();
    taslakYaz({ ...yeniTaslak(), telefon: '+90 555 010 20 30' });
    notYaz();
    sahaKapat();
    sahaAc(KISI);
    expect(sahaDurumu().taslak).toBeNull();
    expect(sahaDurumu().isler).toHaveLength(1);
  });

  it('fotoğraf yer olmasa da gider, iş bitip ekran kapanınca cihazdan silinir', async () => {
    // Test ortamında IndexedDB yoktur. Bu, telefonda yer kalmaması gibidir: fotoğraf bellekte durur.
    const foto = await fotoEkle(new Blob([JPEG], { type: 'image/jpeg' }));
    expect(sahaYerYok()).toBe(true);
    mevcut();
    const kimlik = isEkle('m1', { tur: 'foto', foto });
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('data:image');
    expect(await isSonucu(kimlik, 5_000)).toMatchObject({ durum: 'bitti' });
    expect(crmDeposu().ekler.at(-1)).toMatchObject({ kayit_kodu: 'ADY-0001', kart: { yuz: 'on' } });
    expect(await fotoOku(foto)).not.toBeNull();
    kapat();
    await vi.waitFor(async () => expect(await fotoOku(foto)).toBeNull());
    expect(sahaYerYok()).toBe(false);
  });

  it('önceki sürümün bıraktığı fotoğraf da gider', async () => {
    mevcut();
    const kimlik = isEkle('m1', { tur: 'foto', foto: '', veri: 'data:image/jpeg;base64,/9j/4AAQ' });
    expect(await isSonucu(kimlik, 5_000)).toMatchObject({ durum: 'bitti' });
  });

  it('cihazda bulunmayan fotoğraf sırayı durdurmaz, ne yapılacağını söyler', async () => {
    mevcut();
    const kimlik = isEkle('m1', { tur: 'foto', foto: 'yok' });
    notYaz();
    expect(await isSonucu(kimlik, 5_000)).toMatchObject({
      durum: 'hata',
      hata: { mesaj: 'Fotoğraf bu telefonda bulunamadı. Yeniden çekin.' },
    });
    await vi.waitFor(() => expect(notlar()).toHaveLength(1));
  });

  it('depo geçici olarak açılmazsa fotoğraf işi sırada kalır, depo açılınca gider', async () => {
    // Depo ilk açılışta hata verir. İkinci denemede fotoğraf oradadır.
    let bozuk = true;
    const kayit = { kimlik: 'f1', tur: 'image/jpeg', veri: JPEG.buffer };
    const olay = (oge: Record<string, unknown>, ad: string) =>
      queueMicrotask(() => (oge[ad] as (() => void) | undefined)?.());
    vi.stubGlobal('indexedDB', {
      open: () => {
        const istek: Record<string, unknown> = {
          result: {
            transaction: () => {
              const islem: Record<string, unknown> = {
                objectStore: () => ({
                  get: () => ({ result: kayit }),
                  delete: () => ({}),
                  getAll: () => ({ result: [] }),
                  clear: () => ({}),
                }),
              };
              setTimeout(() => olay(islem, 'oncomplete'));
              return islem;
            },
          },
        };
        setTimeout(() => olay(istek, bozuk ? 'onerror' : 'onsuccess'));
        return istek;
      },
    });
    try {
      mevcut();
      const kimlik = isEkle('m1', { tur: 'foto', foto: 'f1' });
      await isleriGonder();
      expect(sahaDurumu().isler.find((i) => i.kimlik === kimlik)?.durum).toBe('bekliyor');
      bozuk = false;
      expect(await isSonucu(kimlik, 5_000)).toMatchObject({ durum: 'bitti' });
    } finally {
      vi.stubGlobal('indexedDB', undefined);
    }
  });

  it('oturumun süresi dolunca çekilen kart aynı kişiyi bekler, çıkışta silinir', async () => {
    const foto = await fotoEkle(new Blob([JPEG]));
    const on = { foto, okuma: 'bekliyor' as const, deneme: 1 };
    const kisiler = [{ kimlik: 'kart-bir-01', yuzler: { on }, alanlar: {} }];
    taslakYaz({ ...yeniTaslak(), kisiler });
    sahaKapat();
    sahaAc(KISI);
    expect(sahaDurumu().taslak?.kisiler).toEqual(kisiler);
    expect(await fotoOku(foto)).not.toBeNull();
    sahaSil();
    expect(await fotoOku(foto)).toBeNull();
  });

  it('önceki sürümün taslağı kaybolmaz: yazılan bilgi ve fotoğraf ilk kişiye geçer', () => {
    const anahtar = 'sp:saha:istoc:eski@ornek.com';
    const veri = 'data:image/jpeg;base64,/9j/4AAQ';
    sahaSil();
    window.localStorage.setItem(
      anahtar,
      JSON.stringify({
        taslak: {
          musteri: 'm1',
          adim: 'kartvizit',
          iletisim: 'telefon',
          telefon: '+90 555 010 20 30',
          eposta: '',
          kart: { ad: 'Ege Örnek', unvan: 'Müdür', kurum_adi: 'Örnek Mobilya' },
          foto: { ad: 'kartvizit.jpg', veri },
        },
      }),
    );
    sahaAc({ proje: 'istoc', eposta: 'eski@ornek.com' });
    expect(sahaDurumu().taslak).toMatchObject({
      yarim: true,
      kart: { kurum_adi: 'Örnek Mobilya' },
      kisiler: [
        {
          alanlar: { ad: 'Ege Örnek', unvan: 'Müdür', telefon: '+90 555 010 20 30' },
          yuzler: { on: { veri } },
        },
      ],
    });
  });

  it('üç kart tek aday ve üç kişi açar, kartlar kişilerine bağlanır', async () => {
    const kartlar = await Promise.all(
      ['ana', 'iki', 'uc'].map(async (ad) => ({
        kimlik: `kart-${ad}-01`,
        foto: await fotoEkle(new Blob([JPEG], { type: 'image/jpeg' })),
      })),
    );
    for (const { kimlik, foto } of kartlar)
      isEkle('m1', { tur: 'foto', kart: { kimlik, yuz: 'on' }, foto });
    isEkle('m1', { tur: 'kisi', kisi: 'kart-iki-01', alanlar: { ad: 'Ece Kartlı' } });
    isEkle('m1', {
      tur: 'ana-kisi',
      kisi: 'kart-iki-01',
      ad: 'Ece Kartlı',
      eposta: 'e@ornek.test',
    });
    isEkle('m1', { tur: 'aday', alanlar: ALANLAR, mukerrer_onayi: true });
    musteriYaz('m1', { tur: 'aday', kod: null, ad: 'Deniz Örnek', ana: 'kart-ana-01' });
    const once = crmDeposu().adaylar.length;
    await isleriGonder();
    const { adaylar, ekler, kisiler } = crmDeposu();
    expect(adaylar).toHaveLength(once + 1);
    const aday = adaylar.at(-1);
    expect(aday).toMatchObject({ ad: 'Ece Kartlı', eposta: 'e@ornek.test' });
    const kisi = (kimlik: string) =>
      ekler.find((e) => e.kart?.kimlik === kimlik && e.kayit_kodu === aday?.kod)?.kart;
    expect(kisi('kart-iki-01')).toMatchObject({ ana: true });
    expect(kisi('kart-ana-01')?.kisi).toBe(kisiler.find((k) => k.ad === 'Deniz Örnek')?.kod);
    // Kişisi yazılmamış kart da saklanır. Aday sayfası o kişiyi sorar.
    expect(kisi('kart-uc-01')).toMatchObject({ ana: false });
    expect(kisi('kart-uc-01')?.kisi).toBeUndefined();
  });
});
