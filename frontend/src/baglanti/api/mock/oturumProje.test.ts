// @vitest-environment node
/**
 * Kabul cümlesi: Proje kodunu ve projenin adını backend verir. Örnek sunucu iki dolu projeyle ve
 * verisi boş üçüncü bir projeyle çalışır. Üçüncü proje, frontend'in iki koda bağlı olmadığını sınar.
 * Üçüncü projenin kullanıcısı öteki projelerin verisini görmez ve hiçbir uç çökmeye düşmez.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PROJE_KODU_DESENI } from '@/baglanti/oturum';
import { oturumaCevir } from '@/baglanti/oturum/uyarlayicilar/ortak';
import { istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { kuralDurumunuSifirla } from './kurallar';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import { ORNEK_PROJELER, type Rol } from './tipler';

const KOK = 'http://localhost/api/v1';
const api = istemciOlustur(KOK);

function projeOl(alanAdi: string | null, rol: Rol = 'sahip'): void {
  vi.unstubAllGlobals();
  if (alanAdi) vi.stubGlobal('window', { location: { hostname: alanAdi } });
  ornekRolSec(rol);
}
const oturum = async () => (await api.GET('/oturum')).data;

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

describe('örnek API: oturumdaki proje', () => {
  it.each<[string | null, string, string]>([
    [null, 'istoc', 'iStoc'],
    ['segika.localhost', 'segika', 'Segika'],
    ['canli.localhost', 'canli', 'Canlı Deneme'],
  ])('%s alan adında proje kodunu ve adını verir', async (alanAdi, kod, ad) => {
    projeOl(alanAdi);
    const veri = await oturum();
    expect([veri?.proje, veri?.proje_adi]).toEqual([kod, ad]);
    // Frontend'in oturum okuyucusu yanıtı kabul eder ve adı taşır.
    const { oturum: okunan } = oturumaCevir(veri);
    expect([okunan.proje, okunan.projeAdi]).toEqual([kod, ad]);
  });

  it('bütün örnek proje kodları sözleşmedeki biçime uyar', () => {
    expect(ORNEK_PROJELER.every((kod) => PROJE_KODU_DESENI.test(kod))).toBe(true);
  });

  it('üçüncü projede giriş yapılır ve yönetim ekibi oturum açar', async () => {
    projeOl('canli.localhost');
    const yanit = await fetch(`${KOK}/oturum`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eposta: 'murat@ornek.test', parola: 'ornek' }),
    });
    expect(yanit.status).toBe(200);
    expect(await yanit.json()).toMatchObject({
      proje: 'canli',
      proje_adi: 'Canlı Deneme',
      aktif_rol: 'sahip',
      ortak_kodu: null,
      kullanici: { ad: 'Murat Bey' },
    });
  });
});

describe('örnek API: üçüncü projenin verisi', () => {
  it('öteki projelerin kayıtlarını ve ayarlarını görmez', async () => {
    projeOl('canli.localhost');
    expect((await api.GET('/crm/adaylar')).data?.adaylar).toEqual([]);
    expect((await api.GET('/crm/kisiler')).data?.kisiler).toEqual([]);
    expect((await api.GET('/crm/urunler')).data).toEqual({
      urunler: [],
      cumle: 'Katalogda açık ürün yok.',
    });
    expect((await api.GET('/crm/destek/talepler')).data?.talepler).toEqual([]);
    expect((await api.GET('/crm/ozel-alanlar')).data?.alanlar).toEqual([]);
    expect((await api.GET('/crm/kullanicilar')).data?.kullanicilar.map((k) => k.kod)).toEqual([
      'KLN-8004',
      'KLN-8002',
      'KLN-8003',
      'KLN-8001',
    ]);
    // Yeni kurulan projede yardım adresleri girilmemiştir.
    expect((await api.GET('/yardim/kisiler')).data?.kisiler.map((k) => [k.rol, k.ayarli])).toEqual([
      ['muhasebe', false],
      ['operasyon', false],
      ['sahip', false],
    ]);
  });

  it('üçüncü projede eklenen kayıt kendi kod aralığını alır ve öteki projede görünmez', async () => {
    projeOl('canli.localhost');
    const urun = await api.POST('/crm/urunler', {
      body: { alanlar: { ad: 'Deneme paketi', birim_fiyat: 1000, kdv_yuzdesi: 20 } },
    });
    expect(urun.data?.kod).toBe('URN-8001');
    projeOl(null);
    expect((await api.GET('/crm/urunler')).data?.urunler.map((u) => u.kod)).not.toContain(
      'URN-8001',
    );
    projeOl('segika.localhost');
    expect((await api.GET('/crm/urunler')).data?.urunler).toHaveLength(3);
  });

  it.each([
    '/ozet',
    '/yetkiler',
    '/hakedis',
    '/hakedis/aylar',
    '/hakedis/prim',
    '/hakedis/oduller',
    '/ag',
    '/musteriler',
    '/baglantilar',
    '/baglantilar/huni',
    '/odemeler',
    '/belgeler',
    '/hareketler',
    '/profil',
    '/yardim/kisiler',
    '/yonetim/kararlar',
    '/takvim',
    '/yonetim/odemeler',
    '/ortaklar',
    '/turler',
    '/kural-bloklari',
    '/kural-matrisi',
    '/senaryolar',
    '/karlilik',
    '/vergi/profiller',
    '/asistan/oneriler',
    '/asistan/isler',
    '/crm/firsatlar',
    '/crm/kurumlar',
    '/crm/gorevler',
    '/crm/huni',
    '/crm/pivot',
    '/crm/takvim',
    '/crm/zaman-cizelgesi',
    '/crm/sorumlular',
    '/crm/mukerrerler',
    '/crm/rapor',
    '/crm/rapor/temsilciler',
    '/crm/destek/hazir-yanitlar',
    '/crm/destek/rapor',
    '/crm/destek/huni',
    '/crm/eposta/ayarlar',
    '/crm/bildirimler',
    '/crm/bildirimler/sayi',
    '/crm/denetim-kaydi',
    '/crm/abonelik',
    '/crm/aday-hunisi',
    '/crm/gruplar?liste=aday',
    '/crm/sayim?liste=kisi',
    '/crm/is-cizelgesi?liste=gorev',
    '/crm/liste-hunisi?liste=kisi',
    '/crm/izinler',
    '/crm/baglantilar',
  ])('üçüncü projede %s ucu çökmez', async (yol) => {
    projeOl('canli.localhost');
    const yanit = await fetch(`${KOK}${yol}`).catch(() => null);
    // Uç veri verir ya da yalın bir hata döner. İşleyici çökerse yanıt hiç gelmez ya da 500 olur.
    expect(yanit).not.toBeNull();
    expect(yanit?.status ?? 599).toBeLessThan(500);
  });
});
