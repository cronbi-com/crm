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
import {
  KISI_TASLAGI_OMRU_MS,
  sahaAc,
  sahaAnahtari,
  sahaBaglantisi,
  sahaKapat,
  sahaYerYok,
  sekmeleriEsitle,
  silinecekler,
} from './depo';
import { oturumTazelemeyiAyarla } from './gonderici';
import { ISTEK_SURESI_MS } from './istekler';
import {
  fotoEkle,
  fotoOku,
  isEkle,
  isleriGonder,
  isSonucu,
  kisiTaslagiYaz,
  musteriAc,
  musteriYaz,
  notuGeriAl,
  sahaDurumu,
  sahaSil,
  taslakAc,
  taslakDegistir,
  taslakYaz,
  yenidenGonder,
  yeniTaslak,
  type Alanlar,
  type KisiTaslagi,
  type SahaKisisi,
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

const kisiTaslagi = (alanlar: Alanlar, yuzler: SahaKisisi['yuzler'] = {}): KisiTaslagi => ({
  zaman: Date.now(),
  istek: { kimlik: 'istek-kimligi-1' },
  taslak: { ...yeniTaslak(), kisiler: [{ kimlik: 'k1', yuzler, alanlar }] },
});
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
    expect(sahaDurumu()).toMatchObject({ taslak: null, musteriler: {}, isler: [] });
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

/** Öteki sekmenin yazdığını taklit eder. Tarayıcı olayı yalnız öteki sekmeye gönderir. */
function otekiSekmeYazar(ad: string, deger: string | null) {
  if (deger === null) window.localStorage.removeItem(ad);
  else window.localStorage.setItem(ad, deger);
  window.dispatchEvent(new StorageEvent('storage', { key: ad, newValue: deger }));
}

describe('iki sekme', () => {
  const YER = 'aday:ADY-0001:yeni';
  const DEPO = `sp:saha:${KISI.proje}:${KISI.eposta}`;
  const SAHIP = 'sp:saha-sahibi';

  it('öteki sekmede başka kişi girince depo kapanır, eski bilgi diske dönmez', async () => {
    const degisti = vi.fn();
    const birak = sekmeleriEsitle(degisti);
    kisiTaslagiYaz(YER, kisiTaslagi({ ad: 'Deniz Örnek' }));
    window.localStorage.removeItem(DEPO);
    otekiSekmeYazar(SAHIP, 'sp:saha:istoc:baska@ornek.com');
    expect(degisti).toHaveBeenCalledOnce();
    expect(sahaAnahtari()).toBeNull();
    expect(sahaDurumu().kisiTaslaklari ?? {}).toEqual({});
    kisiTaslagiYaz(YER, kisiTaslagi({ ad: 'Deniz Örnek' }));
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('Deniz');
    birak();
    sahaSil();
  });

  it('olay daha gelmeden yazılırsa da eski bilgi diske dönmez ve istek gitmez', async () => {
    const istek = vi.spyOn(globalThis, 'fetch');
    mevcut();
    isEkle('m1', { tur: 'not', metin: 'Fiyat sordu.' });
    window.localStorage.removeItem(DEPO);
    window.localStorage.setItem(SAHIP, 'sp:saha:istoc:baska@ornek.com');
    await isleriGonder();
    expect(istek).not.toHaveBeenCalled();
    expect(sahaAnahtari()).toBeNull();
    expect(window.localStorage.getItem(DEPO)).toBeNull();
    await expect(fotoEkle(new Blob([JPEG]))).resolves.toBeTruthy();
  });

  it('öteki sekmede biten kişi bu sekmeden geri yazılmaz, onun yazdığı ezilmez', () => {
    const birak = sekmeleriEsitle();
    kisiTaslagiYaz(YER, kisiTaslagi({ ad: 'Deniz Örnek' }));
    const hali = JSON.parse(window.localStorage.getItem(DEPO) ?? '{}') as {
      kisiTaslaklari: Record<string, KisiTaslagi>;
    };
    otekiSekmeYazar(
      DEPO,
      JSON.stringify({
        ...hali,
        kisiTaslaklari: { 'aday:ADY-0002:yeni': kisiTaslagi({ ad: 'Ece Örnek' }) },
      }),
    );
    expect(Object.keys(sahaDurumu().kisiTaslaklari ?? {})).toEqual(['aday:ADY-0002:yeni']);
    // Olay gecikse de önce diskteki son hâl okunur.
    window.localStorage.setItem(
      DEPO,
      JSON.stringify({
        ...hali,
        kisiTaslaklari: { 'aday:ADY-0003:yeni': kisiTaslagi({ ad: 'Can Örnek' }) },
      }),
    );
    kisiTaslagiYaz(YER, kisiTaslagi({ ad: 'Deniz Örnek' }));
    expect(Object.keys(sahaDurumu().kisiTaslaklari ?? {}).sort()).toEqual([
      YER,
      'aday:ADY-0003:yeni',
    ]);
    birak();
  });

  it('depo kapalıyken silineceklerin sayısı cihazdan okunur', () => {
    kisiTaslagiYaz(YER, kisiTaslagi({ ad: 'Deniz Örnek' }));
    mevcut();
    notYaz();
    sahaKapat();
    expect(silinecekler()).toEqual({ isler: 1, kartlar: 0, yarim: 1 });
    sahaSil();
    expect(silinecekler()).toEqual({ isler: 0, kartlar: 0, yarim: 0 });
  });
});

describe('gönderilen kişinin düzeltmesi', () => {
  const ILK = { ad: 'Ece Kartlı', telefon: '+90 555 999 88 77' };
  const kisiIsi = () => isEkle('m1', { tur: 'kisi', kisi: 'kart-iki-01', alanlar: ILK });
  const duzelt = () =>
    isEkle('m1', {
      tur: 'kisi-duzelt',
      kisi: 'kart-iki-01',
      onceki: ILK,
      alanlar: { ...ILK, telefon: '+90 555 999 88 66' },
    });
  const eceler = () => crmDeposu().kisiler.filter((k) => k.ad === 'Ece Kartlı');

  it('yanıtı kaybolan kişi önce tamamlanır, düzeltme aynı kişiye yazılır', async () => {
    mevcut();
    yanitiKopar('/crm/kayit-kisileri', 1);
    kisiIsi();
    await isleriGonder();
    duzelt();
    await isleriGonder();
    expect(eceler()).toHaveLength(1);
    expect(eceler()[0]?.telefon).toBe('+90 555 999 88 66');
    expect(sahaDurumu().isler.every((i) => i.durum === 'bitti')).toBe(true);
  });

  it('ilk istek reddedildiyse kişi düzeltilmiş bilgiyle açılır', async () => {
    mevcut();
    let ilk = true;
    sunucu.use(
      http.post('*/api/v1/crm/kayit-kisileri', () => {
        if (!ilk) return undefined;
        ilk = false;
        return HttpResponse.json({ kod: 'alan-gecersiz', mesaj: 'Olmaz.' }, { status: 400 });
      }),
    );
    kisiIsi();
    duzelt();
    await isleriGonder();
    expect(eceler()).toHaveLength(1);
    expect(eceler()[0]?.telefon).toBe('+90 555 999 88 66');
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

  it('oturum kapanınca yazılı taslak ve gitmeyen kayıt aynı kişiyi bekler', () => {
    mevcut();
    taslakYaz({
      ...yeniTaslak(),
      telefon: '+90 555 010 20 30',
      kart: { kurum_adi: 'Örnek Mobilya' },
      kisiler: [{ kimlik: 'k1', yuzler: {}, alanlar: { ad: 'Deniz Örnek' } }],
      notMetni: 'Yarın aranacak.',
    });
    notYaz();
    sahaKapat();
    // Oturum kapalıyken ekrana hiçbir bilgi verilmez.
    expect(sahaDurumu().taslak).toBeNull();
    sahaAc(KISI);
    expect(sahaDurumu().taslak).toMatchObject({
      yarim: true,
      telefon: '+90 555 010 20 30',
      kart: { kurum_adi: 'Örnek Mobilya' },
      kisiler: [{ alanlar: { ad: 'Deniz Örnek' } }],
      notMetni: 'Yarın aranacak.',
    });
    expect(sahaDurumu().isler).toHaveLength(1);
  });

  it('oturumu kapanan kişinin yazdığı, başka kişi girince silinir', () => {
    taslakYaz({ ...yeniTaslak(), telefon: '+90 555 010 20 30' });
    kisiTaslagiYaz('aday:ADY-0001:yeni', kisiTaslagi({ ad: 'Deniz Örnek' }));
    sahaKapat();
    sahaAc({ ...KISI, eposta: 'baska@ornek.com' });
    expect(sahaDurumu().taslak).toBeNull();
    expect(sahaDurumu().kisiTaslaklari ?? {}).toEqual({});
    expect(JSON.stringify({ ...window.localStorage })).not.toMatch(/555|Deniz/);
    sahaAc(KISI);
    expect(sahaDurumu().taslak).toBeNull();
  });

  it('kayda yazılan kişi ve kartı oturumdan sonra durur, bırakılınca fotoğraf da silinir', async () => {
    const foto = await fotoEkle(new Blob([JPEG]));
    const on = { foto, okuma: 'okundu' as const, deneme: 1 };
    kisiTaslagiYaz('aday:ADY-0001:yeni', kisiTaslagi({ ad: 'Deniz Örnek' }, { on }));
    sahaKapat();
    sahaAc(KISI);
    const kalan = sahaDurumu().kisiTaslaklari?.['aday:ADY-0001:yeni'];
    expect(kalan?.taslak.kisiler[0]).toMatchObject({ alanlar: { ad: 'Deniz Örnek' } });
    expect(await fotoOku(foto)).not.toBeNull();
    kisiTaslagiYaz('aday:ADY-0001:yeni', null);
    await vi.waitFor(async () => expect(await fotoOku(foto)).toBeNull());
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('Deniz');
  });

  it('yarım kalan kişi yedi gün sonra cihazdan silinir', () => {
    kisiTaslagiYaz('aday:ADY-0001:yeni', kisiTaslagi({ ad: 'Eski Örnek' }));
    kisiTaslagiYaz('aday:ADY-0002:yeni', kisiTaslagi({ ad: 'Yeni Örnek' }));
    const anahtar = Object.keys(window.localStorage).find((k) => k.startsWith('sp:saha:')) ?? '';
    const saklanan = JSON.parse(window.localStorage.getItem(anahtar) ?? '{}') as {
      kisiTaslaklari: Record<string, { zaman: number }>;
    };
    const eski = saklanan.kisiTaslaklari['aday:ADY-0001:yeni'];
    if (eski) eski.zaman = Date.now() - KISI_TASLAGI_OMRU_MS - 1;
    sahaSil();
    window.localStorage.setItem(anahtar, JSON.stringify(saklanan));
    sahaAc(KISI);
    expect(Object.keys(sahaDurumu().kisiTaslaklari ?? {})).toEqual(['aday:ADY-0002:yeni']);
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

describe('iki sekmede hızlı kayıt', () => {
  const DEPO = `sp:saha:${KISI.proje}:${KISI.eposta}`;
  const kart = (no: number): SahaKisisi => ({
    kimlik: `k${String(no)}`,
    yuzler: { on: { foto: `foto-${String(no)}`, okuma: 'okundu', islendi: true, deneme: 1 } },
    alanlar: {},
  });
  const BES_KART = [1, 2, 3, 4, 5].map(kart);
  /** Öteki sekme aynı depoya başka bir hâl yazar. `ek` diskteki taslağın yeni alanlarıdır. */
  const otekiYazar = (degis: (d: Record<string, unknown>) => Record<string, unknown>) => {
    const hali = JSON.parse(window.localStorage.getItem(DEPO) ?? '{}') as Record<string, unknown>;
    window.localStorage.setItem(DEPO, JSON.stringify(degis(hali)));
  };
  let ekraniKapat: () => void = () => undefined;
  afterEach(() => {
    ekraniKapat();
    ekraniKapat = () => undefined;
  });

  it('değişmeyen taslak diske yazılmaz', () => {
    taslakYaz({ ...yeniTaslak(), telefon: '+90 555 010 20 30' });
    ekraniKapat = taslakAc();
    const yaz = vi.spyOn(Storage.prototype, 'setItem');
    taslakDegistir((t) => t && { ...t });
    ekraniKapat();
    ekraniKapat = () => undefined;
    expect(yaz).not.toHaveBeenCalled();
  });

  it('öteki sekmede çekilen beş kart, eski hâli gösteren ekran kapanınca durur', async () => {
    taslakYaz({ ...yeniTaslak(), musteri: 'm1', telefon: '+90 555 010 20 30' });
    ekraniKapat = taslakAc();
    const eski = sahaDurumu().taslak;
    otekiYazar((d) => ({
      ...d,
      taslak: { ...(d.taslak as object), kisiler: BES_KART, zaman: Date.now() + 5 },
    }));
    // Bu ekran elindeki eski taslağı yazmaya çalışır.
    taslakYaz(eski && { ...eski, yarim: true });
    ekraniKapat();
    ekraniKapat = () => undefined;
    expect(window.localStorage.getItem(DEPO)).toContain('foto-5');
    expect(sahaDurumu().taslak?.kisiler).toHaveLength(5);
  });

  it('farklı müşterilerin taslakları birbirini silmez', () => {
    ekraniKapat = taslakAc();
    otekiYazar((d) => ({
      ...d,
      taslak: { ...yeniTaslak(), musteri: 'm2', kisiler: BES_KART, zaman: Date.now() },
    }));
    taslakYaz({ ...yeniTaslak(), musteri: 'm1', telefon: '+90 555 010 20 30' });
    taslakYaz(null);
    expect(window.localStorage.getItem(DEPO)).toContain('foto-5');
    // Çıkış yapılırsa öteki sekmenin kartları da sayılır.
    expect(silinecekler().kartlar).toBe(5);
  });

  it('öteki sekmede biten taslak bu ekrandan geri yazılmaz', () => {
    taslakYaz({ ...yeniTaslak(), musteri: 'm1', telefon: '+90 555 010 20 30' });
    ekraniKapat = taslakAc();
    window.localStorage.removeItem(DEPO);
    taslakDegistir((t) => t && { ...t, notMetni: 'Geç kaldı.' });
    expect(sahaDurumu().taslak).toBeNull();
    expect(window.localStorage.getItem(DEPO)).toBeNull();
  });
});

describe('gönderme sorunları', () => {
  afterEach(() => oturumTazelemeyiAyarla(() => Promise.resolve(false)));
  const FRAPPE_CSRF = { exc_type: 'CSRFTokenError', _server_messages: '[]' };

  it('eski belirteç yenilenir ve iş aynı kimlikle bir kez daha gider', async () => {
    mevcut();
    const kimlikler: (string | null)[] = [];
    let belirtec = 'eski';
    sunucu.use(
      http.post('*/crm/notlar', ({ request }) => {
        kimlikler.push(request.headers.get('Idempotency-Key'));
        return belirtec === 'eski' ? HttpResponse.json(FRAPPE_CSRF, { status: 400 }) : undefined;
      }),
    );
    const tazele = vi.fn(() => {
      belirtec = 'yeni';
      return Promise.resolve(true);
    });
    oturumTazelemeyiAyarla(tazele);
    const kimlik = notYaz();
    await isleriGonder();
    expect(tazele).toHaveBeenCalledOnce();
    expect(kimlikler).toEqual([kimlik, kimlik]);
    expect(notlar()).toHaveLength(1);
    expect(sahaDurumu().isler).toMatchObject([{ durum: 'bitti' }]);
  });

  it('belirteç yenilenemezse iş hata olmaz, sırada bekler', async () => {
    mevcut();
    sunucu.use(http.post('*/crm/notlar', () => HttpResponse.json(FRAPPE_CSRF, { status: 400 })));
    oturumTazelemeyiAyarla(() => Promise.resolve(true));
    notYaz();
    await isleriGonder();
    expect(sahaDurumu().isler).toMatchObject([{ durum: 'bekliyor' }]);
  });

  it('401 oturumu yeniden okutur ve neden olarak girişi gösterir', async () => {
    mevcut();
    sunucu.use(
      http.post('*/crm/notlar', () =>
        HttpResponse.json({ kod: 'oturum-yok', mesaj: 'Oturumunuz kapalı.' }, { status: 401 }),
      ),
    );
    const tazele = vi.fn(() => Promise.resolve(false));
    oturumTazelemeyiAyarla(tazele);
    notYaz();
    await isleriGonder();
    expect(tazele).toHaveBeenCalledOnce();
    expect(sahaBaglantisi()).toBe('oturum-yok');
    expect(sahaDurumu().isler).toMatchObject([{ durum: 'bekliyor' }]);
  });

  it('fotoğraf yazılardan uzun bekler, süresi dolunca internet yok denmez', async () => {
    mevcut();
    const sureler: number[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      sureler.push(ms);
      return new AbortController().signal;
    });
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new DOMException('Süre doldu.', 'TimeoutError'),
    );
    const foto = await fotoEkle(new Blob([JPEG], { type: 'image/jpeg' }));
    isEkle('m1', { tur: 'foto', kart: { kimlik: 'kart-bir-01', yuz: 'on' }, foto });
    await isleriGonder();
    expect(sureler).toEqual([120_000]);
    expect(sureler[0]).toBeGreaterThan(ISTEK_SURESI_MS);
    expect(sahaBaglantisi()).toBe('sunucu-yok');
  });

  it('kişi zaten kayıtlıysa yazılmayan bilgi iş bitince de söylenir', async () => {
    mevcut();
    const ekle = (ad: string, kisi: string, unvan: string) =>
      isEkle('m1', {
        tur: 'kisi',
        kisi,
        alanlar: { ad, unvan, telefon: '+90 555 999 88 77' },
      });
    ekle('Ege Kartlı', 'kart-bir-01', 'Müdür');
    await isleriGonder();
    const ikinci = ekle('Ege Kartlı', 'kart-iki-01', 'Satın alma');
    await isleriGonder();
    kapat();
    expect(sahaDurumu().isler).toMatchObject([
      {
        kimlik: ikinci,
        durum: 'bitti',
        yazilmayan: { kayit: { tur: 'kisi' }, alanlar: { unvan: 'Satın alma' } },
      },
    ]);
  });
});
