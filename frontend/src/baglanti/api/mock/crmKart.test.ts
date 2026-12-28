// @vitest-environment node
/** Kabul cümlesi: Üç kart bir aday ve üç kişi açar. Kartlar dönüşen ve birleşen kayıtta kalır. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { istekleriSifirla } from './crmTekrar';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const ADAY = 'ADY-0002';
const FOTO = [0xff, 0xd8, 0xff, 0xe0];
type Tur = 'aday' | 'firsat' | 'kisi' | 'kurum';

interface Kart {
  isaret?: boolean;
  icerik?: number[];
  kimlik?: string;
  yuz?: 'on' | 'arka';
  kisi?: string;
}

async function ekle(
  { isaret = true, icerik = FOTO, kimlik, yuz = 'on', kisi }: Kart = {},
  tur: Tur = 'aday',
  kod = ADAY,
) {
  const { data } = await api.POST('/crm/ekler', {
    body: { kayit_turu: tur, kayit_kodu: kod, dosya: '' },
    bodySerializer: () => {
      const form = new FormData();
      form.append('kayit_turu', tur);
      form.append('kayit_kodu', kod);
      if (isaret) form.append('kartvizit', 'true');
      if (kimlik) form.append('kart_kimligi', kimlik);
      if (kisi) form.append('kart_kisisi', kisi);
      form.append('kart_yuzu', yuz);
      form.append('dosya', new File([new Uint8Array(icerik)], 'kartvizit.jpg'));
      return form;
    },
  });
  return data?.kod ?? '';
}
const ayrinti = async (kod = ADAY) =>
  (await api.GET('/crm/adaylar/{kod}', { params: { path: { kod } } })).data;
const kartlar = async (kod = ADAY) => (await ayrinti(kod))?.aday.kartvizitler ?? [];
const kisiEkle = async (ad: string, kart_kimligi?: string, telefon?: string) =>
  (
    await api.POST('/crm/kayit-kisileri', {
      body: {
        kayit_turu: 'aday',
        kayit_kodu: ADAY,
        alanlar: { ad, ...(telefon ? { telefon } : {}) },
        ...(kart_kimligi ? { kart_kimligi } : {}),
      },
    })
  ).data;
const anaYap = (body: { kart_kimligi?: string; kisi_kodu?: string }) =>
  api.POST('/crm/adaylar/{kod}/ana-kisi', { params: { path: { kod: ADAY } }, body });
const sil = (kod: string) => api.DELETE('/crm/ekler/{kod}', { params: { path: { kod } } });
const bagli = (tur: Tur, kod: string) =>
  crmDeposu().ekler.filter((e) => e.kart && e.kayit_turu === tur && e.kayit_kodu === kod);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => ornekRolSec('ortak'));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  istekleriSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: kartvizit fotoğrafı', () => {
  it('aynı adlı dosya kart sayılmaz, bir kartın iki yüzü birlikte durur', async () => {
    await ekle({ isaret: false });
    expect(await kartlar()).toEqual([]);
    const arka = await ekle({ kimlik: 'kart-bir-01', yuz: 'arka', kisi: 'ana' });
    const on = await ekle({ kimlik: 'kart-bir-01' });
    await ekle({ kimlik: 'kart-iki-01' });
    const [bir, iki] = await kartlar();
    expect(bir).toMatchObject({
      kisi: { kod: null, ana: true },
      yuzler: [
        { kod: on, yuz: 'on' },
        { kod: arka, yuz: 'arka' },
      ],
    });
    expect(iki?.kisi).toBeNull();
    // Dolu yüze gelen fotoğraf eskisinin yerine geçer.
    const yeni = await ekle({ kimlik: 'kart-bir-01' });
    expect((await kartlar())[0]?.yuzler[0]?.kod).toBe(yeni);
    await expect(ekle({ kimlik: 'kart-bir-01' }, 'aday', 'ADY-0004')).rejects.toMatchObject({
      durum: 409,
    });
  });

  it('kişi ekler, aynı kişiyi ikinci kez açmaz ve ana kişiyi değiştirir', async () => {
    const telefon = '+90 555 010 77 01';
    await ekle({ kimlik: 'kart-ana-01', kisi: 'ana' });
    await ekle({ kimlik: 'kart-ela-01' });
    const ela = await kisiEkle('Ela Kartlı', 'kart-ela-01', telefon);
    expect(ela).toMatchObject({ yeni: true, kisi: { ad: 'Ela Kartlı', ana: false } });
    expect(await kisiEkle('Ela Kartli', undefined, telefon)).toMatchObject({
      yeni: false,
      kisi: { kod: ela?.kisi.kod },
    });
    const once = await ayrinti();
    const eskiAna = once?.aday.ad ?? '';
    expect(once?.kisiler.map((k) => k.ad)).toEqual([eskiAna, 'Ela Kartlı']);
    expect(once?.aday.kartvizitler[1]?.kisi?.kod).toBe(ela?.kisi.kod);

    await anaYap({ kart_kimligi: 'kart-ela-01' });
    const sonra = await ayrinti();
    expect(sonra?.aday).toMatchObject({ ad: 'Ela Kartlı', telefon });
    expect(sonra?.kisiler.map((k) => [k.ad, k.ana])).toEqual([
      ['Ela Kartlı', true],
      [eskiAna, false],
    ]);
    expect(sonra?.aday.kartvizitler.map((k) => k.kisi?.ad)).toEqual([eskiAna, 'Ela Kartlı']);
    // Telefonu da e-postası da olmayan kişi ana kişi olamaz.
    const efe = await kisiEkle('Efe Kartlı');
    await expect(anaYap({ kisi_kodu: efe?.kisi.kod ?? '' })).rejects.toMatchObject({
      kod: 'iletisim-eksik',
    });
  });

  it('fotoğraf olmayan dosyayı geri çevirir', async () => {
    const hata = await ekle({ icerik: [0x25, 0x50, 0x44, 0x46] }).catch((h: unknown) => h);
    expect(hata).toBeInstanceOf(ApiHatasi);
    expect(hata).toMatchObject({ durum: 400, kod: 'kart-gecersiz' });
  });

  it('dönüşen adayın kartı üç kayıtta da açılır ve hepsinden silinir', async () => {
    await ekle({ kimlik: 'kart-ana-01', kisi: 'ana' });
    await kisiEkle('Ela Kartlı');
    const data = await ayrinti();
    const sonuc = await api.POST('/crm/adaylar/{kod}/donustur', {
      params: { path: { kod: ADAY } },
      body: {
        surum: data?.aday.surum ?? '',
        alanlar: { firsat_adi: 'Kart Fırsatı', tutar: 1000, kurum_adi: 'Kart Firması' },
      },
    });
    const { firsat_kodu = '', kisi_kodu = '', kurum_kodu = '' } = sonuc.data ?? {};
    const say = () => [
      bagli('firsat', firsat_kodu).length,
      bagli('kisi', kisi_kodu).length,
      bagli('kurum', kurum_kodu).length,
    ];
    expect(say()).toEqual([1, 1, 1]);
    const firsat = await api.GET('/crm/firsatlar/{kod}', {
      params: { path: { kod: firsat_kodu } },
    });
    expect(firsat.data?.kisiler.map((k) => k.ana)).toEqual([true, false]);
    // Fırsata eklenen arka yüz adayda da görünür.
    await ekle({ kimlik: 'kart-ana-01', yuz: 'arka' }, 'firsat', firsat_kodu);
    expect(await kartlar()).toHaveLength(1);
    expect(say()).toEqual([2, 2, 2]);
    await ekle({}, 'kurum', kurum_kodu);
    expect(say()).toEqual([2, 2, 3]);
    await sil((await kartlar())[0]?.yuzler[0]?.kod ?? '');
    expect((await kartlar())[0]?.yuzler).toHaveLength(1);
    expect(say()).toEqual([1, 1, 2]);
  });

  it('birleşen adayın kartı kalan kayda geçer', async () => {
    const [ornek] = crmDeposu().adaylar.filter((a) => a.kod === ADAY);
    if (!ornek) throw new Error('örnek aday yok');
    crmDeposu().adaylar.push({ ...ornek, ozel: {}, kod: 'ADY-0901' });
    const kart = await ekle({}, 'aday', 'ADY-0901');
    await api.POST('/crm/birlestir', {
      body: { kayit_turu: 'aday', kaynak_kodu: 'ADY-0901', hedef_kodu: ADAY },
    });
    expect((await kartlar()).map((k) => k.yuzler[0]?.kod)).toEqual([kart]);
  });
});
