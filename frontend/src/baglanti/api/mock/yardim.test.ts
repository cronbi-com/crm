// @vitest-environment node
/**
 * Kabul cümlesi: Yardım ekranının iletişim kişileri backend'den gelir ve projeye özeldir.
 * Oturumu açık her rol okur. Adresleri işletme sahibi e-posta ayarları formunda girer.
 * Adresi girilmemiş kişi bağlantı taşımaz. Cümle adresin girilmediğini ve kimin gireceğini söyler.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla, oturumuKapat } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Rol } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

function istocOl(rol: Rol = 'ortak'): void {
  vi.unstubAllGlobals();
  ornekRolSec(rol);
}
function segikaOl(rol: Rol = 'ortak'): void {
  vi.stubGlobal('window', { location: { hostname: 'segika.localhost' } });
  ornekRolSec(rol);
}

const kisiler = async () => (await api.GET('/yardim/kisiler')).data?.kisiler ?? [];
const ozet = async () => (await kisiler()).map((k) => [k.rol, k.ad, k.eposta, k.ayarli, k.cumle]);
const ayarlar = async () => (await api.GET('/crm/eposta/ayarlar')).data;
/** İşletme sahibi e-posta ayarları formunda yardım alanlarını değiştirir. */
async function ayarYaz(degisiklik: Record<string, string>) {
  const ayar = await ayarlar();
  return api.PUT('/crm/eposta/ayarlar', {
    body: { alanlar: { ...ayar?.alanlar, ...degisiklik }, surum: ayar?.surum ?? '' },
  });
}

const GIRILMEDI = 'Bu e-posta adresi henüz girilmedi. Adresi işletme sahibi girer.';
const GIRILMEDI_SAHIP =
  'Bu e-posta adresi henüz girilmedi. Adresi “Yardım ekranındaki kişiler” ekranında girin.';
const ISTOC = [
  ['muhasebe', 'Elif Aksoy', 'muhasebe@ornek.test', true, 'Bu konuya Elif Aksoy bakar.'],
  ['operasyon', 'Kerem Polat', 'operasyon@ornek.test', true, 'Bu konuya Kerem Polat bakar.'],
  ['sahip', 'Murat Bey', 'murat@ornek.test', true, 'Bu konuya Murat Bey bakar.'],
];
const SEGIKA = [
  [
    'muhasebe',
    'Segika muhasebe ekibi',
    'muhasebe@segika.ornek.test',
    true,
    'Bu konuya Segika muhasebe ekibi bakar.',
  ],
  ['operasyon', null, 'destek@segika.ornek.test', true, 'Bu konuya operasyon ekibi bakar.'],
  ['sahip', null, null, false, GIRILMEDI],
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

describe('örnek API: yardım kişileri', () => {
  it.each<Rol>(['ortak', 'ag-lideri', 'muhasebe', 'operasyon', 'sahip'])(
    '%s rolü projesinin üç kişisini sırayla okur',
    async (rol) => {
      istocOl(rol);
      expect(await ozet()).toEqual(ISTOC);
    },
  );

  it('oturum kapalıysa 401 döner', async () => {
    oturumuKapat();
    expect((await hataAl(api.GET('/yardim/kisiler'))).durum).toBe(401);
  });

  it('her proje kendi kişilerini görür. Girilmemiş adres boştur ve cümle bunu söyler', async () => {
    istocOl('ortak');
    expect(await ozet()).toEqual(ISTOC);
    segikaOl('ortak');
    expect(await ozet()).toEqual(SEGIKA);
    // İşletme sahibi adresi kendisi girer. Cümle ona ekranın adını söyler.
    segikaOl('sahip');
    expect((await kisiler())[2]).toEqual({
      rol: 'sahip',
      ad: null,
      eposta: null,
      ayarli: false,
      cumle: GIRILMEDI_SAHIP,
    });
  });

  it('adı girilmemiş kişide cümle konuya bakan ekibi söyler', async () => {
    istocOl('sahip');
    await ayarYaz({ yardim_muhasebe_adi: '', yardim_operasyon_adi: '', yardim_sahip_adi: '' });
    istocOl('ortak');
    expect((await kisiler()).map((k) => [k.ad, k.cumle])).toEqual([
      [null, 'Bu konuya muhasebe ekibi bakar.'],
      [null, 'Bu konuya operasyon ekibi bakar.'],
      [null, 'Bu konuya işletme sahibi bakar.'],
    ]);
  });

  it('işletme sahibi adresi e-posta ayarları formunda girer ve siler', async () => {
    segikaOl('sahip');
    const sema = (
      await api.GET('/crm/sema/{form}', { params: { path: { form: 'eposta-ayarlari' } } })
    ).data?.sema as { required: string[]; properties: Record<string, Record<string, unknown>> };
    expect(sema.properties.yardim_sahip_eposta).toMatchObject({
      type: 'string',
      format: 'email',
      title: 'Yardım ekranında işletme sahibinin e-posta adresi',
    });
    expect(sema.properties.yardim_sahip_adi).toMatchObject({
      type: 'string',
      title: 'Yardım ekranında işletme sahibinin adı',
    });
    expect(sema.required.filter((ad) => ad.startsWith('yardim_'))).toEqual([]);
    // Geçersiz adres reddedilir. Cümle alanın adını söyler.
    const gecersiz = await hataAl(ayarYaz({ yardim_sahip_eposta: 'adres-degil' }));
    expect([gecersiz.durum, gecersiz.kod, gecersiz.message]).toEqual([
      400,
      'alan-gecersiz',
      'Yardım ekranında işletme sahibinin e-posta adresi alanını düzeltin.',
    ]);
    await ayarYaz({
      yardim_sahip_adi: 'Deniz Yurt',
      yardim_sahip_eposta: 'deniz@segika.ornek.test',
    });
    segikaOl('ortak');
    expect((await kisiler())[2]).toEqual({
      rol: 'sahip',
      ad: 'Deniz Yurt',
      eposta: 'deniz@segika.ornek.test',
      ayarli: true,
      cumle: 'Bu konuya Deniz Yurt bakar.',
    });
    // Adres silinince kişi ayarsız olur. Ad kalsa da bağlantı yoktur.
    segikaOl('sahip');
    await ayarYaz({ yardim_muhasebe_eposta: '' });
    segikaOl('ortak');
    expect((await kisiler())[0]).toEqual({
      rol: 'muhasebe',
      ad: 'Segika muhasebe ekibi',
      eposta: null,
      ayarli: false,
      cumle: GIRILMEDI,
    });
  });

  it('bir projedeki değişiklik öteki projenin kişilerini değiştirmez', async () => {
    segikaOl('sahip');
    await ayarYaz({ yardim_sahip_eposta: 'deniz@segika.ornek.test' });
    istocOl('ortak');
    expect(await ozet()).toEqual(ISTOC);
    istocOl('sahip');
    await ayarYaz({ yardim_operasyon_eposta: '' });
    segikaOl('ortak');
    expect((await kisiler()).map((k) => k.eposta)).toEqual([
      'muhasebe@segika.ornek.test',
      'destek@segika.ornek.test',
      'deniz@segika.ornek.test',
    ]);
  });

  it('adresleri yalnız işletme sahibi değiştirir', async () => {
    for (const rol of ['muhasebe', 'operasyon', 'ag-lideri', 'ortak'] as const) {
      istocOl(rol);
      const h = await hataAl(
        api.PUT('/crm/eposta/ayarlar', {
          body: { alanlar: { yardim_muhasebe_eposta: 'baska@ornek.test' }, surum: '1' },
        }),
      );
      expect(h.durum).toBe(403);
    }
    istocOl('ortak');
    expect(await ozet()).toEqual(ISTOC);
  });
});
