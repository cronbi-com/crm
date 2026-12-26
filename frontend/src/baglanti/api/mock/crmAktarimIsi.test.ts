/**
 * Kabul cümlesi: Sunucu tanıdığı sütunu eşler, yaygın başlık için alan önerir ve tanımadığını söyler.
 * Büyük dosya arka planda eklenir. Aktarımı yalnız başlatan kullanıcı görür.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const BASLIKLAR = ['Müşteri Adı', 'FİRMA', 'Cep Tel', 'Mail', 'Not'];
const ESLEME = ['ad', 'kurum_adi', 'telefon', 'eposta', null];
const satir = (i: number) => [`Kişi ${i}`, `Firma ${i}`, '', `kisi${i}@aktarim.test`, 'atlanır'];
const govde = (adet: number) => ({
  liste: 'aday' as const,
  kaynak: 'fuar' as const,
  esleme: ESLEME,
  dosya_adi: 'liste.xlsx',
  satirlar: [BASLIKLAR, ...Array.from({ length: adet }, (_, i) => satir(i))],
});

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('içe aktarma sütunları ve işleri', () => {
  it('yaygın başlığı önerir, tanımadığı sütunu söyler', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/ice-aktar/sutunlar', { body: govde(1) });
    expect(data?.sutunlar.map((s) => s.alan)).toEqual(ESLEME);
    expect(data?.sutunlar.map((s) => s.durum).slice(3)).toEqual(['onerilen', 'taninmayan']);
    expect(data?.cumle).toBe('Dosyada 5 sütun var. Şu sütunları tanımadık: Not.');
  });

  it('örnek dosyanın satırını eklemez', async () => {
    ornekRolSec('ortak');
    const dosya = await api.GET('/crm/ice-aktar/sablon', {
      params: { query: { liste: 'kurum', bicim: 'csv' } },
      parseAs: 'text',
    });
    const { data } = await api.POST('/crm/ice-aktar/onizle', {
      body: { liste: 'kurum', csv: String(dosya.data) },
    });
    expect(data?.satirlar.map((s) => s.cumle)).toEqual([
      'Bu satır şablondaki örnek satırdır. Eklenmeyecek.',
    ]);
  });

  it('büyük dosyayı adım adım ekler ve aynı dosya için ikinci iş açmaz', async () => {
    ornekRolSec('ortak');
    const ilk = await api.POST('/crm/ice-aktar/isler', { body: govde(600) });
    expect(ilk.response.status).toBe(202);
    const kod = ilk.data?.kod ?? '';
    expect((await api.POST('/crm/ice-aktar/isler', { body: govde(600) })).data?.kod).toBe(kod);
    await expect(api.POST('/crm/ice-aktar/isler', { body: govde(2) })).rejects.toMatchObject({
      kod: 'aktarim-suruyor',
    });
    const oku = () => api.GET('/crm/ice-aktar/isler/{kod}', { params: { path: { kod } } });
    expect((await oku()).data).toMatchObject({ durum: 'suruyor', yuzde: 50 });
    expect((await oku()).data).toMatchObject({ durum: 'bitti', eklenen_sayisi: 600 });
    ornekRolSec('sahip');
    await expect(oku()).rejects.toMatchObject({ kod: 'aktarim-yok' });
    ornekRolSec('muhasebe');
    await expect(oku()).rejects.toMatchObject({ durum: 403 });
  }, 20_000);

  it('bırakılan aktarımın satırlarını siler, eklenen kayıtları bırakır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/ice-aktar/isler', { body: govde(3) });
    const params = { path: { kod: data?.kod ?? '' } };
    const birak = () => api.POST('/crm/ice-aktar/isler/{kod}/birak', { params });
    ornekRolSec('sahip');
    await expect(birak()).rejects.toMatchObject({ kod: 'aktarim-yok' });
    ornekRolSec('muhasebe');
    await expect(birak()).rejects.toMatchObject({ durum: 403 });
    ornekRolSec('ortak');
    const [kaydi] = crmDeposu().aktarimlar;
    if (!kaydi) throw new Error('Aktarım başlamadı.');
    kaydi.eklenen = 2;
    expect((await birak()).data).toMatchObject({
      durum: 'birakildi',
      cumle: 'Aktarımı bıraktınız. Eklediğiniz 2 aday duruyor. Dosyanın satırları silindi.',
      sorunlar: [],
    });
    expect(kaydi.govde).toEqual({});
    // Bırakılan aktarım sürmez. Kullanıcı aynı dosyayı yeniden yollayabilir.
    const devam = await api.POST('/crm/ice-aktar/isler/{kod}/devam', { params });
    expect(devam.data?.durum).toBe('birakildi');
    const yeni = await api.POST('/crm/ice-aktar/isler', { body: govde(3) });
    expect(yeni.data?.kod).not.toBe(data?.kod);
  });

  it('biten aktarım bırakılmaz', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/ice-aktar/isler', { body: govde(1) });
    const params = { path: { kod: data?.kod ?? '' } };
    await api.GET('/crm/ice-aktar/isler/{kod}', { params });
    await api.GET('/crm/ice-aktar/isler/{kod}', { params });
    await expect(api.POST('/crm/ice-aktar/isler/{kod}/birak', { params })).rejects.toMatchObject({
      durum: 409,
      kod: 'aktarim-bitti',
    });
  });

  it('yanlış eşlemeyi reddeder', async () => {
    ornekRolSec('ortak');
    await expect(
      api.POST('/crm/ice-aktar/onizle', { body: { ...govde(1), esleme: ['ad', 'ad'] } }),
    ).rejects.toMatchObject({
      message: '“Ad” alanını iki sütun için seçtiniz. Birini değiştirin.',
    });
  });
});
