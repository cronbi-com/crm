/**
 * Kabul cümlesi: Kullanıcı ili seçer, ilçe ve iş merkezi listesi o ile göre daralır.
 * Seçim öteki filtrelerin yanına üç ayrı kural olarak yazılır ve geri okunur.
 */
import { describe, expect, it } from 'vitest';
import type { ListeAlani, ListeKosulu } from '@/baglanti/api/crmListeIslemleri';
import {
  BOS_BOLGE,
  bolgeAlanlari,
  bolgeOku,
  bolgeSayisi,
  bolgeyiYaz,
  iliDegistir,
  ilSayisiKaynagi,
  ildekiler,
  type BolgeAlanlari,
} from './bolgeSecimi';

const alan = (ad: string, secenekler: ListeAlani['secenekler']): ListeAlani => ({
  alan: ad,
  ad,
  tur: 'secim',
  secenekler,
  varsayilan: false,
  ozel: false,
});
const yer = (ad: string, ...sehirler: string[]) => ({ kod: ad, ad, sehirler });
const ALANLAR = [
  alan('sehir', [
    { kod: 'Ankara', ad: 'Ankara' },
    { kod: 'İstanbul', ad: 'İstanbul' },
  ]),
  alan('ilce', [yer('Bağcılar', 'İstanbul'), yer('Merkez', 'Ankara', 'İstanbul')]),
  alan('is_merkezi', [yer('İSTOÇ', 'İstanbul'), yer('OSTİM', 'Ankara'), yer('Yersiz')]),
];
const biri = (ad: string, ...deger: string[]) => ({ alan: ad, islem: 'biri' as const, deger });
const kosul = (...kurallar: ListeKosulu['kurallar']): ListeKosulu => ({ bag: 've', kurallar });
const KURUM = { alan: 'ad', islem: 'icerir' as const, deger: 'a' };

describe('bölge alanları', () => {
  it('üç alan da varsa bulunur, biri eksikse bulunmaz', () => {
    expect(bolgeAlanlari(ALANLAR)?.ilce.alan).toBe('ilce');
    expect(bolgeAlanlari(ALANLAR.slice(0, 2))).toBeNull();
  });

  it('seçenekler ile göre daralır, il yoksa hepsi kalır', () => {
    const merkez = ALANLAR[2]?.secenekler ?? [];
    expect(ildekiler(merkez, 'İstanbul').map((s) => s.kod)).toEqual(['İSTOÇ']);
    expect(ildekiler(merkez, null)).toHaveLength(3);
    // `sehirler` göndermeyen eski sunucuda seçenek gizlenmez.
    expect(ildekiler([{ kod: 'X', ad: 'X' }], 'Ankara')).toHaveLength(1);
  });
});

describe('il değişince', () => {
  const alanlar = bolgeAlanlari(ALANLAR) as BolgeAlanlari;
  it('yeni ilde olmayan seçimler kalkar, olanlar kalır', () => {
    const eski = { il: 'İstanbul', ilceler: ['Bağcılar', 'Merkez'], merkezler: ['İSTOÇ'] };
    expect(iliDegistir(eski, 'Ankara', alanlar)).toEqual({
      secim: { il: 'Ankara', ilceler: ['Merkez'], merkezler: [] },
      kalkanlar: ['Bağcılar', 'İSTOÇ'],
    });
  });
  it('il kalkınca ilçe de kalkar, iş merkezi kalır', () => {
    const eski = { il: 'İstanbul', ilceler: ['Bağcılar'], merkezler: ['İSTOÇ'] };
    expect(iliDegistir(eski, null, alanlar)).toEqual({
      secim: { il: null, ilceler: [], merkezler: ['İSTOÇ'] },
      kalkanlar: ['Bağcılar'],
    });
  });
  it('önce iş merkezi seçilip sonra onun ili seçilirse seçim kalır', () => {
    const eski = { il: null, ilceler: [], merkezler: ['İSTOÇ'] };
    expect(iliDegistir(eski, 'İstanbul', alanlar).kalkanlar).toEqual([]);
  });
});

describe('il satırındaki sayı', () => {
  const alanlar = bolgeAlanlari(ALANLAR) as BolgeAlanlari;
  const kaynak = (
    il: string,
    ilceler: string[],
    merkezler: string[],
    secili: string | null = null,
  ) => ilSayisiKaynagi({ il: secili, ilceler, merkezler }, il, alanlar);
  it('seçimlerin kaldığı ilde canlı sayı, hepsinin kalktığı ilde bölgesiz sayı doğrudur', () => {
    expect(kaynak('Ankara', [], [])).toBe('canli');
    expect(kaynak('İstanbul', [], ['İSTOÇ'])).toBe('canli');
    expect(kaynak('Ankara', [], ['İSTOÇ'])).toBe('bolgesiz');
    expect(kaynak('Ankara', [], ['İSTOÇ', 'OSTİM'])).toBe('canli');
    expect(kaynak('Ankara', ['Bağcılar'], ['İSTOÇ'], 'İstanbul')).toBe('bolgesiz');
    expect(kaynak('İstanbul', ['Bağcılar'], ['İSTOÇ'], 'İstanbul')).toBe('canli');
  });
  it('seçimin bir türü kalır öteki kalkarsa sayı bilinmez', () => {
    expect(kaynak('Ankara', ['Merkez'], ['İSTOÇ'], 'İstanbul')).toBeNull();
  });
});

describe('bölgenin kuralları', () => {
  const SECIM = { il: 'İstanbul', ilceler: ['Bağcılar'], merkezler: ['İSTOÇ', 'PERPA'] };
  const YAZILAN = [
    biri('sehir', 'İstanbul'),
    biri('ilce', 'Bağcılar'),
    biri('is_merkezi', 'İSTOÇ', 'PERPA'),
  ];
  it('üç kural yazar, öteki kuralı korur ve aynısını geri okur', () => {
    const yeni = bolgeyiYaz(kosul(KURUM), SECIM);
    expect(yeni).toEqual(kosul(KURUM, ...YAZILAN));
    expect(bolgeOku(yeni)).toEqual(SECIM);
    expect(bolgeSayisi(yeni)).toBe(4);
  });
  it('boş seçim yalnız bölge kurallarını kaldırır', () => {
    expect(bolgeyiYaz(kosul(KURUM, ...YAZILAN), BOS_BOLGE)).toEqual(kosul(KURUM));
    expect(bolgeyiYaz(kosul(...YAZILAN), BOS_BOLGE)).toBeNull();
    expect(bolgeOku(null)).toEqual(BOS_BOLGE);
  });
  it('“ya da” ile bağlı koşullar tek grupta kalır', () => {
    const veya: ListeKosulu = { bag: 'veya', kurallar: [KURUM, { ...KURUM, deger: 'b' }] };
    expect(bolgeyiYaz(veya, { ...BOS_BOLGE, merkezler: ['İSTOÇ'] })).toEqual(
      kosul(veya as never, biri('is_merkezi', 'İSTOÇ')),
    );
  });
  it.each([
    ['iki il', kosul(biri('sehir', 'Ankara', 'İstanbul'))],
    ['başka işlem', kosul({ alan: 'ilce', islem: 'bos' })],
    ['grubun içindeki kural', kosul({ bag: 'veya', kurallar: [biri('sehir', 'Ankara'), KURUM] })],
    ['boş değer', kosul(biri('ilce'))],
    ['bozuk değer', kosul({ alan: 'sehir', islem: 'biri', deger: 'Ankara' })],
  ])('%s burada düzenlenmez, “Bölge” düğmesi saymaz', (_ad, k) => {
    expect(bolgeOku(k)).toBeNull();
    expect(bolgeSayisi(k)).toBe(0);
  });
});
