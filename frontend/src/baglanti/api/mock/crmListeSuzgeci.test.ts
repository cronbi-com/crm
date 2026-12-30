// @vitest-environment node
/**
 * Kabul cümlesi: Altı CRM listesi koşullu filtre ve sütun sıralaması kabul eder. Kurallar sunucudaki
 * `crm/test_liste_suzgeci.py` dosyasıyla aynıdır. Geçersiz filtre 400 ve yalın bir cümle verir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  kosulUzunMu,
  trSirala,
  type ListeAdi,
  type ListeAlani,
  type ListeKosulu,
  type ListeKurali,
} from '../crmListeIslemleri';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { donemAraligi, kosulOku, sirala, siralaOku, uyar } from './crmListeSuzgeci';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const BUGUN = '2026-12-25';
const alan = (ad: string, tur: ListeAlani['tur'], kodlar: string[] = []): ListeAlani => ({
  alan: ad,
  ad,
  tur,
  secenekler: kodlar.map((kod) => ({ kod, ad: kod })),
  varsayilan: true,
  ozel: false,
});
const ALANLAR = [
  alan('ad', 'metin'),
  alan('tutar', 'tutar'),
  alan('gun', 'tarih'),
  alan('durum', 'secim', ['yeni', 'eski']),
  alan('ozel.vip', 'evet-hayir'),
];
const SATIRLAR = [
  {
    kod: '1',
    ad: 'Çınar Isı',
    tutar: 100,
    gun: '2026-12-25',
    durum: 'yeni',
    'ozel.vip': true,
  },
  {
    kod: '2',
    ad: 'Can İnşaat',
    tutar: 0,
    gun: '2026-12-21',
    durum: 'eski',
    'ozel.vip': false,
  },
  { kod: '3', ad: 'Deniz', tutar: null, gun: null, durum: null, 'ozel.vip': null },
  { kod: '4', ad: '', tutar: 2500.5, gun: '2027-01-04T10:00:00+03:00', durum: 'yeni' },
];
type Kural = [alan: string, islem: ListeKurali['islem'], deger?: unknown];
const kural = ([ad, islem, deger]: Kural) => ({
  alan: ad,
  islem,
  ...(deger === undefined ? {} : { deger }),
});
const oku = (kosul: unknown) => kosulOku(JSON.stringify(kosul), ALANLAR);
const bul = (kosul: ListeKosulu | null) =>
  SATIRLAR.filter((s) => uyar(kosul, s, ALANLAR, BUGUN))
    .map((s) => s.kod)
    .join('');

describe('koşullu filtre kuralları', () => {
  it.each<[Kural, string]>([
    [['ad', 'icerir', 'ısı'], '1'],
    [['ad', 'icerir', 'INŞ'], ''],
    [['ad', 'icerir', ' İNŞ '], '2'],
    [['ad', 'icermez', 'can'], '134'],
    [['ad', 'esit', 'deniz'], '3'],
    [['ad', 'esit-degil', 'deniz'], '124'],
    [['ad', 'baslar', 'ç'], '1'],
    [['ad', 'biter', 'at'], '2'],
    [['ad', 'bos'], '4'],
    [['ad', 'dolu'], '123'],
    [['tutar', 'esit', 0], '2'],
    [['tutar', 'esit-degil', 0], '134'],
    [['tutar', 'buyuk', 100], '4'],
    [['tutar', 'en-az', 100], '14'],
    [['tutar', 'kucuk', 100], '2'],
    [['tutar', 'en-cok', 100], '12'],
    [['tutar', 'arasinda', [0, 100]], '12'],
    [['tutar', 'bos'], '3'],
    [['gun', 'gunu', '2026-12-25'], '1'],
    [['gun', 'once', '2026-12-25'], '2'],
    [['gun', 'sonra', '2026-12-25'], '4'],
    [['gun', 'arasinda', ['2026-12-21', '2026-12-25']], '12'],
    [['gun', 'donem', 'bu-hafta'], '12'],
    [['gun', 'donem', 'gelecek-ay'], '4'],
    [['gun', 'son-gun', 5], '12'],
    [['gun', 'son-gun', 4], '1'],
    [['gun', 'gelecek-gun', 11], '14'],
    [['gun', 'gelecek-gun', 10], '1'],
    [['durum', 'biri', ['yeni']], '14'],
    [['durum', 'hicbiri', ['yeni']], '23'],
    [['durum', 'biri', ['kalkmis']], ''],
    [['ozel.vip', 'esit', true], '1'],
    [['ozel.vip', 'esit', false], '2'],
    [['ozel.vip', 'bos'], '34'],
  ])('%j koşulu %s kayıtlarını getirir', (k, beklenen) => {
    expect(bul(oku({ bag: 've', kurallar: [kural(k)] }))).toBe(beklenen);
  });

  it('dönem sınırları ay ve yıl değişiminde doğrudur', () => {
    expect(donemAraligi('gecen-ay', '2027-01-15')).toEqual(['2026-12-01', '2026-12-31']);
    expect(donemAraligi('gelecek-ay', '2026-12-31')).toEqual(['2027-01-01', '2027-01-31']);
    expect(donemAraligi('bu-ay', '2028-02-10')).toEqual(['2028-02-01', '2028-02-29']);
    expect(donemAraligi('bu-hafta', '2027-01-03')).toEqual(['2026-12-28', '2027-01-03']);
  });

  it('"ve", "veya" ve koşul grubu birlikte çalışır', () => {
    const yeni = kural(['durum', 'biri', ['yeni']]);
    const buyuk = kural(['tutar', 'buyuk', 100]);
    expect(bul(oku({ bag: 've', kurallar: [yeni, buyuk] }))).toBe('4');
    expect(bul(oku({ bag: 'veya', kurallar: [yeni, buyuk] }))).toBe('14');
    const grup = { bag: 'veya', kurallar: [kural(['ad', 'bos']), kural(['ad', 'baslar', 'ç'])] };
    const enCok = kural(['tutar', 'en-cok', 100]);
    expect(bul(oku({ bag: 've', kurallar: [enCok, grup] }))).toBe('1');
    expect(oku({ bag: 've', kurallar: [] })).toBeNull();
  });

  it.each([
    [{ bag: 'ya', kurallar: [] }, /okunamadı/],
    [{ bag: 've', kurallar: [{ bag: 've', kurallar: [] }] }, /okunamadı/],
    [{ bag: 've', kurallar: [kural(['yok', 'bos'])] }, /bu listede yok/],
    [{ bag: 've', kurallar: [kural(['ad', 'buyuk', 1])] }, /bu koşul kullanılamaz/],
    [{ bag: 've', kurallar: [kural(['tutar', 'arasinda', [5, 1]])] }, /değerini düzeltin/],
    [{ bag: 've', kurallar: [kural(['gun', 'gunu', '2026-02-30'])] }, /değerini düzeltin/],
    [{ bag: 've', kurallar: Array(21).fill(kural(['ad', 'dolu'])) }, /en çok 20 koşul/],
  ])('%j filtresi reddedilir', (kosul, cumle) => {
    expect(() => oku(kosul)).toThrow(cumle);
  });

  it('boş değer iki yönde de sondadır, seçim iş sırasıyla dizilir', () => {
    const dizi = (metin: string) =>
      sirala(SATIRLAR, siralaOku(metin, ALANLAR), ALANLAR)
        .map((s) => s.kod)
        .join('');
    expect(dizi('ad')).toBe('2134');
    expect(dizi('-ad')).toBe('3124');
    expect(dizi('tutar')).toBe('2143');
    expect(dizi('-tutar')).toBe('4123');
    expect(dizi('durum,-tutar')).toBe('4123');
    expect(() => siralaOku('yok', ALANLAR)).toThrow(/Sıralama okunamadı/);
    expect(() => siralaOku('ad,-ad', ALANLAR)).toThrow(/Sıralama okunamadı/);
  });
});

/** Cevap yoksa test açık bir hatayla durur. */
function dolu<T>(deger: T | null | undefined): T {
  if (deger === null || deger === undefined) throw new Error('Cevap boş geldi.');
  return deger;
}

const api = istemciOlustur('http://localhost/api/v1');
const kodlar = (liste: readonly { kod: string }[] | undefined) => (liste ?? []).map((k) => k.kod);
const metin = (...kurallar: Kural[]) =>
  JSON.stringify({ bag: 've', kurallar: kurallar.map(kural) });
interface Sorgu {
  kosul?: string;
  sirala?: string;
  sayfa?: number;
  sayfa_boyutu?: number;
}
const LISTELER: Record<ListeAdi, (query: Sorgu) => Promise<Record<string, unknown>[]>> = {
  aday: async (query) => dolu((await api.GET('/crm/adaylar', { params: { query } })).data).adaylar,
  firsat: async (query) =>
    dolu((await api.GET('/crm/firsatlar', { params: { query } })).data).firsatlar,
  kisi: async (query) => dolu((await api.GET('/crm/kisiler', { params: { query } })).data).kisiler,
  kurum: async (query) =>
    dolu((await api.GET('/crm/kurumlar', { params: { query } })).data).kurumlar,
  gorev: async (query) =>
    dolu((await api.GET('/crm/gorevler', { params: { query } })).data).gorevler,
  talep: async (query) =>
    dolu((await api.GET('/crm/destek/talepler', { params: { query } })).data).talepler,
};

describe('listelerin uçları', () => {
  beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
  afterEach(() => {
    crmSifirla();
    oturumDurumunuSifirla();
  });
  afterAll(() => sunucu.close());

  it.each(['aday', 'kisi'] as const)(
    '%s örneğinde bütün filtrelerin dolu değeri vardır',
    async (liste) => {
      ornekRolSec('sahip');
      const { data } = await api.GET('/crm/liste-ozeti', { params: { query: { liste } } });
      const alanlar = dolu(data).alanlar;
      expect(
        alanlar
          .filter((a) => a.kayit === a.bos || (!a.degerler.length && !a.dilimler.length))
          .map((a) => a.alan),
      ).toEqual([]);
      const turler = alanlar.find((a) => a.alan === 'telefon_turu')?.degerler.map((d) => d.kod);
      expect(turler).toEqual(expect.arrayContaining(['GSM', 'Sabit', 'Müşteri hizmetleri']));
      const taraflar = dolu(alanlar.find((a) => a.alan === 'taraf'));
      expect(taraflar.degerler.reduce((n, d) => n + d.sayi, 0)).toBeGreaterThan(taraflar.kayit);
    },
  );

  it.each(Object.keys(LISTELER) as ListeAdi[])(
    '%s listesi kendi alanlarını verir, her alanla sıralanır ve süzülür',
    async (liste) => {
      ornekRolSec('sahip');
      const { data } = await api.GET('/crm/liste-alanlari', { params: { query: { liste } } });
      expect(data?.liste).toBe(liste);
      const hepsi = await LISTELER[liste]({});
      for (const a of dolu(data).alanlar) {
        const sirali = await LISTELER[liste]({ sirala: `-${a.alan}` });
        expect(sirali, a.alan).toHaveLength(hepsi.length);
        const dolu = await LISTELER[liste]({ kosul: metin([a.alan, 'dolu']) });
        const bos = await LISTELER[liste]({ kosul: metin([a.alan, 'bos']) });
        expect(dolu.length + bos.length, a.alan).toBe(hepsi.length);
      }
    },
  );

  it('ortak, göremediği kaydın sorumlusunu seçeneklerde görmez', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/liste-alanlari', { params: { query: { liste: 'aday' } } });
    const sorumlu = dolu(data).alanlar.find((a) => a.alan === 'sahip_adi');
    const gorulen = new Set((await LISTELER.aday({})).map((a) => a.sahip_adi));
    expect(new Set(dolu(sorumlu).secenekler.map((s) => s.kod))).toEqual(gorulen);
  });

  it('sayfa ve toplam filtreden sonra hesaplanır, özet filtreye bağlı değildir', async () => {
    ornekRolSec('sahip');
    const kosul = metin(['durum', 'biri', ['yeni']]);
    const tam = await LISTELER.aday({ kosul, sirala: 'ad' });
    const ilk = await api.GET('/crm/adaylar', {
      params: { query: { kosul, sirala: 'ad', sayfa: 1, sayfa_boyutu: 1 } },
    });
    const suzulmemis = await api.GET('/crm/adaylar', { params: { query: {} } });
    expect(kodlar(dolu(ilk.data).adaylar)).toEqual([tam[0]?.kod]);
    expect(dolu(dolu(ilk.data).sayfalama).toplam).toBe(tam.length);
    expect(dolu(ilk.data).ozet).toEqual(dolu(suzulmemis.data).ozet);
  });

  it('fırsat panosu ve gruplar yalnız filtreye uyan kayıtları sayar', async () => {
    ornekRolSec('sahip');
    const kosul = metin(['tutar', 'buyuk', 100000]);
    const pano = dolu((await api.GET('/crm/firsatlar', { params: { query: { kosul } } })).data);
    const sayi = pano.asamalar.reduce((toplam, a) => toplam + a.firsat_sayisi, 0);
    expect(sayi).toBe(pano.firsatlar.length);
    const adayKosulu = metin(['durum', 'biri', ['yeni', 'uygun']]);
    const gruplar = await api.GET('/crm/gruplar', {
      params: { query: { liste: 'aday', kosul: adayKosulu } },
    });
    const adaylar = await LISTELER.aday({ kosul: adayKosulu });
    expect(dolu(gruplar.data).toplam).toBe(adaylar.length);
    expect(dolu(gruplar.data).gruplar).toHaveLength(6);
  });

  it('dışa aktarılan dosya ekrandaki kayıtları ekrandaki sırayla yazar', async () => {
    ornekRolSec('sahip');
    const kosul = metin(['tutar', 'dolu']);
    const { data } = await api.GET('/crm/disa-aktar', {
      params: { query: { tur: 'firsat', bicim: 'csv', kosul, sirala: '-tutar' } },
      parseAs: 'text',
    });
    const satirlar = String(data).trim().split('\r\n').slice(1);
    const firsatlar = await LISTELER.firsat({ kosul, sirala: '-tutar' });
    expect(satirlar.map((s) => s.split(';')[0])).toEqual(kodlar(firsatlar as { kod: string }[]));
  });

  it('geçersiz filtre 400 ve yalın cümle verir', async () => {
    ornekRolSec('sahip');
    const hata = await api
      .GET('/crm/kisiler', { params: { query: { kosul: '{' } } })
      .catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(ApiHatasi);
    expect(hata).toMatchObject({ durum: 400, kod: 'suzgec-gecersiz' });
  });
});

describe('trSirala ve kosulUzunMu', () => {
  it('adları backend ile aynı sıraya dizer', () => {
    // Aynı liste backend'de `crm/test_liste_suzgeci.py` dosyasındadır.
    const sirali = [
      '3M',
      '42 Yapı',
      'Ali Veli',
      'Alican',
      'Çınar',
      'Hâlâ',
      'Halat',
      'Isı',
      'İnci',
      'Papatya',
      'Quark',
      'Rüya',
      'Şen',
      'Wolf',
      'Zorlu',
      'Яна',
    ];
    expect([...sirali].reverse().sort(trSirala)).toEqual(sirali);
  });

  it('adrese sığmayan filtreyi bulur', () => {
    const kur = (adet: number): ListeKosulu => ({
      bag: 've',
      kurallar: [
        {
          alan: 'sehir',
          islem: 'biri',
          deger: Array.from({ length: adet }, (_, i) => `Çok uzun şehir adı ${i}`),
        },
      ],
    });
    expect([kosulUzunMu(kur(3)), kosulUzunMu(kur(100))]).toEqual([false, true]);
  });
});

it('telefon filtresi sayfa aramasıyla aynı numarayı bulur', () => {
  for (const deger of ['0555', '5550000101', '+90 555 000 01 01', '00905550000101', '55', 'abc']) {
    for (const islem of ['icerir', 'icermez'] as const) {
      const kosul: ListeKosulu = { bag: 've', kurallar: [{ alan: 'telefon', islem, deger }] };
      for (const telefon of ['+90 (555) 000-01-01', '05550000101', '02120000000', null]) {
        const bulundu = Boolean(telefon?.includes('555') && !['55', 'abc'].includes(deger));
        expect(uyar(kosul, { telefon }, [alan('telefon', 'metin')], BUGUN)).toBe(
          bulundu === (islem === 'icerir'),
        );
      }
    }
  }
});
