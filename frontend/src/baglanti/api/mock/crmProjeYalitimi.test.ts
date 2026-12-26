// @vitest-environment node
/**
 * Kabul cümlesi: Her projenin ürünleri, e-posta ayarları, e-posta kaydı, hazır yanıtları, çözüm
 * süreleri, aboneliği, ödeme bildirimleri, kurları, kullanıcıları ve denetim kaydı ayrıdır.
 * Kullanıcı yalnız kendi projesinin satırlarını görür ve değiştirir. Başka projenin kodu
 * bilinmeyen kod gibi yanıt alır. Proje oturumdan gelir. İstekte proje parametresi yoktur.
 *
 * Her madde iki yönde denenir: İstoç kullanıcısı Segika satırına, Segika kullanıcısı İstoç satırına.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import type { operations } from '../tipler';
import { crmSifirla } from './crm';
import { ornekBaglantiyiOnayla } from './crmBaglanti';
import { kuralDurumunuSifirla } from './kurallar';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Rol } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

/** Proje alan adından gelir. İstoç varsayılan projedir. Segika için alan adı değişir. */
function istocOl(rol: Rol = 'sahip'): void {
  vi.unstubAllGlobals();
  ornekRolSec(rol);
}
function segikaOl(rol: Rol = 'sahip'): void {
  vi.stubGlobal('window', { location: { hostname: 'segika.localhost' } });
  ornekRolSec(rol);
}

const ISTOC_URUNLERI = ['URN-0001', 'URN-0002', 'URN-0003', 'URN-0004', 'URN-0005'];
const SEGIKA_URUNLERI = ['URN-0006', 'URN-0007', 'URN-0008'];
const KAYIT_YOK = [404, 'kayit-yok', 'Aradığınız kayıt bulunamadı.'];
const URUN_YOK = [400, 'alan-gecersiz', 'Her kalemde ürünü listeden seçin.'];
const ozet = (h: ApiHatasi) => [h.durum, h.kod, h.message];

const urunler = async () => (await api.GET('/crm/urunler')).data;
const urunEkle = (ad: string, birim_fiyat = 1000) =>
  api.POST('/crm/urunler', { body: { alanlar: { ad, birim_fiyat, kdv_yuzdesi: 20 } } });
const urunKapat = (kod: string) =>
  api.PATCH('/crm/urunler/{kod}', {
    params: { path: { kod } },
    body: { etkin: false, surum: '1' },
  });
const onizle = (
  firsat_kodu: string,
  urun_kodu: string,
  para_birimi: 'TRY' | 'USD' | 'EUR' = 'TRY',
) =>
  api.POST('/crm/teklifler/onizle', {
    body: { firsat_kodu, alanlar: { para_birimi, kalemler: [{ urun_kodu, miktar: 1 }] } },
  });
async function teklifUrunleri(): Promise<string[]> {
  const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form: 'teklif' } } });
  const sema = data?.sema as {
    properties: { kalemler: { items: { properties: { urun_kodu: { enum: string[] } } } } };
  };
  return sema.properties.kalemler.items.properties.urun_kodu.enum;
}

const hazirYanitlar = async () =>
  (await api.GET('/crm/destek/hazir-yanitlar')).data?.hazir_yanitlar ?? [];
const hazirYanitDegistir = (kod: string) =>
  api.PATCH('/crm/destek/hazir-yanitlar/{kod}', {
    params: { path: { kod } },
    body: { alanlar: { baslik: 'Değişti', icerik: 'Yeni metin.' }, surum: '1' },
  });
const hazirYanitSil = (kod: string) =>
  api.DELETE('/crm/destek/hazir-yanitlar/{kod}', { params: { path: { kod } } });
const doldur = (kod: string, talep: string) =>
  api.GET('/crm/destek/hazir-yanitlar/{kod}/doldur', {
    params: { path: { kod }, query: { talep } },
  });
const talepAc = (konu: string) =>
  api.POST('/crm/destek/talepler', {
    body: {
      alanlar: {
        konu,
        aciklama: 'Ekran açılmıyor.',
        kategori: 'satis-sonrasi',
        oncelik: 'yuksek',
        musteri_eposta: 'musteri@ornek.test',
      },
    },
  });
const talepler = async () =>
  ((await api.GET('/crm/destek/talepler')).data?.talepler ?? []).map((t) => t.kod);
const talep = (kod: string) => api.GET('/crm/destek/talepler/{kod}', { params: { path: { kod } } });

const abonelik = async () => (await api.GET('/crm/abonelik')).data;
const odemeBildir = (dekont_no: string) =>
  api.POST('/crm/abonelik/odemeler', {
    body: { alanlar: { odeme_tarihi: '2026-11-17', tutar: 4500, dekont_no } },
  });
const odemeKarari = (kod: string, karar: 'onayla' | 'reddet') =>
  api.PATCH('/crm/abonelik/odemeler/{kod}', {
    params: { path: { kod } },
    body: { karar, surum: '1' },
  });

const kullanicilar = async () => (await api.GET('/crm/kullanicilar')).data;
const davet = (ad: string, eposta: string) =>
  api.POST('/crm/kullanicilar', { body: { alanlar: { ad, eposta, rol: 'operasyon' } } });
const rolDegistir = (kod: string) =>
  api.PATCH('/crm/kullanicilar/{kod}', {
    params: { path: { kod } },
    body: { rol: 'operasyon', surum: '1' },
  });

const epostaAyari = async () => (await api.GET('/crm/eposta/ayarlar')).data;
async function gonderenAdiniDegistir(ad: string) {
  const ayar = await epostaAyari();
  return api.PUT('/crm/eposta/ayarlar', {
    body: { alanlar: { ...ayar?.alanlar, gonderen_adi: ad }, surum: ayar?.surum ?? '' },
  });
}
const bildirimler = async () => (await api.GET('/crm/bildirimler')).data;
const bildirimCumleleri = async () => {
  const veri = await bildirimler();
  return [...(veri?.okunmamis ?? []), ...(veri?.okunmus ?? [])].map((x) => x.cumle);
};
const bildirimiOku = (kod: string) =>
  api.PATCH('/crm/bildirimler/{kod}', { params: { path: { kod } }, body: { okundu: true } });
const talepAta = (kod: string, sorumlu_kodu: string, surum: string) =>
  api.PATCH('/crm/destek/talepler/{kod}', {
    params: { path: { kod } },
    body: { sorumlu_kodu, surum },
  });

type BaglantiTuru = 'gmail' | 'outlook' | 'google-takvim' | 'microsoft-takvim';
const baglantiDurumu = async (tur: BaglantiTuru) =>
  (await api.GET('/crm/baglantilar')).data?.baglantilar.find((x) => x.tur === tur)?.durum;
async function bagla(tur: BaglantiTuru) {
  await api.POST('/crm/baglantilar/{tur}/baslat', { params: { path: { tur } }, body: {} });
  return ornekBaglantiyiOnayla(tur);
}
const baglantiyiKaldir = (tur: BaglantiTuru) =>
  api.DELETE('/crm/baglantilar/{tur}', { params: { path: { tur } } });

const ozelAlanlar = async () =>
  ((await api.GET('/crm/ozel-alanlar')).data?.alanlar ?? []).map((a) => a.anahtar);
const ozelAlanEkle = (etiket: string) =>
  api.POST('/crm/ozel-alanlar', { body: { alanlar: { etiket, tur: 'metin' } } });
const ozelAlanKapat = (anahtar: string) =>
  api.PATCH('/crm/ozel-alanlar/{anahtar}', {
    params: { path: { anahtar } },
    body: { etkin: false, surum: '1' },
  });
async function adayFormAlanlari(): Promise<string[]> {
  const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form: 'aday' } } });
  return Object.keys((data?.sema as { properties: Record<string, unknown> }).properties);
}
const adayCsvBasligi = async () =>
  (
    (await api.GET('/crm/disa-aktar', { params: { query: { tur: 'aday' } }, parseAs: 'text' }))
      .data ?? ''
  ).split(/\r?\n/)[0] ?? '';

type TurIstegi = operations['turEkle']['requestBody']['content']['application/json'];
const YERLESIK_TURLER = ['cozum-ortagi', 'kadrolu-uzman', 'marka-elcisi', 'mevcut-musteri'];
const turKodlari = async () =>
  ((await api.GET('/turler')).data?.turler ?? []).map((t) => t.kod).sort();
const turEkle = (ad: string) =>
  api.POST('/turler', {
    body: {
      ad,
      aciklama: 'Bölgesinde satış yapar.',
      katkilar: ['kapatir'],
      odeme_bicimi: 'nakit',
      vergi_profili: 'fatura',
      gorunurluk: {
        alt_seviye_sayisi: 0,
        ad_gorunur: false,
        toplam_gorunur: false,
        musteri_adi_gorunur: false,
      },
      alan_semasi: { type: 'object', properties: { bolge: { type: 'string', title: 'Bölge' } } },
    } satisfies TurIstegi,
  });
const turAyrintisi = (tur: string) => api.GET('/turler/{tur}', { params: { path: { tur } } });
const turSemasi = (tur: string) => api.GET('/sema/ortak-turu/{tur}', { params: { path: { tur } } });
const turTaslagi = (tur: string) =>
  api.GET('/turler/{tur}/kurallar/{surum}', { params: { path: { tur, surum: 1 } } });

const denetimCumleleri = async () =>
  ((await api.GET('/crm/denetim-kaydi')).data?.kayitlar ?? []).map((d) => d.cumle);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  kuralDurumunuSifirla();
  vi.unstubAllGlobals();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('proje yalıtımı: ürün kataloğu', () => {
  it('her proje yalnız kendi ürünlerini listeler', async () => {
    istocOl('ortak');
    const istoc = await urunler();
    expect(istoc?.urunler.map((u) => u.kod)).toEqual(ISTOC_URUNLERI);
    expect(istoc?.cumle).toBe('Katalogda 5 ürün açık.');
    segikaOl('ortak');
    const segika = await urunler();
    expect(segika?.urunler.map((u) => [u.kod, u.ad, u.ozellikler.length])).toEqual([
      ['URN-0006', 'Teşvik', 1],
      ['URN-0007', 'Otomasyon', 9],
      ['URN-0008', 'Teşvik + Otomasyon', 10],
    ]);
    expect(segika?.cumle).toBe('Katalogda 3 ürün açık.');
  });

  it('eklenen ürün öteki projede görünmez. Aynı ad iki projede ayrı ayrı kullanılır', async () => {
    istocOl();
    const istocUrunu = await urunEkle('Teşvik');
    expect(istocUrunu.response.status).toBe(201);
    // İstoç'un yeni kodu Segika'nın kodlarından sonra gelir. Bir kod iki projede birden olmaz.
    expect(istocUrunu.data?.kod).toBe('URN-0009');
    segikaOl();
    expect((await urunler())?.urunler.map((u) => u.kod)).toEqual(SEGIKA_URUNLERI);
    // Ad denetimi projenin içindedir. Segika'da "Teşvik" zaten var, İstoç'un adı serbesttir.
    expect((await hataAl(urunEkle('teşvik'))).kod).toBe('ad-var');
    const segikaUrunu = await urunEkle('Kurulum ve eğitim');
    expect(segikaUrunu.response.status).toBe(201);
    expect(segikaUrunu.data?.kod).toBe('URN-5001');
    istocOl();
    expect((await urunler())?.urunler.map((u) => u.kod)).toEqual([...ISTOC_URUNLERI, 'URN-0009']);
    expect((await hataAl(urunEkle('kurulum ve eğitim'))).kod).toBe('ad-var');
  });

  it('başka projenin ürünü değişmez. Kodu bilinmeyen kod gibi 404 alır', async () => {
    istocOl();
    expect(ozet(await hataAl(urunKapat('URN-0006')))).toEqual(KAYIT_YOK);
    expect(ozet(await hataAl(urunKapat('URN-9999')))).toEqual(KAYIT_YOK);
    segikaOl();
    expect((await urunler())?.urunler.every((u) => u.etkin && u.surum === '1')).toBe(true);
    expect(ozet(await hataAl(urunKapat('URN-0001')))).toEqual(KAYIT_YOK);
    istocOl();
    expect((await urunler())?.urunler.every((u) => u.etkin && u.surum === '1')).toBe(true);
  });

  it('teklif başka projenin ürününü bilinmeyen ürün gibi reddeder', async () => {
    istocOl('ortak');
    expect(await teklifUrunleri()).toEqual(ISTOC_URUNLERI);
    expect(ozet(await hataAl(onizle('FRS-0001', 'URN-0007')))).toEqual(URUN_YOK);
    expect(ozet(await hataAl(onizle('FRS-0001', 'URN-9999')))).toEqual(URUN_YOK);
    const kayit = api.POST('/crm/teklifler', {
      body: {
        firsat_kodu: 'FRS-0001',
        alanlar: { para_birimi: 'TRY', kalemler: [{ urun_kodu: 'URN-0007', miktar: 1 }] },
      },
    });
    expect(ozet(await hataAl(kayit))).toEqual(URUN_YOK);
    expect((await onizle('FRS-0001', 'URN-0001')).data?.kalemler[0]?.urun_adi).toBe(
      'Başlangıç paketi (yıllık)',
    );
    segikaOl('ortak');
    expect(await teklifUrunleri()).toEqual(SEGIKA_URUNLERI);
    expect(ozet(await hataAl(onizle('FRS-5001', 'URN-0001')))).toEqual(URUN_YOK);
    expect(ozet(await hataAl(onizle('FRS-5001', 'URN-9999')))).toEqual(URUN_YOK);
    expect((await onizle('FRS-5001', 'URN-0007')).data?.kalemler[0]?.urun_adi).toBe('Otomasyon');
  });
});

describe('proje yalıtımı: kurlar', () => {
  it('aynı fiyatlı ürün her projede kendi kuruyla çevrilir', async () => {
    istocOl();
    const istocUrunu = (await urunEkle('Kur denemesi', 84000)).data?.kod ?? '';
    // İstoç'un örnek kuru: 1 dolar 40 lira, 1 avro 44 lira.
    expect((await onizle('FRS-0001', istocUrunu, 'USD')).data?.kalemler[0]?.birim_fiyat).toBe(2100);
    expect((await onizle('FRS-0001', 'URN-0003', 'EUR')).data?.kalemler[0]?.birim_fiyat).toBe(
      2181.82,
    );
    segikaOl();
    const segikaUrunu = (await urunEkle('Kur denemesi', 84000)).data?.kod ?? '';
    // Segika'nın örnek kuru: 1 dolar 42 lira, 1 avro 48 lira.
    expect((await onizle('FRS-5001', segikaUrunu, 'USD')).data?.kalemler[0]?.birim_fiyat).toBe(
      2000,
    );
    expect((await onizle('FRS-5001', segikaUrunu, 'EUR')).data?.kalemler[0]?.birim_fiyat).toBe(
      1750,
    );
    expect((await onizle('FRS-5001', segikaUrunu, 'TRY')).data?.kalemler[0]?.birim_fiyat).toBe(
      84000,
    );
  });
});

describe('proje yalıtımı: e-posta ayarları ve e-posta kaydı', () => {
  it('her projenin e-posta ayarı ayrıdır. Bir projedeki değişiklik ötekine geçmez', async () => {
    istocOl();
    expect((await epostaAyari())?.alanlar).toMatchObject({
      gonderen_adresi: 'satis@ornek.test',
      firma_adi: 'Örnek Yazılım A.Ş.',
    });
    segikaOl();
    expect((await epostaAyari())?.alanlar).toMatchObject({
      gonderen_adresi: 'satis@segika.ornek.test',
      firma_adi: 'Segika Örnek A.Ş.',
    });
    istocOl();
    expect((await gonderenAdiniDegistir('İstoç satış')).data?.surum).toBe('2');
    segikaOl();
    const segika = await epostaAyari();
    expect([segika?.surum, segika?.alanlar.gonderen_adi]).toEqual(['1', 'Segika']);
    expect((await gonderenAdiniDegistir('Segika destek')).data?.surum).toBe('2');
    istocOl();
    const istoc = await epostaAyari();
    expect([istoc?.surum, istoc?.alanlar.gonderen_adi]).toEqual(['2', 'İstoç satış']);
  });

  it('aynı kişinin imzası her projede ayrıdır', async () => {
    const imzaYaz = (unvan: string) =>
      api.PUT('/crm/eposta/imza', { body: { alanlar: { unvan, telefon: '(0555) 111 11 11' } } });
    const imza = async () => (await api.GET('/crm/eposta/imza')).data?.unvan;
    istocOl();
    const ilkIstoc = await imza();
    segikaOl();
    const ilkSegika = await imza();
    istocOl();
    await imzaYaz('İstoç yöneticisi');
    segikaOl();
    expect(await imza()).toBe(ilkSegika);
    await imzaYaz('Segika yöneticisi');
    istocOl();
    expect(await imza()).toBe('İstoç yöneticisi');
    expect(ilkIstoc).not.toBe('İstoç yöneticisi');
  });

  it('gönderim kaydı projeye özeldir. Aynı yineleme anahtarı öteki projede yeni gönderim açar', async () => {
    const gonder = (kayit_kodu: string) =>
      api.POST('/crm/eposta/gonder', {
        body: { tur: 'tanitim', kayit_turu: 'aday', kayit_kodu, alanlar: { kitle: 'ik-yonetici' } },
        params: { header: { 'Idempotency-Key': 'ortak-anahtar' } },
      });
    istocOl('ortak');
    expect((await gonder('ADY-0001')).data?.kod).toBe('EPG-0001');
    segikaOl('ortak');
    const aday = await api.POST('/crm/adaylar', {
      body: {
        alanlar: {
          ad: 'Defne Aydın',
          kurum_adi: 'Aydın Bordro',
          kaynak: 'fuar',
          eposta: 'defne@ornek.test',
        },
      },
    });
    const adayKodu = aday.data?.aday.kod ?? '';
    expect(adayKodu).toBe('ADY-5001');
    // Segika'nın kaydında bir örnek gönderim vardır. Yeni gönderim onun ardından gelir.
    const segikaGonderimi = await gonder(adayKodu);
    expect(segikaGonderimi.response.status).toBe(202);
    expect(segikaGonderimi.data?.kod).toBe('EPG-5002');
    expect((await gonder(adayKodu)).data?.kod).toBe('EPG-5002');
    istocOl('ortak');
    expect((await gonder('ADY-0001')).data?.kod).toBe('EPG-0001');
    // Başka projenin adayı görünmez. E-posta ona gitmez.
    expect((await hataAl(gonder(adayKodu))).durum).toBe(404);
  });
});

describe('proje yalıtımı: hazır yanıtlar', () => {
  it('her proje yalnız kendi hazır yanıtlarını listeler', async () => {
    istocOl();
    expect((await hazirYanitlar()).map((y) => y.kod).sort()).toEqual([
      'HZY-0001',
      'HZY-0002',
      'HZY-0003',
    ]);
    segikaOl();
    expect((await hazirYanitlar()).map((y) => y.kod).sort()).toEqual(['HZY-5001', 'HZY-5002']);
  });

  it('başka projenin hazır yanıtı değişmez, silinmez ve doldurulmaz', async () => {
    istocOl();
    expect(ozet(await hataAl(hazirYanitDegistir('HZY-5001')))).toEqual(KAYIT_YOK);
    expect(ozet(await hataAl(hazirYanitSil('HZY-5001')))).toEqual(KAYIT_YOK);
    expect(ozet(await hataAl(doldur('HZY-5001', 'TLP-0001')))).toEqual(KAYIT_YOK);
    expect((await doldur('HZY-0001', 'TLP-0001')).data?.metin).toContain('TLP-0001');
    segikaOl();
    const segikaTalebi = (await talepAc('Bordro aktarımı')).data?.talep.kod ?? '';
    expect(ozet(await hataAl(hazirYanitDegistir('HZY-0001')))).toEqual(KAYIT_YOK);
    expect(ozet(await hataAl(hazirYanitSil('HZY-0001')))).toEqual(KAYIT_YOK);
    expect(ozet(await hataAl(doldur('HZY-0001', segikaTalebi)))).toEqual(KAYIT_YOK);
    expect((await doldur('HZY-5001', segikaTalebi)).data?.metin).toContain(segikaTalebi);
    expect((await hazirYanitlar()).map((y) => [y.kod, y.surum])).toHaveLength(2);
    istocOl();
    expect((await hazirYanitlar()).every((y) => y.surum === '1')).toBe(true);
    expect(await hazirYanitlar()).toHaveLength(3);
  });

  it('yeni hazır yanıt yalnız kendi projesinde görünür', async () => {
    const ekle = (baslik: string) =>
      api.POST('/crm/destek/hazir-yanitlar', { body: { alanlar: { baslik, icerik: 'Metin.' } } });
    istocOl();
    expect((await ekle('İstoç notu')).data?.kod).toBe('HZY-0004');
    segikaOl();
    expect(await hazirYanitlar()).toHaveLength(2);
    expect((await ekle('Segika notu')).data?.kod).toBe('HZY-5003');
    expect((await hazirYanitSil('HZY-5003')).response.status).toBe(204);
    istocOl();
    expect((await hazirYanitlar()).map((y) => y.baslik)).toContain('İstoç notu');
    expect((await hazirYanitlar()).map((y) => y.baslik)).not.toContain('Segika notu');
  });
});

describe('proje yalıtımı: destek talepleri ve çözüm süresi', () => {
  it('aynı öncelikli talep her projede kendi çözüm süresini alır', async () => {
    const sure = (t: { acilis_zamani: string; cozum_bitis_zamani: string | null } | undefined) =>
      (Date.parse(t?.cozum_bitis_zamani ?? '') - Date.parse(t?.acilis_zamani ?? '')) / 60_000;
    istocOl();
    const istoc = (await talepAc('İstoç talebi')).data?.talep;
    // İstoç'ta yüksek öncelikli talep 8 saatte çözülür.
    expect(sure(istoc)).toBe(480);
    segikaOl();
    const segika = (await talepAc('Segika talebi')).data?.talep;
    // Segika'da yüksek öncelikli talep 4 saatte çözülür.
    expect(sure(segika)).toBe(240);
    expect(segika?.kod).toBe('TLP-5001');
  });

  it('talep yalnız kendi projesinde görünür. Başka projenin talebi 404 alır', async () => {
    istocOl();
    const istocTalepleri = await talepler();
    expect(istocTalepleri).toContain('TLP-0001');
    segikaOl();
    expect(await talepler()).toEqual([]);
    expect(ozet(await hataAl(talep('TLP-0001')))).toEqual(KAYIT_YOK);
    const segikaTalebi = (await talepAc('Segika talebi')).data?.talep.kod ?? '';
    expect(await talepler()).toEqual([segikaTalebi]);
    expect((await api.GET('/crm/destek/rapor')).data?.acik_sayisi).toBe(1);
    istocOl();
    expect(await talepler()).toEqual(istocTalepleri);
    expect(ozet(await hataAl(talep(segikaTalebi)))).toEqual(KAYIT_YOK);
    const yanit = api.POST('/crm/destek/talepler/{kod}/yanitlar', {
      params: { path: { kod: segikaTalebi } },
      body: { tur: 'ic-not', metin: 'Başka projeden not.' },
    });
    expect(ozet(await hataAl(yanit))).toEqual(KAYIT_YOK);
  });
});

describe('proje yalıtımı: abonelik ve ödeme bildirimleri', () => {
  it('her projenin planı, sınırı ve ödeme geçmişi ayrıdır', async () => {
    istocOl();
    const istoc = await abonelik();
    expect([istoc?.plan_adi, istoc?.kullanici_siniri, istoc?.bitis_tarihi]).toEqual([
      'Ekip',
      10,
      '2026-11-30',
    ]);
    expect(istoc?.cumleler[1]).toBe('Şu an 7 etkin kullanıcınız var.');
    expect(istoc?.odemeler.map((o) => o.kod)).toEqual(['ODM-0001']);
    segikaOl();
    const segika = await abonelik();
    expect([segika?.plan_adi, segika?.kullanici_siniri, segika?.bitis_tarihi]).toEqual([
      'Başlangıç',
      7,
      '2026-12-15',
    ]);
    expect(segika?.cumleler[1]).toBe('Şu an 6 etkin kullanıcınız var.');
    expect(segika?.odemeler.map((o) => o.kod)).toEqual(['ODM-5001']);
  });

  it('ödeme bildirimi ve kararı yalnız kendi projesinde işler', async () => {
    istocOl();
    expect((await odemeBildir('2026-11-0107')).data?.odemeler[0]?.kod).toBe('ODM-0002');
    segikaOl();
    expect((await abonelik())?.odemeler.map((o) => o.kod)).toEqual(['ODM-5001']);
    expect(ozet(await hataAl(odemeKarari('ODM-0002', 'onayla')))).toEqual(KAYIT_YOK);
    // Dekont numarası projenin içinde tektir. Öteki projedeki aynı numara engel olmaz.
    const segikaBildirimi = await odemeBildir('2026-11-0107');
    expect(segikaBildirimi.response.status).toBe(201);
    expect(segikaBildirimi.data?.odemeler[0]?.kod).toBe('ODM-5002');
    expect((await hataAl(odemeBildir('2026-11-0107'))).kod).toBe('dekont-var');
    istocOl();
    expect(ozet(await hataAl(odemeKarari('ODM-5002', 'onayla')))).toEqual(KAYIT_YOK);
    expect((await abonelik())?.odemeler.map((o) => o.kod)).toEqual(['ODM-0002', 'ODM-0001']);
    segikaOl();
    // Segika'nın onayı yalnız Segika'nın bitiş gününü uzatır.
    expect((await odemeKarari('ODM-5002', 'onayla')).data?.bitis_tarihi).toBe('2027-01-15');
    istocOl();
    const istoc = await abonelik();
    expect(istoc?.bitis_tarihi).toBe('2026-11-30');
    expect(istoc?.odemeler[0]).toMatchObject({ kod: 'ODM-0002', durum: 'onay-bekliyor' });
  });
});

describe('proje yalıtımı: kullanıcılar ve kullanıcı sınırı', () => {
  it('her proje yalnız kendi kullanıcılarını listeler', async () => {
    istocOl();
    const istoc = await kullanicilar();
    expect(istoc?.cumle).toBe('Projede 8 kullanıcı var. 1 kullanıcının hesabı kapalı.');
    expect(istoc?.sinir_cumlesi).toBe(
      'Planınız 10 kullanıcıya izin verir. 3 kullanıcı daha davet edebilirsiniz.',
    );
    segikaOl();
    const segika = await kullanicilar();
    expect(segika?.cumle).toBe('Projede 6 kullanıcı var. Bütün hesaplar etkin.');
    expect(segika?.kullanicilar.map((k) => [k.kod, k.ad, k.rol_adi, k.siz])).toEqual([
      ['KLN-5004', 'Burak Kurt', 'Ağ lideri', false],
      ['KLN-5006', 'Derya Acar', 'Müşteri desteği', false],
      ['KLN-5002', 'Elif Aksoy', 'Muhasebe', false],
      ['KLN-5005', 'Kerem Çetin', 'Ortak', false],
      ['KLN-5003', 'Kerem Polat', 'Operasyon', false],
      ['KLN-5001', 'Murat Bey', 'Sahip', true],
    ]);
    expect(segika?.sinir_cumlesi).toBe(
      'Planınız 7 kullanıcıya izin verir. 1 kullanıcı daha davet edebilirsiniz.',
    );
  });

  it('davet yalnız kendi projesinin sayısını ve sınırını değiştirir', async () => {
    istocOl();
    expect((await davet('Deniz Yurt', 'deniz@ornek.test')).data?.kod).toBe('KLN-0009');
    segikaOl();
    const once = await kullanicilar();
    expect(once?.kullanicilar).toHaveLength(6);
    expect(once?.davet_edilebilir).toBe(true);
    const segikaDaveti = await davet('Derya Yurt', 'derya@ornek.test');
    expect(segikaDaveti.response.status).toBe(201);
    expect(segikaDaveti.data?.kod).toBe('KLN-5007');
    // Segika'nın 7 kullanıcılık planı doldu. İstoç'un planı dolmadı.
    const dolu = await kullanicilar();
    expect(dolu?.davet_edilebilir).toBe(false);
    expect(dolu?.sinir_cumlesi).toBe(
      'Planınız 7 kullanıcıya izin verir. Sınır doldu. Yeni kullanıcı davet edemezsiniz.',
    );
    expect((await hataAl(davet('Ece Tan', 'ece@ornek.test'))).kod).toBe('plan-siniri');
    expect((await abonelik())?.cumleler[1]).toBe('Şu an 6 etkin kullanıcınız var.');
    istocOl();
    const istoc = await kullanicilar();
    expect(istoc?.kullanicilar).toHaveLength(9);
    expect(istoc?.sinir_cumlesi).toBe(
      'Planınız 10 kullanıcıya izin verir. 2 kullanıcı daha davet edebilirsiniz.',
    );
    expect((await davet('Ece Tan', 'ece@ornek.test')).response.status).toBe(201);
    expect((await abonelik())?.cumleler[1]).toBe('Şu an 7 etkin kullanıcınız var.');
  });

  it('başka projenin kullanıcısı değişmez. Aynı kişinin rolü her projede ayrıdır', async () => {
    istocOl();
    expect(ozet(await hataAl(rolDegistir('KLN-5002')))).toEqual(KAYIT_YOK);
    expect((await rolDegistir('KLN-0002')).data?.rol).toBe('operasyon');
    segikaOl();
    expect(ozet(await hataAl(rolDegistir('KLN-0002')))).toEqual(KAYIT_YOK);
    const elif = (await kullanicilar())?.kullanicilar.find((k) => k.ad === 'Elif Aksoy');
    expect([elif?.kod, elif?.rol, elif?.surum]).toEqual(['KLN-5002', 'muhasebe', '1']);
  });

  it('yönetim ekibi adayı yalnız kendi projesinin ortağına yazar', async () => {
    const adayEkle = (ad: string, sahip_kodu: string) =>
      api.POST('/crm/adaylar', {
        body: {
          alanlar: {
            ad,
            kurum_adi: `${ad} Ltd.`,
            kaynak: 'fuar',
            eposta: 'yeni@ornek.test',
            sahip_kodu,
          },
        },
      });
    const adaylar = async () =>
      ((await api.GET('/crm/adaylar')).data?.adaylar ?? []).map((a) => a.ad);
    segikaOl();
    expect(await adaylar()).toEqual([]);
    // Başka projenin ortağı satış temsilcisi listesinde yoktur.
    expect((await hataAl(adayEkle('Yanlış Aday', 'istoc-cozum-05'))).durum).toBe(400);
    expect((await adayEkle('Segika Adayı', 'segika-cozum-01')).data?.aday.kod).toBe('ADY-5001');
    expect(await adaylar()).toEqual(['Segika Adayı']);
    istocOl();
    expect(await adaylar()).not.toContain('Segika Adayı');
    expect((await hataAl(adayEkle('Yanlış Aday', 'segika-cozum-01'))).durum).toBe(400);
    expect((await adayEkle('İstoç Adayı', 'istoc-cozum-01')).response.status).toBe(201);
    segikaOl();
    expect(await adaylar()).toEqual(['Segika Adayı']);
  });
});

describe('proje yalıtımı: denetim kaydı', () => {
  it('her projenin denetim kaydı ayrıdır', async () => {
    istocOl();
    await urunEkle('İstoç ürünü');
    await gonderenAdiniDegistir('İstoç satış');
    segikaOl();
    const once = await denetimCumleleri();
    expect(once).toEqual([
      'Elif Aksoy 8.000 ₺ tutarındaki ödemeyi onayladı.',
      'Murat Bey e-posta ayarlarını değiştirdi.',
    ]);
    await urunEkle('Segika ürünü');
    expect((await denetimCumleleri())[0]).toBe(
      'Murat Bey “Segika ürünü” adlı ürünü kataloğa ekledi.',
    );
    expect(await denetimCumleleri()).toHaveLength(3);
    istocOl();
    const istoc = await denetimCumleleri();
    expect(istoc.slice(0, 2)).toEqual([
      'Murat Bey e-posta ayarlarını değiştirdi.',
      'Murat Bey “İstoç ürünü” adlı ürünü kataloğa ekledi.',
    ]);
    expect(istoc.join('\n')).not.toContain('Segika ürünü');
    expect(istoc.join('\n')).not.toContain('8.000 ₺');
  });
});

describe('proje yalıtımı: davet e-postası sitede tektir', () => {
  it('bir projede kullanıcı olan e-posta öteki projede de davet edilemez', async () => {
    const EPOSTA_VAR = [409, 'eposta-var', 'Bu e-posta adresiyle bir kullanıcı zaten var.'];
    istocOl();
    expect((await davet('Deniz Yurt', 'deniz@ornek.test')).response.status).toBe(201);
    // Girişte tek hesap vardır. Aynı e-posta Segika'da da reddedilir.
    segikaOl();
    expect(ozet(await hataAl(davet('Deniz Yurt', 'DENIZ@ornek.test')))).toEqual(EPOSTA_VAR);
    expect((await kullanicilar())?.kullanicilar).toHaveLength(6);
    // Öteki yön: Segika'nın davet ettiği e-posta İstoç'ta reddedilir.
    expect((await davet('Ece Tan', 'ece@ornek.test')).response.status).toBe(201);
    istocOl();
    expect(ozet(await hataAl(davet('Ece Tan', 'ece@ornek.test')))).toEqual(EPOSTA_VAR);
    expect((await kullanicilar())?.kullanicilar).toHaveLength(9);
  });
});

describe('proje yalıtımı: bildirimler', () => {
  it('aynı kişinin bildirimleri her projede ayrıdır', async () => {
    // İstoç'ta operasyon bir talebi işletme sahibine atar. İşletme sahibi iki projede aynı kişidir.
    istocOl('operasyon');
    await talepAta('TLP-0003', 'personel:murat@ornek.test', '1');
    istocOl('sahip');
    const istoc = await bildirimler();
    expect(istoc?.okunmamis.map((x) => x.cumle)).toEqual([
      'Kerem Polat “Stok sayımı yanlış çıkıyor” talebini size atadı.',
    ]);
    const istocKodu = istoc?.okunmamis[0]?.kod ?? '';
    segikaOl('sahip');
    expect(await bildirimCumleleri()).toEqual([]);
    expect((await bildirimler())?.cumle).toBe('Okunmamış bildiriminiz yok.');
    expect(ozet(await hataAl(bildirimiOku(istocKodu)))).toEqual(KAYIT_YOK);

    // Öteki yön: Segika'da açılan talep Segika'da atanır. Bildirim İstoç'ta görünmez.
    segikaOl('operasyon');
    const acilan = (await talepAc('Segika bordro sorusu')).data?.talep;
    await talepAta(acilan?.kod ?? '', 'personel:murat@ornek.test', acilan?.surum ?? '');
    segikaOl('sahip');
    const segika = await bildirimler();
    expect(segika?.okunmamis.map((x) => x.cumle)).toEqual([
      'Kerem Polat “Segika bordro sorusu” talebini size atadı.',
    ]);
    const segikaKodu = segika?.okunmamis[0]?.kod ?? '';
    istocOl('sahip');
    expect(await bildirimCumleleri()).toEqual([
      'Kerem Polat “Stok sayımı yanlış çıkıyor” talebini size atadı.',
    ]);
    expect(ozet(await hataAl(bildirimiOku(segikaKodu)))).toEqual(KAYIT_YOK);
    // Toplu okundu yalnız kendi projesinin bildirimlerini okur.
    await api.POST('/crm/bildirimler/okundu');
    segikaOl('sahip');
    expect((await bildirimler())?.okunmamis_sayisi).toBe(1);
  });

  it('görev hatırlatması yalnız görevin projesinde üretilir', async () => {
    istocOl('ortak');
    expect((await bildirimler())?.okunmamis_sayisi).toBeGreaterThan(0);
    // Segika ortağının görevi yok. İstoç görevlerinin hatırlatması Segika'ya yazılmaz.
    segikaOl('ortak');
    expect(await bildirimCumleleri()).toEqual([]);
    segikaOl('sahip');
    expect(await bildirimCumleleri()).toEqual([]);
  });
});

describe('proje yalıtımı: e-posta ve takvim bağlantıları', () => {
  it('aynı kişinin bağlantısı her projede ayrıdır', async () => {
    // Operasyon kullanıcısının İstoç'ta sorunlu bir Gmail bağlantısı var. Segika'da bağlantısı yok.
    istocOl('operasyon');
    expect(await baglantiDurumu('gmail')).toBe('hata');
    segikaOl('operasyon');
    expect(await baglantiDurumu('gmail')).toBe('bagli-degil');
    // Segika'da bağlanan hesap İstoç'ta bağlı görünmez.
    expect(await bagla('outlook')).toBe(true);
    expect(await baglantiDurumu('outlook')).toBe('bagli');
    istocOl('operasyon');
    expect(await baglantiDurumu('outlook')).toBe('bagli-degil');
    // Öteki yön: İstoç'ta kaldırılan ve bağlanan hesap Segika'yı değiştirmez.
    await baglantiyiKaldir('gmail');
    expect(await bagla('google-takvim')).toBe(true);
    expect(await baglantiDurumu('gmail')).toBe('bagli-degil');
    expect(await baglantiDurumu('google-takvim')).toBe('bagli');
    segikaOl('operasyon');
    expect(await baglantiDurumu('google-takvim')).toBe('bagli-degil');
    expect(await baglantiDurumu('outlook')).toBe('bagli');
    // İstoç'ta kaldırma Segika'daki bağlantıyı silmez.
    istocOl('operasyon');
    await baglantiyiKaldir('outlook');
    segikaOl('operasyon');
    expect(await baglantiDurumu('outlook')).toBe('bagli');
  });

  it('bir projede başlatılan bağlantı öteki projede onaylanamaz', async () => {
    istocOl('operasyon');
    await api.POST('/crm/baglantilar/{tur}/baslat', {
      params: { path: { tur: 'outlook' } },
      body: {},
    });
    segikaOl('operasyon');
    expect(ornekBaglantiyiOnayla('outlook')).toBe(false);
    expect(await baglantiDurumu('outlook')).toBe('bagli-degil');
    istocOl('operasyon');
    expect(ornekBaglantiyiOnayla('outlook')).toBe(true);
  });
});

describe('proje yalıtımı: özel alan tanımları', () => {
  it('her proje yalnız kendi özel alanlarını listeler, formu ve dışa aktarmayı onlarla kurar', async () => {
    istocOl();
    expect(await ozelAlanlar()).toEqual(['calisan_sayisi', 'ilgilendigi_paket']);
    const istocFormu = await adayFormAlanlari();
    expect(istocFormu).toContain('ilgilendigi_paket');
    expect(istocFormu).not.toContain('sgk_isyeri_sayisi');
    expect(await adayCsvBasligi()).toContain('İlgilendiği paket');
    expect(await adayCsvBasligi()).not.toContain('SGK işyeri sayısı');
    segikaOl();
    expect(await ozelAlanlar()).toEqual(['sgk_isyeri_sayisi']);
    const segikaFormu = await adayFormAlanlari();
    expect(segikaFormu).toContain('sgk_isyeri_sayisi');
    expect(segikaFormu).not.toContain('ilgilendigi_paket');
    expect(segikaFormu).not.toContain('calisan_sayisi');
    expect(await adayCsvBasligi()).toContain('SGK işyeri sayısı');
    expect(await adayCsvBasligi()).not.toContain('İlgilendiği paket');
  });

  it('eklenen özel alan öteki projede görünmez. Aynı ad iki projede ayrı ayrı kullanılır', async () => {
    istocOl();
    expect((await ozelAlanEkle('Bölge')).data?.anahtar).toBe('bolge');
    expect(await adayFormAlanlari()).toContain('bolge');
    segikaOl();
    expect(await ozelAlanlar()).toEqual(['sgk_isyeri_sayisi']);
    expect(await adayFormAlanlari()).not.toContain('bolge');
    // Ad ve sabit ad projenin içinde tektir. Segika aynı adı ve aynı sabit adı kullanır.
    expect((await ozelAlanEkle('Bölge')).data?.anahtar).toBe('bolge');
    expect((await hataAl(ozelAlanEkle('Bölge'))).durum).toBe(409);
    expect((await ozelAlanEkle('Teşvik türü')).data?.anahtar).toBe('tesvik_turu');
    istocOl();
    expect(await ozelAlanlar()).toEqual(['calisan_sayisi', 'ilgilendigi_paket', 'bolge']);
    expect(await adayFormAlanlari()).not.toContain('tesvik_turu');
  });

  it('başka projenin özel alanı değişmez. Sabit adı bilinmeyen ad gibi 404 alır', async () => {
    istocOl();
    expect(ozet(await hataAl(ozelAlanKapat('sgk_isyeri_sayisi')))).toEqual(KAYIT_YOK);
    segikaOl();
    expect(ozet(await hataAl(ozelAlanKapat('ilgilendigi_paket')))).toEqual(KAYIT_YOK);
    expect(await adayFormAlanlari()).toContain('sgk_isyeri_sayisi');
    // Aynı sabit ad iki projede varsa değişiklik yalnız kendi projesine yazılır.
    expect((await ozelAlanEkle('Bölge')).data?.anahtar).toBe('bolge');
    istocOl();
    expect((await ozelAlanEkle('Bölge')).data?.anahtar).toBe('bolge');
    expect((await ozelAlanKapat('bolge')).data?.etkin).toBe(false);
    expect(await adayFormAlanlari()).not.toContain('bolge');
    expect(await adayFormAlanlari()).toContain('ilgilendigi_paket');
    segikaOl();
    expect(await adayFormAlanlari()).toContain('bolge');
  });
});

describe('proje yalıtımı: ortak türleri', () => {
  it('dört hazır tür iki projede de vardır. Eklenen tür yalnız kendi projesinde görünür', async () => {
    istocOl();
    expect(await turKodlari()).toEqual(YERLESIK_TURLER);
    expect((await turEkle('Bayi')).response.status).toBe(201);
    expect(await turKodlari()).toEqual(['bayi', ...YERLESIK_TURLER]);
    expect((await turTaslagi('bayi')).data?.durum).toBe('taslak');
    segikaOl();
    expect(await turKodlari()).toEqual(YERLESIK_TURLER);
    // Tür öteki projede yoktur. Öteki projede taslak da açılmaz.
    expect(ozet(await hataAl(turAyrintisi('bayi')))).toEqual(KAYIT_YOK);
    expect((await hataAl(turSemasi('bayi'))).durum).toBe(404);
    expect((await hataAl(turTaslagi('bayi'))).durum).toBe(404);
    expect((await turAyrintisi('cozum-ortagi')).data?.tur.kod).toBe('cozum-ortagi');
  });

  it('öteki yönde de aynıdır. Aynı ad iki projede ayrı ayrı kullanılır', async () => {
    segikaOl();
    expect((await turEkle('Mali Müşavir')).data?.tur.kod).toBe('mali-musavir');
    expect((await turEkle('Bayi')).data?.tur.kod).toBe('bayi');
    istocOl();
    expect(await turKodlari()).toEqual(YERLESIK_TURLER);
    expect(ozet(await hataAl(turAyrintisi('mali-musavir')))).toEqual(KAYIT_YOK);
    expect((await hataAl(turTaslagi('mali-musavir'))).durum).toBe(404);
    // Ad denetimi projenin içindedir. Hazır türün adı iki projede de kullanılamaz.
    expect((await turEkle('Bayi')).response.status).toBe(201);
    expect((await hataAl(turEkle('Bayi'))).kod).toBe('tur-var');
    expect((await hataAl(turEkle('Çözüm Ortağı'))).kod).toBe('tur-var');
    segikaOl();
    expect(await turKodlari()).toEqual(['bayi', ...YERLESIK_TURLER, 'mali-musavir'].sort());
    expect((await hataAl(turEkle('Çözüm Ortağı'))).kod).toBe('tur-var');
  });
});
