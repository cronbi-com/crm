/** Örnek API'nin hızlı kayıt uçları. Aynı kurallar backend'de `crm/test_hizli_kayit.py` dosyasındadır. */
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api, ApiHatasi } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import hazirNotlar from './veri/hazirNotlar.json';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const KOD = 'ADY-0001';
const YARIN = '2026-11-19';
const ANAHTAR = '0b1c2d3e-1111-4222-8333-444455556666';
const YENI = { ad: 'Deniz Örnek', telefon: '+90 555 010 20 30', kaynak: 'fuar' };

const baslik = (anahtar = ANAHTAR) => ({ header: { 'Idempotency-Key': anahtar } });
const adayEkle = (anahtar?: string, alanlar: Record<string, unknown> = YENI) =>
  api.POST('/crm/adaylar', { params: baslik(anahtar), body: { alanlar } });
const notYaz = (anahtar?: string) =>
  api.POST('/crm/notlar', {
    params: baslik(anahtar),
    body: { kayit_turu: 'aday', kayit_kodu: KOD, metin: 'Fiyat sordu.' },
  });
const randevuVer = (
  tur: 'arama' | 'ziyaret' | 'tanisma',
  saat: string,
  anahtar = ANAHTAR,
  kod = KOD,
) =>
  api.POST('/crm/adaylar/{kod}/randevu', {
    params: { path: { kod }, ...baslik(anahtar) },
    body: { tur, tarih: YARIN, saat },
  });
const reddi = (istek: Promise<unknown>) =>
  istek.then(
    () => null,
    (h: unknown) => (h instanceof ApiHatasi ? [h.durum, h.kod] : h),
  );

describe('hızlı kayıt', () => {
  it('hazır cümleler backend dosyasının kopyasıdır', () => {
    const kaynak = readFileSync('../sales_partner_core/crm/veri/hazir_notlar.json', 'utf8');
    expect(hazirNotlar).toEqual(JSON.parse(kaynak));
  });

  it('seçenekler ürüne göre gelir, kaynak son seçilendir', async () => {
    ornekRolSec('ortak');
    await adayEkle();
    const { data } = await api.GET('/crm/hizli-kayit');
    expect(data?.bugun).toBe('2026-11-18');
    expect(data?.randevu_turleri.map((t) => t.ad)).toEqual(['Arama', 'Ziyaret', 'Kurulum']);
    expect(data?.kaynak).toBe('fuar');
  });

  it('aynı istek ikinci adayı ve ikinci notu açmaz', async () => {
    ornekRolSec('ortak');
    const once = crmDeposu().adaylar.length;
    const [ilk, ikinci] = await Promise.all([adayEkle(), adayEkle()]);
    expect(ikinci.data?.aday.kod).toBe(ilk.data?.aday.kod);
    expect(crmDeposu().adaylar).toHaveLength(once + 1);
    expect(await reddi(adayEkle(`${ANAHTAR}-2`))).toEqual([409, 'mukerrer']);
    const n = await notYaz();
    expect((await notYaz()).data?.kod).toBe(n.data?.kod);
    expect((await notYaz(`${ANAHTAR}-2`)).data?.kod).not.toBe(n.data?.kod);
    expect(await reddi(notYaz('kisa'))).toEqual([400, 'anahtar-gecersiz']);
  });

  it('hata veren istek anahtarı harcamaz', async () => {
    ornekRolSec('ortak');
    expect(await reddi(adayEkle(ANAHTAR, { ...YENI, ad: '' }))).toEqual([400, 'alan-gecersiz']);
    expect((await adayEkle()).data?.aday.ad).toBe('Deniz Örnek');
  });

  it('görevi ve şehri saklar', async () => {
    ornekRolSec('ortak');
    const { data } = await adayEkle(ANAHTAR, { ...YENI, unvan: 'Müdür', sehir: 'Bursa' });
    expect([data?.aday.unvan, data?.aday.sehir]).toEqual(['Müdür', 'Bursa']);
  });

  it('kişi yalnız kendi bugünkü notunu geri alır', async () => {
    ornekRolSec('ortak');
    const kod = (await notYaz()).data?.kod ?? '';
    const sil = (k: string) => api.DELETE('/crm/notlar/{kod}', { params: { path: { kod: k } } });
    ornekRolSec('sahip');
    expect(await reddi(sil(kod))).toEqual([403, 'not-baskasinin']);
    ornekRolSec('ortak');
    await sil(kod);
    expect(await reddi(sil(kod))).toEqual([404, 'kayit-yok']);
  });

  it('ziyaret saati doldurur ve durumu değiştirmez, aynı istek dolu demez', async () => {
    ornekRolSec('ortak');
    const aday = () => crmDeposu().adaylar.find((a) => a.kod === KOD);
    const once = aday()?.durum;
    await randevuVer('ziyaret', '14:30');
    expect((await randevuVer('ziyaret', '14:30')).data?.saat).toBe('14:30');
    expect(aday()?.durum).toBe(once);
    expect(await reddi(randevuVer('tanisma', '14:30', `${ANAHTAR}-2`))).toEqual([409, 'saat-dolu']);
    const { data } = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: KOD } } });
    expect(data?.hareketler[0]?.cumle).toBe(
      '19 Kasım 2026 Perşembe günü saat 14:30 için ziyaret planladınız.',
    );
    expect(data?.gorevler.map((g) => g.baslik)).toContain('Müşteriyi ziyaret edin. Saat 14:30.');
    await randevuVer('arama', '10:00', `${ANAHTAR}-3`);
    expect(aday()?.gruplar?.arama).toBe('tekrar-aranacak');
  });
});
