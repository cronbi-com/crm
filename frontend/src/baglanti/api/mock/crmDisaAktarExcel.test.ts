// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı listesini Excel dosyası olarak da alır. Excel dosyası CSV dosyasıyla aynı
 * başlıkları ve aynı satırları aynı sırayla taşır. CSV'de düz sayı yazan değer sayı hücresidir.
 * Öteki bütün değerler metin hücresidir.
 */
import readXlsxFile from 'read-excel-file/universal-single-thread';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
type Tur = 'aday' | 'firsat' | 'kisi' | 'kurum';
type Hucre = string | number | boolean | Date | null;

const EXCEL_TURU = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

/** CSV metnini hücrelere böler. Tırnaklı hücreyi ve çift tırnağı tanır. */
function csvOku(metin: string): string[][] {
  const satirlar: string[][] = [];
  let satir: string[] = [];
  let hucre = '';
  let tirnakta = false;
  const ham = metin.replace(/^\ufeff/, '');
  for (let i = 0; i < ham.length; i += 1) {
    const harf = ham[i];
    if (tirnakta) {
      if (harf === '"' && ham[i + 1] === '"') {
        hucre += '"';
        i += 1;
      } else if (harf === '"') tirnakta = false;
      else hucre += harf;
    } else if (harf === '"') tirnakta = true;
    else if (harf === ';') {
      satir.push(hucre);
      hucre = '';
    } else if (harf === '\r' && ham[i + 1] === '\n') {
      i += 1;
      satir.push(hucre);
      satirlar.push(satir);
      satir = [];
      hucre = '';
    } else hucre += harf;
  }
  return satirlar;
}

const csv = async (tur: Tur) =>
  csvOku(
    (await api.GET('/crm/disa-aktar', { params: { query: { tur } }, parseAs: 'text' })).data ?? '',
  );

async function excel(tur: Tur) {
  const yanit = await api.GET('/crm/disa-aktar', {
    params: { query: { tur, bicim: 'xlsx' } },
    parseAs: 'arrayBuffer',
  });
  const sayfalar = (await readXlsxFile(yanit.data ?? new ArrayBuffer(0))) as {
    sheet: string;
    data: Hucre[][];
  }[];
  return { sayfalar, baslik: yanit.response.headers };
}

/** Excel hücresinin CSV'deki karşılığı. Sayı düz yazılır, boş hücre boş metindir. */
const csvMetni = (hucre: Hucre) => (hucre === null ? '' : String(hucre));

const ozelAlanEkle = (alanlar: Record<string, unknown>) =>
  api.POST('/crm/ozel-alanlar', { body: { alanlar } });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: Excel dosyası olarak dışa aktarma', () => {
  it.each<[Tur, string, string]>([
    ['aday', 'adaylar.xlsx', 'Adaylar'],
    ['firsat', 'firsatlar.xlsx', 'Fırsatlar'],
    ['kisi', 'kisiler.xlsx', 'Kişiler'],
    ['kurum', 'kurumlar.xlsx', 'Kurumlar'],
  ])(
    '%s listesi %s adıyla, tek sayfayla ve CSV ile aynı satırlarla gelir',
    async (tur, dosya, sayfa) => {
      ornekRolSec('ortak');
      const beklenen = await csv(tur);
      const { sayfalar, baslik } = await excel(tur);
      expect(baslik.get('content-type')).toBe(EXCEL_TURU);
      expect(baslik.get('content-disposition')).toBe(`attachment; filename="${dosya}"`);
      expect(sayfalar.map((s) => s.sheet)).toEqual([sayfa]);
      const satirlar = sayfalar[0]?.data ?? [];
      // İlk satır CSV'nin başlık hücreleridir, aynı sırayla. Başlık metin hücresidir.
      expect(satirlar[0]).toEqual(beklenen[0]);
      expect(beklenen.length).toBeGreaterThan(1);
      expect(satirlar.map((satir) => satir.map(csvMetni))).toEqual(beklenen);
    },
  );

  it('CSV düz sayı yazıyorsa hücre sayıdır, öteki bütün değerler metindir', async () => {
    await ozelAlanEkle({ etiket: 'Sözleşme günü', tur: 'tarih' });
    await ozelAlanEkle({ etiket: 'Bülten istiyor', tur: 'evet-hayir' });
    Object.assign(crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002')?.ozel ?? {}, {
      calisan_sayisi: 12.5,
      ilgilendigi_paket: 'magaza',
      sozlesme_gunu: '2026-12-01',
      bulten_istiyor: true,
    });
    const adaylar = (await excel('aday')).sayfalar[0]?.data ?? [];
    const basliklar = adaylar[0] as string[];
    const sutun = (ad: string) => basliklar.indexOf(ad);
    const mehmet = adaylar.find((s) => s[0] === 'ADY-0002') ?? [];
    expect(basliklar.slice(-4)).toEqual([
      'Çalışan sayısı',
      'İlgilendiği paket',
      'Sözleşme günü',
      'Bülten istiyor',
    ]);
    // Özel sayı alanı sayı hücresidir. Seçim, tarih ve evet ya da hayır metin hücresidir.
    expect(mehmet[sutun('Çalışan sayısı')]).toBe(12.5);
    expect(mehmet[sutun('İlgilendiği paket')]).toBe('Mağaza');
    expect(mehmet[sutun('Sözleşme günü')]).toBe('2026-12-01');
    expect(mehmet[sutun('Bülten istiyor')]).toBe('Evet');
    // Kayıt günü ve telefon da metindir. Değeri olmayan hücre boştur.
    expect(mehmet[sutun('Kayıt günü')]).toBe('2026-11-05');
    expect(typeof mehmet[sutun('Telefon')]).toBe('string');
    const ayse = adaylar.find((s) => s[0] === 'ADY-0001') ?? [];
    expect(ayse[sutun('Çalışan sayısı')]).toBeNull();
    expect(ayse[sutun('Sözleşme günü')]).toBeNull();

    const firsatlar = (await excel('firsat')).sayfalar[0]?.data ?? [];
    const tutar = (firsatlar[0] as string[]).indexOf('Tutar');
    const kapanis = (firsatlar[0] as string[]).indexOf('Beklenen kapanış');
    expect(firsatlar.find((s) => s[0] === 'FRS-0001')?.[tutar]).toBe(96000);
    expect(firsatlar.find((s) => s[0] === 'FRS-0004')?.[tutar]).toBe(18750.5);
    expect(firsatlar.find((s) => s[0] === 'FRS-0001')?.[kapanis]).toBe('2026-11-30');
    expect(firsatlar.find((s) => s[0] === 'FRS-0010')?.[kapanis]).toBeNull();
  });

  it('formül gibi başlayan hücre Excel dosyasında da kesme işaretiyle başlar', async () => {
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    if (aday) {
      aday.ad = '=TOPLA(A1;A2)';
      aday.kurum_adi = 'Korkmaz; "Züccaciye"';
    }
    const satir = (await excel('aday')).sayfalar[0]?.data.find((s) => s[0] === 'ADY-0001') ?? [];
    expect(satir.slice(1, 3)).toEqual([`'=TOPLA(A1;A2)`, 'Korkmaz; "Züccaciye"']);
    expect((await csv('aday')).find((s) => s[0] === 'ADY-0001')?.slice(1, 3)).toEqual(
      satir.slice(1, 3),
    );
  });

  it('kapsam ve denetim kaydı CSV ile aynıdır', async () => {
    ornekRolSec('ortak');
    const ortak = (await excel('aday')).sayfalar[0]?.data ?? [];
    expect(ortak).toHaveLength(8);
    expect(ortak.some((s) => s[0] === 'ADY-0008')).toBe(false);
    ornekRolSec('muhasebe');
    expect((await excel('aday')).sayfalar[0]?.data).toHaveLength(13);
    ornekRolSec('sahip');
    const { data } = await api.GET('/crm/denetim-kaydi', {
      params: { query: { eylem: 'disa-aktarma' } },
    });
    expect(data?.kayitlar.map((k) => k.cumle)).toEqual([
      'Elif Aksoy aday listesini dışa aktardı.',
      'Seda Özdemir aday listesini dışa aktardı.',
    ]);
  });

  it('biçim verilmezse ve csv verilirse aynı CSV dosyası gelir, tanınmayan biçim 400 döner', async () => {
    const bayt = async (bicim?: 'csv') => {
      const yanit = await api.GET('/crm/disa-aktar', {
        params: { query: { tur: 'kurum', ...(bicim ? { bicim } : {}) } },
        parseAs: 'arrayBuffer',
      });
      return {
        govde: [...new Uint8Array(yanit.data ?? new ArrayBuffer(0))],
        tur: yanit.response.headers.get('content-type'),
        ad: yanit.response.headers.get('content-disposition'),
      };
    };
    const varsayilan = await bayt();
    expect(await bayt('csv')).toEqual(varsayilan);
    expect(varsayilan.govde.slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
    expect(varsayilan.tur).toContain('text/csv');
    expect(varsayilan.ad).toBe('attachment; filename="kurumlar.csv"');
    const hata = await hataAl(
      api.GET('/crm/disa-aktar', { params: { query: { tur: 'kurum', bicim: 'pdf' as 'csv' } } }),
    );
    expect([hata.durum, hata.kod, hata.message]).toEqual([
      400,
      'bicim-gecersiz',
      'Dosya biçimini listeden seçin.',
    ]);
    // Liste tanınmıyorsa eski hata döner.
    const liste = await hataAl(
      api.GET('/crm/disa-aktar', {
        params: { query: { tur: 'gorev' as 'aday', bicim: 'xlsx' } },
      }),
    );
    expect([liste.durum, liste.kod]).toEqual([400, 'liste-gecersiz']);
  });
});
