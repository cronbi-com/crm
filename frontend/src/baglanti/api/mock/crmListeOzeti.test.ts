// @vitest-environment node
/**
 * Kabul cümlesi: Filtre penceresi her seçeneğin yanında, o seçilince gelecek kayıt sayısını yazar.
 * Örnekler sunucudaki `crm/test_liste_ozeti.py` dosyasıyla aynıdır.
 */
import { describe, expect, it } from 'vitest';
import type { ListeAlani, ListeKosulu, ListeKurali } from '../crmListeIslemleri';
import { ozetle, sayiDilimleri } from './crmListeOzeti';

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
  alan('kurum', 'metin'),
  alan('asama', 'secim', ['yeni', 'teklif', 'kayip']),
  alan('tutar', 'tutar'),
  alan('gun', 'tarih'),
  alan('acik', 'evet-hayir'),
];
const SATIRLAR = [
  { kurum: 'Akın', asama: 'yeni', tutar: 1000, gun: '2026-12-25', acik: true },
  { kurum: 'AKIN', asama: 'teklif', tutar: 30000, gun: '2026-12-21', acik: false },
  { kurum: 'Ege', asama: 'teklif', tutar: 60000, gun: '2026-11-30', acik: true },
  { kurum: null, asama: 'yeni', tutar: null, gun: null, acik: null },
];
function ozet(kosul: ListeKosulu | null = null) {
  const { toplam, alanlar } = ozetle(ALANLAR, SATIRLAR, kosul, BUGUN);
  const bul = (ad: string) => {
    const bu = alanlar.find((a) => a.alan === ad);
    if (!bu) throw new Error(ad);
    return bu;
  };
  const sayilar = (ad: string) =>
    Object.fromEntries(bul(ad).degerler.map((d) => [d.kod, d.sayi] as const));
  return { toplam, bul, sayilar };
}
const TEKLIF: ListeKurali = { alan: 'asama', islem: 'biri', deger: ['teklif'] };

describe('liste özeti', () => {
  it('filtre yokken bütün kayıtları sayar', () => {
    const o = ozet();
    expect(o.toplam).toBe(4);
    expect(o.sayilar('asama')).toEqual({ yeni: 2, teklif: 2, kayip: 0 });
    expect(o.sayilar('acik')).toEqual({ evet: 2, hayir: 1 });
    expect(o.sayilar('kurum')).toEqual({ Akın: 2, Ege: 1 });
    expect(o.sayilar('gun')).toMatchObject({ bugun: 1, 'bu-hafta': 2, 'gecen-ay': 1 });
    expect(o.bul('tutar').bos).toBe(1);
  });

  it('alan kendi filtresini saymaz, öteki alanlar sayar', () => {
    const o = ozet({ bag: 've', kurallar: [TEKLIF] });
    expect(o.toplam).toBe(2);
    expect(o.sayilar('asama')).toEqual({ yeni: 2, teklif: 2, kayip: 0 });
    expect(o.sayilar('acik')).toEqual({ evet: 1, hayir: 1 });
    expect([o.bul('asama').kayit, o.bul('acik').kayit]).toEqual([4, 2]);
  });

  it('“ya da” filtresinde bütün sayılar filtreye uyan kayıtlardandır', () => {
    const o = ozet({
      bag: 'veya',
      kurallar: [TEKLIF, { alan: 'tutar', islem: 'en-cok', deger: 1000 }],
    });
    expect(o.toplam).toBe(3);
    expect(o.sayilar('asama')).toEqual({ yeni: 1, teklif: 2, kayip: 0 });
  });

  it('az sayıda farklı sayı tek tek, çok sayı yuvarlak sınırlarla gelir', () => {
    expect(sayiDilimleri([3, 1, 3])).toEqual([
      [1, 1],
      [3, 3],
    ]);
    const dilimler = sayiDilimleri([1200, 8000, 15000, 42000, 64000, 96000, 150000]);
    expect(dilimler[0]?.[0]).toBeNull();
    expect(dilimler.at(-1)?.[1]).toBeNull();
    dilimler.slice(1).forEach(([bas], i) => expect(bas).toBe(dilimler[i]?.[1]));
  });
});

it('aday ve kişi aynı kaydı her iki sektörle bulur', async () => {
  const { listeAlanlari } = await import('./crmListeAlanlari');
  for (const liste of ['aday', 'kisi'] as const) {
    const satirlar = [{ sektor: 'Kırtasiye|Oyuncak', taraf: 'Alıcı' }];
    const alanlar = listeAlanlari(liste, satirlar, []);
    expect(alanlar.slice(0, 2).map((a) => a.alan)).toEqual(['ad', 'taraf']);
    const sonuc = ozetle(
      alanlar,
      satirlar,
      { bag: 've', kurallar: [{ alan: 'sektor', islem: 'biri', deger: ['Oyuncak'] }] },
      BUGUN,
    );
    expect(sonuc.toplam).toBe(1);
    expect(sonuc.alanlar.find((a) => a.alan === 'sektor')?.degerler).toHaveLength(2);
  }
});

it('iki rolü olan kayıt iki filtrede de sayılır', async () => {
  const { listeAlanlari } = await import('./crmListeAlanlari');
  for (const liste of ['aday', 'kisi'] as const) {
    const satirlar = [{ taraf: 'Alıcı|Satıcı' }];
    const alanlar = listeAlanlari(liste, satirlar, []);
    expect(alanlar.find((a) => a.alan === 'taraf')?.secenekler.map((s) => s.kod)).toEqual([
      'Alıcı',
      'Satıcı',
    ]);
    for (const rol of ['Alıcı', 'Satıcı']) {
      const sonuc = ozetle(
        alanlar,
        satirlar,
        { bag: 've', kurallar: [{ alan: 'taraf', islem: 'biri', deger: [rol] }] },
        BUGUN,
      );
      expect(sonuc.toplam).toBe(1);
      expect(sonuc.alanlar.find((a) => a.alan === 'taraf')?.degerler.map((d) => d.sayi)).toEqual([
        1, 1,
      ]);
    }
  }
});

it('tek geçenler kalan yeri doldurur, arama ilk 200 dışına ulaşır', () => {
  const alanlar = [alan('kurum_adi', 'metin'), alan('unvan', 'metin')];
  const satirlar = [
    'Zeta',
    'ZETA',
    ...Array.from({ length: 210 }, (_, i) => 'Firma ' + String(i).padStart(3, '0')),
  ].map((kurum_adi) => ({ kurum_adi, unvan: kurum_adi }));
  const ilk = ozetle(alanlar, satirlar, null, BUGUN).alanlar[0];
  expect(ilk?.degerler).toHaveLength(6);
  expect(ilk?.degerler[0]).toEqual({ kod: 'Zeta', sayi: 2 });
  const [tum, diger] = ozetle(alanlar, satirlar, null, BUGUN, 'kurum_adi').alanlar;
  expect(tum?.degerler).toHaveLength(200);
  expect(tum?.gizli).toBe(11);
  expect(diger?.gizli).toBe(205);
  const kosul: ListeKosulu = {
    bag: 've',
    kurallar: [{ alan: 'kurum_adi', islem: 'icerir', deger: '209' }],
  };
  expect(ozetle(alanlar, satirlar, kosul, BUGUN, 'kurum_adi').alanlar[0]?.degerler).toEqual([
    { kod: 'Firma 209', sayi: 1 },
  ]);
});

it('arama ile seçilen tekil kurum ilk altı dışındaysa yeniden açıldığında da bulunur', () => {
  const alanlar = [alan('kurum_adi', 'metin')];
  const satirlar = Array.from({ length: 220 }, (_, i) => ({ kurum_adi: 'Kurum ' + i }));
  const kosul: ListeKosulu = {
    bag: 've',
    kurallar: [{ alan: 'kurum_adi', islem: 'esit', deger: 'Kurum 219' }],
  };
  const liste = ozetle(alanlar, satirlar, kosul, BUGUN).alanlar[0]?.degerler;
  expect(liste).toHaveLength(6);
  expect(liste).toContainEqual({ kod: 'Kurum 219', sayi: 1 });
});
