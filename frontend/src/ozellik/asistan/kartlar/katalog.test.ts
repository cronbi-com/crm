import { describe, expect, it } from 'vitest';
import { KART_KATALOGU, kartiDogrula, kartKomutlari, KATALOG_KIMLIGI } from './katalog';

/**
 * Kabul cümlesi: Asistan kartları yalnız onaylı katalogdan çizilir.
 * Bilinmeyen kart ya da bozuk veri çizilmez. Her kart kaynak ve zaman taşır.
 */
const ortak = { baslik: 'Kart', kaynak: { baslik: 'Kaynak', adres: '/' }, zaman: '2026-11-18' };

describe('kart kataloğu', () => {
  it('dört onaylı kart vardır', () => {
    expect(Object.keys(KART_KATALOGU.components ?? {})).toEqual([
      'HakedisAciklamaKarti',
      'SenaryoKarsilastirmaKarti',
      'KararKarti',
      'KaynakKarti',
    ]);
  });

  it('geçerli hakediş kartını doğrular', () => {
    const kart = kartiDogrula('hakedis-aciklama', {
      ...ortak,
      alanlar: { ozet_cumlesi: 'Cümle.', tutar: 12.5, iz: [{ blok: 'olay', aciklama: 'A.' }] },
    });
    expect(kart?.kimlik).toBe('hakedis-aciklama');
  });

  it('bilinmeyen kartı reddeder', () => {
    expect(kartiDogrula('serbest-html', { ...ortak, alanlar: { html: '<b>x</b>' } })).toBeNull();
  });

  it('kaynağı ya da zamanı olmayan kartı reddeder', () => {
    expect(kartiDogrula('kaynak', { baslik: 'K', alanlar: { kaynaklar: [] } })).toBeNull();
  });

  it('alanları bozuk kartı reddeder', () => {
    expect(kartiDogrula('karar', { ...ortak, alanlar: { durum: 'yayinla' } })).toBeNull();
    expect(
      kartiDogrula('senaryo-karsilastirma', { ...ortak, alanlar: { senaryo_no: 'S-1' } }),
    ).toBeNull();
  });

  it('her kart için A2UI v0.9 komutları kurar', () => {
    const kart = kartiDogrula('kaynak', {
      ...ortak,
      alanlar: { kaynaklar: [{ tur: 'ay', baslik: 'Kasım 2026', adres: '/hakedis/2026-11' }] },
    });
    if (!kart) throw new Error('kart doğrulanmadı');
    const komutlar = kartKomutlari([kart], 'm1');
    expect(komutlar).toEqual([
      { version: 'v0.9', createSurface: { surfaceId: 'm1-0', catalogId: KATALOG_KIMLIGI } },
      { version: 'v0.9', updateDataModel: { surfaceId: 'm1-0', path: '/kart', value: kart } },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId: 'm1-0',
          components: [{ id: 'root', component: 'KaynakKarti', kart: { path: '/kart' } }],
        },
      },
    ]);
  });

  it.each(['//kotu.example', '/\\kotu.example', 'https://kotu.example', '/ yol'])(
    '"%s" bağlantısını reddeder',
    (adres) => {
      expect(
        kartiDogrula('kaynak', {
          ...ortak,
          kaynak: { baslik: 'K', adres },
          alanlar: { kaynaklar: [] },
        }),
      ).toBeNull();
      expect(
        kartiDogrula('kaynak', {
          ...ortak,
          alanlar: { kaynaklar: [{ tur: 'ay', baslik: 'K', adres }] },
        }),
      ).toBeNull();
    },
  );
});
