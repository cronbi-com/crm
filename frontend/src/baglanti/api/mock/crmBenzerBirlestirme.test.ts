/**
 * Kabul cümlesi: Kullanıcının formda yazdıkları benzer kayda geçer. İkinci kayıt açılmaz.
 * Kurallar backend'deki `test_benzer_birlestirme.py` testleriyle aynıdır.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, ApiHatasi } from '..';
import type { components } from '../tipler';
import { crmDeposu, crmSifirla } from './crm';
import type { AdayKaydi } from './crmVeri';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

type Istek = components['schemas']['CrmBenzerKarsilastirmaIstegi'];
const ESKI = 'ADY-0701';
const YENI = 'ADY-0702';
const BOLGE = { sehir: 'İstanbul', ilce: 'Bağcılar', is_merkezi: 'İSTOÇ' };

const aday = (kod: string) => {
  const bulunan = crmDeposu().adaylar.find((a) => a.kod === kod);
  if (!bulunan) throw new Error(`${kod} yok`);
  return bulunan;
};
function adayEkle(kod: string, alanlar: Partial<AdayKaydi>) {
  const [ornek] = crmDeposu().adaylar;
  if (!ornek) throw new Error('örnek aday yok');
  crmDeposu().adaylar.push({
    ...ornek,
    ozel: {},
    sehir: null,
    ilce: null,
    is_merkezi: null,
    ihtiyac: null,
    kaynak: 'fuar',
    surum: '1',
    kod,
    ad: 'Örnek Aday',
    ...alanlar,
  });
}
const govde = (alanlar: Istek['alanlar'] = {}, ek: Partial<Istek> = {}): Istek => ({
  form: 'aday',
  alanlar: { ad: 'Örnek Aday', telefon: '0555 700 10 20', kaynak: 'fuar', ...alanlar },
  kayit_turu: 'aday',
  kayit_kodu: ESKI,
  ...ek,
});
async function karsilastir(istek: Istek) {
  const { data } = await api.POST('/crm/benzer/karsilastir', { body: istek });
  if (!data) throw new Error('Yanıt boş.');
  return data;
}
const birlestir = (
  istek: Istek,
  ek: Partial<components['schemas']['CrmBenzerBirlestirmeIstegi']> = {},
) =>
  api.POST('/crm/benzer/birlestir', {
    body: { ...istek, kayit_surumu: aday(ESKI).surum, ...ek },
  });
const reddi = (istek: Promise<unknown>) =>
  istek.then(
    () => null,
    (h: unknown) => (h instanceof ApiHatasi ? [h.durum, h.kod] : h),
  );

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  ornekRolSec('ortak');
  adayEkle(ESKI, { kurum_adi: 'Örnek Tekstil', telefon: '+90 555 700 10 20', eposta: null });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('yeni kayıt formu', () => {
  it('çakışma yoksa boş alanları doldurur, ikinci aday açmaz', async () => {
    const once = crmDeposu().adaylar.length;
    const istek = govde({ eposta: 'yeni@ornek.test', sehir: 'Bursa', unvan: 'Müdür' });
    const yanit = await karsilastir(istek);
    expect(yanit).toMatchObject({
      cakisanlar: [],
      engel: null,
      kalmasi_gereken: ESKI,
      onerilen_kalan: ESKI,
      yeri_olmayanlar: [],
    });
    expect(yanit.kayitlar.map((k) => [k.kayit_kodu, k.surum])).toEqual([
      [ESKI, '1'],
      ['form', ''],
    ]);
    expect(yanit.alanlar.map((a) => a.kod)).not.toContain('durum');
    expect(yanit.alanlar.find((a) => a.kod === 'eposta')?.degerler).toEqual([
      null,
      'yeni@ornek.test',
    ]);
    // Karşılaştırma hiçbir şey yazmaz.
    expect(aday(ESKI)).toMatchObject({ eposta: null, surum: '1' });
    expect((await birlestir(istek)).data).toEqual({ kayit_turu: 'aday', kayit_kodu: ESKI });
    expect(aday(ESKI)).toMatchObject({
      eposta: 'yeni@ornek.test',
      sehir: 'Bursa',
      unvan: 'Müdür',
      telefon: '+90 555 700 10 20',
      kurum_adi: 'Örnek Tekstil',
    });
    expect(crmDeposu().adaylar).toHaveLength(once);
  });

  it('ilçeyi ve iş merkezini şehirle birlikte taşır', async () => {
    const { data } = await birlestir(govde(BOLGE));
    expect(data?.kayit_kodu).toBe(ESKI);
    expect(aday(ESKI)).toMatchObject(BOLGE);
  });

  it('kayıtta zaten olan bölgeyi sormaz, ilçesini silmez', async () => {
    Object.assign(aday(ESKI), BOLGE);
    const istek = govde({ sehir: 'İstanbul' });
    expect((await karsilastir(istek)).cakisanlar).toEqual([]);
    await birlestir(istek);
    expect(aday(ESKI)).toMatchObject(BOLGE);
  });

  it('yalnız boş ilçe ya da iş merkezi dolacaksa sormaz, ikisini de saklar', async () => {
    Object.assign(aday(ESKI), { sehir: 'İstanbul', ilce: 'Bağcılar', is_merkezi: null });
    const istek = govde({ sehir: 'İstanbul', is_merkezi: 'HESKOOP' });
    const yanit = await karsilastir(istek);
    expect(yanit.cakisanlar).toEqual([]);
    expect(yanit.alanlar.find((a) => a.kod === 'sehir')?.birlesen).toBe(
      'İstanbul, Bağcılar, HESKOOP',
    );
    await birlestir(istek);
    expect(aday(ESKI)).toMatchObject({ ...BOLGE, is_merkezi: 'HESKOOP' });
  });

  it('farklı bölgeyi sorar, üç alanı birlikte değiştirir', async () => {
    Object.assign(aday(ESKI), { sehir: 'İzmir', ilce: 'Konak', is_merkezi: null });
    const yanit = await karsilastir(govde(BOLGE));
    expect(yanit.cakisanlar).toEqual(['sehir']);
    expect(yanit.alanlar.find((a) => a.kod === 'sehir')?.degerler).toEqual([
      'İzmir, Konak',
      'İstanbul, Bağcılar, İSTOÇ',
    ]);
    await birlestir(govde(BOLGE), { secimler: { sehir: 'form' } });
    expect(aday(ESKI)).toMatchObject(BOLGE);
  });

  it('dolu alanı yalnız seçilince değiştirir, uzun adı önerir', async () => {
    const istek = govde({ ad: 'Örnek Uzun Aday', kurum_adi: 'Örnek Moda' });
    const yanit = await karsilastir(istek);
    expect(yanit.cakisanlar).toEqual(['ad', 'kurum']);
    expect(yanit.alanlar.find((a) => a.kod === 'ad')?.onerilen_kod).toBe('form');
    // Çakışan her alanda seçim zorunludur. Eksikse hiçbir şey yazılmaz.
    expect(await reddi(birlestir(istek, { secimler: { ad: 'form' } }))).toEqual([
      409,
      'secim-eksik',
    ]);
    await birlestir(istek, { secimler: { ad: ESKI, kurum: ESKI } });
    expect(aday(ESKI)).toMatchObject({ ad: 'Örnek Aday', kurum_adi: 'Örnek Tekstil' });
    await birlestir(istek, { secimler: { ad: 'form', kurum: 'form' } });
    expect(aday(ESKI)).toMatchObject({ ad: 'Örnek Uzun Aday', kurum_adi: 'Örnek Moda' });
  });

  it('adda yazılış farkını, ihtiyaçta yalnız boşluk farkını önemsemez', async () => {
    aday(ESKI).ihtiyac = 'Raf istiyor.';
    const ayni = await karsilastir(govde({ ad: 'ÖRNEK ADAY', ihtiyac: ' Raf  istiyor. ' }));
    expect(ayni.cakisanlar).toEqual([]);
    expect((await karsilastir(govde({ ihtiyac: 'raf istiyor' }))).cakisanlar).toEqual(['ihtiyac']);
  });

  it('aynı isteği ikinci kez işlemez, geçersiz seçimi reddeder', async () => {
    const istek = govde({ eposta: 'yeni@ornek.test' });
    await birlestir(istek);
    expect(await reddi(birlestir(istek, { kayit_surumu: '1' }))).toEqual([409, 'surum-eski']);
    expect(await reddi(birlestir(istek, { secimler: { yok: ESKI } }))).toEqual([
      400,
      'alan-gecersiz',
    ]);
    expect(await reddi(karsilastir(govde({ ad: '' })))).toEqual([400, 'alan-gecersiz']);
  });

  it('görülmeyen kaydı, yetkisiz rolü ve aranmak istemeyen adayı durdurur', async () => {
    const istek = govde({ eposta: 'yeni@ornek.test' });
    aday(ESKI).gruplar = { arama: 'aramayin' };
    expect((await karsilastir(istek)).engel).toContain('aranmak istemiyor');
    expect(await reddi(birlestir(istek))).toEqual([409, 'birlesmez']);
    aday(ESKI).sahip_kodu = 'istoc-cozum-01';
    expect(await reddi(karsilastir(istek))).toEqual([404, 'kayit-yok']);
    ornekRolSec('operasyon');
    expect(await reddi(karsilastir(istek))).toEqual([403, 'silemez']);
  });

  it('adayı kişiye işler, yeri olmayan bilgiyi nota yazar', async () => {
    const kisi = crmDeposu().kisiler.find((k) => k.kod === 'KSI-0001');
    if (!kisi) throw new Error('örnek kişi yok');
    const istek = govde(
      { ad: kisi.ad, telefon: kisi.telefon, ihtiyac: 'Raf arıyor.' },
      { kayit_turu: 'kisi', kayit_kodu: kisi.kod },
    );
    const yanit = await karsilastir(istek);
    expect(yanit.yeri_olmayanlar).toEqual([
      { ad: 'Aday nereden geldi?', deger: 'Fuar' },
      { ad: 'Adayın ihtiyacı', deger: 'Raf arıyor.' },
    ]);
    await birlestir(istek, { kayit_surumu: yanit.kayitlar[0]?.surum ?? '' });
    expect(crmDeposu().notlar.at(-1)).toMatchObject({ kayit_turu: 'kisi', kayit_kodu: kisi.kod });
    expect(crmDeposu().notlar.at(-1)?.metin).toContain('Raf arıyor.');
  });

  it('kişiyi kişiye ve kurumu kuruma işler', async () => {
    const kisi = await karsilastir({
      form: 'kisi',
      alanlar: { ad: 'Başka Ad', eposta: 'kisi01@ornek.test' },
      kayit_turu: 'kisi',
      kayit_kodu: 'KSI-0001',
    });
    expect(kisi.cakisanlar).toEqual(['ad']);
    const kurum = {
      form: 'kurum',
      alanlar: { ad: 'AKIN MOBİLYA', sektor: 'Dekorasyon', sehir: 'Bursa' },
      kayit_turu: 'kurum',
      kayit_kodu: 'KRM-0001',
    } as const;
    const yanit = await karsilastir(kurum);
    expect(yanit.cakisanlar).toEqual(['sektor']);
    await birlestir(kurum, {
      kayit_surumu: yanit.kayitlar[0]?.surum ?? '',
      secimler: { sektor: 'form' },
    });
    expect(crmDeposu().kurumlar.find((k) => k.kod === 'KRM-0001')).toMatchObject({
      ad: 'Akın Mobilya',
      sektor: 'Dekorasyon',
    });
  });
});

describe('aday düzenleme formu', () => {
  const duzenleme = (alanlar: Istek['alanlar'] = {}, ek: Partial<Istek> = {}) =>
    govde(alanlar, { aday_kodu: YENI, aday_surumu: '1', ...ek });
  beforeEach(() =>
    adayEkle(YENI, { kurum_adi: '', telefon: '+90 555 701 10 20', eposta: 'iki@ornek.test' }),
  );

  it('iki aday formdaki değerlerle tek kayda iner', async () => {
    aday(ESKI).ihtiyac = 'Vitrin istiyor.';
    const not = crmDeposu().notlar[0];
    if (!not) throw new Error('örnek not yok');
    not.kayit_kodu = YENI;
    const istek = duzenleme({ eposta: 'iki@ornek.test', ihtiyac: 'Raf istiyor.' });
    const yanit = await karsilastir(istek);
    expect([yanit.kalmasi_gereken, yanit.onerilen_kalan]).toEqual([null, ESKI]);
    expect(yanit.cakisanlar).toEqual(['ihtiyac']);
    expect(yanit.alanlar.find((a) => a.kod === 'ihtiyac')).toMatchObject({
      degerler: ['Vitrin istiyor.', 'Raf istiyor.'],
      onerilen_kod: YENI,
    });
    expect(yanit.kayitlar[1]?.baglilar).toContainEqual({ ad: 'not', sayi: 1 });
    expect(aday(YENI).ihtiyac).toBeNull();
    expect(await reddi(birlestir(istek))).toEqual([409, 'secim-eksik']);
    expect(aday(YENI)).toMatchObject({ ihtiyac: null, surum: '1' });
    expect((await birlestir(istek, { secimler: { ihtiyac: YENI } })).data?.kayit_kodu).toBe(ESKI);
    expect(aday(ESKI)).toMatchObject({ ihtiyac: 'Raf istiyor.', eposta: 'iki@ornek.test' });
    expect(not.kayit_kodu).toBe(ESKI);
    expect(crmDeposu().adaylar.some((a) => a.kod === YENI)).toBe(false);
  });

  it('düzenlenen aday da kalabilir, eski sürüm hiçbir şey yazmaz', async () => {
    const istek = duzenleme({ ad: 'Örnek Yarım Aday' });
    expect(await reddi(karsilastir({ ...istek, aday_surumu: '0' }))).toEqual([409, 'surum-eski']);
    expect(await reddi(birlestir({ ...istek, aday_surumu: '0' }))).toEqual([409, 'surum-eski']);
    expect(await reddi(birlestir(istek, { kayit_surumu: '0' }))).toEqual([409, 'surum-eski']);
    expect(aday(YENI).ad).toBe('Örnek Aday');
    expect(
      (await birlestir(istek, { kalan_kodu: YENI, secimler: { ad: YENI } })).data?.kayit_kodu,
    ).toBe(YENI);
    expect(aday(YENI)).toMatchObject({ ad: 'Örnek Yarım Aday', kurum_adi: 'Örnek Tekstil' });
  });

  it('yalnız ilçesi değişen adayın bölgesini önerir', async () => {
    Object.assign(aday(ESKI), { sehir: 'İzmir', ilce: 'Konak', is_merkezi: null });
    Object.assign(aday(YENI), { sehir: 'İzmir', ilce: 'Buca', is_merkezi: null });
    const yanit = await karsilastir(duzenleme({ sehir: 'İzmir', ilce: 'Bornova' }));
    expect(yanit.alanlar.find((a) => a.kod === 'sehir')).toMatchObject({
      degerler: ['İzmir, Konak', 'İzmir, Bornova'],
      onerilen_kod: YENI,
    });
  });

  it('kullanıcının sildiği ilçeyi geri önermez', async () => {
    const yer = { sehir: 'İzmir', ilce: 'Konak', is_merkezi: null };
    Object.assign(aday(ESKI), yer);
    Object.assign(aday(YENI), yer);
    const yanit = await karsilastir(duzenleme({ sehir: 'İzmir' }));
    expect(yanit.cakisanlar).toContain('sehir');
    expect(yanit.alanlar.find((a) => a.kod === 'sehir')).toMatchObject({
      birlesen: null,
      onerilen_kod: YENI,
    });
  });

  it('bütünü silinen bölgeyi sorusuz geri getirmez', async () => {
    const yer = { sehir: 'İzmir', ilce: 'Konak', is_merkezi: null };
    Object.assign(aday(ESKI), yer);
    Object.assign(aday(YENI), yer);
    const yanit = await karsilastir(duzenleme({ sehir: '' }));
    expect(yanit.cakisanlar).toContain('sehir');
    expect(yanit.alanlar.find((a) => a.kod === 'sehir')).toMatchObject({
      degerler: ['İzmir, Konak', null],
      onerilen_kod: YENI,
    });
  });

  it('kişiyle birleşmez ve nedenini söyler', async () => {
    const istek = duzenleme({}, { kayit_turu: 'kisi', kayit_kodu: 'KSI-0001' });
    expect((await karsilastir(istek)).engel).toContain('ayrı türde');
    expect(await reddi(birlestir(istek))).toEqual([409, 'birlesmez']);
  });
});
