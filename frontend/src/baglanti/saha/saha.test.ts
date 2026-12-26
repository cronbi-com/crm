/**
 * Kabul cümlesi: İnternet kesilince yazılan kaybolmaz. Bağlantı gelince bir kez gider, çift kayıt açılmaz.
 */
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { sahaAc, sahaBaglantisi, sahaKapat } from './depo';
import {
  isEkle,
  isleriGonder,
  isSonucu,
  musteriAc,
  notuGeriAl,
  sahaDurumu,
  sahaSil,
  taslakYaz,
  yenidenGonder,
  yeniTaslak,
} from '.';

const KISI = { proje: 'istoc', eposta: 'ortak@ornek.com' };
const ALANLAR = { ad: 'Deniz Örnek', telefon: '+90 555 010 20 30', kaynak: 'fuar' };

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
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
});
