// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı rehberindeki yeni kişileri görür ve seçtiklerini CRM'e ekler.
 * Kişilerini kart dosyası olarak da indirir. Dosya başkasının kişisini taşımaz.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { ornekBaglantiyiOnayla } from './crmBaglanti';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const yol = { params: { path: { tur: 'google-kisiler' as const } } };
const rehber = async () => (await api.GET('/crm/rehber/{tur}', yol)).data;
const al = (kimlikler: string[]) => api.POST('/crm/rehber/{tur}', { ...yol, body: { kimlikler } });
const kod = async (istek: Promise<unknown>) => {
  const h = await istek.catch((e: unknown) => e);
  if (!(h instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return [h.durum, h.kod];
};
async function bagla() {
  await api.POST('/crm/baglantilar/{tur}/baslat', { ...yol, body: {} });
  ornekBaglantiyiOnayla('google-kisiler');
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: kişi rehberi', () => {
  it('bağlı olmayan rehber okunmaz, posta kutusu rehber değildir', async () => {
    ornekRolSec('ortak');
    expect(await kod(rehber())).toEqual([409, 'baglanti-yok']);
    const gmail = api.GET('/crm/rehber/{tur}', { params: { path: { tur: 'gmail' } } });
    expect(await kod(gmail)).toEqual([404, 'kayit-yok']);
  });

  it('yalnız seçilen kişi eklenir ve listeden çıkar', async () => {
    ornekRolSec('ortak');
    await bagla();
    expect((await rehber())?.cumle).toBe("Rehberinizde CRM'de olmayan 3 kişi var.");
    expect((await al(['ornek-2', 'yok'])).data).toEqual({
      eklenen: 1,
      atlanan: [],
      cumle: "1 kişi CRM'e eklendi.",
    });
    expect((await rehber())?.kisiler.map((k) => k.ad)).toEqual(['Çiğdem Örnek', 'Zeynep Örnek']);
    expect(await kod(al([]))).toEqual([400, 'alan-eksik']);
  });

  it('kayda yazamayan rol kişi ekleyemez', async () => {
    ornekRolSec('muhasebe');
    await bagla();
    expect(await kod(al(['ornek-1']))).toEqual([403, 'yetki-yok']);
  });

  it('kart dosyası yalnız kullanıcının kişilerini taşır', async () => {
    ornekRolSec('ortak');
    const toplu = (await api.GET('/crm/rehber/kart')).data;
    expect(toplu?.icerik.match(/BEGIN:VCARD/g)).toHaveLength(toplu?.kisi_sayisi ?? -1);
    expect(toplu?.icerik).toContain('FN:Selin Akın');
    expect(toplu?.icerik).not.toContain('FN:Onur Ege');
    const kart = (k: string) =>
      api.GET('/crm/kisiler/{kod}/kart', { params: { path: { kod: k } } });
    expect((await kart('KSI-0001')).data).toMatchObject({
      dosya_adi: 'KSI-0001.vcf',
      kisi_sayisi: 1,
    });
    expect(await kod(kart('KSI-0006'))).toEqual([404, 'kayit-yok']);
  });
});
