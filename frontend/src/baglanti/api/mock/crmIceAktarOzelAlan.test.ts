// @vitest-environment node
/**
 * Kabul cümlesi: İçe aktarma şirketin açık özel alanlarını da okur. Sütunun başlığı alanın adıdır.
 * Değer formun kuralıyla doğrulanır. Geçersiz değer ve boş zorunlu alan satırı hatalı yapar.
 * Kapalı alanın ve başka projenin alanının sütunu atlanır. Dışa aktarılan dosya içe aktarılınca
 * özel alan değerleri aynı kalır.
 */
import readXlsxFile from 'read-excel-file/universal-single-thread';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Rol } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Liste = 'aday' | 'kisi' | 'kurum';

function istocOl(rol: Rol = 'ortak'): void {
  vi.unstubAllGlobals();
  ornekRolSec(rol);
}
function segikaOl(rol: Rol = 'ortak'): void {
  vi.stubGlobal('window', { location: { hostname: 'segika.localhost' } });
  ornekRolSec(rol);
}

const ozelAlanEkle = async (alanlar: Record<string, unknown>) => {
  istocOl('sahip');
  const { data } = await api.POST('/crm/ozel-alanlar', { body: { alanlar } });
  istocOl('ortak');
  return data;
};
const ozelAlanDegistir = async (anahtar: string, govde: Record<string, unknown>) => {
  istocOl('sahip');
  await api.PATCH('/crm/ozel-alanlar/{anahtar}', {
    params: { path: { anahtar } },
    body: { surum: '1', ...govde },
  });
  istocOl('ortak');
};

const govde = (liste: Liste, satirlar: readonly string[]) => ({
  liste,
  csv: `\ufeff${satirlar.join('\r\n')}`,
  ...(liste === 'aday' ? { kaynak: 'fuar' as const } : {}),
});
const onizle = async (liste: Liste, satirlar: readonly string[]) =>
  (await api.POST('/crm/ice-aktar/onizle', { body: govde(liste, satirlar) })).data;
const aktar = async (liste: Liste, satirlar: readonly string[]) =>
  (await api.POST('/crm/ice-aktar', { body: govde(liste, satirlar) })).data;
const sonuclar = async (liste: Liste, satirlar: readonly string[]) =>
  ((await onizle(liste, satirlar))?.satirlar ?? []).map((s) => [s.durum, s.cumle]);

const adaylar = async () => (await api.GET('/crm/adaylar')).data?.adaylar ?? [];
const aday = async (ad: string) => {
  const kod = (await adaylar()).find((a) => a.ad === ad)?.kod ?? '';
  return (await api.GET('/crm/adaylar/{kod}', { params: { path: { kod } } })).data?.aday;
};
const kisi = async (ad: string) => {
  const kod =
    ((await api.GET('/crm/kisiler')).data?.kisiler ?? []).find((k) => k.ad === ad)?.kod ?? '';
  return (await api.GET('/crm/kisiler/{kod}', { params: { path: { kod } } })).data?.kisi;
};
const kurum = async (ad: string) => {
  const kod =
    ((await api.GET('/crm/kurumlar')).data?.kurumlar ?? []).find((k) => k.ad === ad)?.kod ?? '';
  return (await api.GET('/crm/kurumlar/{kod}', { params: { path: { kod } } })).data?.kurum;
};
const degerler = (kayit: { ozel_alanlar: { etiket: string; deger: string }[] } | undefined) =>
  (kayit?.ozel_alanlar ?? []).map((a) => [a.etiket, a.deger]);

const csvMetni = async (tur: Liste) =>
  (await api.GET('/crm/disa-aktar', { params: { query: { tur } }, parseAs: 'text' })).data ?? '';
/** Dışa aktarılan CSV'nin satırları. Örnek veride hücrelerde noktalı virgül yoktur. */
const csvSatirlari = async (tur: Liste) =>
  (await csvMetni(tur))
    .replace(/^\ufeff/, '')
    .trim()
    .split('\r\n')
    .map((satir) => satir.split(';'));
/** Seçilen sütunların değerleri, ada göre sıralı. Kod ve kayıt günü yeni kayıtta değişir. */
function sutunlar(tablo: string[][], adlar: readonly string[]): string[][] {
  const sira = adlar.map((ad) => (tablo[0] ?? []).indexOf(ad));
  return tablo
    .slice(1)
    .map((satir) => sira.map((i) => satir[i] ?? ''))
    .sort((x, y) => (x[0] ?? '').localeCompare(y[0] ?? '', 'tr'));
}

/** Aday formuna üç alan daha ekler. Örnek veride sayı ve seçim alanı zaten var. */
async function adayAlanlariniKur() {
  await ozelAlanEkle({ etiket: 'Bölge', tur: 'metin' });
  await ozelAlanEkle({ etiket: 'Sözleşme günü', tur: 'tarih' });
  await ozelAlanEkle({ etiket: 'Bülten istiyor', tur: 'evet-hayir' });
}
const ADAY_BASLIGI =
  'Ad;Kurum;E-posta;Çalışan sayısı;İlgilendiği paket;Bölge;Sözleşme günü;Bülten istiyor';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  vi.unstubAllGlobals();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM içe aktarma: aday özel alanları', () => {
  it('başlığı özel alanın adı olan sütunu okur, önizlemede gösterir ve kayda yazar', async () => {
    await adayAlanlariniKur();
    // Başlıkta baştaki ve sondaki boşluk atılır. Büyük küçük harf Türkçe kurala göre yok sayılır.
    const dosya = [
      'Ad;Kurum;E-posta;çalışan sayısı;İLGİLENDİĞİ PAKET; Bölge ;Sözleşme Günü;Bülten istiyor;Bilinmeyen',
      'Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;12,5;mağaza; Ege ;2026-12-01;evet;atlanır',
      'Murat Kaya;Kaya Hırdavat;murat@kaya.test;;;;;;',
    ];
    const onizleme = await onizle('aday', dosya);
    expect(onizleme?.satirlar.map((s) => [s.durum, s.cumle])).toEqual([
      ['yeni', 'Bu aday eklenecek.'],
      ['yeni', 'Bu aday eklenecek.'],
    ]);
    expect(onizleme?.satirlar[0]?.ozel_alanlar).toEqual([
      { anahtar: 'calisan_sayisi', etiket: 'Çalışan sayısı', deger: '12.5' },
      { anahtar: 'ilgilendigi_paket', etiket: 'İlgilendiği paket', deger: 'Mağaza' },
      { anahtar: 'bolge', etiket: 'Bölge', deger: 'Ege' },
      { anahtar: 'sozlesme_gunu', etiket: 'Sözleşme günü', deger: '1 Aralık 2026 Salı' },
      { anahtar: 'bulten_istiyor', etiket: 'Bülten istiyor', deger: 'Evet' },
    ]);
    // Boş hücre değer yazmaz.
    expect(onizleme?.satirlar[1]?.ozel_alanlar).toEqual([]);
    // Önizleme kayıt eklemez.
    expect(await adaylar()).toHaveLength(7);

    expect((await aktar('aday', dosya))?.cumle).toBe('2 adayı eklediniz. 0 satır eklenmedi.');
    const deniz = await aday('Deniz Aktaş');
    expect(degerler(deniz)).toEqual([
      ['Çalışan sayısı', '12.5'],
      ['İlgilendiği paket', 'Mağaza'],
      ['Bölge', 'Ege'],
      ['Sözleşme günü', '1 Aralık 2026 Salı'],
      ['Bülten istiyor', 'Evet'],
    ]);
    expect(degerler(await aday('Murat Kaya'))).toEqual([]);
  });

  it.each<[string, string, string]>([
    ['sayı tam yazılır', '12;;;;', 'Çalışan sayısı=12'],
    ['sayı noktayla yazılır', '12.5;;;;', 'Çalışan sayısı=12.5'],
    ['sayı virgülle yazılır', '0,75;;;;', 'Çalışan sayısı=0.75'],
    ['seçim adıyla yazılır', ';KURUMSAL;;;', 'İlgilendiği paket=Kurumsal'],
    ['seçim koduyla yazılır', ';baslangic;;;', 'İlgilendiği paket=Başlangıç'],
    ['metin olduğu gibi yazılır', ';;İç Anadolu;;', 'Bölge=İç Anadolu'],
    ['tarih yıl-ay-gün yazılır', ';;;2026-11-13;', 'Sözleşme günü=13 Kasım 2026 Cuma'],
    ['evet yazılır', ';;;;EVET', 'Bülten istiyor=Evet'],
    ['hayır yazılır', ';;;;Hayır', 'Bülten istiyor=Hayır'],
    ['hayır Türkçe harfsiz yazılır', ';;;;hayir', 'Bülten istiyor=Hayır'],
    ['Excel doğru hücresi okunur', ';;;;true', 'Bülten istiyor=Evet'],
    ['Excel yanlış hücresi okunur', ';;;;false', 'Bülten istiyor=Hayır'],
  ])('geçerli değer: %s', async (_ad, hucreler, beklenen) => {
    await adayAlanlariniKur();
    const dosya = [ADAY_BASLIGI, `Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;${hucreler}`];
    expect(await sonuclar('aday', dosya)).toEqual([['yeni', 'Bu aday eklenecek.']]);
    await aktar('aday', dosya);
    expect(degerler(await aday('Deniz Aktaş')).map((d) => d.join('='))).toEqual([beklenen]);
  });

  it.each<[string, string, string]>([
    ['sayı yerine yazı', 'on iki;;;;', 'Çalışan sayısı alanını düzeltin.'],
    ['eksi sayı', '-3;;;;', 'Çalışan sayısı alanını düzeltin.'],
    ['binlik ayraçlı sayı', '1.234,5;;;;', 'Çalışan sayısı alanını düzeltin.'],
    ['listede olmayan seçenek', ';Dev paket;;;', 'İlgilendiği paket alanını düzeltin.'],
    ['çok uzun metin', `;;${'a'.repeat(201)};;`, 'Bölge alanını düzeltin.'],
    ['gün-ay-yıl tarih', ';;;01.12.2026;', 'Sözleşme günü alanını düzeltin.'],
    ['evet ya da hayır değil', ';;;;belki', 'Bülten istiyor alanını düzeltin.'],
  ])('geçersiz değer satırı hatalı yapar: %s', async (_ad, hucreler, cumle) => {
    await adayAlanlariniKur();
    const dosya = [
      ADAY_BASLIGI,
      `Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;${hucreler}`,
      'Murat Kaya;Kaya Hırdavat;murat@kaya.test;4;;;;',
    ];
    const onizleme = await onizle('aday', dosya);
    expect(onizleme?.satirlar.map((s) => [s.durum, s.cumle, s.ozel_alanlar?.length])).toEqual([
      ['hatali', cumle, 0],
      ['yeni', 'Bu aday eklenecek.', 1],
    ]);
    // Hatalı satır eklenmez. Öteki satır eklenir.
    expect((await aktar('aday', dosya))?.cumle).toBe('1 adayı eklediniz. 1 satır eklenmedi.');
    expect((await adaylar()).map((a) => a.ad)).not.toContain('Deniz Aktaş');
  });

  it('zorunlu özel alanın sütunu yoksa ya da hücresi boşsa satır hatalıdır', async () => {
    await ozelAlanEkle({ etiket: 'Bölge', tur: 'metin', zorunlu: true });
    // Sütun yok: form da bu kaydı reddederdi.
    expect(await sonuclar('aday', ['Ad;Kurum', 'Deniz Aktaş;Aktaş Züccaciye'])).toEqual([
      ['hatali', 'Bölge alanını doldurun.'],
    ]);
    // Sütun var, hücre boş.
    expect(
      await sonuclar('aday', [
        'Ad;Kurum;E-posta;Bölge',
        'Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;',
        'Murat Kaya;Kaya Hırdavat;murat@kaya.test;Ege',
      ]),
    ).toEqual([
      ['hatali', 'Bölge alanını doldurun.'],
      ['yeni', 'Bu aday eklenecek.'],
    ]);
    const form = await api
      .POST('/crm/adaylar', {
        body: { alanlar: { ad: 'Deniz Aktaş', kurum_adi: 'Aktaş Züccaciye', kaynak: 'fuar' } },
      })
      .catch((e: unknown) => e);
    expect((form as Error).message).toBe('Bölge alanını doldurun.');
  });

  it('dışa aktarmanın koyduğu kesme işaretini geri alır, aynı alanın son sütununu okur', async () => {
    await adayAlanlariniKur();
    // Dışa aktarma "+" ile başlayan telefonun ve "=" ile başlayan metnin başına kesme işareti koyar.
    const dosya = [
      'Ad;Kurum;Telefon;E-posta;Bölge;Çalışan sayısı;Çalışan sayısı',
      `Deniz Aktaş;Aktaş Züccaciye;"'+90 555 111 22 33";;'=Ege;5;9`,
      `Murat Kaya;Kaya Hırdavat;;murat@kaya.test;'Ege;5;`,
    ];
    expect(await sonuclar('aday', dosya)).toEqual([
      ['yeni', 'Bu aday eklenecek.'],
      ['yeni', 'Bu aday eklenecek.'],
    ]);
    await aktar('aday', dosya);
    const deniz = crmDeposu().adaylar.find((a) => a.ad === 'Deniz Aktaş');
    expect([deniz?.telefon, deniz?.ozel]).toEqual([
      '+90 555 111 22 33',
      { bolge: '=Ege', calisan_sayisi: 9 },
    ]);
    // Formül gibi başlamayan metinde kesme işareti kalır. Son sütun boşsa alan boş kalır.
    expect(crmDeposu().adaylar.find((a) => a.ad === 'Murat Kaya')?.ozel).toEqual({
      bolge: "'Ege",
    });
  });

  it('kapalı özel alanın sütunu atlanır', async () => {
    await ozelAlanEkle({ etiket: 'Bölge', tur: 'metin', zorunlu: true });
    await ozelAlanDegistir('bolge', { etkin: false });
    await ozelAlanDegistir('calisan_sayisi', { etkin: false });
    const dosya = [
      'Ad;Kurum;E-posta;Bölge;Çalışan sayısı',
      'Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;Ege;sayı değil',
    ];
    const onizleme = await onizle('aday', dosya);
    expect(onizleme?.satirlar.map((s) => [s.durum, s.ozel_alanlar])).toEqual([['yeni', []]]);
    await aktar('aday', dosya);
    expect(crmDeposu().adaylar.find((a) => a.ad === 'Deniz Aktaş')?.ozel).toEqual({});
  });

  it('başka projenin özel alanının sütunu atlanır', async () => {
    // "SGK işyeri sayısı" Segika'nın alanıdır. İstoç'ta sütun tanınmaz ve değer denetlenmez.
    istocOl('ortak');
    const istocDosyasi = [
      'Ad;Kurum;E-posta;SGK işyeri sayısı;Çalışan sayısı',
      'Deniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;sayı değil;7',
    ];
    expect((await onizle('aday', istocDosyasi))?.satirlar[0]).toMatchObject({
      durum: 'yeni',
      ozel_alanlar: [{ anahtar: 'calisan_sayisi', etiket: 'Çalışan sayısı', deger: '7' }],
    });
    await aktar('aday', istocDosyasi);
    expect(crmDeposu().adaylar.find((a) => a.ad === 'Deniz Aktaş')?.ozel).toEqual({
      calisan_sayisi: 7,
    });
    // Öteki yön: "Çalışan sayısı" İstoç'un alanıdır. Segika yalnız kendi alanını okur.
    segikaOl('ortak');
    const segikaDosyasi = [
      'Ad;Kurum;E-posta;SGK işyeri sayısı;Çalışan sayısı',
      'Ece Tan;Tan Bordro;ece@tan.test;3;sayı değil',
    ];
    expect((await onizle('aday', segikaDosyasi))?.satirlar[0]).toMatchObject({
      durum: 'yeni',
      ozel_alanlar: [{ anahtar: 'sgk_isyeri_sayisi', etiket: 'SGK işyeri sayısı', deger: '3' }],
    });
    await aktar('aday', segikaDosyasi);
    expect(crmDeposu().adaylar.find((a) => a.ad === 'Ece Tan')?.ozel).toEqual({
      sgk_isyeri_sayisi: 3,
    });
    expect(
      (
        await onizle('aday', ['Ad;Kurum;SGK işyeri sayısı', 'Can Er;Er Bordro;sayı değil'])
      )?.satirlar.map((s) => [s.durum, s.cumle]),
    ).toEqual([['hatali', 'SGK işyeri sayısı alanını düzeltin.']]);
  });
});

describe('CRM içe aktarma: kişi ve kurum özel alanları', () => {
  async function kisiAlanlariniKur() {
    await ozelAlanEkle({ etiket: 'Lakap', tur: 'metin', hedef: 'kisi' });
    await ozelAlanEkle({ etiket: 'Kıdem yılı', tur: 'sayi', hedef: 'kisi' });
    await ozelAlanEkle({
      etiket: 'İlgi alanı',
      tur: 'secim',
      secenekler: 'Satın alma\nMuhasebe',
      hedef: 'kisi',
    });
    await ozelAlanEkle({ etiket: 'Doğum günü', tur: 'tarih', hedef: 'kisi' });
    await ozelAlanEkle({ etiket: 'Karar verici', tur: 'evet-hayir', hedef: 'kisi' });
  }
  const KISI_BASLIGI = 'Ad;Kurum;Lakap;Kıdem yılı;İlgi alanı;Doğum günü;Karar verici';

  it('kişi dosyasında beş alan türünü de okur ve kayda yazar', async () => {
    await kisiAlanlariniKur();
    const dosya = [
      KISI_BASLIGI,
      'Ece Tan;Akın Mobilya;Ece Hanım;7,5;muhasebe;1990-04-23;hayır',
      'Can Er;;;;;;',
    ];
    const onizleme = await onizle('kisi', dosya);
    expect(onizleme?.satirlar.map((s) => [s.durum, s.cumle])).toEqual([
      ['yeni', 'Bu kişi eklenecek.'],
      ['yeni', 'Bu kişi eklenecek.'],
    ]);
    expect(onizleme?.satirlar[0]?.ozel_alanlar?.map((a) => [a.etiket, a.deger])).toEqual([
      ['Lakap', 'Ece Hanım'],
      ['Kıdem yılı', '7.5'],
      ['İlgi alanı', 'Muhasebe'],
      ['Doğum günü', '23 Nisan 1990 Pazartesi'],
      ['Karar verici', 'Hayır'],
    ]);
    await aktar('kisi', dosya);
    expect(degerler(await kisi('Ece Tan'))).toEqual([
      ['Lakap', 'Ece Hanım'],
      ['Kıdem yılı', '7.5'],
      ['İlgi alanı', 'Muhasebe'],
      ['Doğum günü', '23 Nisan 1990 Pazartesi'],
      ['Karar verici', 'Hayır'],
    ]);
    expect(degerler(await kisi('Can Er'))).toEqual([]);
  });

  it.each<[string, string, string]>([
    ['sayı yerine yazı', ';yedi;;;', 'Kıdem yılı alanını düzeltin.'],
    ['listede olmayan seçenek', ';;Lojistik;;', 'İlgi alanı alanını düzeltin.'],
    ['çok uzun metin', `${'a'.repeat(201)};;;;`, 'Lakap alanını düzeltin.'],
    ['gün-ay-yıl tarih', ';;;23/04/1990;', 'Doğum günü alanını düzeltin.'],
    ['evet ya da hayır değil', ';;;;x', 'Karar verici alanını düzeltin.'],
  ])('kişi dosyasında geçersiz değer satırı hatalı yapar: %s', async (_ad, hucreler, cumle) => {
    await kisiAlanlariniKur();
    expect(await sonuclar('kisi', [KISI_BASLIGI, `Ece Tan;;${hucreler}`])).toEqual([
      ['hatali', cumle],
    ]);
  });

  it('kişi dosyasında zorunlu alan, kapalı alan ve başka kayıt türünün alanı', async () => {
    await ozelAlanEkle({ etiket: 'Lakap', tur: 'metin', hedef: 'kisi', zorunlu: true });
    expect(await sonuclar('kisi', ['Ad', 'Ece Tan'])).toEqual([
      ['hatali', 'Lakap alanını doldurun.'],
    ]);
    expect(await sonuclar('kisi', ['Ad;Lakap', 'Ece Tan;', 'Can Er;Can Bey'])).toEqual([
      ['hatali', 'Lakap alanını doldurun.'],
      ['yeni', 'Bu kişi eklenecek.'],
    ]);
    // "Çalışan sayısı" aday formunun alanıdır. Kişi dosyasında sütun atlanır.
    expect(
      await sonuclar('kisi', ['Ad;Lakap;Çalışan sayısı', 'Can Er;Can Bey;sayı değil']),
    ).toEqual([['yeni', 'Bu kişi eklenecek.']]);
    await ozelAlanDegistir('lakap', { etkin: false });
    const dosya = ['Ad;Lakap', 'Ece Tan;Ece Hanım'];
    expect((await onizle('kisi', dosya))?.satirlar[0]?.ozel_alanlar).toEqual([]);
    await aktar('kisi', dosya);
    expect(crmDeposu().kisiler.find((k) => k.ad === 'Ece Tan')?.ozel ?? {}).toEqual({});
  });

  it('kurum dosyasında da özel alanı okur ve geçersiz değeri reddeder', async () => {
    await ozelAlanEkle({ etiket: 'Şube sayısı', tur: 'sayi', hedef: 'kurum' });
    await ozelAlanEkle({ etiket: 'Bayi', tur: 'evet-hayir', hedef: 'kurum' });
    const dosya = [
      'Ad;Sektör;Şehir;Şube sayısı;Bayi',
      'Tan Bordro;Hizmet;Ankara;4;evet',
      'Er Yapı;İnşaat;Konya;dört;hayır',
    ];
    expect(await sonuclar('kurum', dosya)).toEqual([
      ['yeni', 'Bu kurum eklenecek.'],
      ['hatali', 'Şube sayısı alanını düzeltin.'],
    ]);
    await aktar('kurum', dosya);
    expect(degerler(await kurum('Tan Bordro'))).toEqual([
      ['Şube sayısı', '4'],
      ['Bayi', 'Evet'],
    ]);
  });
});

describe('CRM içe aktarma: dışa aktarılan dosya geri içe aktarılır', () => {
  const ADAY_SUTUNLARI = [
    'Ad',
    'Kurum',
    'Telefon',
    'E-posta',
    'Çalışan sayısı',
    'İlgilendiği paket',
    'Bölge',
    'Sözleşme günü',
    'Bülten istiyor',
  ];

  /** Ortağın iki adayına beş türde özel değer yazar. */
  async function adaylariHazirla() {
    await adayAlanlariniKur();
    const depo = crmDeposu();
    Object.assign(depo.adaylar.find((a) => a.kod === 'ADY-0002')?.ozel ?? {}, {
      bolge: 'Marmara',
      sozlesme_gunu: '2026-12-01',
      bulten_istiyor: true,
    });
    Object.assign(depo.adaylar.find((a) => a.kod === 'ADY-0003')?.ozel ?? {}, {
      ilgilendigi_paket: 'kurumsal',
      bulten_istiyor: false,
    });
  }
  /** Ortağın adaylarını siler. Böylece içe aktarılan satırlar benzer kayıt sayılmaz. */
  function adaylariSil() {
    const depo = crmDeposu();
    depo.adaylar = depo.adaylar.filter((a) => a.sahip_kodu !== 'istoc-cozum-05');
  }

  it('CSV dosyası: özel alan değerleri aynı kalır', async () => {
    await adaylariHazirla();
    const once = await csvSatirlari('aday');
    const dosya = await csvMetni('aday');
    adaylariSil();
    expect(await adaylar()).toHaveLength(0);
    const sonuc = (await api.POST('/crm/ice-aktar', { body: { csv: dosya, kaynak: 'fuar' } })).data;
    expect(sonuc?.cumle).toBe('7 adayı eklediniz. 0 satır eklenmedi.');
    const sonra = await csvSatirlari('aday');
    expect(sutunlar(sonra, ADAY_SUTUNLARI)).toEqual(sutunlar(once, ADAY_SUTUNLARI));
    // Değerler gerçekten doludur: iki adayın beş türde değeri var.
    expect(
      sutunlar(sonra, ADAY_SUTUNLARI)
        .filter((s) => s.slice(4).some(Boolean))
        .map((s) => [s[0], ...s.slice(4)]),
    ).toEqual([
      ['Fatma Şahin', '30', 'Kurumsal', '', '', 'Hayır'],
      ['Mehmet Öztürk', '12', 'Mağaza', 'Marmara', '2026-12-01', 'Evet'],
    ]);
  });

  it('Excel dosyası: özel alan değerleri aynı kalır', async () => {
    await adaylariHazirla();
    const once = await csvSatirlari('aday');
    const excel = await api.GET('/crm/disa-aktar', {
      params: { query: { tur: 'aday', bicim: 'xlsx' } },
      parseAs: 'arrayBuffer',
    });
    const sayfalar = (await readXlsxFile(excel.data ?? new ArrayBuffer(0))) as {
      data: (string | number | null)[][];
    }[];
    // Ön yüz Excel dosyasını satır listesine çevirir. Her hücre metin olur.
    const satirlar = (sayfalar[0]?.data ?? []).map((satir) =>
      satir.map((hucre) => (hucre === null ? '' : String(hucre))),
    );
    adaylariSil();
    const sonuc = (await api.POST('/crm/ice-aktar', { body: { satirlar, kaynak: 'fuar' } })).data;
    expect(sonuc?.cumle).toBe('7 adayı eklediniz. 0 satır eklenmedi.');
    expect(sutunlar(await csvSatirlari('aday'), ADAY_SUTUNLARI)).toEqual(
      sutunlar(once, ADAY_SUTUNLARI),
    );
  });

  it('kişi dosyası: CSV ile dışa aktarılan özel değerler geri gelir', async () => {
    await ozelAlanEkle({ etiket: 'Kıdem yılı', tur: 'sayi', hedef: 'kisi' });
    await ozelAlanEkle({ etiket: 'Karar verici', tur: 'evet-hayir', hedef: 'kisi' });
    const depo = crmDeposu();
    const selin = depo.kisiler.find((k) => k.kod === 'KSI-0001');
    if (selin) selin.ozel = { kidem_yili: 6, karar_verici: true };
    const SUTUNLAR = ['Ad', 'Unvan', 'Kurum', 'Telefon', 'E-posta', 'Kıdem yılı', 'Karar verici'];
    const once = await csvSatirlari('kisi');
    const dosya = await csvMetni('kisi');
    depo.kisiler = depo.kisiler.filter((k) => k.sahip_kodu !== 'istoc-cozum-05');
    const sonuc = (await api.POST('/crm/ice-aktar', { body: { liste: 'kisi', csv: dosya } })).data;
    expect(sonuc?.cumle).toBe('6 kişiyi eklediniz. 0 satır eklenmedi.');
    const sonra = await csvSatirlari('kisi');
    expect(sutunlar(sonra, SUTUNLAR)).toEqual(sutunlar(once, SUTUNLAR));
    expect(
      sutunlar(sonra, SUTUNLAR)
        .find((s) => s[0] === 'Selin Akın')
        ?.slice(5),
    ).toEqual(['6', 'Evet']);
  });
});
