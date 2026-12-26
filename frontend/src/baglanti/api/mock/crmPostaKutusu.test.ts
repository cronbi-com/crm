// @vitest-environment node
/**
 * Kabul cümlesi: Çalışan şirket e-postasını adresi ve parolasıyla bağlar. Yönetici ortak kutuyu bağlar.
 * İzin verilen alan adlarını yönetici yazar. Parola hiçbir yanıtta dönmez.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { YANLIS_PAROLA } from './crmPostaKutusu';
import { postaListesiniCoz } from './crmPostaSunucusu';
import { oturumDurumunuSifirla, oturumuKapat } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Tur = Sema<'CrmPostaKutusuTuru'>;
const PAROLA = 'ornek-parola-1';

async function hataAl(istek: Promise<unknown>): Promise<[number, string]> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return [sonuc.durum, sonuc.kod];
}

const liste = async () => (await api.GET('/crm/posta-kutusu')).data;
const bagla = (tur: Tur, adres = 'kisi@ornek.test', parola = PAROLA) =>
  api.POST('/crm/posta-kutusu/{tur}', { params: { path: { tur } }, body: { adres, parola } });
const kaldir = (tur: Tur) => api.DELETE('/crm/posta-kutusu/{tur}', { params: { path: { tur } } });
const esitle = (tur: Tur) =>
  api.POST('/crm/posta-kutusu/{tur}/esitle', { params: { path: { tur } } });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  vi.unstubAllGlobals();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: şirket posta kutusu', () => {
  it('çalışan kendi kutusunu bağlar, denetler ve kaldırır', async () => {
    ornekRolSec('muhasebe');
    const once = await liste();
    expect(once?.alan_adlari).toEqual(['ornek.test']);
    expect(once?.kutular).toEqual([
      {
        tur: 'kisisel',
        durum: 'bagli-degil',
        cumle: 'Bağlı posta kutusu yok.',
        adres: null,
        onerilen_adres: 'muhasebe@ornek.test',
        son_esitleme: null,
        esitleme_cumlesi: null,
      },
    ]);
    const bagli = (await bagla('kisisel', ' Muhasebe@Ornek.test ')).data;
    expect(bagli).toMatchObject({ durum: 'bagli', adres: 'muhasebe@ornek.test' });
    expect(bagli?.esitleme_cumlesi).toContain('Son eşitleme');
    const istek = await esitle('kisisel');
    expect(istek.response.status).toBe(202);
    expect((await liste())?.kutular[0]?.son_esitleme).not.toBe(bagli?.son_esitleme);
    expect((await kaldir('kisisel')).data).toMatchObject({ durum: 'bagli-degil', adres: null });
    expect(await hataAl(esitle('kisisel'))).toEqual([409, 'baglanti-yok']);
  });

  it('parola yanıtta, depoda ve denetim kaydında yer almaz', async () => {
    const yanit = await bagla('ortak', 'destek@ornek.test');
    expect(JSON.stringify([yanit.data, await liste()])).not.toContain(PAROLA);
    const { postaKutulari, denetim } = crmDeposu();
    expect(JSON.stringify([postaKutulari, denetim])).not.toContain(PAROLA);
    expect(denetim.at(-1)?.cumle).toContain('“destek@ornek.test” ortak posta kutusunu bağladı.');
  });

  it('ortak kutuyu yalnız ayarları yönetebilen kullanıcı görür ve bağlar', async () => {
    expect((await liste())?.kutular.map((k) => k.tur)).toEqual(['kisisel', 'ortak']);
    await bagla('ortak', 'destek@ornek.test');
    for (const rol of ['muhasebe', 'operasyon', 'ag-lideri', 'ortak'] as const) {
      ornekRolSec(rol);
      expect((await liste())?.kutular.map((k) => k.tur)).toEqual(['kisisel']);
      expect(await hataAl(bagla('ortak'))).toEqual([403, 'yetki-yok']);
      expect(await hataAl(esitle('ortak'))).toEqual([403, 'yetki-yok']);
      expect(await hataAl(kaldir('ortak'))).toEqual([403, 'yetki-yok']);
    }
  });

  it('yanlış parolayı ve hatalı girdiyi reddeder, hiçbir şey yazmaz', async () => {
    expect(await hataAl(bagla('kisisel', 'kisi@ornek.test', YANLIS_PAROLA))).toEqual([
      400,
      'giris-reddedildi',
    ]);
    expect(await hataAl(bagla('kisisel', 'kisi@ornek.test', ''))).toEqual([400, 'alan-gecersiz']);
    expect(await hataAl(bagla('kisisel', 'adres-degil'))).toEqual([400, 'alan-gecersiz']);
    expect(await hataAl(bagla('kisisel', 'kisi@baska.test'))).toEqual([400, 'alan-gecersiz']);
    expect(await hataAl(bagla('yok' as Tur))).toEqual([404, 'kayit-yok']);
    expect(crmDeposu().postaKutulari).toEqual([]);
  });

  it('altıncı denemeyi durdurur, öteki kullanıcıyı etkilemez', async () => {
    for (let i = 0; i < 5; i += 1)
      expect((await hataAl(bagla('kisisel', 'kisi@ornek.test', YANLIS_PAROLA)))[0]).toBe(400);
    expect(await hataAl(bagla('kisisel'))).toEqual([429, 'cok-deneme']);
    ornekRolSec('muhasebe');
    expect((await bagla('kisisel')).data?.durum).toBe('bagli');
  });

  it('başkasının adresini ikinci kez bağlamaz', async () => {
    await bagla('kisisel');
    ornekRolSec('muhasebe');
    expect(await hataAl(bagla('kisisel'))).toEqual([409, 'adres-kullaniliyor']);
  });

  it('öteki proje kutuyu ve listeyi görmez', async () => {
    await bagla('ortak', 'destek@ornek.test');
    vi.stubGlobal('window', { location: { hostname: 'segika.ornek.test' } });
    const veri = await liste();
    expect(veri?.alan_adlari).toEqual([]);
    expect(veri?.kutular.map((k) => [k.tur, k.durum, k.adres])).toEqual([
      ['kisisel', 'kurulmadi', null],
      ['ortak', 'kurulmadi', null],
    ]);
    expect(await hataAl(bagla('kisisel'))).toEqual([409, 'baglanti-kurulmadi']);
  });

  it('oturumsuz istek 401 alır', async () => {
    oturumuKapat();
    expect((await hataAl(api.GET('/crm/posta-kutusu')))[0]).toBe(401);
    expect((await hataAl(bagla('kisisel')))[0]).toBe(401);
  });
});

describe('CRM örnek API: posta sunucusu listesi', () => {
  it.each([
    ['ornek.com = mail.ornek.com', null],
    ['', null],
    ['ornek.com', 'Alan adını, eşittir işaretini ve posta sunucusunu yazın.'],
    ['ornek.com = localhost', 'Posta sunucusunun adı geçerli değil. Örneğin: mail.ornek.com'],
    ['ornek.com = 10.0.0.5', 'Posta sunucusunun adı geçerli değil. Örneğin: mail.ornek.com'],
    ['ornek.com = posta', 'Posta sunucusunun adı geçerli değil. Örneğin: mail.ornek.com'],
    [
      'ornek.com = mail.sirket.local',
      'Posta sunucusunun adı geçerli değil. Örneğin: mail.ornek.com',
    ],
    ['ornek = mail.ornek.com', 'Alan adı geçerli değil. Örneğin: ornek.com'],
  ])('%s satırını denetler', (metin, cumle) => {
    expect(postaListesiniCoz(metin).hata).toBe(
      cumle && `Şirket posta sunucuları, 1. satır: ${cumle}`,
    );
  });

  it('ayar ekranı hatalı satırı reddeder, doğru satırı kaydeder', async () => {
    const ayar = (await api.GET('/crm/eposta/ayarlar')).data;
    const kaydet = (posta_sunuculari: string) =>
      api.PUT('/crm/eposta/ayarlar', {
        body: { alanlar: { ...ayar?.alanlar, posta_sunuculari }, surum: ayar?.surum ?? '' },
      });
    expect(await hataAl(kaydet('ornek.com = 127.0.0.1'))).toEqual([400, 'alan-gecersiz']);
    await kaydet('ornek.com = mail.ornek.com\nornek.test = mail.ornek.test');
    expect((await liste())?.alan_adlari).toEqual(['ornek.com', 'ornek.test']);
  });
});
