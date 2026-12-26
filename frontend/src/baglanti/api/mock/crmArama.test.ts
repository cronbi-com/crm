// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı tek aramayla adayı, fırsatı, kişiyi, kurumu ve teklifi bulur.
 * Sonuçlarda yalnız görebildiği kayıtlar olur.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { buyukVeriEkle } from './crmBuyukVeri';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const ara = async (q: string) => (await api.GET('/crm/ara', { params: { query: { q } } })).data;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: bütün kayıtlarda arama', () => {
  it('aynı adı taşıyan kurumu, kişiyi, fırsatı ve teklifi birlikte bulur', async () => {
    ornekRolSec('ortak');
    const sonuc = await ara('akın');
    // Akın Mobilya kurumunun iki fırsatı ve iki kişisi vardır. Sonuçlar türe, sonra ada göre sıralanır.
    expect(sonuc?.sonuclar.map((s) => [s.tur, s.kod])).toEqual([
      ['firsat', 'FRS-0005'],
      ['firsat', 'FRS-0001'],
      ['kisi', 'KSI-0001'],
      ['kisi', 'KSI-0005'],
      ['kurum', 'KRM-0001'],
    ]);
    expect(sonuc?.toplam).toBe(5);
    expect((await ara('TKL-0001'))?.sonuclar[0]).toMatchObject({ tur: 'teklif', kod: 'TKL-0001' });
    expect((await ara('aday01@'))?.sonuclar[0]).toMatchObject({ tur: 'aday', kod: 'ADY-0001' });
  });

  it('büyük ve küçük harfi Türkçe kurala göre eşler, başka ortağın kaydını vermez', async () => {
    ornekRolSec('ortak');
    expect((await ara('İPEK'))?.toplam).toBe(0);
    expect((await ara('TKL-0002'))?.toplam).toBe(0);
    ornekRolSec('sahip');
    expect((await ara('İPEK'))?.sonuclar.map((s) => s.kod)).toContain('ADY-0009');
  });

  it('tam eşleşmeyi en üste koyar, telefonu her yazımıyla bulur ve türleri sayar', async () => {
    ornekRolSec('sahip');
    const kurum = crmDeposu().kurumlar.find((k) => k.kod === 'KRM-0001');
    const tam = await ara(kurum?.ad.toLocaleUpperCase('tr') ?? '');
    expect(tam?.sonuclar[0]?.kod).toBe('KRM-0001');
    const sayilan = tam?.turler.reduce((toplam, t) => toplam + t.sayi, 0);
    expect(tam?.toplam).toBe(sayilan);
    const kisi = crmDeposu().kisiler.find((k) => k.telefon);
    const rakam = (kisi?.telefon ?? '').replace(/\D/g, '').slice(-10);
    for (const q of [rakam, `0${rakam}`, `+90 ${rakam.slice(0, 3)} ${rakam.slice(3)}`]) {
      expect((await ara(q))?.sonuclar.map((s) => s.kod)).toContain(kisi?.kod);
    }
    const yalnizKisi = await api.GET('/crm/ara', { params: { query: { q: 'akın', tur: 'kisi' } } });
    expect(new Set(yalnizKisi.data?.sonuclar.map((s) => s.tur))).toEqual(new Set(['kisi']));
  });

  it('otuzdan sonraki kayıtları sonraki sayfada verir', async () => {
    ornekRolSec('sahip');
    buyukVeriEkle({ aday: 400, firsat: 0, kisi: 0, kurum: 0, gorev: 0 });
    const oku = async (no: number) =>
      (await api.GET('/crm/ara', { params: { query: { q: 'an', sayfa: no } } })).data;
    const [ilk, ikinci] = [await oku(1), await oku(2)];
    expect([ilk?.sonuclar.length, ikinci?.sonuclar.length]).toEqual([30, 30]);
    expect(ilk?.toplam).toBeGreaterThan(60);
    const kodlar = [...(ilk?.sonuclar ?? []), ...(ikinci?.sonuclar ?? [])].map((s) => s.kod);
    expect(new Set(kodlar).size).toBe(60);
  });

  it('35 Akın adayı varken Akın Mobilya kurumunu bulur, aynı adlıların sorumlusunu yazar', async () => {
    ornekRolSec('sahip');
    const depo = crmDeposu();
    const [ornek] = depo.adaylar;
    if (!ornek) throw new Error('örnek aday yok');
    for (let no = 0; no < 35; no += 1) {
      const kurum_adi = `Dükkân ${String(no)}`;
      depo.adaylar.push({ ...ornek, kod: `ADY-8${String(no)}`, ad: 'Selin Akın', kurum_adi });
    }
    expect((await ara('akın mobilya'))?.sonuclar[0]?.kod).toBe('KRM-0001');
    const { data } = await api.GET('/crm/ara', { params: { query: { q: 'akın', tur: 'aday' } } });
    expect(data?.toplam).toBe(35);
    expect(data?.sonuclar[0]?.aciklama).toMatch(/^Dükkân 0, .*, sorumlusu Seda Özdemir$/);
    expect((await ara('ADY-0001'))?.sonuclar[0]?.aciklama).not.toContain('sorumlusu');
  });

  it('son bakılanları kullanıcıya göre saklar ve göremediği kaydı yazmaz', async () => {
    const bak = (kayit_kodu: string) =>
      api.POST('/crm/son-bakilanlar', { body: { kayit_turu: 'aday', kayit_kodu } });
    const son = async () => (await api.GET('/crm/son-bakilanlar')).data?.kayitlar.map((k) => k.kod);
    ornekRolSec('ortak');
    await bak('ADY-0001');
    await bak('ADY-0002');
    await bak('ADY-0001');
    expect(await son()).toEqual(['ADY-0001', 'ADY-0002']);
    await expect(bak('ADY-0008')).rejects.toMatchObject({ durum: 404 });
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    if (aday) aday.sahip_kodu = 'istoc-cozum-03';
    expect(await son()).toEqual(['ADY-0002']);
    ornekRolSec('sahip');
    expect(await son()).toEqual([]);
  });

  it('iki harften kısa aramayı reddeder', async () => {
    let durum: number | undefined;
    try {
      await ara('a');
    } catch (hata) {
      durum = hata instanceof ApiHatasi ? hata.durum : -1;
    }
    expect(durum).toBe(400);
  });
});
