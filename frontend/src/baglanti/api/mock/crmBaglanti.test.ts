// @vitest-environment node
/**
 * Kabul cümlesi: Her kullanıcı kendi Gmail, Outlook, Google Takvim ve Microsoft Takvim hesabını
 * bağlar ve kaldırır. Bağlı kutunun e-postaları müşteri kaydının geçmişine düşer. Görev,
 * sorumlusunun bağlı takvimine yazılır. Ön yüz parola ve belirteç görmez.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { ornekBaglantiyiOnayla } from './crmBaglanti';
import { oturumDurumunuSifirla, oturumuKapat } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Tur = Sema<'CrmBaglantiTuru'>;

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const liste = async () => (await api.GET('/crm/baglantilar')).data;
const satir = async (tur: Tur) => (await liste())?.baglantilar.find((x) => x.tur === tur);
const baslat = (tur: Tur, donus_yolu?: string) =>
  api.POST('/crm/baglantilar/{tur}/baslat', {
    params: { path: { tur } },
    body: donus_yolu === undefined ? {} : { donus_yolu },
  });
const kaldir = (tur: Tur) => api.DELETE('/crm/baglantilar/{tur}', { params: { path: { tur } } });
const esitle = (tur: Tur) =>
  api.POST('/crm/baglantilar/{tur}/esitle', { params: { path: { tur } } });

/** Bağlantıyı başlatır ve örnek onay sayfasının yaptığını yapar. */
async function bagla(tur: Tur) {
  await baslat(tur);
  return ornekBaglantiyiOnayla(tur);
}

const adayGecmisi = async (kod: string) =>
  (await api.GET('/crm/adaylar/{kod}', { params: { path: { kod } } })).data?.hareketler ?? [];
const firsatGecmisi = async (kod: string) =>
  (await api.GET('/crm/firsatlar/{kod}', { params: { path: { kod } } })).data?.hareketler ?? [];

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: bağlantıların durumu', () => {
  it('ortak bağlantılarını durum cümlesiyle görür', async () => {
    ornekRolSec('ortak');
    const veri = await liste();
    expect(veri?.cumle).toBe('Henüz bağlı hesabınız yok.');
    expect(veri?.kurulum).toEqual([]);
    expect(veri?.baglantilar.map((x) => [x.tur, x.ad, x.is, x.durum, x.cumle])).toEqual([
      ['gmail', 'Gmail', 'posta', 'bagli-degil', 'Gmail hesabınız bağlı değil.'],
      ['outlook', 'Outlook', 'posta', 'bagli-degil', 'Outlook hesabınız bağlı değil.'],
      [
        'google-takvim',
        'Google Takvim',
        'takvim',
        'bagli-degil',
        'Google Takvim hesabınız bağlı değil.',
      ],
      [
        'microsoft-takvim',
        'Microsoft Takvim',
        'takvim',
        'kurulmadi',
        'Yöneticiniz bu bağlantıyı henüz kurmadı.',
      ],
      [
        'google-kisiler',
        'Google Kişiler',
        'kisi',
        'bagli-degil',
        'Google Kişiler hesabınız bağlı değil.',
      ],
      [
        'microsoft-kisiler',
        'Microsoft Kişiler',
        'kisi',
        'kurulmadi',
        'Yöneticiniz bu bağlantıyı henüz kurmadı.',
      ],
    ]);
    for (const x of veri?.baglantilar ?? []) {
      expect(x).toMatchObject({ adres: null, son_esitleme: null, esitleme_cumlesi: null });
    }
  });

  it('yanıt parola ya da belirteç alanı taşımaz', async () => {
    ornekRolSec('ortak');
    await bagla('gmail');
    const metin = JSON.stringify(await liste()).toLocaleLowerCase('tr');
    for (const yasak of ['parola', 'sifre', 'token', 'belirtec', 'secret', 'gizli']) {
      expect(metin).not.toContain(yasak);
    }
  });

  it('işletme sahibi her bağlantının kurulum durumunu da görür', async () => {
    const veri = await liste();
    expect(veri?.kurulum.map((x) => [x.tur, x.kuruldu, x.cumle])).toEqual([
      ['gmail', true, 'Gmail bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir.'],
      ['outlook', true, 'Outlook bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir.'],
      [
        'google-takvim',
        true,
        'Google Takvim bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir.',
      ],
      [
        'microsoft-takvim',
        false,
        'Microsoft Takvim bağlantısı kurulmadı. Kurulumu sunucunun ayar sayfasında yapın.',
      ],
      [
        'google-kisiler',
        true,
        'Google Kişiler bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir.',
      ],
      [
        'microsoft-kisiler',
        false,
        'Microsoft Kişiler bağlantısı kurulmadı. Kurulumu sunucunun ayar sayfasında yapın.',
      ],
    ]);
    for (const rol of ['muhasebe', 'operasyon', 'ag-lideri', 'ortak'] as const) {
      ornekRolSec(rol);
      expect((await liste())?.kurulum).toEqual([]);
    }
  });

  it('hata durumundaki bağlantı yeniden bağlamayı söyler', async () => {
    ornekRolSec('operasyon');
    expect(await satir('gmail')).toMatchObject({
      durum: 'hata',
      cumle: 'Gmail bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın.',
      adres: 'operasyon@ornek.test',
      esitleme_cumlesi: 'Son eşitleme 17 Kasım 2026 Salı günü saat 16.05 idi.',
    });
    const h = await hataAl(esitle('gmail'));
    expect([h.durum, h.kod, h.mesaj]).toEqual([
      409,
      'baglanti-hatali',
      'Gmail bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın.',
    ]);
    await bagla('gmail');
    expect(await satir('gmail')).toMatchObject({ durum: 'bagli', cumle: 'Gmail hesabınız bağlı.' });
  });

  it('oturum yoksa 401 döner', async () => {
    oturumuKapat();
    expect((await hataAl(api.GET('/crm/baglantilar'))).durum).toBe(401);
    expect((await hataAl(baslat('gmail'))).durum).toBe(401);
    expect((await hataAl(kaldir('gmail'))).durum).toBe(401);
    expect((await hataAl(esitle('gmail'))).durum).toBe(401);
  });
});

describe('CRM örnek API: bağlantıyı başlatma ve kaldırma', () => {
  it('başlatma örnek onay sayfasının adresini döner', async () => {
    ornekRolSec('ortak');
    const { data } = await baslat('gmail', '/crm/ayarlar/baglantilar');
    expect(data).toEqual({ tur: 'gmail', adres: '/crm/ayarlar/baglantilar/ornek-onay?tur=gmail' });
    // Kullanıcı onaylamadan hesap bağlanmaz.
    expect((await satir('gmail'))?.durum).toBe('bagli-degil');
  });

  it('kurulmamış bağlantı ve bilinmeyen tür başlamaz', async () => {
    ornekRolSec('ortak');
    const kurulmadi = await hataAl(baslat('microsoft-takvim'));
    expect([kurulmadi.durum, kurulmadi.kod, kurulmadi.mesaj]).toEqual([
      409,
      'baglanti-kurulmadi',
      'Yöneticiniz bu bağlantıyı henüz kurmadı.',
    ]);
    const yok = await hataAl(baslat('yahoo' as Tur));
    expect([yok.durum, yok.kod]).toEqual([404, 'kayit-yok']);
  });

  it('dönüş yolu bu sitenin dışına çıkamaz', async () => {
    ornekRolSec('ortak');
    for (const yol of ['https://kotu.example/x', '//kotu.example', 'crm/ayarlar', '/\\kotu']) {
      const h = await hataAl(baslat('gmail', yol));
      expect([h.durum, h.kod, h.mesaj]).toEqual([
        400,
        'donus-gecersiz',
        'Dönüş yolu bu sitenin içinde olmalı.',
      ]);
    }
  });

  it('onay başlatılmamış bağlantıyı bağlamaz', async () => {
    ornekRolSec('ortak');
    expect(ornekBaglantiyiOnayla('gmail')).toBe(false);
    expect((await satir('gmail'))?.durum).toBe('bagli-degil');
  });

  it('onaydan sonra hesap bağlanır, adresi ve eşitleme cümlesi yazar', async () => {
    ornekRolSec('ortak');
    expect(await bagla('gmail')).toBe(true);
    const gmail = await satir('gmail');
    expect(gmail).toMatchObject({ durum: 'bagli', cumle: 'Gmail hesabınız bağlı.' });
    expect(gmail?.adres).toMatch(/@/);
    expect(gmail?.esitleme_cumlesi).toMatch(
      /^Son eşitleme 18 Kasım 2026 Çarşamba günü saat \d\d\.\d\d idi\.$/,
    );
    expect((await liste())?.cumle).toBe('1 hesabınız bağlı.');
    // Onay bir kez kullanılır.
    expect(ornekBaglantiyiOnayla('gmail')).toBe(false);
  });

  it('bağlantı kullanıcıya özeldir', async () => {
    ornekRolSec('ortak');
    await bagla('google-takvim');
    ornekRolSec('ag-lideri');
    expect((await satir('google-takvim'))?.durum).toBe('bagli-degil');
    ornekRolSec('sahip');
    expect((await satir('google-takvim'))?.durum).toBe('bagli-degil');
    ornekRolSec('ortak');
    expect((await satir('google-takvim'))?.durum).toBe('bagli');
  });

  it('muhasebe de kendi hesabını bağlar', async () => {
    ornekRolSec('muhasebe');
    expect(await bagla('outlook')).toBe(true);
    expect(await satir('outlook')).toMatchObject({
      durum: 'bagli',
      adres: 'muhasebe@ornek.test',
    });
  });

  it('kaldırılan bağlantı bağlı değil olur ve uç yinelenebilir', async () => {
    ornekRolSec('ortak');
    await bagla('gmail');
    const { data, response } = await kaldir('gmail');
    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      tur: 'gmail',
      durum: 'bagli-degil',
      cumle: 'Gmail hesabınız bağlı değil.',
      adres: null,
      son_esitleme: null,
    });
    expect((await kaldir('gmail')).data?.durum).toBe('bagli-degil');
    expect((await hataAl(kaldir('yahoo' as Tur))).durum).toBe(404);
  });
});

describe('CRM örnek API: eşitleme', () => {
  it('bağlı olmayan hesap eşitlenmez', async () => {
    ornekRolSec('ortak');
    const h = await hataAl(esitle('outlook'));
    expect([h.durum, h.kod, h.mesaj]).toEqual([
      409,
      'baglanti-yok',
      'Outlook hesabınız bağlı değil.',
    ]);
    expect((await hataAl(esitle('yahoo' as Tur))).durum).toBe(404);
  });

  it('eşitleme isteği 202 döner ve yeni e-postayı getirir', async () => {
    ornekRolSec('ortak');
    await bagla('gmail');
    const once = (await firsatGecmisi('FRS-0001')).filter((h) => h.eposta !== null);
    const { data, response } = await esitle('gmail');
    expect(response.status).toBe(202);
    expect(data).toMatchObject({ tur: 'gmail', durum: 'bagli' });
    const sonra = (await firsatGecmisi('FRS-0001')).filter((h) => h.eposta !== null);
    expect(sonra).toHaveLength(once.length + 1);
    expect(sonra[0]?.eposta).toMatchObject({ yon: 'gelen', konu: 'Toplantı günü' });
    // İkinci eşitleme aynı iletiyi yeniden yazmaz.
    await esitle('gmail');
    expect((await firsatGecmisi('FRS-0001')).filter((h) => h.eposta !== null)).toHaveLength(
      sonra.length,
    );
  });
});

describe('CRM örnek API: e-postalar kaydın geçmişine düşer', () => {
  it('bağlantı yokken geçmişte posta kutusu iletisi yoktur', async () => {
    ornekRolSec('ortak');
    expect((await adayGecmisi('ADY-0001')).every((h) => h.eposta === null)).toBe(true);
    expect((await firsatGecmisi('FRS-0001')).every((h) => h.eposta === null)).toBe(true);
  });

  it('gelen ve giden e-posta adayın ve fırsatın geçmişinde etiketiyle yazar', async () => {
    ornekRolSec('ortak');
    await bagla('gmail');
    const aday = (await adayGecmisi('ADY-0001')).filter((h) => h.eposta !== null);
    expect(aday.map((h) => [h.tur, h.cumle, h.eposta?.etiket, h.eposta?.kutu_adi])).toEqual([
      ['eposta', 'Müşteri e-postanızı yanıtladı.', 'Gelen e-posta', 'Gmail'],
      ['eposta', 'Posta kutunuzdan e-posta gönderdiniz.', 'Giden e-posta', 'Gmail'],
    ]);
    expect(aday[0]?.eposta).toEqual({
      yon: 'gelen',
      etiket: 'Gelen e-posta',
      kutu_adi: 'Gmail',
      gonderen: 'Ayşe Korkmaz (aday01@ornek.test)',
      konu: 'Ynt: Fiyat listemiz',
      alinti: 'Teşekkür ederim. Listeyi inceledim. Perşembe günü görüşebilir miyiz?',
    });
    expect(aday[1]?.eposta?.yon).toBe('giden');
    expect(aday[1]?.eposta?.gonderen).toMatch(/ \(.+@.+\)$/);
    const firsat = (await firsatGecmisi('FRS-0001')).filter((h) => h.eposta !== null);
    expect(firsat).toHaveLength(2);
    expect(firsat[0]?.eposta?.gonderen).toBe('Selin Akın (kisi01@ornek.test)');
  });

  it('fırsatın e-postaları kişinin ve kurumun geçmişinde de görünür', async () => {
    ornekRolSec('ortak');
    await bagla('outlook');
    const kisi = await api.GET('/crm/kisiler/{kod}', { params: { path: { kod: 'KSI-0001' } } });
    const kurum = await api.GET('/crm/kurumlar/{kod}', { params: { path: { kod: 'KRM-0001' } } });
    for (const hareketler of [kisi.data?.hareketler, kurum.data?.hareketler]) {
      const postalar = (hareketler ?? []).filter((h) => h.eposta !== null);
      expect(postalar.map((h) => [h.eposta?.yon, h.eposta?.kutu_adi, h.kayit_kodu])).toEqual([
        ['gelen', 'Outlook', 'FRS-0001'],
        ['giden', 'Outlook', 'FRS-0001'],
      ]);
    }
  });

  it('başka kullanıcı aynı olayı “siz” demeden okur', async () => {
    ornekRolSec('ortak');
    await bagla('gmail');
    ornekRolSec('sahip');
    const aday = (await adayGecmisi('ADY-0001')).filter((h) => h.eposta !== null);
    expect(aday[0]?.cumle).toBe('Müşteri e-postayı yanıtladı.');
    expect(aday[1]?.cumle).toMatch(/ posta kutusundan e-posta gönderdi\.$/);
  });

  it('bağlantı kaldırılınca eski e-postalar geçmişte kalır', async () => {
    ornekRolSec('ortak');
    await bagla('gmail');
    await kaldir('gmail');
    expect((await adayGecmisi('ADY-0001')).filter((h) => h.eposta !== null)).toHaveLength(2);
  });

  it('elle yazılan e-posta görüşmesi posta kutusu etiketi taşımaz', async () => {
    ornekRolSec('ortak');
    await api.POST('/crm/hareketler', {
      body: {
        kayit_turu: 'aday',
        kayit_kodu: 'ADY-0001',
        alanlar: { tur: 'eposta', ozet: 'Fiyatı yazdım.' },
      },
    });
    const ilk = (await adayGecmisi('ADY-0001'))[0];
    expect(ilk).toMatchObject({ tur: 'eposta', cumle: 'E-posta gönderdiniz.', eposta: null });
  });
});

describe('CRM örnek API: görev takvimde mi', () => {
  const gorevler = async () => (await api.GET('/crm/gorevler')).data?.gorevler ?? [];

  it('takvim bağlı değilken görev takvimde değildir', async () => {
    ornekRolSec('ortak');
    for (const g of await gorevler()) {
      expect(g).toMatchObject({ takvimde: false, takvim_cumlesi: null });
    }
  });

  it('sorumlu takvimini bağlayınca görevleri takvime yazılır', async () => {
    ornekRolSec('ortak');
    await bagla('google-takvim');
    const liste = await gorevler();
    expect(liste.length).toBeGreaterThan(0);
    for (const g of liste) {
      expect(g).toMatchObject({
        takvimde: true,
        takvim_cumlesi: 'Bu görev Google Takvim hesabınıza yazıldı.',
      });
    }
    const aday = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0001' } } });
    expect(aday.data?.gorevler[0]?.takvimde).toBe(true);
  });

  it('başka kullanıcı görevin sorumlusunun takviminde olduğunu okur', async () => {
    ornekRolSec('ortak');
    await bagla('google-takvim');
    ornekRolSec('sahip');
    const liste = await gorevler();
    const ortaginki = liste.find((g) => g.kod === 'GRV-0001');
    expect(ortaginki?.takvim_cumlesi).toBe('Bu görev sorumlusunun takvimine yazıldı.');
    // Takvimini bağlamayan sorumlunun görevi takvimde değildir.
    expect(liste.some((g) => !g.takvimde)).toBe(true);
  });

  it('posta kutusu bağlantısı görevi takvime yazmaz', async () => {
    ornekRolSec('ortak');
    await bagla('gmail');
    expect((await gorevler()).every((g) => !g.takvimde)).toBe(true);
  });

  it('takvim kaldırılınca görev takvimden çıkar', async () => {
    ornekRolSec('ortak');
    await bagla('google-takvim');
    await kaldir('google-takvim');
    expect((await gorevler()).every((g) => !g.takvimde)).toBe(true);
  });
});
