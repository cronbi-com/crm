/**
 * Kabul cümlesi: Sahip taslakta bloğu taşır, çıkarır, ekler ve ayarını değiştirir.
 * Her değişiklik bütün blok listesini sırasıyla sunucuya gönderir.
 */
import { describe, expect, it } from 'vitest';
import type { JsonSema } from '@/katalog/semaForm';
import {
  ayariDegistir,
  bloguCikar,
  bloguEkle,
  blokAnahtarlari,
  bloguTasi,
  jsonLogicAlani,
  kosulHatasi,
  taslakGovdesi,
  varsayilanAyarlar,
} from './bloklar';

const BLOKLAR = [
  { tur: 'takip-suresi', ayarlar: { gecerlilik_ay: 6 } },
  { tur: 'taban-oran', ayarlar: { kapatir: 0.15 } },
  { tur: 'kota', ayarlar: { uygulama: 'tum_ciroya' } },
] as const;

describe('blok listesi işlemleri', () => {
  it('bloğu yukarı ve aşağı taşır, sınırda listeyi değiştirmez', () => {
    expect(bloguTasi(BLOKLAR, 1, 'yukari').map((b) => b.tur)).toEqual([
      'taban-oran',
      'takip-suresi',
      'kota',
    ]);
    expect(bloguTasi(BLOKLAR, 1, 'asagi').map((b) => b.tur)).toEqual([
      'takip-suresi',
      'kota',
      'taban-oran',
    ]);
    expect(bloguTasi(BLOKLAR, 0, 'yukari')).toEqual(BLOKLAR);
    expect(bloguTasi(BLOKLAR, 2, 'asagi')).toEqual(BLOKLAR);
  });

  it('bloğu çıkarır ve sona ekler', () => {
    expect(bloguCikar(BLOKLAR, 0).map((b) => b.tur)).toEqual(['taban-oran', 'kota']);
    expect(bloguEkle(BLOKLAR, 'geri-alma', { iade_edilen_odeme: 'ters_kayit' }).at(-1)).toEqual({
      tur: 'geri-alma',
      ayarlar: { iade_edilen_odeme: 'ters_kayit' },
    });
  });

  it('yalnız seçilen bloğun ayarlarını değiştirir', () => {
    const sonuc = ayariDegistir(BLOKLAR, 0, { gecerlilik_ay: 9 });
    expect(sonuc[0]).toEqual({ tur: 'takip-suresi', ayarlar: { gecerlilik_ay: 9 } });
    expect(sonuc[1]).toBe(BLOKLAR[1]);
  });

  it('PUT gövdesini yürürlük tarihi ve tür ile ayarlardan kurar', () => {
    const sunucuBloklari = BLOKLAR.map((b, i) => ({
      ...b,
      sira: i + 1,
      ad: 'Ad',
      aciklama: 'Özet',
      ayar_semasi: {},
    }));
    expect(taslakGovdesi('2027-01-01', sunucuBloklari)).toEqual({
      yururluk_tarihi: '2027-01-01',
      bloklar: [
        { tur: 'takip-suresi', ayarlar: { gecerlilik_ay: 6 } },
        { tur: 'taban-oran', ayarlar: { kapatir: 0.15 } },
        { tur: 'kota', ayarlar: { uygulama: 'tum_ciroya' } },
      ],
    });
  });

  it('şemadaki default değerlerden ilk ayarları kurar, default yoksa boş nesne verir', () => {
    const sema: JsonSema = {
      type: 'object',
      properties: {
        gecerlilik_ay: { type: 'integer', default: 6 },
        not: { type: 'string' },
        grup: { type: 'object', properties: { acik: { type: 'boolean', default: true } } },
      },
    };
    expect(varsayilanAyarlar(sema)).toEqual({ gecerlilik_ay: 6, grup: { acik: true } });
    expect(varsayilanAyarlar({ type: 'object' })).toEqual({});
  });

  it('JSONLogic düzenleyicili alanı bulur', () => {
    const sema = {
      type: 'object',
      properties: {
        kosul: { type: 'object', 'x-duzenleyici': 'jsonlogic' },
        sonuc: { type: 'object' },
      },
    } as JsonSema;
    expect(jsonLogicAlani(sema)).toBe('kosul');
    expect(jsonLogicAlani({ type: 'object', properties: { a: { type: 'string' } } })).toBeNull();
  });
});

describe('kosulHatasi', () => {
  const degiskenler = [
    { ad: 'tiklamadan_satisa_gun', etiket: 'Gün', tur: 'sayi' as const, birim: 'gün' },
  ];

  it('boş koşulda ilk hatayı verir', () => {
    expect(kosulHatasi({ and: [] }, degiskenler)).toBe('En az bir koşul ekleyin.');
    expect(kosulHatasi(undefined, degiskenler)).toBe('En az bir koşul ekleyin.');
    expect(kosulHatasi({}, degiskenler)).toBe('En az bir koşul ekleyin.');
  });

  it('değeri boş satırda satırın hatasını verir', () => {
    expect(kosulHatasi({ '<=': [{ var: 'tiklamadan_satisa_gun' }, null] }, degiskenler)).toBe(
      '1. koşulun değerini girin.',
    );
  });

  it('geçerli ya da kurucunun okuyamadığı koşulda hata vermez', () => {
    expect(kosulHatasi({ '<=': [{ var: 'tiklamadan_satisa_gun' }, 90] }, degiskenler)).toBeNull();
    expect(kosulHatasi({ in: ['a', ['a']] }, degiskenler)).toBeNull();
  });
});

describe('blokAnahtarlari', () => {
  it('sıradan bağımsız, aynı türde sayaçlı anahtar verir', () => {
    expect(blokAnahtarlari(['kota', 'kosullu-kural', 'kosullu-kural'])).toEqual([
      'kota#0',
      'kosullu-kural#0',
      'kosullu-kural#1',
    ]);
  });
});
