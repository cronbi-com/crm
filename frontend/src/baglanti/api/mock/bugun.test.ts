// @vitest-environment node
/**
 * Kabul cümlesi: "Bugün" sayfası her role kendi gününü söyler. Ortak yalnız kendi işlerini görür.
 * Sahip ve operasyon projenin işlerini görür. Muhasebe yalnız para işlerini görür.
 * Her bölüm ayrı uçtan gelir. Başka projenin kaydı hiçbir cümlede yer almaz. Boş günde sunucu
 * sıradaki işi söyler.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekOrtakSec } from './oturumOrtakSecimi';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Rol, Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Bolum = Sema<'BugunBolumKimligi'>;

function dolu<T>(veri: T | undefined): T {
  if (veri === undefined) throw new Error('Yanıt boş geldi');
  return veri;
}
const cerceve = async () => dolu((await api.GET('/bugun')).data);
const bolum = async (kimlik: Bolum) =>
  dolu((await api.GET('/bugun/bolumler/{bolum}', { params: { path: { bolum: kimlik } } })).data);

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

function istocOl(rol: Rol): void {
  vi.unstubAllGlobals();
  ornekRolSec(rol);
}
function segikaOl(rol: Rol): void {
  vi.stubGlobal('window', { location: { hostname: 'segika.localhost' } });
  ornekRolSec(rol);
}

/** Bölümün bütün görünen metni. Yalıtım testleri başka projenin adını bu metinde arar. */
async function butunMetin(): Promise<string> {
  const c = await cerceve();
  const bolumler = await Promise.all(c.bolumler.map((b) => bolum(b.kimlik)));
  return JSON.stringify([c, bolumler]);
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  vi.unstubAllGlobals();
  ornekOrtakSec(null);
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('Bugün örnek API: çerçeve', () => {
  it('her role kendi bölümlerini sırayla verir', async () => {
    const beklenen: Record<Rol, Bolum[]> = {
      sahip: ['once', 'isler', 'bekleyenler', 'yeniler', 'para'],
      muhasebe: ['once', 'bekleyenler', 'para'],
      operasyon: ['once', 'isler', 'bekleyenler', 'yeniler'],
      destek: ['once', 'bekleyenler', 'isler'],
      'ag-lideri': ['once', 'isler', 'bekleyenler', 'yeniler', 'para'],
      ortak: ['once', 'isler', 'bekleyenler', 'yeniler', 'para'],
    };
    for (const rol of Object.keys(beklenen) as Rol[]) {
      istocOl(rol);
      const c = await cerceve();
      expect([rol, c.bolumler.map((b) => b.kimlik)]).toEqual([rol, beklenen[rol]]);
      expect(c.tarih).toBe('2026-11-18');
      expect(c.bos_gun).toBeNull();
    }
  });

  it('ortağa günü cümleyle söyler ve en acil işi ana eylem yapar', async () => {
    istocOl('ortak');
    const c = await cerceve();
    expect(c.ozet_cumlesi).toBe(
      'Bugün 2 görüşmeniz ve 5 işiniz var. Geciken 3 iş ve sizi bekleyen 2 iş var.',
    );
    expect(c.ana_eylem).toEqual({
      metin: 'En çok geciken işi açın',
      adres_kimligi: 'crm-aday',
      parametreler: { adayKodu: 'ADY-0002' },
      arama: {},
    });
    expect(c.bolumler.map((b) => b.baslik)).toEqual([
      'Önce bunlar',
      'Bugünün işleri',
      'Yanıt bekleyenler',
      'Yeni gelenler',
      'Bugün para',
    ]);
  });

  it('rolün görmediği bölüme 404 döner', async () => {
    istocOl('operasyon');
    const para = api.GET('/bugun/bolumler/{bolum}', { params: { path: { bolum: 'para' } } });
    expect((await hataAl(para)).durum).toBe(404);
    istocOl('muhasebe');
    const yeniler = api.GET('/bugun/bolumler/{bolum}', { params: { path: { bolum: 'yeniler' } } });
    expect((await hataAl(yeniler)).durum).toBe(404);
  });
});

describe('Bugün örnek API: ortak', () => {
  it('"Önce bunlar" yalnız ortağın geciken işlerini verir, en çok geciken öncedir', async () => {
    istocOl('ortak');
    const b = await bolum('once');
    expect(b.cumle).toBe('Geciken 3 iş var.');
    expect(b.toplam).toBe(3);
    expect(b.satirlar.map((s) => [s.tur, s.baslik, s.kayit_adi, s.durum_cumlesi])).toEqual([
      ['gorev', 'Fiyat listesini gönderin.', 'Mehmet Öztürk', '2 gün gecikti.'],
      ['gorev', 'Teklifin cevabını sorun.', 'Akın Mobilya yıllık paket', '1 gün gecikti.'],
      // Acil talep 05:00’te açıldı. İstoç'ta acil talebin süresi 4 saattir. Şimdi saat 10:00.
      [
        'talep',
        'Stok sayımı yanlış çıkıyor',
        'Akın Mobilya deposu',
        'Çözüm süresi 1 saat önce doldu.',
      ],
    ]);
    expect(b.satirlar.every((s) => s.vurgu === 'gecikti' && s.sorumlu_cumlesi === null)).toBe(true);
    expect(b.satirlar[0]?.baglanti).toEqual({
      metin: 'Adayı açın',
      adres_kimligi: 'crm-aday',
      parametreler: { adayKodu: 'ADY-0002' },
      arama: {},
    });
    // Geciken görev sayısı görev listesinin "gecikti" sayısıyla aynıdır.
    const gorevler = (await api.GET('/crm/gorevler')).data;
    expect(b.satirlar.filter((s) => s.tur === 'gorev')).toHaveLength(
      gorevler?.gorevler.filter((g) => g.durum === 'acik' && g.zaman === 'gecikti').length ?? -1,
    );
  });

  it('"Bugünün işleri" saatli işleri saat sırasıyla önce, saatsiz işleri sonra verir', async () => {
    istocOl('ortak');
    const b = await bolum('isler');
    expect(b.satirlar.map((s) => [s.saat, s.tur, s.baslik])).toEqual([
      ['10:30', 'gorusme', 'Teklifi müşteriyle görüşün.'],
      // Talebin çözüm süresi bugün bu saatte doluyor.
      ['11:30', 'talep', 'Yıllık paket fiyatı'],
      ['14:00', 'gorusme', 'Mağazayı ziyaret edin.'],
      ['16:30', 'talep', 'Fatura ekranı açılmıyor'],
      [null, 'gorev', 'Adayı arayın.'],
      [null, 'gorev', 'Adayı yeniden arayın.'],
      [null, 'gorev', 'Sözleşme taslağını gönderin.'],
    ]);
    expect(b.cumle).toBe('Bugün 7 işiniz var.');
    expect(b.fazlasi_cumlesi).toBeNull();
    expect(b.tumu?.adres_kimligi).toBe('crm-gorevler');
  });

  it('"Yanıt bekleyenler" yanıt bekleyen talebi ve kesilecek belgeyi verir', async () => {
    istocOl('ortak');
    const b = await bolum('bekleyenler');
    expect(b.satirlar.map((s) => [s.tur, s.baslik])).toEqual([
      ['talep', 'Tanıtım toplantısı istiyor'],
      ['belge', 'Ekim 2026 belgenizi kesin.'],
    ]);
    expect(b.cumle).toBe('2 iş yanıtınızı bekliyor.');
    // Süresi geçen talep yalnız "Önce bunlar" bölümündedir. Aynı iş iki bölümde yer almaz.
    expect(b.satirlar.some((s) => s.baslik === 'Stok sayımı yanlış çıkıyor')).toBe(false);
    expect(b.satirlar.some((s) => s.baslik === 'Fatura ekranı açılmıyor')).toBe(false);
    expect(b.tumu).toEqual({
      metin: 'Açık destek taleplerini açın',
      adres_kimligi: 'crm-destek',
      parametreler: {},
      arama: { durum: 'acik' },
    });
  });

  it('"Yeni gelenler" aynı adayı iki kez göstermez', async () => {
    // Dün gelen aday bugün ağ liderine atanır. Aday hem yeni hem yeni atanmış olur.
    istocOl('sahip');
    await api.PATCH('/crm/adaylar/{kod}', {
      params: { path: { kod: 'ADY-0005' } },
      body: { sahip_kodu: 'istoc-cozum-03', surum: '1' },
    });
    istocOl('ag-lideri');
    const b = await bolum('yeniler');
    const adaySatirlari = b.satirlar.filter((s) => s.baglanti.parametreler.adayKodu === 'ADY-0005');
    expect(adaySatirlari.map((s) => s.baslik)).toEqual(['Gül Aydın']);
  });

  it('"Yeni gelenler" önceki iş gününden beri gelen adayı verir', async () => {
    istocOl('ortak');
    const b = await bolum('yeniler');
    expect(b.cumle).toBe('Dünden beri 1 yeni kayıt geldi.');
    expect(b.satirlar.map((s) => [s.tur, s.baslik, s.kayit_adi, s.durum_cumlesi])).toEqual([
      ['aday', 'Gül Aydın', 'Aydın Oyuncak', 'Dün geldi.'],
    ]);
    expect(b.tumu?.arama).toEqual({ adim: 'arama' });
  });

  it('"Bugün para" kazancı ve beklenen ödemeyi söyler', async () => {
    istocOl('ortak');
    const b = await bolum('para');
    expect(b.satirlar.map((s) => s.tur)).toEqual(['hakedis', 'odeme-talebi']);
    expect(b.satirlar[0]?.durum_cumlesi).toMatch(/^Bu ay .+ ₺ kazandınız\.$/);
    expect(b.satirlar[1]?.durum_cumlesi).toMatch(
      /^.+ ₺ ödeme 30 Kasım 2026 Pazartesi günü bekleniyor\.$/,
    );
    expect(b.satirlar[0]?.baglanti).toMatchObject({
      adres_kimligi: 'hakedis-ay',
      parametreler: { ay: '2026-11' },
    });
  });

  it('mevcut müşteri tutar görmez, kadrolu uzman primini görür', async () => {
    istocOl('ortak');
    ornekOrtakSec('istoc-musteri-03');
    const musteri = await bolum('para');
    expect(musteri.satirlar.map((s) => [s.durum_cumlesi, s.tutar])).toEqual([
      ['Bu ay ücretsiz ay kazanmadınız.', null],
    ]);
    expect(JSON.stringify(musteri)).not.toContain('₺');
    ornekOrtakSec('istoc-kadrolu-01');
    const kadrolu = await bolum('para');
    expect(kadrolu.satirlar[0]?.durum_cumlesi).toMatch(/^Bu ay .+ ₺ prim kazandınız\.$/);
  });

  it('başka ortağın işini görmez', async () => {
    istocOl('ortak');
    const metin = await butunMetin();
    // Ağ liderinin kayıtları: Ozan Tekin (ADY-0008) ve Ege Ambalaj (FRS-0007).
    expect(metin).not.toContain('Ozan Tekin');
    expect(metin).not.toContain('Ege Ambalaj');
    istocOl('ag-lideri');
    const lider = await butunMetin();
    expect(lider).toContain('Ozan Tekin');
    expect(lider).not.toContain('Mehmet Öztürk');
  });
});

describe('Bugün örnek API: yönetim ekibi', () => {
  it('sahip projenin geciken işlerini sorumlusuyla görür', async () => {
    istocOl('sahip');
    const b = await bolum('once');
    const gorevler = (await api.GET('/crm/gorevler')).data;
    const geciken =
      gorevler?.gorevler.filter((g) => g.durum === 'acik' && g.zaman === 'gecikti') ?? [];
    expect(b.satirlar.filter((s) => s.tur === 'gorev')).toHaveLength(geciken.length);
    expect(
      b.satirlar.filter((s) => s.tur === 'gorev').every((s) => s.sorumlu_cumlesi !== null),
    ).toBe(true);
    expect(b.toplam).toBeGreaterThanOrEqual(b.satirlar.length);
    expect(b.satirlar[1]?.sorumlu_cumlesi).toBe('Sorumlusu Seda Özdemir.');
    // Sahibin bugünkü 8 işinden 7 tanesi döner. Fazlasını sunucu cümleyle söyler.
    const isler = await bolum('isler');
    expect([isler.toplam, isler.satirlar.length, isler.fazlasi_cumlesi]).toEqual([
      8,
      7,
      '8 işin ilk 7 tanesi görünüyor.',
    ]);
    // Kapanışı biten ay yoksa en çok geciken iş ay kapanışıdır. Satır kapanış sayfasına gider.
    expect([b.satirlar[0]?.tur, b.satirlar[0]?.baslik, b.satirlar[0]?.durum_cumlesi]).toEqual([
      'ay-kapanisi',
      'Ekim 2026 ayını kapatın.',
      'Son gün 13 gün önceydi.',
    ]);
    expect(b.satirlar[0]?.baglanti).toMatchObject({
      adres_kimligi: 'yonetim-ay-kapanisi',
      parametreler: { ay: '2026-10' },
    });
  });

  it('sahip bekleyen kararları görür, sayı karar listesiyle aynıdır', async () => {
    istocOl('sahip');
    const b = await bolum('bekleyenler');
    const once = await bolum('once');
    const kararlar = (await api.GET('/yonetim/kararlar')).data;
    const kararSatirlari = b.satirlar.filter((s) => s.tur === 'karar');
    const kapanis = once.satirlar.filter((s) => s.tur === 'ay-kapanisi');
    // Geciken karar "Önce bunlar" bölümündedir. Ötekiler burada durur.
    expect(kararSatirlari.length + kapanis.length).toBe(kararlar?.bekleyen_sayisi);
    expect(b.cumle).toBe('6 iş yanıtınızı ya da onayınızı bekliyor.');
    expect(kararSatirlari[0]?.baglanti.adres_kimligi).toBe('yonetim-kararlar');
  });

  it('sahip tahsilatı ve ortaklara ödenecek tutarı görür', async () => {
    istocOl('sahip');
    const b = await bolum('para');
    const ozet = (await api.GET('/ozet')).data;
    expect(b.satirlar.map((s) => [s.tur, s.tutar])).toEqual([
      ['tahsilat', ozet && 'tahsilat' in ozet ? ozet.tahsilat : null],
      ['hakedis', ozet && 'ortaklara_odenecek' in ozet ? ozet.ortaklara_odenecek : null],
    ]);
  });

  it('muhasebe satış işi görmez, yalnız para işlerini görür', async () => {
    istocOl('muhasebe');
    const c = await cerceve();
    expect(c.ozet_cumlesi).toBe('Geciken 1 iş var.');
    const metin = await butunMetin();
    for (const yasak of ['Mehmet Öztürk', 'Stok sayımı', 'Gül Aydın', '"tur":"gorev"', '"talep"']) {
      expect(metin).not.toContain(yasak);
    }
    // Ekim kapanışı bitmedi. Bu yüzden iş ödeme değil, ay kapanışıdır.
    const once = await bolum('once');
    expect(once.satirlar.map((s) => [s.tur, s.baslik])).toEqual([
      ['ay-kapanisi', 'Ekim 2026 ayını kapatın.'],
    ]);
    const bekleyenler = await bolum('bekleyenler');
    expect(bekleyenler.satirlar).toEqual([]);
    expect(bekleyenler.cumle).toBe('Onayınızı ya da ödemenizi bekleyen iş yok.');
    const para = await bolum('para');
    expect(para.satirlar[0]?.baglanti.adres_kimligi).toBe('yonetim-ay-kapanisi');
    expect(para.satirlar[0]?.durum_cumlesi).toBe(
      '28 ortağa toplam 862.976,37 ₺ ödenecek. Ödeme günü 30 Kasım 2026 Pazartesi.',
    );
  });

  it('muhasebe onay bekleyen ödeme bildirimini görür', async () => {
    istocOl('sahip');
    await api.POST('/crm/abonelik/odemeler', {
      body: { alanlar: { odeme_tarihi: '2026-11-18', tutar: 4500, dekont_no: '2026-11-0099' } },
    });
    istocOl('muhasebe');
    const b = await bolum('bekleyenler');
    expect(b.satirlar.map((s) => [s.tur, s.baslik])).toContainEqual([
      'odeme-bildirimi',
      'Ödeme bildirimini inceleyin.',
    ]);
  });

  it('operasyon projenin taleplerini görür, kararları ve parayı görmez', async () => {
    istocOl('operasyon');
    const metin = await butunMetin();
    expect(metin).toContain('Stok sayımı yanlış çıkıyor');
    expect(metin).not.toContain('"karar"');
    expect(metin).not.toContain('"tahsilat"');
  });
});

describe('Bugün örnek API: proje yalıtımı ve boş gün', () => {
  it('İstoç kullanıcısı Segika kaydını, Segika kullanıcısı İstoç kaydını görmez', async () => {
    for (const rol of ['sahip', 'operasyon', 'ortak'] as Rol[]) {
      istocOl(rol);
      const istoc = await butunMetin();
      expect(istoc).not.toContain('Marmara Bordro');
      expect(istoc).not.toContain('FRS-5001');
      segikaOl(rol);
      const segika = await butunMetin();
      for (const istocKaydi of ['Akın Mobilya', 'Mehmet Öztürk', 'TLP-0', 'ADY-0', 'Stok sayımı']) {
        expect([rol, segika.includes(istocKaydi)]).toEqual([rol, false]);
      }
    }
  });

  it('iki projenin para rakamları ayrıdır', async () => {
    istocOl('sahip');
    const istoc = (await bolum('para')).satirlar.map((s) => s.tutar);
    segikaOl('sahip');
    const segika = (await bolum('para')).satirlar.map((s) => s.tutar);
    expect(istoc).toEqual([3795814.68, 529270.9]);
    expect(segika).toEqual([6272540, 1022835.6]);
  });

  it('Segika ortağı kendi görüşmesini görür', async () => {
    segikaOl('ortak');
    const b = await bolum('isler');
    expect(b.satirlar.map((s) => [s.saat, s.baslik, s.kayit_adi])).toEqual([
      ['11:30', 'İhtiyaçları müşteriyle görüşün.', 'Marmara Bordro paket alımı'],
    ]);
  });

  it('boş günde iş bölümlerini vermez, sıradaki işi söyler', async () => {
    segikaOl('operasyon');
    const c = await cerceve();
    expect(c.bolumler).toEqual([]);
    expect(c.ana_eylem).toBeNull();
    expect(c.ozet_cumlesi).toBe('Bugün bekleyen işiniz yok.');
    expect(c.bos_gun).toEqual({
      baslik: 'Bugün bekleyen işiniz yok.',
      cumle: 'Geciken iş, bugünün işi ve yanıt bekleyen iş yok.',
      siradaki_cumle:
        'Sıradaki iş 10 Aralık 2026 Perşembe günü. “Marmara Bordro paket alımı” fırsatının kapanış günü.',
      baglanti: {
        metin: 'Fırsatı açın',
        adres_kimligi: 'crm-firsat',
        parametreler: { firsatKodu: 'FRS-5001' },
        arama: {},
      },
    });
  });

  it('oturum kapalıysa 401 döner', async () => {
    await api.DELETE('/oturum');
    expect((await hataAl(api.GET('/bugun'))).durum).toBe(401);
  });
});
