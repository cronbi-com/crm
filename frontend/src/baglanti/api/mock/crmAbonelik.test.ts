// @vitest-environment node
/**
 * Kabul cümlesi: İşletme sahibi planını görür ve havaleyle yaptığı ödemeyi bildirir. Muhasebe ya da
 * sahip bildirimi onaylar ya da reddeder. Onay bitiş gününü bir dönem uzatır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const abonelik = async () => (await api.GET('/crm/abonelik')).data;
const bildir = (alanlar: Record<string, unknown>) =>
  api.POST('/crm/abonelik/odemeler', { body: { alanlar } });
const karar = (kod: string, verilen: 'onayla' | 'reddet', surum: string) =>
  api.PATCH('/crm/abonelik/odemeler/{kod}', {
    params: { path: { kod } },
    body: { karar: verilen, surum },
  });
const ODEME = { odeme_tarihi: '2026-11-17', tutar: 4500, dekont_no: '2026-11-0107' };

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: abonelik', () => {
  it('planı, durumu ve ödeme geçmişini cümleleriyle verir', async () => {
    const veri = await abonelik();
    expect(veri).toMatchObject({
      plan_adi: 'Ekip',
      kullanici_siniri: 10,
      donem: 'aylik',
      donem_adi: 'Aylık',
      donem_tutari: 4500,
      durum: 'etkin',
      durum_adi: 'Etkin',
      bitis_tarihi: '2026-11-30',
      bildirebilir: true,
    });
    expect(veri?.cumleler).toEqual([
      'Planınız Ekip planıdır. Bu plan en çok 10 kullanıcıya izin verir.',
      'Şu an 6 etkin kullanıcınız var.',
      'Aboneliğiniz etkin. Abonelik 30 Kasım 2026 Pazartesi günü biter.',
      'Ödeme aylık yapılır. Bir dönemin tutarı 4.500 ₺ olur.',
    ]);
    expect(veri?.odemeler).toHaveLength(1);
    expect(veri?.odemeler[0]).toMatchObject({
      kod: 'ODM-0001',
      durum: 'onaylandi',
      durum_adi: 'Onaylandı',
      cumle:
        'Murat Bey 28 Ekim 2026 Çarşamba günü 4.500 ₺ ödediğini bildirdi. Dekont numarası 2026-10-0042.',
      karar_cumlesi: 'Elif Aksoy ödemeyi 29 Ekim 2026 Perşembe günü onayladı.',
      karar_verilebilir: false,
    });
  });

  it('muhasebe görür ama bildiremez, operasyon ve ortak göremez', async () => {
    ornekRolSec('muhasebe');
    expect((await abonelik())?.bildirebilir).toBe(false);
    expect((await hataAl(bildir(ODEME))).durum).toBe(403);
    for (const rol of ['operasyon', 'ortak'] as const) {
      ornekRolSec(rol);
      expect((await hataAl(abonelik())).durum).toBe(403);
      expect((await hataAl(karar('ODM-0001', 'onayla', '1'))).durum).toBe(403);
    }
  });

  it('sahip ödemeyi bildirir, bildirim onay bekler. Eksik ve yanlış bildirimi reddeder', async () => {
    const eksik = await hataAl(bildir({ odeme_tarihi: '2026-11-17', tutar: 4500 }));
    expect([eksik.durum, eksik.mesaj]).toEqual([400, 'Dekont numarası alanını doldurun.']);
    const ileri = await hataAl(bildir({ ...ODEME, odeme_tarihi: '2026-11-19' }));
    expect([ileri.durum, ileri.mesaj]).toEqual([400, 'Ödeme günü bugünden sonra olamaz.']);
    const sifir = await hataAl(bildir({ ...ODEME, tutar: 0 }));
    expect(sifir.durum).toBe(400);
    const yanit = await bildir({ ...ODEME, aciklama: 'Kasım dönemi.' });
    expect(yanit.response.status).toBe(201);
    expect(yanit.data?.odemeler[0]).toMatchObject({
      kod: 'ODM-0002',
      durum: 'onay-bekliyor',
      durum_adi: 'Onay bekliyor',
      aciklama: 'Kasım dönemi.',
      cumle:
        'Murat Bey 17 Kasım 2026 Salı günü 4.500 ₺ ödediğini bildirdi. Dekont numarası 2026-11-0107.',
      karar_cumlesi: null,
      karar_verilebilir: true,
    });
    expect(yanit.data?.cumleler.at(-1)).toBe('1 ödeme bildirimi onay bekliyor.');
    // Bitiş günü bildirimle değişmez. Yalnız onay uzatır.
    expect(yanit.data?.bitis_tarihi).toBe('2026-11-30');
    const ayni = await hataAl(bildir(ODEME));
    expect([ayni.durum, ayni.mesaj]).toEqual([
      409,
      'Bu dekont numarasıyla bir bildirim zaten var.',
    ]);
  });

  it('muhasebe onaylayınca bitiş günü bir dönem uzar ve karar değişmez', async () => {
    await bildir(ODEME);
    ornekRolSec('muhasebe');
    const once = (await abonelik())?.odemeler[0];
    expect(once?.karar_verilebilir).toBe(true);
    expect((await hataAl(karar('ODM-0002', 'onayla', 'eski'))).durum).toBe(409);
    const onay = await karar('ODM-0002', 'onayla', once?.surum ?? '');
    expect(onay.data).toMatchObject({ durum: 'etkin', bitis_tarihi: '2026-12-30' });
    expect(onay.data?.cumleler[2]).toBe(
      'Aboneliğiniz etkin. Abonelik 30 Aralık 2026 Çarşamba günü biter.',
    );
    expect(onay.data?.odemeler[0]).toMatchObject({
      durum: 'onaylandi',
      karar_cumlesi: 'Elif Aksoy ödemeyi 18 Kasım 2026 Çarşamba günü onayladı.',
      karar_verilebilir: false,
    });
    const yeniden = await hataAl(karar('ODM-0002', 'reddet', onay.data?.odemeler[0]?.surum ?? ''));
    expect([yeniden.durum, yeniden.kod, yeniden.mesaj]).toEqual([
      409,
      'karar-verildi',
      'Bu ödeme için daha önce karar verildi.',
    ]);
    expect((await hataAl(karar('ODM-9999', 'onayla', '1'))).durum).toBe(404);
  });

  it('sahip reddedince bitiş günü değişmez ve işlem denetim kaydına yazılır', async () => {
    await bildir(ODEME);
    const red = await karar('ODM-0002', 'reddet', '1');
    expect(red.data?.bitis_tarihi).toBe('2026-11-30');
    expect(red.data?.odemeler[0]).toMatchObject({
      durum: 'reddedildi',
      durum_adi: 'Reddedildi',
      karar_cumlesi: 'Murat Bey ödemeyi 18 Kasım 2026 Çarşamba günü reddetti.',
    });
    // Reddedilen dekont yeniden bildirilebilir.
    expect((await bildir(ODEME)).response.status).toBe(201);
    const kayit = await api.GET('/crm/denetim-kaydi', { params: { query: { eylem: 'odeme' } } });
    expect(kayit.data?.kayitlar.map((k) => k.cumle)).toEqual([
      'Murat Bey 4.500 ₺ tutarında ödeme bildirdi.',
      'Murat Bey ODM-0002 numaralı ödemeyi reddetti.',
      'Murat Bey 4.500 ₺ tutarında ödeme bildirdi.',
    ]);
  });
});
