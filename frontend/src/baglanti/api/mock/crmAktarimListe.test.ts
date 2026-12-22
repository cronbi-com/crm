// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı kişileri ve kurumları da dosyadan ekler. Dosya CSV metni ya da Excel'den
 * çevrilmiş satır listesi olarak gelir. Sunucu her satırı doğrular ve benzer kaydı eklemez.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Istek = Sema<'CrmIceAktarmaIstegi'>;

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const onizle = (body: Istek) => api.POST('/crm/ice-aktar/onizle', { body });
const aktar = (body: Istek) => api.POST('/crm/ice-aktar', { body });
const kisiler = async () => (await api.GET('/crm/kisiler')).data?.kisiler ?? [];
const kurumlar = async () => (await api.GET('/crm/kurumlar')).data?.kurumlar ?? [];
const dosyaHatasi = async (body: Istek) => {
  const h = await hataAl(onizle(body));
  return [h.durum, h.kod, h.mesaj];
};

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM içe aktarma: satır listesi (Excel)', () => {
  const satirlar = [
    ['Ad', 'Kurum', 'Telefon', 'E-posta'],
    ['Deniz Aktaş', 'Aktaş Züccaciye', '', 'deniz@aktas.test'],
    ['Ayşe Korkmaz', 'Korkmaz Züccaciye', '', 'aday01@ornek.test'],
    ['', '', '', ''],
  ];

  it('satır listesi CSV ile aynı sonucu verir', async () => {
    ornekRolSec('ortak');
    const csv = satirlar.map((s) => s.join(';')).join('\r\n');
    const liste = (await onizle({ satirlar, kaynak: 'fuar' })).data;
    const metin = (await onizle({ csv, kaynak: 'fuar' })).data;
    expect(liste).toEqual(metin);
    expect(liste?.satirlar.map((s) => [s.sira, s.ozet, s.durum])).toEqual([
      [1, 'Deniz Aktaş, Aktaş Züccaciye', 'yeni'],
      [2, 'Ayşe Korkmaz, Korkmaz Züccaciye', 'mukerrer'],
    ]);
    expect(liste?.cumle).toBe('1 aday eklenecek. 1 satır eklenmeyecek.');
  });

  it('satır listesiyle aday ekler, liste verilmezse aday sayılır', async () => {
    ornekRolSec('ortak');
    const sonuc = await aktar({ satirlar, kaynak: 'fuar' });
    expect(sonuc.response.status).toBe(201);
    expect(sonuc.data?.cumle).toBe('1 adayı eklediniz. 1 satır eklenmedi.');
    expect((await api.GET('/crm/adaylar')).data?.adaylar).toHaveLength(8);
  });

  it('dosyasız, bozuk ve çok uzun isteği reddeder', async () => {
    ornekRolSec('ortak');
    expect(await dosyaHatasi({ kaynak: 'fuar' })).toEqual([
      400,
      'dosya-gecersiz',
      'Dosyanın satırlarını gönderin.',
    ]);
    expect(
      await dosyaHatasi({ satirlar: [['Ad', 5 as unknown as string]], kaynak: 'fuar' }),
    ).toEqual([400, 'dosya-gecersiz', 'Dosyanın her hücresi metin olmalı.']);
    expect(
      await dosyaHatasi({
        satirlar: [
          ['Ad', 'Kurum'],
          ['A', 'x'.repeat(501)],
        ],
        kaynak: 'fuar',
      }),
    ).toEqual([400, 'dosya-gecersiz', 'Bir hücre en çok 500 harf olabilir.']);
    expect(
      await dosyaHatasi({ satirlar: [Array.from({ length: 51 }, () => 'Ad')], kaynak: 'fuar' }),
    ).toEqual([400, 'dosya-gecersiz', 'Dosya en çok 50 sütun olabilir.']);
    const uzun = [['Ad', 'Kurum'], ...Array.from({ length: 501 }, (_, i) => [`Kişi ${i}`, 'K'])];
    expect(await dosyaHatasi({ satirlar: uzun, kaynak: 'fuar' })).toEqual([
      400,
      'dosya-gecersiz',
      'Dosya en çok 500 satır olabilir.',
    ]);
    expect(await dosyaHatasi({ satirlar, kaynak: 'fuar', liste: 'firsat' as 'aday' })).toEqual([
      400,
      'liste-gecersiz',
      'Liste aday, kisi ya da kurum olmalı.',
    ]);
  });
});

describe('CRM içe aktarma: kurumlar', () => {
  const satirlar = [
    ['Ad', 'Sektör', 'Şehir'],
    ['Aktaş Züccaciye', 'Züccaciye', 'İstanbul'],
    ['akın mobilya', 'Mobilya', 'Bursa'],
    ['Eksik Kurum', '', 'Ankara'],
    ['AKTAŞ ZÜCCACİYE', 'Züccaciye', 'İzmir'],
  ];

  it('kurum dosyasını denetler: yeni, benzeri olan ve hatalı satırı ayırır', async () => {
    ornekRolSec('ortak');
    const { data } = await onizle({ liste: 'kurum', satirlar });
    expect(data?.satirlar.map((s) => [s.sira, s.ozet, s.durum, s.cumle])).toEqual([
      [1, 'Aktaş Züccaciye, Züccaciye, İstanbul', 'yeni', 'Bu kurum eklenecek.'],
      [2, 'akın mobilya, Mobilya, Bursa', 'mukerrer', 'Benzer bir kayıt zaten var.'],
      [3, 'Eksik Kurum, Ankara', 'hatali', 'Sektör alanını doldurun.'],
      [4, 'AKTAŞ ZÜCCACİYE, Züccaciye, İzmir', 'mukerrer', 'Bu satır dosyada iki kez var.'],
    ]);
    expect(data).toMatchObject({ yeni_sayisi: 1, mukerrer_sayisi: 2, hatali_sayisi: 1 });
    expect(data?.cumle).toBe('1 kurum eklenecek. 3 satır eklenmeyecek.');
    expect(await kurumlar()).toHaveLength(4);
  });

  it('yeni kurumu ekler, ekleyen ortak satış temsilcisi olur', async () => {
    ornekRolSec('ortak');
    const sonuc = await aktar({ liste: 'kurum', satirlar });
    expect(sonuc.response.status).toBe(201);
    expect(sonuc.data).toEqual({
      eklenen_sayisi: 1,
      atlanan_sayisi: 3,
      cumle: '1 kurumu eklediniz. 3 satır eklenmedi.',
    });
    const liste = await kurumlar();
    expect(liste).toHaveLength(5);
    expect(liste.find((k) => k.ad === 'Aktaş Züccaciye')).toMatchObject({
      sektor: 'Züccaciye',
      sehir: 'İstanbul',
      kisi_sayisi: 0,
    });
    // Başka ortak yeni kurumu görmez.
    ornekRolSec('ag-lideri');
    expect((await kurumlar()).some((k) => k.ad === 'Aktaş Züccaciye')).toBe(false);
  });

  it('kurum dosyası CSV olarak da okunur, kaynak istemez', async () => {
    ornekRolSec('ortak');
    const csv = 'Kurum;Sektor;Sehir\r\nYeni Ticaret;Ticaret;Adana\r\n';
    expect((await onizle({ liste: 'kurum', csv })).data?.yeni_sayisi).toBe(1);
  });

  it('başlığı eksik ve boş kurum dosyasını reddeder', async () => {
    ornekRolSec('ortak');
    expect(
      await dosyaHatasi({
        liste: 'kurum',
        satirlar: [
          ['Ad', 'Şehir'],
          ['A', 'B'],
        ],
      }),
    ).toEqual([
      400,
      'dosya-gecersiz',
      'Dosyanın ilk satırında "Ad", "Sektör" ve "Şehir" başlıkları olmalı.',
    ]);
    expect(await dosyaHatasi({ liste: 'kurum', satirlar: [['Ad', 'Sektör', 'Şehir']] })).toEqual([
      400,
      'dosya-gecersiz',
      'Dosyada kurum satırı yok.',
    ]);
  });
});

describe('CRM içe aktarma: kişiler', () => {
  const satirlar = [
    ['Ad', 'Kurum', 'Görevi', 'Telefon', 'E-posta'],
    ['Deniz Aktaş', 'Akın Mobilya', 'Satın alma uzmanı', '+90 555 111 22 33', 'deniz@akin.test'],
    ['Kurumsuz Kişi', '', '', '', 'kurumsuz@ornek.test'],
    ['Selin Akın', 'Akın Mobilya', '', '', ''],
    ['Başka Biri', '', '', '', 'KISI01@ornek.test'],
    ['Yabancı Kurumlu', 'Olmayan Kurum', '', '', ''],
    ['', 'Akın Mobilya', '', '', ''],
    ['Bozuk Posta', '', '', '', 'adres-degil'],
    ['Deniz Aktaş 2', '', '', '', 'deniz@akin.test'],
  ];

  it('kişi dosyasını denetler: her satırın sonucunu cümleyle söyler', async () => {
    ornekRolSec('ortak');
    const { data } = await onizle({ liste: 'kisi', satirlar });
    expect(data?.satirlar.map((s) => [s.sira, s.ozet, s.durum, s.cumle])).toEqual([
      [1, 'Deniz Aktaş, Akın Mobilya', 'yeni', 'Bu kişi eklenecek.'],
      [2, 'Kurumsuz Kişi', 'yeni', 'Bu kişi eklenecek.'],
      [3, 'Selin Akın, Akın Mobilya', 'mukerrer', 'Benzer bir kayıt zaten var.'],
      [4, 'Başka Biri', 'mukerrer', 'Benzer bir kayıt zaten var.'],
      [
        5,
        'Yabancı Kurumlu, Olmayan Kurum',
        'hatali',
        '“Olmayan Kurum” adlı kurum kayıtlı değil. Önce kurumu ekleyin.',
      ],
      [6, 'Akın Mobilya', 'hatali', 'Ad ve soyad alanını doldurun.'],
      [7, 'Bozuk Posta', 'hatali', 'E-posta alanını düzeltin.'],
      [8, 'Deniz Aktaş 2', 'mukerrer', 'Bu satır dosyada iki kez var.'],
    ]);
    expect(data).toMatchObject({ yeni_sayisi: 2, mukerrer_sayisi: 3, hatali_sayisi: 3 });
    expect(data?.cumle).toBe('2 kişi eklenecek. 6 satır eklenmeyecek.');
    expect(data?.satirlar[0]).toMatchObject({
      ad: 'Deniz Aktaş',
      kurum_adi: 'Akın Mobilya',
      telefon: '+90 555 111 22 33',
      eposta: 'deniz@akin.test',
    });
    expect(await kisiler()).toHaveLength(6);
  });

  it('yeni kişileri ekler ve kurumuna bağlar', async () => {
    ornekRolSec('ortak');
    const sonuc = await aktar({ liste: 'kisi', satirlar });
    expect(sonuc.data).toEqual({
      eklenen_sayisi: 2,
      atlanan_sayisi: 6,
      cumle: '2 kişiyi eklediniz. 6 satır eklenmedi.',
    });
    const liste = await kisiler();
    expect(liste).toHaveLength(8);
    expect(liste.find((k) => k.ad === 'Deniz Aktaş')).toMatchObject({
      kurum_kodu: 'KRM-0001',
      kurum_adi: 'Akın Mobilya',
      unvan: 'Satın alma uzmanı',
      telefon: '+90 555 111 22 33',
      eposta: 'deniz@akin.test',
    });
    expect(liste.find((k) => k.ad === 'Kurumsuz Kişi')).toMatchObject({ kurum_kodu: null });
    const kurum = await api.GET('/crm/kurumlar/{kod}', { params: { path: { kod: 'KRM-0001' } } });
    expect(kurum.data?.kisiler.some((k) => k.ad === 'Deniz Aktaş')).toBe(true);
  });

  it('başlığı eksik ve boş kişi dosyasını reddeder', async () => {
    ornekRolSec('ortak');
    expect(await dosyaHatasi({ liste: 'kisi', csv: 'İsim;Şirket\r\nA;B' })).toEqual([
      400,
      'dosya-gecersiz',
      'Dosyanın ilk satırında "Ad" başlığı olmalı.',
    ]);
    expect(await dosyaHatasi({ liste: 'kisi', csv: 'Ad;Kurum\r\n' })).toEqual([
      400,
      'dosya-gecersiz',
      'Dosyada kişi satırı yok.',
    ]);
  });
});

describe('CRM içe aktarma: kişi ve kurumda satış temsilcisi ve izin', () => {
  const kurumSatirlari = [
    ['Ad', 'Sektör', 'Şehir'],
    ['Yeni Ticaret', 'Ticaret', 'Adana'],
  ];
  const kisiSatirlari = [
    ['Ad', 'Kurum'],
    ['Yeni Kişi', 'Akın Mobilya'],
  ];

  it('personel önizlemeyi temsilci seçmeden görür, eklemek için temsilci seçer', async () => {
    ornekRolSec('operasyon');
    for (const [liste, satirlar] of [
      ['kurum', kurumSatirlari],
      ['kisi', kisiSatirlari],
    ] as const) {
      expect((await onizle({ liste, satirlar })).response.status).toBe(200);
      const h = await hataAl(aktar({ liste, satirlar }));
      expect([h.durum, h.kod, h.mesaj]).toEqual([
        400,
        'dosya-gecersiz',
        'Satış temsilcisini seçin.',
      ]);
    }
    await aktar({ liste: 'kurum', satirlar: kurumSatirlari, sahip_kodu: 'istoc-cozum-05' });
    await aktar({ liste: 'kisi', satirlar: kisiSatirlari, sahip_kodu: 'istoc-cozum-05' });
    ornekRolSec('ortak');
    expect((await kurumlar()).some((k) => k.ad === 'Yeni Ticaret')).toBe(true);
    expect((await kisiler()).find((k) => k.ad === 'Yeni Kişi')?.kurum_kodu).toBe('KRM-0001');
  });

  it('kişinin kurumu seçilen temsilcinin kurumlarında aranır', async () => {
    ornekRolSec('sahip');
    // Akın Mobilya başka ortağın kurumudur. Bu temsilci için kayıtlı değildir.
    const { data } = await onizle({
      liste: 'kisi',
      satirlar: kisiSatirlari,
      sahip_kodu: 'istoc-cozum-03',
    });
    expect(data?.satirlar[0]).toMatchObject({
      durum: 'hatali',
      cumle: '“Akın Mobilya” adlı kurum kayıtlı değil. Önce kurumu ekleyin.',
    });
  });

  it('muhasebe kişi ve kurum ekleyemez', async () => {
    ornekRolSec('muhasebe');
    const h = await hataAl(aktar({ liste: 'kurum', satirlar: kurumSatirlari }));
    expect([h.durum, h.kod]).toEqual([403, 'salt-okur']);
  });

  it('içe aktarma denetim kaydına yazılır', async () => {
    ornekRolSec('ortak');
    await aktar({ liste: 'kurum', satirlar: kurumSatirlari });
    await aktar({ liste: 'kisi', satirlar: kisiSatirlari });
    ornekRolSec('sahip');
    const { data } = await api.GET('/crm/denetim-kaydi', {
      params: { query: { eylem: 'ice-aktarma' } },
    });
    const cumleler = (data?.kayitlar ?? []).map((k) => k.cumle);
    expect(cumleler.some((c) => c.endsWith('dosyadan 1 kurum ekledi.'))).toBe(true);
    expect(cumleler.some((c) => c.endsWith('dosyadan 1 kişi ekledi.'))).toBe(true);
  });

  it('ice-aktar-kayit formu yalnız personele satış temsilcisini sorar', async () => {
    type Sema = { required: string[]; properties: Record<string, unknown> };
    const sema = async () =>
      (await api.GET('/crm/sema/{form}', { params: { path: { form: 'ice-aktar-kayit' } } })).data
        ?.sema as Sema;
    ornekRolSec('ortak');
    expect(await sema()).toEqual({ type: 'object', required: [], properties: {} });
    ornekRolSec('sahip');
    const personel = await sema();
    expect(personel.required).toEqual(['sahip_kodu']);
    expect(Object.keys(personel.properties)).toEqual(['sahip_kodu']);
  });
});
