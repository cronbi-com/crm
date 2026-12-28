// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı listesini CSV dosyası olarak alır. Dosyada yalnız görebildiği kayıtlar olur.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const csv = async (tur: 'aday' | 'firsat' | 'kisi' | 'kurum') => {
  const yanit = await api.GET('/crm/disa-aktar', { params: { query: { tur } }, parseAs: 'text' });
  return { metin: yanit.data ?? '', baslik: yanit.response.headers };
};

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: dışa aktarma', () => {
  it('ortağa yalnız kendi adaylarını başlık satırıyla verir', async () => {
    ornekRolSec('ortak');
    const { metin, baslik } = await csv('aday');
    const satirlar = metin
      .replace(/^\ufeff/, '')
      .trim()
      .split('\r\n');
    // Dosya UTF-8 işaretiyle başlar. Metin okuması işareti attığı için baytlara bakılır.
    const ham = await api.GET('/crm/disa-aktar', {
      params: { query: { tur: 'aday' } },
      parseAs: 'arrayBuffer',
    });
    expect([...new Uint8Array(ham.data ?? new ArrayBuffer(0)).slice(0, 3)]).toEqual([
      0xef, 0xbb, 0xbf,
    ]);
    // Şirketin açık özel alanları da sütundur.
    expect(satirlar[0]).toBe(
      'Kod;Ad;Kurum;Telefon;E-posta;Durum;Sorumlu;Kayıt günü;Şehir;İlçe;İş merkezi;Çalışan sayısı;İlgilendiği paket',
    );
    expect(satirlar).toHaveLength(8);
    expect(satirlar.some((s) => s.startsWith('ADY-0008;'))).toBe(false);
    expect(baslik.get('content-type')).toContain('text/csv');
    expect(baslik.get('content-disposition')).toContain('adaylar.csv');
  });

  it('personele bütün kayıtları verir, fırsatta aşama adını ve tutarı yazar', async () => {
    ornekRolSec('sahip');
    expect((await csv('aday')).metin.trim().split('\r\n')).toHaveLength(13);
    const firsatlar = (await csv('firsat')).metin;
    expect(firsatlar).toContain('Kod;Ad;Kurum;Aşama;Tutar;Beklenen kapanış;Sorumlu');
    expect(firsatlar).toContain('FRS-0001;Akın Mobilya yıllık paket;Akın Mobilya;Teklif;96000;');
    expect((await csv('kisi')).metin).toContain('Kod;Ad;Unvan;Kurum;Telefon;E-posta');
    expect((await csv('kurum')).metin).toContain('Kod;Ad;Sektör;Şehir');
  });

  it('noktalı virgüllü hücreyi tırnaklar, formül gibi başlayan hücreyi etkisiz yapar', async () => {
    ornekRolSec('sahip');
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    if (aday) {
      aday.ad = '=TOPLA(A1;A2)';
      aday.kurum_adi = 'Korkmaz; "Züccaciye"';
    }
    const { metin } = await csv('aday');
    expect(metin).toContain(`ADY-0001;"'=TOPLA(A1;A2)";"Korkmaz; ""Züccaciye""";`);
  });

  it('tanımadığı listeyi reddeder', async () => {
    let durum: number | undefined;
    try {
      await api.GET('/crm/disa-aktar', { params: { query: { tur: 'gorev' as 'aday' } } });
    } catch (hata) {
      durum = hata instanceof ApiHatasi ? hata.durum : -1;
    }
    expect(durum).toBe(400);
  });
});

describe('CRM örnek API: ana ve alt kurum', () => {
  const kurum = (kod: string) => api.GET('/crm/kurumlar/{kod}', { params: { path: { kod } } });
  const bagla = (kod: string, ust: string | null, surum: string) =>
    api.PATCH('/crm/kurumlar/{kod}', {
      params: { path: { kod } },
      body: { ust_kurum_kodu: ust, surum },
    });
  const durum = async (istek: Promise<unknown>) => {
    try {
      await istek;
      return 200;
    } catch (hata) {
      return hata instanceof ApiHatasi ? hata.durum : -1;
    }
  };

  it('kurumu üst kuruma bağlar, üst kurum alt kurumunu gösterir', async () => {
    ornekRolSec('ortak');
    const ilk = (await kurum('KRM-0002')).data;
    expect(ilk?.kurum.ust_kurum_kodu).toBeNull();
    const sonra = (await bagla('KRM-0002', 'KRM-0001', ilk?.kurum.surum ?? '')).data;
    expect(sonra?.kurum).toMatchObject({
      ust_kurum_kodu: 'KRM-0001',
      ust_kurum_adi: 'Akın Mobilya',
    });
    const ust = (await kurum('KRM-0001')).data;
    expect(ust?.alt_kurumlar.map((k) => k.kod)).toContain('KRM-0002');
    const ayrilan = (await bagla('KRM-0002', null, sonra?.kurum.surum ?? '')).data;
    expect(ayrilan?.kurum.ust_kurum_kodu).toBeNull();
  });

  it('kurumu kendisine, alt kurumuna ve görülemeyen kuruma bağlamaz', async () => {
    ornekRolSec('ortak');
    const a = (await kurum('KRM-0001')).data?.kurum.surum ?? '';
    const b = (await kurum('KRM-0002')).data?.kurum.surum ?? '';
    expect(await durum(bagla('KRM-0001', 'KRM-0001', a))).toBe(400);
    await bagla('KRM-0002', 'KRM-0001', b);
    expect(await durum(bagla('KRM-0001', 'KRM-0002', a))).toBe(409);
    expect(await durum(bagla('KRM-0001', 'KRM-0009', a))).toBe(400);
    expect(await durum(bagla('KRM-0009', null, '1'))).toBe(404);
    expect(await durum(bagla('KRM-0003', 'KRM-0001', 'eski'))).toBe(409);
  });
});

describe('CRM örnek API: içe aktarma', () => {
  const DOSYA = [
    'Ad;Kurum;Telefon;E-posta',
    'Deniz Aktaş;Aktaş Züccaciye;+90 555 111 22 33;deniz@aktas.test',
    '"Kaya, Murat";Kaya Hırdavat;;murat@kaya.test',
    'Ayşe Korkmaz;Korkmaz Züccaciye;;aday01@ornek.test',
    ';Adsız Kurum;;',
    'Bozuk Adres;Bozuk A.Ş.;;adres-degil',
    'Deniz Aktaş;Aktaş Züccaciye;;deniz@aktas.test',
  ].join('\r\n');
  const govde = { csv: `\ufeff${DOSYA}`, kaynak: 'fuar' as const };

  it('dosyayı denetler: yeni, benzeri olan ve hatalı satırı ayırır, kayıt eklemez', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/ice-aktar/onizle', { body: govde });
    expect(data?.satirlar.map((s) => [s.sira, s.durum])).toEqual([
      [1, 'yeni'],
      [2, 'yeni'],
      [3, 'mukerrer'],
      [4, 'hatali'],
      [5, 'hatali'],
      [6, 'mukerrer'],
    ]);
    expect(data?.satirlar[1]?.ad).toBe('Kaya, Murat');
    expect(data?.satirlar[3]?.cumle).toBe('Ad ve soyad alanını doldurun.');
    expect(data?.satirlar[5]?.cumle).toBe('Bu satır dosyada iki kez var.');
    expect(data).toMatchObject({ yeni_sayisi: 2, mukerrer_sayisi: 2, hatali_sayisi: 2 });
    expect(data?.cumle).toBe('2 aday eklenecek. 4 satır eklenmeyecek.');
    expect((await api.GET('/crm/adaylar')).data?.adaylar).toHaveLength(7);
  });

  it('yalnız yeni satırları ekler ve ekleyeni sorumlu yapar', async () => {
    ornekRolSec('ortak');
    const sonuc = await api.POST('/crm/ice-aktar', { body: govde });
    expect(sonuc.response.status).toBe(201);
    expect(sonuc.data).toEqual({
      eklenen_sayisi: 2,
      atlanan_sayisi: 4,
      cumle: '2 adayı eklediniz. 4 satır eklenmedi.',
    });
    const adaylar = (await api.GET('/crm/adaylar')).data?.adaylar ?? [];
    expect(adaylar).toHaveLength(9);
    const yeni = adaylar.find((a) => a.ad === 'Kaya, Murat');
    expect(yeni).toMatchObject({ kaynak: 'fuar', sahip_kodu: 'istoc-cozum-05', durum: 'yeni' });
  });

  it('başlığı eksik dosyayı ve tanımadığı kaynağı reddeder', async () => {
    ornekRolSec('ortak');
    const durum = async (body: { csv: string; kaynak: 'fuar' }) => {
      try {
        await api.POST('/crm/ice-aktar/onizle', { body });
        return 200;
      } catch (hata) {
        return hata instanceof ApiHatasi ? hata.durum : -1;
      }
    };
    expect(await durum({ csv: 'İsim;Şirket\r\nA;B', kaynak: 'fuar' })).toBe(400);
    expect(await durum({ csv: '', kaynak: 'fuar' })).toBe(400);
    expect(await durum({ csv: DOSYA, kaynak: 'baska' as 'fuar' })).toBe(400);
  });
});

describe('CRM içe aktarma: satış temsilcisi', () => {
  const csv = 'Ad;Kurum;Telefon;E-posta\nKartvizit Bir;Bir Ltd;;bir@ornek.test\n';

  it('personel önizlemeyi temsilci seçmeden görür, içe aktarmak için temsilci seçer', async () => {
    ornekRolSec('sahip');
    const onizleme = await api.POST('/crm/ice-aktar/onizle', { body: { csv, kaynak: 'fuar' } });
    expect(onizleme.data?.yeni_sayisi).toBe(1);
    const secmeden = await api
      .POST('/crm/ice-aktar', { body: { csv, kaynak: 'fuar' } })
      .then(() => null)
      .catch((hata: unknown) => (hata as { mesaj?: string }).mesaj);
    expect(secmeden).toBe('Satış temsilcisini seçin.');
    await api.POST('/crm/ice-aktar', {
      body: { csv, kaynak: 'fuar', sahip_kodu: 'istoc-cozum-05' },
    });
    const { data } = await api.GET('/crm/adaylar');
    const eklenen = data?.adaylar.find((a) => a.ad === 'Kartvizit Bir');
    expect(eklenen?.sahip_kodu).toBe('istoc-cozum-05');
  });
});
