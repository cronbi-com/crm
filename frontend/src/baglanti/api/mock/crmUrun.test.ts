// @vitest-environment node
/**
 * Kabul cümlesi: İşletme sahibi ve operasyon ekibi ürün kataloğunu yönetir. Ürünün özellikleri
 * teklifin kalemine ve teklif belgesine taşınır. Ürün sonradan değişirse kayıtlı teklif değişmez.
 *
 * Katalog projeye özeldir. Üç Segika paketi Segika projesindedir. Bu yüzden testler Segika
 * kullanıcısıyla çalışır. Proje alan adından gelir. Segika'nın örnek fırsatı FRS-5001 kodludur.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { teklifBelgesi, type BelgeGirdisi } from './crmTeklifBelgesi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const liste = async () => (await api.GET('/crm/urunler')).data;
const ekle = (alanlar: Record<string, unknown>) => api.POST('/crm/urunler', { body: { alanlar } });
const guncelle = (
  kod: string,
  body: { alanlar?: Record<string, unknown>; etkin?: boolean; surum: string },
) => api.PATCH('/crm/urunler/{kod}', { params: { path: { kod } }, body });
const urunBul = async (kod: string) => (await liste())?.urunler.find((u) => u.kod === kod);

const OTOMASYON = [
  'SGK araçları',
  'SGK sağlık raporu otomatik onaylama',
  'SGK iş kazası takibi',
  'İŞKUR işgücü çizelgesi otomatik bildirimi',
  'MYK takip ve analizi',
  'Entegrasyon',
  'İK araçları',
  'Otomatik Emniyet ve Jandarma kimlik bildirimi',
  'Toplu işlem',
];

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  vi.unstubAllGlobals();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: ürün kataloğu', () => {
  // Segika paketleri Segika projesinin kataloğundadır. Kullanıcı Segika alan adından girer.
  beforeEach(() => {
    vi.stubGlobal('window', { location: { hostname: 'segika.localhost' } });
  });

  it('üç Segika paketini özellikleriyle verir', async () => {
    ornekRolSec('ortak');
    const veri = await liste();
    expect(veri?.cumle).toBe('Katalogda 3 ürün açık.');
    const paketler = veri?.urunler.filter((u) => u.ozellikler.length > 0) ?? [];
    expect(paketler.map((u) => [u.ad, u.ozellikler.length])).toEqual([
      ['Teşvik', 1],
      ['Otomasyon', 9],
      ['Teşvik + Otomasyon', 10],
    ]);
    expect(paketler[0]?.ozellikler).toEqual(['SGK teşvik hesaplama']);
    expect(paketler[1]?.ozellikler).toEqual(OTOMASYON);
    expect(paketler[2]?.ozellikler).toEqual(['SGK teşvik hesaplama', ...OTOMASYON]);
    expect(paketler[0]).toMatchObject({
      etkin: true,
      cumle: 'Birim fiyatı 30.000 ₺. Fiyata yüzde 20 KDV eklenir.',
      form_degerleri: {
        ad: 'Teşvik',
        birim_fiyat: 30000,
        kdv_yuzdesi: 20,
        ozellikler: 'SGK teşvik hesaplama',
      },
    });
  });

  it('ürün formunun şemasını verir', async () => {
    const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form: 'urun' } } });
    const sema = data?.sema as { required: string[]; properties: Record<string, unknown> };
    expect(sema.required).toEqual(['ad', 'birim_fiyat', 'kdv_yuzdesi']);
    expect(Object.keys(sema.properties)).toEqual([
      'ad',
      'birim_fiyat',
      'kdv_yuzdesi',
      'ozellikler',
    ]);
  });

  it('sahip ve operasyon ürün ekler, başka rol ekleyemez', async () => {
    for (const rol of ['sahip', 'operasyon'] as const) {
      ornekRolSec(rol);
      const yanit = await ekle({
        ad: `Deneme ${rol}`,
        birim_fiyat: 1200,
        kdv_yuzdesi: 10,
        ozellikler: 'Birinci özellik\n\nİkinci özellik\nbirinci özellik',
      });
      expect(yanit.response.status).toBe(201);
      expect(yanit.data).toMatchObject({
        ad: `Deneme ${rol}`,
        birim_fiyat: 1200,
        kdv_orani: 0.1,
        ozellikler: ['Birinci özellik', 'İkinci özellik'],
        etkin: true,
        surum: '1',
      });
    }
    expect((await liste())?.cumle).toBe('Katalogda 5 ürün açık.');
    for (const rol of ['muhasebe', 'ag-lideri', 'ortak'] as const) {
      ornekRolSec(rol);
      const ret = await hataAl(ekle({ ad: 'Yasak', birim_fiyat: 1, kdv_yuzdesi: 20 }));
      expect([ret.durum, ret.kod, ret.message]).toEqual([
        403,
        'urun-yonetemez',
        'Ürünleri yalnız işletme sahibi ve operasyon ekibi değiştirebilir.',
      ]);
      expect((await hataAl(guncelle('URN-0006', { etkin: false, surum: '1' }))).durum).toBe(403);
    }
  });

  it('eksik alanı, aynı adı ve çok uzun özellik listesini reddeder', async () => {
    const eksik = await hataAl(ekle({ ad: 'Fiyatsız' }));
    expect([eksik.durum, eksik.message]).toEqual([400, 'Birim fiyat (₺) alanını doldurun.']);
    const kdv = await hataAl(ekle({ ad: 'Yanlış KDV', birim_fiyat: 10, kdv_yuzdesi: 150 }));
    expect([kdv.durum, kdv.message]).toEqual([400, 'KDV yüzdesi alanını düzeltin.']);
    const ayni = await hataAl(ekle({ ad: 'teşvik', birim_fiyat: 10, kdv_yuzdesi: 20 }));
    expect([ayni.durum, ayni.kod, ayni.message]).toEqual([
      409,
      'ad-var',
      'Bu adla bir ürün zaten var.',
    ]);
    const cok = await hataAl(
      ekle({
        ad: 'Çok özellikli',
        birim_fiyat: 10,
        kdv_yuzdesi: 20,
        ozellikler: Array.from({ length: 31 }, (_, i) => `Özellik ${i + 1}`).join('\n'),
      }),
    );
    expect([cok.durum, cok.kod, cok.message]).toEqual([
      400,
      'ozellik-cok',
      'En çok 30 özellik yazın. Bir özellik en çok 120 harf olabilir.',
    ]);
  });

  it('ürünü düzenler, kapatır ve açar', async () => {
    const duzenlenen = await guncelle('URN-0006', {
      alanlar: { ad: 'Teşvik paketi', birim_fiyat: 32000, kdv_yuzdesi: 20, ozellikler: 'A\nB' },
      surum: '1',
    });
    expect(duzenlenen.data).toMatchObject({
      ad: 'Teşvik paketi',
      birim_fiyat: 32000,
      ozellikler: ['A', 'B'],
      surum: '2',
    });
    const eski = await hataAl(guncelle('URN-0006', { etkin: false, surum: '1' }));
    expect([eski.durum, eski.kod]).toEqual([409, 'surum-eski']);
    expect((await hataAl(guncelle('URN-0006', { surum: '2' }))).kod).toBe('alan-eksik');
    expect((await hataAl(guncelle('URN-9999', { etkin: false, surum: '1' }))).durum).toBe(404);

    const kapali = await guncelle('URN-0006', { etkin: false, surum: '2' });
    expect(kapali.data).toMatchObject({ etkin: false, surum: '3' });
    expect((await liste())?.cumle).toBe('Katalogda 2 ürün açık.');
    const acik = await guncelle('URN-0006', { etkin: true, surum: '3' });
    expect(acik.data?.etkin).toBe(true);
  });

  it('kapalı ürün teklif formunda yoktur ve yeni teklifte seçilemez', async () => {
    await guncelle('URN-0007', { etkin: false, surum: '1' });
    const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form: 'teklif' } } });
    const sema = data?.sema as {
      properties: { kalemler: { items: { properties: { urun_kodu: { enum: string[] } } } } };
    };
    expect(sema.properties.kalemler.items.properties.urun_kodu.enum).not.toContain('URN-0007');
    expect(sema.properties.kalemler.items.properties.urun_kodu.enum).toContain('URN-0008');
    const ret = await hataAl(
      api.POST('/crm/teklifler/onizle', {
        body: {
          firsat_kodu: 'FRS-5001',
          alanlar: { para_birimi: 'TRY', kalemler: [{ urun_kodu: 'URN-0007', miktar: 1 }] },
        },
      }),
    );
    expect([ret.durum, ret.message]).toEqual([400, 'Her kalemde ürünü listeden seçin.']);
  });

  it('teklif kalemi ürünün özelliklerini taşır ve ürün değişince kayıtlı teklif değişmez', async () => {
    const teklif = await api.POST('/crm/teklifler', {
      body: {
        firsat_kodu: 'FRS-5001',
        alanlar: { para_birimi: 'TRY', kalemler: [{ urun_kodu: 'URN-0008', miktar: 1 }] },
      },
    });
    expect(teklif.data?.kalemler[0]).toMatchObject({
      urun_adi: 'Teşvik + Otomasyon',
      birim_fiyat: 80000,
      ozellikler: ['SGK teşvik hesaplama', ...OTOMASYON],
    });
    const kod = teklif.data?.kod ?? '';
    const surum = (await urunBul('URN-0008'))?.surum ?? '';
    await guncelle('URN-0008', {
      alanlar: { ad: 'Tam paket', birim_fiyat: 99000, kdv_yuzdesi: 20, ozellikler: 'Tek özellik' },
      surum,
    });
    const sonra = await api.GET('/crm/teklifler/{kod}', { params: { path: { kod } } });
    expect(sonra.data?.kalemler[0]).toMatchObject({
      urun_adi: 'Teşvik + Otomasyon',
      birim_fiyat: 80000,
    });
    expect(sonra.data?.kalemler[0]?.ozellikler).toHaveLength(10);
    expect(sonra.data?.genel_toplam).toBe(96000);
  });

  it('teklif e-postasının belgesi özellikleri ürün adının altında yazar', async () => {
    const teklif = await api.POST('/crm/teklifler', {
      body: {
        firsat_kodu: 'FRS-5001',
        alanlar: { para_birimi: 'TRY', kalemler: [{ urun_kodu: 'URN-0007', miktar: 1 }] },
      },
    });
    const { data } = await api.POST('/crm/eposta/onizle', {
      body: {
        tur: 'teklif',
        kayit_turu: 'firsat',
        kayit_kodu: 'FRS-5001',
        teklif_kodu: teklif.data?.kod ?? '',
        alanlar: {},
      },
    });
    const belge = data?.belge_html ?? '';
    expect(belge).toContain('<span class="k">Otomasyon</span>');
    for (const ozellik of OTOMASYON) expect(belge).toContain(`✓ ${ozellik}`);
  });
});

describe('teklif belgesi: uzun özellik listesi', () => {
  const girdi: BelgeGirdisi = {
    kod: 'TKL-0099',
    tarih: '18 Kasım 2026 Çarşamba günü',
    alici: { ad: 'Selin Akın', firma: 'Akın Mobilya' },
    kalemler: [
      {
        ad: 'Teşvik + Otomasyon',
        miktar: 1,
        birim: '80.000 ₺',
        iskonto: '%0',
        kdv: '%20',
        toplam: '96.000 ₺',
        ozellikler: Array.from(
          { length: 30 },
          (_, i) => `Çok uzun bir özellik adı, satır ${i + 1}: otomatik bildirim ve takip`,
        ),
      },
    ],
    toplamlar: [
      ['Ara toplam', '80.000 ₺'],
      ['KDV', '16.000 ₺'],
      ['Genel toplam', '96.000 ₺'],
    ],
    iskontoVar: false,
    gecerlilik: null,
    kosullar: [],
    gonderen: { ad: 'Deneme Kişi', unvan: '', telefon: '', eposta: 'deneme@ornek.test' },
    firma: { ad: 'Segika', adres: [], telefon: '', site: '' },
  };

  it('her özelliği yazar, ürün hücresi satır kırar ve hesap sayfası sabit yükseklikli değildir', () => {
    const html = teklifBelgesi(girdi);
    expect(html.match(/<br>✓ /g)).toHaveLength(30);
    // Ürün hücresi satır kırar. Öteki hücreler kırmaz.
    expect(html).toContain('.kalem .u{text-align:left;white-space:normal}');
    // Hesap sayfası uzayabilir: sabit yüksekliği ve gizlenen taşması yoktur.
    expect(html).toContain('.a{position:relative;width:210mm;min-height:296mm;');
    expect(html).toContain('<div class="a son" data-sayfa="hesap">');
    // Belgede 16 pikselden küçük yazı yoktur.
    const boyutlar = [...html.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
    expect(Math.min(...boyutlar)).toBeGreaterThanOrEqual(16);
  });
});
