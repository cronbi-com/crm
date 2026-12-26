// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı teklif için web bağlantısı oluşturur. Müşteri bağlantıyı oturum açmadan
 * açar ve yalnız teklif belgesini görür. İptal edilen ve süresi dolan bağlantı açılmaz.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla, oturumuKapat } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const olustur = (kod: string) =>
  api.POST('/crm/teklifler/{kod}/baglanti', { params: { path: { kod } } });
const iptal = (kod: string) =>
  api.DELETE('/crm/teklifler/{kod}/baglanti', { params: { path: { kod } } });
const ac = (belirtec: string) =>
  api.GET('/teklif-baglantisi/{belirtec}', { params: { path: { belirtec } } });
const teklif = async (kod: string) =>
  (await api.GET('/crm/teklifler/{kod}', { params: { path: { kod } } })).data;

const GECERSIZ = [
  404,
  'baglanti-gecersiz',
  'Bu bağlantı çalışmıyor. Teklifi gönderen kişiden yeni bağlantı isteyin.',
];

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: teklifin web bağlantısı', () => {
  it('bağlantı oluşturur, aynı bağlantıyı yeniden verir ve teklif kaydında gösterir', async () => {
    ornekRolSec('ortak');
    expect((await teklif('TKL-0001'))?.baglanti).toBeNull();
    const ilk = await olustur('TKL-0001');
    expect(ilk.response.status).toBe(200);
    expect(ilk.data).toMatchObject({
      bitis_tarihi: '2026-11-30',
      cumle: 'Bu bağlantı 30 Kasım 2026 Pazartesi gününe kadar çalışır. O gün de çalışır.',
    });
    const belirtec = ilk.data?.belirtec ?? '';
    // Belirteç opaktır: en az 32 karakterdir ve adrese güvenle yazılır.
    expect(belirtec).toMatch(/^[A-Za-z0-9_-]{32,}$/);
    expect(ilk.data?.yol).toBe(`/teklif/${belirtec}`);
    expect(ilk.data?.adres).toBe(`http://localhost/teklif/${belirtec}`);
    // Adreste kişi, kurum ya da teklif kodu yoktur.
    expect(ilk.data?.adres).not.toMatch(/TKL|Ak[ıi]n|Selin|FRS/i);
    expect((await olustur('TKL-0001')).data?.belirtec).toBe(belirtec);
    expect((await teklif('TKL-0001'))?.baglanti?.belirtec).toBe(belirtec);
  });

  it('geçerlilik günü olmayan teklifin bağlantısı 30 gün çalışır', async () => {
    ornekRolSec('ag-lideri');
    const { data } = await olustur('TKL-0002');
    expect(data).toMatchObject({
      bitis_tarihi: '2026-12-18',
      cumle: 'Bu bağlantı 18 Aralık 2026 Cuma gününe kadar çalışır. O gün de çalışır.',
    });
  });

  it('açık uç oturum istemez ve yalnız belgeyi, cümleyi ve onay bilgisini döner', async () => {
    ornekRolSec('ortak');
    const belirtec = (await olustur('TKL-0001')).data?.belirtec ?? '';
    oturumuKapat();
    expect((await hataAl(teklif('TKL-0001'))).durum).toBe(401);
    const { data } = await ac(belirtec);
    expect(Object.keys(data ?? {}).sort()).toEqual(['belge_html', 'cumle', 'onay']);
    expect(data?.cumle).toBe(
      'Bu bağlantı 30 Kasım 2026 Pazartesi gününe kadar çalışır. O gün de çalışır.',
    );
    expect(data?.belge_html).toContain('Akın Mobilya için hazırlandı.');
    expect(data?.belge_html).toContain('Teklif numarası: TKL-0001');
  });

  it('bilinmeyen, iptal edilen ve süresi dolan bağlantı aynı 404 yanıtını alır', async () => {
    ornekRolSec('ortak');
    const bilinmeyen = await hataAl(ac('Bilinmeyen-belirtec-0123456789abcdef'));
    expect([bilinmeyen.durum, bilinmeyen.kod, bilinmeyen.message]).toEqual(GECERSIZ);

    const belirtec = (await olustur('TKL-0001')).data?.belirtec ?? '';
    expect((await iptal('TKL-0001')).response.status).toBe(204);
    const iptalEdilen = await hataAl(ac(belirtec));
    expect([iptalEdilen.durum, iptalEdilen.kod, iptalEdilen.message]).toEqual(GECERSIZ);
    expect((await teklif('TKL-0001'))?.baglanti).toBeNull();
    expect((await hataAl(iptal('TKL-0001'))).durum).toBe(404);

    // İptalden sonra yeni bağlantı başka belirteç taşır.
    const yeni = (await olustur('TKL-0001')).data?.belirtec ?? '';
    expect(yeni).not.toBe(belirtec);
    const kayit = crmDeposu().teklifBaglantilari.find((k) => k.belirtec === yeni);
    if (kayit) kayit.bitis_tarihi = '2026-11-17';
    const dolan = await hataAl(ac(yeni));
    expect([dolan.durum, dolan.kod, dolan.message]).toEqual(GECERSIZ);
    expect((await teklif('TKL-0001'))?.baglanti).toBeNull();
  });

  it('geçerlilik günü geçmiş teklif için bağlantı oluşturmaz', async () => {
    ornekRolSec('ortak');
    const kayit = crmDeposu().teklifler.find((t) => t.kod === 'TKL-0001');
    if (kayit) kayit.gecerlilik_tarihi = '2026-11-10';
    const ret = await hataAl(olustur('TKL-0001'));
    expect([ret.durum, ret.kod, ret.message]).toEqual([
      409,
      'teklif-suresi-doldu',
      'Teklifin geçerlilik günü geçti. Bu teklif için bağlantı oluşturulamaz.',
    ]);
  });

  it('muhasebe bağlantı oluşturamaz, başka ortak teklifi göremez', async () => {
    ornekRolSec('muhasebe');
    const salt = await hataAl(olustur('TKL-0001'));
    expect([salt.durum, salt.kod]).toEqual([403, 'salt-okur']);
    expect((await hataAl(iptal('TKL-0001'))).durum).toBe(403);
    // TKL-0001 başka ortağın fırsatına bağlıdır. Ağ lideri bu teklifi göremez.
    ornekRolSec('ag-lideri');
    expect((await hataAl(olustur('TKL-0001'))).durum).toBe(404);
    expect((await hataAl(olustur('TKL-9999'))).durum).toBe(404);
  });

  it('teklif e-postası geçerli bağlantıyı taşır', async () => {
    ornekRolSec('ortak');
    const istek = {
      tur: 'teklif' as const,
      kayit_turu: 'firsat' as const,
      kayit_kodu: 'FRS-0001',
      teklif_kodu: 'TKL-0001',
      alanlar: {},
    };
    const once = (await api.POST('/crm/eposta/onizle', { body: istek })).data;
    expect(once?.duz_metin).not.toContain('Teklifi tarayıcınızda açın');
    const adres = (await olustur('TKL-0001')).data?.adres ?? '';
    const sonra = (await api.POST('/crm/eposta/onizle', { body: istek })).data;
    expect(sonra?.duz_metin).toContain(`Teklifi tarayıcınızda açın: ${adres}`);
    expect(sonra?.html).toContain(`href="${adres}"`);
  });
});
