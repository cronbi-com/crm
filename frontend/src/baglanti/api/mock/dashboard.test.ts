// @vitest-environment node
/**
 * Kabul cümlesi: Dashboard sayfası seçilen dönemin rakamlarını önceki dönemle karşılaştırır.
 * Ortak yalnız kendi rakamlarını görür. Sahip ve operasyon projenin rakamlarını görür.
 * Muhasebe yalnız para rakamlarını görür. Her parça ayrı uçtan gelir ve özetlediği sayfaya bağlanır.
 * Başka projenin kaydı hiçbir rakamda ve cümlede yer almaz.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { tutarMetni } from './bicim';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekOrtakSec } from './oturumOrtakSecimi';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Rol, Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Donem = Sema<'DashboardDonemi'>;
type Grafik = Sema<'DashboardGrafikKimligi'>;

function dolu<T>(veri: T | undefined): T {
  if (veri === undefined) throw new Error('Yanıt boş geldi');
  return veri;
}
const cerceve = async (donem?: Donem) =>
  dolu((await api.GET('/dashboard', { params: { query: donem ? { donem } : {} } })).data);
const gostergeler = async (donem: Donem = 'bu-ay') =>
  dolu((await api.GET('/dashboard/gostergeler', { params: { query: { donem } } })).data)
    .gostergeler;
const grafik = (kimlik: Grafik, donem: Donem = 'bu-ay') =>
  api.GET('/dashboard/grafikler/{grafik}', {
    params: { path: { grafik: kimlik }, query: { donem } },
  });
const hakedis = () => api.GET('/dashboard/hakedis', { params: { query: { donem: 'bu-ay' } } });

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

const bul = (liste: Sema<'DashboardGostergesi'>[], anahtar: string) =>
  liste.find((g) => g.anahtar === anahtar);

/** Rolün gördüğü bütün metin. Yalıtım testleri başka projenin adını bu metinde arar. */
async function butunMetin(): Promise<string> {
  const c = await cerceve();
  const grafikler = await Promise.all(c.grafikler.map(async (g) => (await grafik(g.kimlik)).data));
  const h = c.hakedis_var ? (await hakedis()).data : null;
  return JSON.stringify([c, await gostergeler(), grafikler, h]);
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

describe('Dashboard örnek API: çerçeve ve dönem', () => {
  it('dönem verilmezse bu ayı kullanır ve aralığı cümleyle söyler', async () => {
    istocOl('sahip');
    const c = await cerceve();
    expect(c.donem).toBe('bu-ay');
    expect(c.donem_adi).toBe('Bu ay');
    expect(c.aralik_cumlesi).toBe('1 Kasım 2026 Pazar ile 18 Kasım 2026 Çarşamba arası.');
    expect(c.onceki_donem_adi).toBe('Geçen ayın ilk 18 günü');
    expect(c.karsilastirma_cumlesi).toBe(
      'Rakamlar şu dönemle karşılaştırılır: Geçen ayın ilk 18 günü.',
    );
    expect(c.donemler).toEqual([
      { kod: 'bu-hafta', ad: 'Bu hafta' },
      { kod: 'bu-ay', ad: 'Bu ay' },
      { kod: 'bu-ceyrek', ad: 'Bu çeyrek' },
    ]);
  });

  it('haftayı pazartesiden, çeyreği ilk gününden başlatır', async () => {
    istocOl('sahip');
    const hafta = await cerceve('bu-hafta');
    expect(hafta.aralik_cumlesi).toBe('16 Kasım 2026 Pazartesi ile 18 Kasım 2026 Çarşamba arası.');
    expect(hafta.onceki_donem_adi).toBe('Geçen haftanın ilk 3 günü');
    const ceyrek = await cerceve('bu-ceyrek');
    expect(ceyrek.aralik_cumlesi).toBe('1 Ekim 2026 Perşembe ile 18 Kasım 2026 Çarşamba arası.');
    expect(ceyrek.onceki_donem_adi).toBe('Geçen çeyreğin ilk 49 günü');
  });

  it('bilinmeyen döneme 400 döner', async () => {
    istocOl('sahip');
    const istek = api.GET('/dashboard', {
      params: { query: { donem: 'bu-yil' as unknown as Donem } },
    });
    const hata = await hataAl(istek);
    expect([hata.durum, hata.kod]).toEqual([400, 'donem-gecersiz']);
  });

  it('her role kendi grafiklerini ve hakediş bölümünü verir', async () => {
    const satis: Grafik[] = ['huni', 'zaman', 'talepler', 'kayip-nedenleri'];
    const yonetim: Grafik[] = ['huni', 'zaman', 'temsilciler', 'talepler', 'kayip-nedenleri'];
    const beklenen: Record<Rol, [Grafik[], boolean]> = {
      sahip: [yonetim, true],
      muhasebe: [[], true],
      operasyon: [yonetim, false],
      destek: [['talepler'], false],
      'ag-lideri': [satis, true],
      ortak: [satis, true],
    };
    for (const rol of Object.keys(beklenen) as Rol[]) {
      istocOl(rol);
      const c = await cerceve();
      expect([rol, c.grafikler.map((g) => g.kimlik), c.hakedis_var]).toEqual([
        rol,
        ...beklenen[rol],
      ]);
    }
  });
});

describe('Dashboard örnek API: rakamlar', () => {
  it('her role kendi rakamlarını verir', async () => {
    const satis = [
      'yeni-aday',
      'donusum',
      'acik-hat',
      'kazanilan',
      'teklif',
      'acik-talep',
      'ilk-yanit',
    ];
    const beklenen: Record<Rol, string[]> = {
      sahip: [...satis, 'tahsilat', 'hakedis'],
      muhasebe: ['tahsilat', 'hakedis', 'bekleyen-odeme'],
      operasyon: satis,
      destek: ['acik-talep', 'ilk-yanit', 'kendi-talep', 'kendi-gorev'],
      'ag-lideri': [...satis, 'kazanc'],
      ortak: [...satis, 'kazanc'],
    };
    for (const rol of Object.keys(beklenen) as Rol[]) {
      istocOl(rol);
      expect([rol, (await gostergeler()).map((g) => g.anahtar)]).toEqual([rol, beklenen[rol]]);
    }
  });

  it('ortağın rakamları kendi kayıtlarından hesaplanır ve listelerle aynıdır', async () => {
    istocOl('ortak');
    const liste = await gostergeler();
    const adaylar = (await api.GET('/crm/adaylar')).data?.adaylar ?? [];
    const buAy = adaylar.filter((a) => a.kayit_tarihi >= '2026-11-01');
    expect(bul(liste, 'yeni-aday')).toMatchObject({
      baslik: 'Yeni aday',
      deger_metni: String(buAy.length),
      cumle: `Bu ay ${buAy.length} yeni aday geldi.`,
      baglanti: { adres_kimligi: 'crm-adaylar' },
    });
    const rapor = (await api.GET('/crm/rapor')).data;
    expect(bul(liste, 'acik-hat')?.deger_metni).toBe(tutarMetni(rapor?.hat.acik_tutar ?? -1));
    expect(bul(liste, 'acik-hat')?.degisim).toBeNull();
    // Bu ay bir fırsat kazanıldı (10 Kasım), bir fırsat kaybedildi (5 Kasım).
    expect(bul(liste, 'donusum')).toMatchObject({
      deger_metni: '%50',
      cumle: 'Bu ay kapanan 2 fırsatın 1 tanesi kazanıldı.',
    });
    expect(bul(liste, 'kazanilan')?.deger_metni).toBe('18.750,50 ₺');
    const ozet = (await api.GET('/ozet')).data;
    expect(bul(liste, 'kazanc')?.deger_metni).toBe(
      tutarMetni(ozet && 'bu_ay_hakedis' in ozet ? ozet.bu_ay_hakedis : -1),
    );
  });

  it('değişimi yönü, tonu ve cümlesiyle söyler', async () => {
    istocOl('ortak');
    const liste = await gostergeler();
    // Kasımın ilk 18 gününde 5 aday geldi. Ekimin ilk 18 gününde 1 aday gelmişti.
    expect(bul(liste, 'yeni-aday')?.degisim).toEqual({
      yon: 'artti',
      ton: 'iyi',
      metin: '4 fazla',
      cumle: 'Geçen ayın ilk 18 gününde 1 aday gelmişti.',
    });
    // Önceki dönemde kapanan fırsat yok. Karşılaştırma yapılamaz.
    expect(bul(liste, 'donusum')?.degisim).toMatchObject({ yon: 'yok', ton: 'notr' });
  });

  it('sahibin para rakamları özetle aynıdır', async () => {
    istocOl('sahip');
    const liste = await gostergeler();
    const ozet = (await api.GET('/ozet')).data;
    if (!ozet || !('ortaklara_odenecek' in ozet)) throw new Error('Yönetim özeti bekleniyordu');
    expect(bul(liste, 'tahsilat')?.deger_metni).toBe(tutarMetni(ozet.tahsilat ?? -1));
    expect(bul(liste, 'hakedis')?.deger_metni).toBe(tutarMetni(ozet.ortaklara_odenecek ?? -1));
    expect(bul(liste, 'hakedis')?.baglanti).toMatchObject({
      adres_kimligi: 'yonetim-ay-kapanisi',
      parametreler: { ay: '2026-11' },
    });
  });

  it('muhasebe satış rakamı görmez', async () => {
    istocOl('muhasebe');
    const metin = await butunMetin();
    for (const yasak of ['yeni-aday', 'acik-hat', 'Akın Mobilya', 'Seda Özdemir']) {
      expect(metin).not.toContain(yasak);
    }
  });
});

describe('Dashboard örnek API: grafikler', () => {
  it('satış hunisi açık fırsatları aşamalara dağıtır, tablo aynı veriyi verir', async () => {
    istocOl('sahip');
    const { data } = await grafik('huni');
    const firsatlar = (await api.GET('/crm/firsatlar')).data?.firsatlar ?? [];
    const acik = firsatlar.filter((f) => f.acik);
    expect(data?.tur).toBe('huni');
    expect(data?.kategoriler).toEqual(['Görüşme', 'Teklif', 'Pazarlık']);
    expect(data?.seriler[0]?.degerler.reduce((t, s) => t + s, 0)).toBe(acik.length);
    expect(data?.tablo.sutunlar).toEqual(['Aşama', 'Fırsat sayısı', 'Toplam tutar']);
    expect(data?.tablo.satirlar.map((s) => s.hucreler[0])).toEqual(data?.kategoriler);
    expect(data?.bos_cumle).toBeNull();
    expect(data?.baglanti?.adres_kimligi).toBe('crm-firsatlar');
  });

  it('zaman grafiği dönemi parçalara böler', async () => {
    istocOl('sahip');
    expect((await grafik('zaman', 'bu-hafta')).data?.kategoriler).toEqual([
      '16 Kasım',
      '17 Kasım',
      '18 Kasım',
    ]);
    expect((await grafik('zaman', 'bu-ay')).data?.kategoriler).toEqual([
      '1–7 Kasım',
      '8–14 Kasım',
      '15–18 Kasım',
    ]);
    const ceyrek = (await grafik('zaman', 'bu-ceyrek')).data;
    expect(ceyrek?.kategoriler).toEqual(['Ekim 2026', 'Kasım 2026']);
    expect(ceyrek?.seriler.map((s) => s.ad)).toEqual(['Yeni aday', 'Kazanılan fırsat']);
  });

  it('temsilci grafiğini yalnız başkalarını görebilen rol alır', async () => {
    istocOl('sahip');
    const { data } = await grafik('temsilciler');
    expect(data?.kategoriler).toContain('Seda Özdemir');
    for (const rol of ['ortak', 'ag-lideri', 'muhasebe'] as Rol[]) {
      istocOl(rol);
      expect([rol, (await hataAl(grafik('temsilciler'))).durum]).toEqual([rol, 404]);
    }
    istocOl('muhasebe');
    expect((await hataAl(grafik('huni'))).durum).toBe(404);
  });

  it('veri yoksa boş cümle verir ve seri göndermez', async () => {
    segikaOl('sahip');
    const { data } = await grafik('talepler');
    expect(data?.bos_cumle).toBe('Bu dönemde açılan destek talebi yok.');
    expect(data?.seriler).toEqual([]);
    expect(data?.tablo.satirlar).toEqual([]);
    expect((await cerceve()).ozet_cumlesi).toBe('Bu ay yeni aday gelmedi ve fırsat kazanılmadı.');
    // Kazanılan satış yoksa çubuk çizilmez. Tablo temsilcinin açık fırsatını yine gösterir.
    const temsilciler = (await grafik('temsilciler')).data;
    expect(temsilciler?.bos_cumle).toBe('Bu ay kazanılan fırsat yok.');
    expect(temsilciler?.tablo.satirlar.map((s) => s.hucreler)).toEqual([
      ['Kerem Çetin', '0', '0,00 ₺', '1'],
    ]);
  });
});

describe('Dashboard örnek API: hakediş', () => {
  it('sahip ödenecek tutarı, dağılımı, kapanışı ve kararları görür', async () => {
    istocOl('sahip');
    const { data } = await hakedis();
    const ozet = (await api.GET('/ozet')).data;
    if (!ozet || !('ortaklara_odenecek' in ozet)) throw new Error('Yönetim özeti bekleniyordu');
    expect(data?.ay).toBe('2026-11');
    expect(data?.cumle).toBe(
      `Kasım 2026 için ortaklara ${tutarMetni(ozet.ortaklara_odenecek ?? -1)} ödenecek.`,
    );
    expect(data?.rakamlar.map((r) => r.anahtar)).toEqual(['odenecek', 'sirkete-kalan', 'tahsilat']);
    expect(data?.dagilim?.tur).toBe('halka');
    expect(data?.dagilim?.kategoriler).toEqual(ozet.ortak_odemesi_turleri?.map((t) => t.tur_adi));
    expect(data?.kapanis).toMatchObject({
      durum: 'acik',
      durum_adi: 'Açık',
      baglanti: { adres_kimligi: 'yonetim-ay-kapanisi', parametreler: { ay: '2026-11' } },
    });
    const kararlar = (await api.GET('/yonetim/kararlar')).data;
    expect(data?.kararlar?.toplam).toBe(kararlar?.bekleyen_sayisi);
    expect(data?.kararlar?.cumle).toBe('Onayınızı bekleyen 4 karar var.');
    expect(data?.kararlar?.tumu?.adres_kimligi).toBe('yonetim-kararlar');
  });

  it('muhasebe kararları görmez, operasyon bölümü hiç görmez', async () => {
    istocOl('muhasebe');
    const { data } = await hakedis();
    expect(data?.kararlar).toBeNull();
    expect(data?.rakamlar.map((r) => r.anahtar)).toEqual(['odenecek', 'tahsilat']);
    istocOl('operasyon');
    expect((await hataAl(hakedis())).durum).toBe(404);
  });

  it('ortak yalnız kendi hakedişini görür', async () => {
    istocOl('ortak');
    const { data } = await hakedis();
    const ozet = (await api.GET('/ozet')).data;
    if (!ozet || !('bu_ay_hakedis' in ozet)) throw new Error('Ortak özeti bekleniyordu');
    expect(data?.rakamlar.map((r) => r.anahtar)).toEqual(['kazanc', 'tahsilat']);
    expect(data?.rakamlar[0]?.deger_metni).toBe(tutarMetni(ozet.bu_ay_hakedis));
    expect([data?.dagilim, data?.kapanis, data?.kararlar]).toEqual([null, null, null]);
    expect(data?.cumle).toContain('Ödeme günü 31 Aralık 2026 Perşembe.');
  });
});

describe('Dashboard örnek API: mevcut müşteri', () => {
  it('tutar görmez, ücretsiz ayını görür', async () => {
    istocOl('ortak');
    ornekOrtakSec('istoc-musteri-03');
    const liste = await gostergeler();
    expect(bul(liste, 'kazanc')).toMatchObject({
      deger_metni: '0 ücretsiz ay',
      cumle: 'Bu ay ücretsiz ay kazanmadınız.',
    });
    const { data } = await hakedis();
    expect(data?.rakamlar.map((r) => r.anahtar)).toEqual(['kazanc']);
    expect(JSON.stringify(data)).not.toContain('₺');
  });
});

describe('Dashboard örnek API: proje yalıtımı', () => {
  it('İstoç kullanıcısı Segika kaydını, Segika kullanıcısı İstoç kaydını görmez', async () => {
    for (const rol of ['sahip', 'operasyon', 'ortak', 'muhasebe'] as Rol[]) {
      istocOl(rol);
      const istoc = await butunMetin();
      expect([rol, istoc.includes('Marmara Bordro')]).toEqual([rol, false]);
      segikaOl(rol);
      const segika = await butunMetin();
      for (const istocKaydi of ['Akın Mobilya', 'Seda Özdemir', 'Sibel Şahin']) {
        expect([rol, istocKaydi, segika.includes(istocKaydi)]).toEqual([rol, istocKaydi, false]);
      }
    }
  });

  it('iki projenin rakamları ayrıdır', async () => {
    istocOl('sahip');
    const istoc = await gostergeler();
    segikaOl('sahip');
    const segika = await gostergeler();
    expect(bul(istoc, 'tahsilat')?.deger_metni).toBe('3.795.814,68 ₺');
    expect(bul(segika, 'tahsilat')?.deger_metni).toBe('6.272.540,00 ₺');
    // Segika'nın tek açık fırsatı 80.000 liradır.
    expect(bul(segika, 'acik-hat')?.deger_metni).toBe('80.000,00 ₺');
    expect(bul(segika, 'yeni-aday')?.deger_metni).toBe('0');
  });

  it('oturum kapalıysa 401 döner', async () => {
    await api.DELETE('/oturum');
    expect((await hataAl(api.GET('/dashboard'))).durum).toBe(401);
  });
});
