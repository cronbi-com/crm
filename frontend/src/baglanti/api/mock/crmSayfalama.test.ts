// @vitest-environment node
/**
 * Kabul cümlesi: Altı kayıt listesi sayfa sayfa istenebilir. Sırayı, toplamı ve sayaç cümlesini
 * sunucu verir. `sayfa` gönderilmezse yanıt eskisiyle aynıdır.
 * Büyük örnek veri yalnız test isteyince üretilir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { buyukVeriEkle } from './crmBuyukVeri';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');

type Sayfalama = Sema<'CrmSayfalama'>;
interface Sorgu {
  sayfa?: number;
  sayfa_boyutu?: number;
  ara?: string;
}
interface Yanit {
  kodlar: string[];
  sayfalama: Sayfalama | undefined;
}

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const kodlar = (liste: readonly { kod: string }[] | undefined) => (liste ?? []).map((k) => k.kod);

const LISTELER = {
  aday: async (query: Sorgu): Promise<Yanit> => {
    const { data } = await api.GET('/crm/adaylar', { params: { query } });
    return { kodlar: kodlar(data?.adaylar), sayfalama: data?.sayfalama };
  },
  firsat: async (query: Sorgu): Promise<Yanit> => {
    const { data } = await api.GET('/crm/firsatlar', { params: { query } });
    return { kodlar: kodlar(data?.firsatlar), sayfalama: data?.sayfalama };
  },
  kisi: async (query: Sorgu): Promise<Yanit> => {
    const { data } = await api.GET('/crm/kisiler', { params: { query } });
    return { kodlar: kodlar(data?.kisiler), sayfalama: data?.sayfalama };
  },
  kurum: async (query: Sorgu): Promise<Yanit> => {
    const { data } = await api.GET('/crm/kurumlar', { params: { query } });
    return { kodlar: kodlar(data?.kurumlar), sayfalama: data?.sayfalama };
  },
  gorev: async (query: Sorgu): Promise<Yanit> => {
    const { data } = await api.GET('/crm/gorevler', { params: { query } });
    return { kodlar: kodlar(data?.gorevler), sayfalama: data?.sayfalama };
  },
  talep: async (query: Sorgu): Promise<Yanit> => {
    const { data } = await api.GET('/crm/destek/talepler', { params: { query } });
    return { kodlar: kodlar(data?.talepler), sayfalama: data?.sayfalama };
  },
} as const;
type Liste = keyof typeof LISTELER;

/** Sayaç cümlesindeki ad. Sunucu adı tamlayan ekiyle yazar. */
const ADLAR: Record<Liste, [yalin: string, ekli: string]> = {
  aday: ['aday', 'adayın'],
  firsat: ['fırsat', 'fırsatın'],
  kisi: ['kişi', 'kişinin'],
  kurum: ['kurum', 'kurumun'],
  gorev: ['görev', 'görevin'],
  talep: ['talep', 'talebin'],
};

const BUYUK = { aday: 230, kisi: 120, kurum: 90, gorev: 140, firsat: 110 };
/** Destek talebi üretilmez. Talep listesi örnek veriyle ve küçük sayfayla denenir. */
const BOYUT: Record<Liste, number> = {
  aday: 50,
  firsat: 50,
  kisi: 50,
  kurum: 50,
  gorev: 50,
  talep: 4,
};

function segikaOl(): void {
  vi.stubGlobal('window', { location: { hostname: 'segika.localhost' } });
  ornekRolSec('sahip');
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  vi.unstubAllGlobals();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: büyük örnek veri', () => {
  it('istenmedikçe üretilmez: örnek veri başlangıçtaki sayıdadır', () => {
    expect(crmDeposu().adaylar).toHaveLength(12);
    expect(crmDeposu().gorevler.length).toBeLessThan(40);
  });

  it('istenen sayıda kayıt ekler ve kodlar tektir', () => {
    const once = { ...sayilar() };
    buyukVeriEkle(BUYUK);
    const sonra = sayilar();
    expect(sonra.aday - once.aday).toBe(230);
    expect(sonra.kisi - once.kisi).toBe(120);
    expect(sonra.kurum - once.kurum).toBe(90);
    expect(sonra.gorev - once.gorev).toBe(140);
    expect(sonra.firsat - once.firsat).toBe(110);
    for (const liste of ['adaylar', 'kisiler', 'kurumlar', 'gorevler', 'firsatlar'] as const) {
      const hepsi = crmDeposu()[liste].map((k) => k.kod);
      expect(new Set(hepsi).size).toBe(hepsi.length);
      expect(hepsi.every((kod) => /^[A-Z]{3}-\d{4}$/.test(kod))).toBe(true);
    }
  });

  it('iki kez üretilen veri aynıdır', () => {
    buyukVeriEkle(BUYUK);
    const ilk = crmDeposu().adaylar.map((a) => `${a.kod}|${a.ad}|${a.kurum_adi}|${a.sahip_kodu}`);
    crmSifirla();
    buyukVeriEkle(BUYUK);
    expect(
      crmDeposu().adaylar.map((a) => `${a.kod}|${a.ad}|${a.kurum_adi}|${a.sahip_kodu}`),
    ).toEqual(ilk);
  });

  it('sıfırlanınca üretilen kayıtlar gider', () => {
    buyukVeriEkle(BUYUK);
    crmSifirla();
    expect(crmDeposu().adaylar).toHaveLength(12);
  });

  function sayilar() {
    const d = crmDeposu();
    return {
      aday: d.adaylar.length,
      kisi: d.kisiler.length,
      kurum: d.kurumlar.length,
      gorev: d.gorevler.length,
      firsat: d.firsatlar.length,
    };
  }
});

describe.each(Object.keys(LISTELER) as Liste[])('CRM örnek API: %s listesinin sayfaları', (ad) => {
  const getir = LISTELER[ad];
  const boyut = BOYUT[ad];
  const [yalin, ekli] = ADLAR[ad];
  const sorgu = (sayfa: number, ek: Sorgu = {}): Sorgu =>
    ad === 'talep' ? { sayfa, sayfa_boyutu: boyut, ...ek } : { sayfa, ...ek };

  it('sayfa gönderilmezse yanıt eskisi gibidir: bütün kayıtlar gelir, sayfa bilgisi gelmez', async () => {
    buyukVeriEkle(BUYUK);
    const hepsi = await getir({});
    expect(hepsi.sayfalama).toBeUndefined();
    expect(hepsi.kodlar.length).toBeGreaterThan(boyut);
    expect(new Set(hepsi.kodlar).size).toBe(hepsi.kodlar.length);
  });

  it('ilk sayfa yalnız sayfa boyutu kadar kayıt taşır ve toplamı söyler', async () => {
    buyukVeriEkle(BUYUK);
    const hepsi = await getir({});
    const toplam = hepsi.kodlar.length;
    const ilk = await getir(sorgu(1));
    expect(ilk.kodlar).toEqual(hepsi.kodlar.slice(0, boyut));
    expect(ilk.sayfalama).toEqual({
      sayfa: 1,
      sayfa_boyutu: boyut,
      sayfa_sayisi: Math.ceil(toplam / boyut),
      toplam,
      gorunen: boyut,
      cumle: `${toplam.toLocaleString('tr-TR')} ${ekli} ${boyut} tanesi görünüyor.`,
    });
  });

  it('sayfa boyutu istenebilir', async () => {
    buyukVeriEkle(BUYUK);
    const ilk = await getir({ sayfa: 1, sayfa_boyutu: 3 });
    expect(ilk.kodlar).toHaveLength(3);
    expect(ilk.sayfalama?.sayfa_boyutu).toBe(3);
    const buyuk = await getir({ sayfa: 1, sayfa_boyutu: 200 });
    expect(buyuk.kodlar).toHaveLength(Math.min(200, buyuk.sayfalama?.toplam ?? 0));
  });

  it('sayfalar art arda eklenince sayfasız liste çıkar: sıra sabittir, kayıt yinelenmez', async () => {
    buyukVeriEkle(BUYUK);
    const hepsi = await getir({});
    const sayfaSayisi = Math.ceil(hepsi.kodlar.length / boyut);
    const toplanan: string[] = [];
    for (let sayfa = 1; sayfa <= sayfaSayisi; sayfa += 1) {
      toplanan.push(...(await getir(sorgu(sayfa))).kodlar);
    }
    expect(toplanan).toEqual(hepsi.kodlar);
    // Aynı istek aynı sırayı verir.
    expect((await getir(sorgu(2))).kodlar).toEqual((await getir(sorgu(2))).kodlar);
  });

  it('son sayfa kalan kayıtları taşır ve cümle hepsinin göründüğünü söyler', async () => {
    buyukVeriEkle(BUYUK);
    const toplam = (await getir({})).kodlar.length;
    const sayfaSayisi = Math.ceil(toplam / boyut);
    const son = await getir(sorgu(sayfaSayisi));
    expect(son.kodlar).toHaveLength(toplam - (sayfaSayisi - 1) * boyut);
    expect(son.sayfalama).toMatchObject({
      sayfa: sayfaSayisi,
      sayfa_sayisi: sayfaSayisi,
      toplam,
      gorunen: toplam,
      cumle: `${toplam.toLocaleString('tr-TR')} ${ekli} hepsi görünüyor.`,
    });
  });

  it('son sayfadan büyük sayfa boş liste ve doğru toplam döner', async () => {
    buyukVeriEkle(BUYUK);
    const toplam = (await getir({})).kodlar.length;
    const sayfaSayisi = Math.ceil(toplam / boyut);
    const otesi = await getir(sorgu(sayfaSayisi + 5));
    expect(otesi.kodlar).toEqual([]);
    expect(otesi.sayfalama).toMatchObject({
      sayfa: sayfaSayisi + 5,
      sayfa_sayisi: sayfaSayisi,
      toplam,
      gorunen: toplam,
    });
  });

  it('arama bütün kayıtlarda yapılır, sonra sayfalanır', async () => {
    buyukVeriEkle(BUYUK);
    const hepsi = await getir({});
    // İlk sayfada olmayan bir kaydın kodu aranamaz. Bu yüzden aranan metin listeye göre seçilir.
    const aranan = ARANAN[ad];
    const bulunan = await getir({ ara: aranan });
    expect(bulunan.sayfalama).toBeUndefined();
    expect(bulunan.kodlar.length).toBeGreaterThan(0);
    expect(bulunan.kodlar.length).toBeLessThan(hepsi.kodlar.length);
    // Bulunan kayıtlar sayfasız listedeki sırayla gelir.
    expect(bulunan.kodlar).toEqual(hepsi.kodlar.filter((kod) => bulunan.kodlar.includes(kod)));
    const ilk = await getir({ ara: aranan, sayfa: 1, sayfa_boyutu: 2 });
    expect(ilk.kodlar).toEqual(bulunan.kodlar.slice(0, 2));
    expect(ilk.sayfalama?.toplam).toBe(bulunan.kodlar.length);
  });

  it('hiç kayıt bulunmazsa cümle bunu söyler', async () => {
    const bos = await getir({ ara: 'böyle bir kayıt olamaz', sayfa: 1 });
    expect(bos.kodlar).toEqual([]);
    expect(bos.sayfalama).toMatchObject({
      sayfa: 1,
      sayfa_sayisi: 1,
      toplam: 0,
      gorunen: 0,
      cumle: `Gösterilecek ${yalin} yok.`,
    });
  });

  it('geçersiz sayfa ve sayfa boyutu 400 döner', async () => {
    const SAYFA = 'Sayfa 1 ya da daha büyük bir tam sayı olmalı.';
    const BOYUT_HATASI = 'Sayfa boyutu 1 ile 200 arasında bir tam sayı olmalı.';
    const ozet = (h: ApiHatasi) => [h.durum, h.kod, h.message];
    expect(ozet(await hataAl(getir({ sayfa: 0 })))).toEqual([400, 'sayfa-gecersiz', SAYFA]);
    expect(ozet(await hataAl(getir({ sayfa: 1.5 })))).toEqual([400, 'sayfa-gecersiz', SAYFA]);
    expect(ozet(await hataAl(getir({ sayfa: 'iki' as unknown as number })))).toEqual([
      400,
      'sayfa-gecersiz',
      SAYFA,
    ]);
    expect(ozet(await hataAl(getir({ sayfa: 1, sayfa_boyutu: 0 })))).toEqual([
      400,
      'sayfa-gecersiz',
      BOYUT_HATASI,
    ]);
    expect(ozet(await hataAl(getir({ sayfa: 1, sayfa_boyutu: 201 })))).toEqual([
      400,
      'sayfa-gecersiz',
      BOYUT_HATASI,
    ]);
    expect(ozet(await hataAl(getir({ sayfa_boyutu: 20 })))).toEqual([
      400,
      'sayfa-gecersiz',
      'Sayfa boyutunu sayfa numarasıyla birlikte gönderin.',
    ]);
  });

  it('ortak yalnız kendi kayıtlarının sayfasını ve toplamını alır', async () => {
    buyukVeriEkle(BUYUK);
    const proje = await getir({ sayfa: 1, sayfa_boyutu: 5 });
    ornekRolSec('ortak');
    const hepsi = await getir({});
    const ilk = await getir({ sayfa: 1, sayfa_boyutu: 5 });
    expect(ilk.sayfalama?.toplam).toBe(hepsi.kodlar.length);
    expect(ilk.kodlar).toEqual(hepsi.kodlar.slice(0, 5));
    expect(hepsi.kodlar.length).toBeGreaterThan(0);
    expect(hepsi.kodlar.length).toBeLessThan(proje.sayfalama?.toplam ?? 0);
  });

  it('başka projenin kullanıcısı üretilen kayıtları saymaz', async () => {
    segikaOl();
    const once = (await getir({ sayfa: 1 })).sayfalama?.toplam;
    vi.unstubAllGlobals();
    buyukVeriEkle(BUYUK);
    const istoc = (await getir({ sayfa: 1 })).sayfalama?.toplam ?? 0;
    segikaOl();
    const sonra = await getir({ sayfa: 1 });
    expect(sonra.sayfalama?.toplam).toBe(once);
    expect(istoc).toBeGreaterThan(once ?? 0);
  });
});

/** Her listede birkaç kaydı bulan, ama hepsini bulmayan arama metni. */
const ARANAN: Record<Liste, string> = {
  aday: 'TEKSTİL',
  firsat: 'tekstil',
  kisi: 'Tekstil',
  kurum: 'izmir',
  gorev: 'fiyat',
  talep: 'istiyor',
};

describe('CRM örnek API: sayfa ve süzgeç birlikte', () => {
  it('aday durumu süzülür, sonra sayfalanır. Özet sayfaya bağlı değildir', async () => {
    buyukVeriEkle(BUYUK);
    const hepsi = (await api.GET('/crm/adaylar', { params: { query: { durum: 'yeni' } } })).data;
    const ilk = (
      await api.GET('/crm/adaylar', {
        params: { query: { durum: 'yeni', sayfa: 1, sayfa_boyutu: 10 } },
      })
    ).data;
    expect(ilk?.adaylar.map((a) => a.kod)).toEqual(hepsi?.adaylar.slice(0, 10).map((a) => a.kod));
    expect(ilk?.adaylar.every((a) => a.durum === 'yeni')).toBe(true);
    expect(ilk?.sayfalama?.toplam).toBe(hepsi?.adaylar.length);
    expect(ilk?.ozet).toEqual(hepsi?.ozet);
    const aramali = (
      await api.GET('/crm/adaylar', { params: { query: { ara: 'tekstil', sayfa: 1 } } })
    ).data;
    expect(aramali?.ozet).toEqual(hepsi?.ozet);
  });

  it('aday araması adda ve kurum adında, Türkçe harf kuralıyla yapılır', async () => {
    const bul = async (ara: string) =>
      (await api.GET('/crm/adaylar', { params: { query: { ara } } })).data?.adaylar.map(
        (a) => a.kod,
      );
    expect(await bul('ŞAHİN')).toEqual(['ADY-0003']);
    expect(await bul('  züccaciye ')).toEqual(['ADY-0001']);
    // "I" harfi Türkçede "ı" olur. "ISTANBUL" bu yüzden "İstanbul" ile eşleşmez.
    expect(await bul('KILIÇ')).toEqual(['ADY-0011']);
    expect(await bul('KİLİÇ')).toEqual([]);
  });

  it('kişi araması adda ve kurum adında, kurum araması adda ve şehirde yapılır', async () => {
    const kisiler = (await api.GET('/crm/kisiler', { params: { query: { ara: 'akın' } } })).data;
    // Selin Akın adıyla, Zeynep Kara kurumunun adıyla bulunur.
    expect(kisiler?.kisiler.map((k) => k.kod)).toEqual(['KSI-0001', 'KSI-0005']);
    const kurumlar = (await api.GET('/crm/kurumlar', { params: { query: { ara: 'BURSA' } } })).data;
    expect(kurumlar?.kurumlar.map((k) => k.kod)).toContain('KRM-0001');
    expect(kurumlar?.kurumlar.every((k) => k.sehir === 'Bursa' || /bursa/i.test(k.ad))).toBe(true);
  });

  it('fırsat araması adda ve kurum adında yapılır. Aşama sayıları aramaya uyar, özet uymaz', async () => {
    const hepsi = (await api.GET('/crm/firsatlar')).data;
    const bulunan = (
      await api.GET('/crm/firsatlar', { params: { query: { ara: 'demirtaş', sayfa: 1 } } })
    ).data;
    expect(bulunan?.firsatlar.length).toBeGreaterThan(0);
    expect(
      bulunan?.firsatlar.every((f) => /demirtaş/i.test(f.ad) || /demirtaş/i.test(f.kurum_adi)),
    ).toBe(true);
    expect(bulunan?.asamalar.map((a) => [a.kod, a.firsat_sayisi])).toEqual(
      hepsi?.asamalar.map((a) => [
        a.kod,
        bulunan?.firsatlar.filter((f) => f.asama === a.kod).length,
      ]),
    );
    expect(bulunan?.ozet).toEqual(hepsi?.ozet);
  });

  it('görev durumu süzülür ve aranır, sonra sayfalanır', async () => {
    buyukVeriEkle(BUYUK);
    const acik = (await api.GET('/crm/gorevler', { params: { query: { durum: 'acik' } } })).data;
    const ilk = (
      await api.GET('/crm/gorevler', {
        params: { query: { durum: 'acik', sayfa: 2, sayfa_boyutu: 10 } },
      })
    ).data;
    expect(ilk?.gorevler.map((g) => g.kod)).toEqual(acik?.gorevler.slice(10, 20).map((g) => g.kod));
    expect(ilk?.sayfalama).toMatchObject({ toplam: acik?.gorevler.length, gorunen: 20 });
    expect(ilk?.ozet).toEqual(acik?.ozet);
    const aranan = (await api.GET('/crm/gorevler', { params: { query: { ara: 'ŞAHİN' } } })).data;
    // Görev, bağlı kaydın adıyla da bulunur.
    expect(aranan?.gorevler.map((g) => g.kayit_adi)).toEqual(['Fatma Şahin']);
  });

  it('destek talebinde kapsam süzülür, sonra sayfalanır. Durum sayıları bütün süzülenleri sayar', async () => {
    const benim = (
      await api.GET('/crm/destek/talepler', { params: { query: { kapsam: 'atanmamis' } } })
    ).data;
    const ilk = (
      await api.GET('/crm/destek/talepler', {
        params: { query: { kapsam: 'atanmamis', sayfa: 1, sayfa_boyutu: 1 } },
      })
    ).data;
    expect(ilk?.talepler.map((t) => t.kod)).toEqual(benim?.talepler.slice(0, 1).map((t) => t.kod));
    expect(ilk?.sayfalama?.toplam).toBe(benim?.talepler.length);
    expect(ilk?.durumlar).toEqual(benim?.durumlar);
    expect(ilk?.ozet).toEqual(benim?.ozet);
  });

  it('kişiler ve kurumlar ada göre, adlar eşitse koda göre sıralanır', async () => {
    const kisiler = (await api.GET('/crm/kisiler')).data?.kisiler ?? [];
    // Örnek veride iki "Onur Ege" vardır. Kodu küçük olan önce gelir.
    const onurlar = kisiler.filter((k) => k.ad === 'Onur Ege').map((k) => k.kod);
    expect(onurlar).toEqual(['KSI-0006', 'KSI-0011']);
  });
});
