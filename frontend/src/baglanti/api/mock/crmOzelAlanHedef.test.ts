// @vitest-environment node
/**
 * Kabul cümlesi: İşletme sahibi özel alanı aday, fırsat, kurum ya da kişi formuna ekler.
 * Açık alan o kaydın formunda, sayfasında ve dışa aktarmasında kendiliğinden görünür.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
type Sema = { required: string[]; properties: Record<string, Record<string, unknown>> };

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const liste = async () => (await api.GET('/crm/ozel-alanlar')).data;
const ekle = (alanlar: Record<string, unknown>) =>
  api.POST('/crm/ozel-alanlar', { body: { alanlar } });
const sema = async (
  form: 'firsat' | 'firsat-duzenle' | 'kurum-duzenle' | 'kisi-duzenle' | 'aday',
) => (await api.GET('/crm/sema/{form}', { params: { path: { form } } })).data?.sema as Sema;
const csv = async (tur: 'firsat' | 'kisi' | 'kurum' | 'aday') =>
  ((await api.GET('/crm/disa-aktar', { params: { query: { tur } }, parseAs: 'text' })).data ?? '')
    .replace(/^\ufeff/, '')
    .trim()
    .split('\r\n');
const firsat = async (kod: string) =>
  (await api.GET('/crm/firsatlar/{kod}', { params: { path: { kod } } })).data?.firsat;
const kurum = async (kod: string) =>
  (await api.GET('/crm/kurumlar/{kod}', { params: { path: { kod } } })).data?.kurum;
const kisi = async (kod: string) =>
  (await api.GET('/crm/kisiler/{kod}', { params: { path: { kod } } })).data?.kisi;
const kurumYaz = (kod: string, alanlar: Record<string, unknown>, surum: string) =>
  api.PATCH('/crm/kurumlar/{kod}', { params: { path: { kod } }, body: { alanlar, surum } });
const kisiYaz = (kod: string, alanlar: Record<string, unknown>, surum: string) =>
  api.PATCH('/crm/kisiler/{kod}', { params: { path: { kod } }, body: { alanlar, surum } });
const firsatYaz = (kod: string, alanlar: Record<string, unknown>, surum: string) =>
  api.PATCH('/crm/firsatlar/{kod}', { params: { path: { kod } }, body: { alanlar, surum } });

const KURUM = { ad: 'Akın Mobilya', sektor: 'Mobilya', sehir: 'Bursa' };

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: özel alanın hedefi', () => {
  it('alanları kayıt türüne göre gruplar, eski alanlar aday formundadır', async () => {
    const veri = await liste();
    expect(veri?.cumle).toBe('Bütün formlarda 2 özel alan açık.');
    expect(veri?.gruplar.map((g) => [g.hedef, g.hedef_adi, g.cumle, g.alanlar.length])).toEqual([
      ['aday', 'Aday', 'Aday formunda 2 özel alan açık.', 2],
      ['firsat', 'Fırsat', 'Fırsat formunda açık özel alan yok.', 0],
      ['kurum', 'Kurum', 'Kurum formunda açık özel alan yok.', 0],
      ['kisi', 'Kişi', 'Kişi formunda açık özel alan yok.', 0],
    ]);
    expect(veri?.alanlar.every((a) => a.hedef === 'aday' && a.hedef_adi === 'Aday')).toBe(true);
  });

  it('ekleme formu hedefi sorar, düzenleme formu sormaz', async () => {
    const ekleme = (await api.GET('/crm/sema/{form}', { params: { path: { form: 'ozel-alan' } } }))
      .data?.sema as Sema;
    expect(ekleme.properties.hedef).toMatchObject({
      title: 'Alan hangi formda görünsün?',
      enum: ['aday', 'firsat', 'kurum', 'kisi'],
      default: 'aday',
      'x-etiketler': {
        aday: 'Aday formu',
        firsat: 'Fırsat formu',
        kurum: 'Kurum formu',
        kisi: 'Kişi formu',
      },
    });
    const duzenleme = (
      await api.GET('/crm/sema/{form}', { params: { path: { form: 'ozel-alan-duzenle' } } })
    ).data?.sema as Sema;
    expect(duzenleme.properties.hedef).toBeUndefined();
  });

  it('hedef verilmezse alan aday formuna eklenir, bilinmeyen hedef reddedilir', async () => {
    const eski = await ekle({ etiket: 'Bölge', tur: 'metin' });
    expect(eski.data).toMatchObject({ hedef: 'aday', hedef_adi: 'Aday' });
    const h = await hataAl(ekle({ etiket: 'Bölge 2', tur: 'metin', hedef: 'teklif' }));
    expect([h.durum, h.kod, h.mesaj]).toEqual([
      400,
      'alan-gecersiz',
      'Alan hangi formda görünsün? alanını düzeltin.',
    ]);
  });

  it('aynı ad başka formda kullanılabilir, sabit ad yine tektir', async () => {
    const kurumAlani = await ekle({ etiket: 'Çalışan sayısı', tur: 'sayi', hedef: 'kurum' });
    expect(kurumAlani.response.status).toBe(201);
    expect(kurumAlani.data).toMatchObject({
      hedef: 'kurum',
      hedef_adi: 'Kurum',
      anahtar: 'calisan_sayisi_kurum',
    });
    const ayni = await hataAl(ekle({ etiket: 'çalışan sayısı', tur: 'sayi', hedef: 'kurum' }));
    expect([ayni.durum, ayni.kod, ayni.mesaj]).toEqual([
      409,
      'ad-var',
      'Bu formda bu adla bir alan zaten var.',
    ]);
    const temel = await hataAl(ekle({ etiket: 'Şehir', tur: 'metin', hedef: 'kurum' }));
    expect([temel.durum, temel.kod]).toEqual([409, 'ad-var']);
    // Temel alan adı yalnız kendi formunda yasaktır.
    expect((await ekle({ etiket: 'Şehir', tur: 'metin', hedef: 'kisi' })).response.status).toBe(
      201,
    );
    const veri = await liste();
    expect(veri?.cumle).toBe('Bütün formlarda 4 özel alan açık.');
    expect(veri?.gruplar[2]?.cumle).toBe('Kurum formunda 1 özel alan açık.');
    expect(veri?.alanlar.map((a) => a.hedef)).toEqual(['aday', 'aday', 'kurum', 'kisi']);
  });

  it('bir formun alanı öteki formlarda görünmez', async () => {
    await ekle({ etiket: 'Vergi dairesi', tur: 'metin', hedef: 'kurum' });
    expect((await sema('kurum-duzenle')).properties.vergi_dairesi).toMatchObject({
      type: 'string',
      title: 'Vergi dairesi',
    });
    for (const form of ['aday', 'firsat', 'firsat-duzenle', 'kisi-duzenle'] as const) {
      expect((await sema(form)).properties.vergi_dairesi).toBeUndefined();
    }
    // Aday alanları öteki formlara sızmaz.
    expect((await sema('firsat')).properties.calisan_sayisi).toBeUndefined();
    expect((await sema('aday')).properties.calisan_sayisi).toBeDefined();
  });
});

describe('CRM örnek API: fırsatın özel alanları', () => {
  it('fırsat özel alanla eklenir, sayfada ve dışa aktarmada görünür', async () => {
    await ekle({ etiket: 'Karar günü', tur: 'tarih', hedef: 'firsat' });
    await ekle({ etiket: 'Rakip', tur: 'secim', secenekler: 'Yok\nA firması', hedef: 'firsat' });
    ornekRolSec('ortak');
    expect(Object.keys((await sema('firsat')).properties)).toEqual(
      expect.arrayContaining(['karar_gunu', 'rakip']),
    );
    const yeni = await api.POST('/crm/firsatlar', {
      body: {
        alanlar: {
          ad: 'Deneme fırsatı',
          kurum_kodu: 'KRM-0001',
          tutar: 1000,
          karar_gunu: '2026-12-01',
          rakip: 'a_firmasi',
        },
      },
    });
    expect(yeni.response.status).toBe(201);
    expect(yeni.data?.firsat.ozel_alanlar).toEqual([
      { anahtar: 'karar_gunu', etiket: 'Karar günü', deger: '1 Aralık 2026 Salı' },
      { anahtar: 'rakip', etiket: 'Rakip', deger: 'A firması' },
    ]);
    expect(yeni.data?.firsat.form_degerleri).toEqual({
      ad: 'Deneme fırsatı',
      kurum_kodu: 'KRM-0001',
      tutar: 1000,
      karar_gunu: '2026-12-01',
      rakip: 'a_firmasi',
    });
    expect(yeni.data?.firsat).not.toHaveProperty('ozel');
    const satirlar = await csv('firsat');
    expect(satirlar[0]).toBe('Kod;Ad;Kurum;Aşama;Tutar;Beklenen kapanış;Sorumlu;Karar günü;Rakip');
    expect(satirlar.at(-1)).toMatch(/;2026-12-01;A firması$/);
    expect(satirlar[1]).toMatch(/;;$/);
  });

  it('düzenleme formu özel alanı değiştirir ve boşaltır', async () => {
    await ekle({ etiket: 'Karar günü', tur: 'tarih', hedef: 'firsat' });
    ornekRolSec('ortak');
    const ilk = await firsat('FRS-0001');
    expect(ilk?.ozel_alanlar).toEqual([]);
    const baglar = {
      ad: 'Akın Mobilya yıllık paket',
      kurum_kodu: 'KRM-0001',
      kisi_kodu: 'KSI-0001',
    };
    expect(ilk?.form_degerleri).toEqual({
      ...baglar,
      tutar: 96000,
      beklenen_kapanis: '2026-11-30',
      ihtiyac: 'Üç mağaza için yıllık paket istiyor.',
    });
    const yazildi = await firsatYaz(
      'FRS-0001',
      { ...ilk?.form_degerleri, karar_gunu: '2026-12-10' },
      ilk?.surum ?? '',
    );
    expect(yazildi.data?.firsat.ozel_alanlar).toEqual([
      { anahtar: 'karar_gunu', etiket: 'Karar günü', deger: '10 Aralık 2026 Perşembe' },
    ]);
    const bosaltildi = await firsatYaz(
      'FRS-0001',
      { tutar: 96000 },
      yazildi.data?.firsat.surum ?? '',
    );
    expect(bosaltildi.data?.firsat.ozel_alanlar).toEqual([]);
    expect(bosaltildi.data?.firsat.form_degerleri).toEqual({ ...baglar, tutar: 96000 });
  });

  it('zorunlu özel alan fırsat formunda zorunlu olur', async () => {
    await ekle({ etiket: 'Bütçe onayı', tur: 'evet-hayir', zorunlu: true, hedef: 'firsat' });
    ornekRolSec('ortak');
    expect((await sema('firsat')).required).toContain('butce_onayi');
    expect((await sema('firsat-duzenle')).required).toContain('butce_onayi');
    const h = await hataAl(
      api.POST('/crm/firsatlar', {
        body: { alanlar: { ad: 'Deneme', kurum_kodu: 'KRM-0001', tutar: 1 } },
      }),
    );
    expect([h.durum, h.kod, h.mesaj]).toEqual([
      400,
      'alan-gecersiz',
      'Bütçe onayı alanını doldurun.',
    ]);
  });
});

describe('CRM örnek API: kurumun düzenleme formu ve özel alanları', () => {
  it('kurum formu temel alanları ve kurumun özel alanlarını taşır', async () => {
    await ekle({ etiket: 'Vergi dairesi', tur: 'metin', hedef: 'kurum' });
    ornekRolSec('ortak');
    const s = await sema('kurum-duzenle');
    expect(s.required).toEqual(['ad', 'sektor', 'sehir']);
    expect(Object.keys(s.properties)).toEqual([
      'ad',
      'sektor',
      'sehir',
      'ilce',
      'is_merkezi',
      'vergi_dairesi',
    ]);
    expect(s.properties.ad).toMatchObject({ title: 'Kurumun adı', maxLength: 120 });
    expect((await kurum('KRM-0001'))?.form_degerleri).toEqual(KURUM);
  });

  it('kurumun bilgisi ve özel alanı değişir, dışa aktarmada görünür', async () => {
    await ekle({ etiket: 'Vergi dairesi', tur: 'metin', hedef: 'kurum' });
    ornekRolSec('ortak');
    const ilk = await kurum('KRM-0001');
    const yanit = await kurumYaz(
      'KRM-0001',
      { ...KURUM, sehir: 'İzmir', vergi_dairesi: 'Nilüfer' },
      ilk?.surum ?? '',
    );
    expect(yanit.response.status).toBe(200);
    expect(yanit.data?.kurum).toMatchObject({
      sehir: 'İzmir',
      ozel_alanlar: [{ anahtar: 'vergi_dairesi', etiket: 'Vergi dairesi', deger: 'Nilüfer' }],
      form_degerleri: { ...KURUM, sehir: 'İzmir', vergi_dairesi: 'Nilüfer' },
    });
    expect(yanit.data?.kurum.surum).not.toBe(ilk?.surum);
    const satirlar = await csv('kurum');
    expect(satirlar[0]).toBe('Kod;Ad;Sektör;Şehir;İlçe;İş merkezi;Vergi dairesi');
    expect(satirlar.find((s) => s.startsWith('KRM-0001;'))).toBe(
      'KRM-0001;Akın Mobilya;Mobilya;İzmir;;;Nilüfer',
    );
  });

  it('eksik alan, eski sürüm ve boş istek reddedilir', async () => {
    ornekRolSec('ortak');
    const ilk = await kurum('KRM-0001');
    const eksik = await hataAl(kurumYaz('KRM-0001', { ad: 'Akın', sektor: 'Mobilya' }, '1'));
    expect([eksik.durum, eksik.kod, eksik.mesaj]).toEqual([
      400,
      'alan-gecersiz',
      'Şehir alanını doldurun.',
    ]);
    const eski = await hataAl(kurumYaz('KRM-0001', KURUM, 'eski'));
    expect([eski.durum, eski.kod]).toEqual([409, 'surum-eski']);
    const bos = await hataAl(
      api.PATCH('/crm/kurumlar/{kod}', {
        params: { path: { kod: 'KRM-0001' } },
        body: { surum: ilk?.surum ?? '' },
      }),
    );
    expect([bos.durum, bos.kod, bos.mesaj]).toEqual([
      400,
      'alan-eksik',
      'Değişecek bilgiyi gönderin.',
    ]);
  });

  it('üst kurum seçimi eskisi gibi çalışır', async () => {
    ornekRolSec('ortak');
    const ilk = await kurum('KRM-0002');
    const yanit = await api.PATCH('/crm/kurumlar/{kod}', {
      params: { path: { kod: 'KRM-0002' } },
      body: { ust_kurum_kodu: 'KRM-0001', surum: ilk?.surum ?? '' },
    });
    expect(yanit.data?.kurum.ust_kurum_kodu).toBe('KRM-0001');
  });

  it('muhasebe kurumu değiştiremez, başka ortağın kurumu bulunamaz', async () => {
    ornekRolSec('muhasebe');
    const salt = await hataAl(kurumYaz('KRM-0001', KURUM, '1'));
    expect([salt.durum, salt.kod]).toEqual([403, 'salt-okur']);
    ornekRolSec('ortak');
    expect((await hataAl(kurumYaz('KRM-0007', KURUM, '1'))).durum).toBe(404);
  });
});

describe('CRM örnek API: kişinin düzenleme formu ve özel alanları', () => {
  const KISI = {
    ad: 'Selin Akın',
    unvan: 'Satın alma müdürü',
    telefon: '+90 555 000 02 01',
    eposta: 'kisi01@ornek.test',
    kurum_kodu: 'KRM-0001',
  };

  it('kişi formu temel alanları ve kişinin özel alanlarını taşır', async () => {
    await ekle({ etiket: 'Doğum günü', tur: 'tarih', hedef: 'kisi' });
    ornekRolSec('ortak');
    const s = await sema('kisi-duzenle');
    expect(s.required).toEqual(['ad']);
    expect(Object.keys(s.properties)).toEqual([
      'ad',
      'unvan',
      'telefon',
      'eposta',
      'kurum_kodu',
      'dogum_gunu',
    ]);
    const k = await kisi('KSI-0001');
    expect(k?.form_degerleri).toEqual(KISI);
    expect(k).toMatchObject({ surum: '1', ozel_alanlar: [] });
  });

  it('kişinin bilgisi ve özel alanı değişir, dışa aktarmada görünür', async () => {
    await ekle({ etiket: 'Doğum günü', tur: 'tarih', hedef: 'kisi' });
    ornekRolSec('ortak');
    const yanit = await kisiYaz(
      'KSI-0001',
      { ad: 'Selin Akın Yılmaz', unvan: 'Genel müdür', dogum_gunu: '1990-05-08' },
      '1',
    );
    expect(yanit.response.status).toBe(200);
    expect(yanit.data?.kisi).toMatchObject({
      ad: 'Selin Akın Yılmaz',
      unvan: 'Genel müdür',
      telefon: null,
      eposta: null,
      surum: '2',
      ozel_alanlar: [{ anahtar: 'dogum_gunu', etiket: 'Doğum günü', deger: '8 Mayıs 1990 Salı' }],
      form_degerleri: {
        ad: 'Selin Akın Yılmaz',
        unvan: 'Genel müdür',
        kurum_kodu: 'KRM-0001',
        dogum_gunu: '1990-05-08',
      },
    });
    const satirlar = await csv('kisi');
    expect(satirlar[0]).toBe('Kod;Ad;Unvan;Kurum;Telefon;E-posta;Doğum günü');
    expect(satirlar.find((s) => s.startsWith('KSI-0001;'))).toBe(
      'KSI-0001;Selin Akın Yılmaz;Genel müdür;Akın Mobilya;;;1990-05-08',
    );
  });

  it('hatalı alan, eski sürüm ve izinsiz istek reddedilir', async () => {
    ornekRolSec('ortak');
    const hatali = await hataAl(kisiYaz('KSI-0001', { ...KISI, eposta: 'yanlis' }, '1'));
    expect([hatali.durum, hatali.kod, hatali.mesaj]).toEqual([
      400,
      'alan-gecersiz',
      'E-posta alanını düzeltin.',
    ]);
    const adsiz = await hataAl(kisiYaz('KSI-0001', { unvan: 'Müdür' }, '1'));
    expect(adsiz.mesaj).toBe('Ad ve soyad alanını doldurun.');
    expect((await hataAl(kisiYaz('KSI-0001', KISI, '9'))).kod).toBe('surum-eski');
    expect((await hataAl(kisiYaz('KSI-0008', KISI, '1'))).durum).toBe(404);
    ornekRolSec('muhasebe');
    expect((await hataAl(kisiYaz('KSI-0001', KISI, '1'))).kod).toBe('salt-okur');
  });

  it('kapalı alan görünmez, değeri silinmez', async () => {
    const alan = await ekle({ etiket: 'Doğum günü', tur: 'tarih', hedef: 'kisi' });
    await kisiYaz('KSI-0001', { ...KISI, dogum_gunu: '1990-05-08' }, '1');
    await api.PATCH('/crm/ozel-alanlar/{anahtar}', {
      params: { path: { anahtar: 'dogum_gunu' } },
      body: { etkin: false, surum: alan.data?.surum ?? '' },
    });
    const kapali = await kisi('KSI-0001');
    expect(kapali?.ozel_alanlar).toEqual([]);
    expect(kapali?.form_degerleri).toEqual(KISI);
    // Kapalıyken yapılan düzenleme değeri silmez.
    await kisiYaz('KSI-0001', KISI, kapali?.surum ?? '');
    const tanim = (await liste())?.alanlar.find((a) => a.anahtar === 'dogum_gunu');
    await api.PATCH('/crm/ozel-alanlar/{anahtar}', {
      params: { path: { anahtar: 'dogum_gunu' } },
      body: { etkin: true, surum: tanim?.surum ?? '' },
    });
    expect((await kisi('KSI-0001'))?.ozel_alanlar).toHaveLength(1);
  });
});
