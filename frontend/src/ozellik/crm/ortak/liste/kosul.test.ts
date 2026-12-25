import { describe, expect, it } from 'vitest';
import type { ListeAlani, ListeKosulu, ListeKurali } from '@/baglanti/api/crmListeIslemleri';
import {
  alanFiltrede,
  filtreOku,
  gorunenSutunlar,
  kuralSayisi,
  ogeyiCikar,
  siradakiSiralama,
  siralaOku,
  siralaYaz,
  sutunDurumu,
  sutunKuraliniYaz,
} from './kosul';

const ad: ListeKurali = { alan: 'ad', islem: 'icerir', deger: 'a' };
const durum: ListeKurali = { alan: 'durum', islem: 'biri', deger: ['yeni'] };
const tutar: ListeKurali = { alan: 'tutar', islem: 'buyuk', deger: 5 };
const ve = (...kurallar: ListeKosulu['kurallar']): ListeKosulu => ({ bag: 've', kurallar });
const veya = (...kurallar: ListeKosulu['kurallar']): ListeKosulu => ({ bag: 'veya', kurallar });
const grup = (bag: 've' | 'veya', ...kurallar: ListeKurali[]) => ({ bag, kurallar });

describe('filtrenin adresten okunması', () => {
  it('doğru filtre olduğu gibi gelir, bozuk değer yok sayılır', () => {
    const kosul = ve(ad, { bag: 'veya', kurallar: [durum, tutar] });
    expect(filtreOku(JSON.parse(JSON.stringify(kosul)))).toEqual(kosul);
    expect(kuralSayisi(kosul)).toBe(3);
    const derin = {
      bag: 've',
      kurallar: [{ bag: 've', kurallar: [{ bag: 've', kurallar: [ad] }] }],
    };
    for (const bozuk of [undefined, 'x', 3, [], {}, ve(), { bag: 'ya', kurallar: [ad] }, derin]) {
      expect(filtreOku(bozuk)).toBeNull();
    }
  });

  it('sıralama en çok üç alandır, bozuk parça atlanır', () => {
    expect(siralaOku('-tutar,ozel.vip')).toEqual([
      { alan: 'tutar', ters: true },
      { alan: 'ozel.vip', ters: false },
    ]);
    expect(siralaOku('a,b,c,d')).toHaveLength(3);
    expect(siralaOku(5)).toEqual([]);
    expect(siralaYaz(siralaOku('-tutar,ad'))).toBe('-tutar,ad');
  });
});

describe('sütun başlığından filtreleme', () => {
  it('ilk kural, ek kural, değişen kural ve kalkan kural', () => {
    const bir = sutunKuraliniYaz(null, 'ad', ad);
    expect(bir).toEqual(ve(ad));
    const iki = sutunKuraliniYaz(bir, 'durum', durum);
    expect(iki).toEqual(ve(ad, durum));
    const yeniAd: ListeKurali = { ...ad, deger: 'b' };
    expect(sutunKuraliniYaz(iki, 'ad', yeniAd)).toEqual(ve(yeniAd, durum));
    expect(sutunKuraliniYaz(iki, 'ad', null)).toEqual(ve(durum));
    expect(sutunKuraliniYaz(bir, 'ad', null)).toBeNull();
  });

  it('"veya" ile bağlı eski kurallar tek gruba alınır, anlamları değişmez', () => {
    expect(sutunKuraliniYaz(veya(ad, durum), 'tutar', tutar)).toEqual(
      ve(grup('veya', ad, durum), tutar),
    );
  });

  it('sütunun kuralı başlıktan düzenlenemiyorsa ayrıntılı filtre gerekir', () => {
    expect(sutunDurumu(null, 'ad')).toEqual({ tur: 'yok' });
    expect(sutunDurumu(ve(ad, durum), 'ad')).toEqual({ tur: 'tek', kural: ad });
    expect(sutunDurumu(ve(ad, ad), 'ad')).toEqual({ tur: 'ayrintili' });
    expect(sutunDurumu(veya(ad, durum), 'ad')).toEqual({ tur: 'ayrintili' });
    expect(sutunDurumu(veya(ad, durum), 'tutar')).toEqual({ tur: 'yok' });
    expect(sutunDurumu(veya(ad, grup('ve', durum)), 'tutar')).toEqual({ tur: 'ayrintili' });
    expect(sutunDurumu(ve(tutar, grup('veya', ad, durum)), 'ad')).toEqual({ tur: 'ayrintili' });
  });

  it('öğe çıkınca kural kalmazsa filtre kalkar', () => {
    expect(ogeyiCikar(ve(ad, durum), 0)).toEqual(ve(durum));
    expect(ogeyiCikar(ve(ad), 0)).toBeNull();
  });
});

describe('alanFiltrede', () => {
  it('alanı grubun içinde de bulur, değeri alan adı sanmaz', () => {
    expect(alanFiltrede(ve(ad, grup('veya', durum, tutar)), 'tutar')).toBe(true);
    expect(alanFiltrede(ve({ ...ad, deger: 'durum' }), 'durum')).toBe(false);
    expect(alanFiltrede(null, 'ad')).toBe(false);
  });
});

describe('sıralama ve sütunlar', () => {
  it('başlığa üç kez basınca sıralama kalkar', () => {
    const bir = siradakiSiralama([], 'ad');
    const iki = siradakiSiralama(bir, 'ad');
    expect(bir).toEqual([{ alan: 'ad', ters: false }]);
    expect(iki).toEqual([{ alan: 'ad', ters: true }]);
    expect(siradakiSiralama(iki, 'ad')).toEqual([]);
    expect(siradakiSiralama(iki, 'tutar')).toEqual([{ alan: 'tutar', ters: false }]);
  });

  it('kaydın adı hep görünür, kalkmış alan atlanır', () => {
    const alan = (adi: string, varsayilan: boolean): ListeAlani => ({
      alan: adi,
      ad: adi,
      tur: 'metin',
      secenekler: [],
      varsayilan,
      ozel: false,
    });
    const alanlar = [alan('ad', true), alan('kurum', true), alan('telefon', false)];
    const adlar = (secim: string[] | null) => gorunenSutunlar(alanlar, secim).map((a) => a.alan);
    expect(adlar(null)).toEqual(['ad', 'kurum']);
    expect(adlar(['telefon', 'kalkmis'])).toEqual(['ad', 'telefon']);
    expect(adlar(['telefon', 'ad'])).toEqual(['telefon', 'ad']);
  });
});
