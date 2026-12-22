/**
 * Kabul cümlesi: İşletme sahibi tür alanlarını kod yazmadan kurar.
 * Alan kurucu bu alanlardan geçerli bir JSON Schema (draft 2020-12) üretir.
 * Ortak formu bu şemadan kendisi çizer.
 */
import { describe, expect, it } from 'vitest';
import {
  alanEkle,
  alanGuncelle,
  alanlardanSema,
  alanSil,
  alanTasi,
  bosAlan,
  kisaAd,
  secenekEkle,
  secenekGuncelle,
  secenekSil,
  type AlanTaslagi,
} from './alanlar';

function alan(yama: Partial<AlanTaslagi>): AlanTaslagi {
  return { ...bosAlan('a'), ...yama };
}

describe('kisaAd', () => {
  it('Türkçe harfleri ASCII harfe çevirir ve boşlukları alt çizgi yapar', () => {
    expect(kisaAd('Sosyal medya hesabı')).toBe('sosyal_medya_hesabi');
    expect(kisaAd('İŞ Ünvanı ÇĞÖ')).toBe('is_unvani_cgo');
    expect(kisaAd('  E-posta / adres  ')).toBe('e_posta_adres');
  });

  it('boş ya da yalnız işaretli başlıkta "alan" verir', () => {
    expect(kisaAd('')).toBe('alan');
    expect(kisaAd('!!!')).toBe('alan');
  });
});

describe('alan listesi işlemleri', () => {
  it('alan ekler, günceller, taşır ve siler', () => {
    let alanlar: AlanTaslagi[] = [];
    alanlar = alanEkle(alanlar, 'a');
    alanlar = alanEkle(alanlar, 'b');
    expect(alanlar.map((a) => a.kimlik)).toEqual(['a', 'b']);
    expect(alanlar[0]).toMatchObject({ baslik: '', tur: 'metin', zorunlu: false });

    alanlar = alanGuncelle(alanlar, 'b', { baslik: 'Bölge' });
    expect(alanlar[1]?.baslik).toBe('Bölge');

    alanlar = alanTasi(alanlar, 'b', -1);
    expect(alanlar.map((a) => a.kimlik)).toEqual(['b', 'a']);
    // İlk alan yukarı taşınamaz. Liste değişmez.
    expect(alanTasi(alanlar, 'b', -1)).toBe(alanlar);
    expect(alanTasi(alanlar, 'a', 1)).toBe(alanlar);

    alanlar = alanSil(alanlar, 'b');
    expect(alanlar.map((a) => a.kimlik)).toEqual(['a']);
  });

  it('seçenek ekler, günceller ve siler', () => {
    let alanlar = [alan({ kimlik: 'a', tur: 'secenek' })];
    alanlar = secenekEkle(alanlar, 'a', 's1');
    alanlar = secenekEkle(alanlar, 'a', 's2');
    alanlar = secenekGuncelle(alanlar, 'a', 's1', 'Kuzey');
    alanlar = secenekGuncelle(alanlar, 'a', 's2', 'Güney');
    expect(alanlar[0]?.secenekler).toEqual([
      { kimlik: 's1', etiket: 'Kuzey' },
      { kimlik: 's2', etiket: 'Güney' },
    ]);
    alanlar = secenekSil(alanlar, 'a', 's1');
    expect(alanlar[0]?.secenekler).toEqual([{ kimlik: 's2', etiket: 'Güney' }]);
  });
});

describe('alanlardanSema', () => {
  it('boş listeden alansız bir nesne şeması üretir', () => {
    expect(alanlardanSema([], 'Etkinlik ortağı bilgileri')).toEqual({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      title: 'Etkinlik ortağı bilgileri',
      properties: {},
      required: [],
    });
  });

  it('her alan türünü doğru JSON Schema türüne çevirir', () => {
    const sema = alanlardanSema(
      [
        alan({ kimlik: '1', baslik: 'Sosyal medya hesabı', tur: 'metin', zorunlu: true }),
        alan({ kimlik: '2', baslik: 'İş e-postası', tur: 'eposta', aciklama: ' Şirket adresi. ' }),
        alan({ kimlik: '3', baslik: 'Yıllık ciro', tur: 'sayi' }),
        alan({ kimlik: '4', baslik: 'Çalışan sayısı', tur: 'tamSayi', zorunlu: true }),
        alan({ kimlik: '5', baslik: 'Başlangıç tarihi', tur: 'tarih' }),
        alan({ kimlik: '6', baslik: 'Demo yapar', tur: 'evetHayir' }),
        alan({
          kimlik: '7',
          baslik: 'Bölge',
          tur: 'secenek',
          zorunlu: true,
          secenekler: [
            { kimlik: 'x', etiket: 'Kuzey Ege' },
            { kimlik: 'y', etiket: 'Güney' },
          ],
        }),
      ],
      'Etkinlik ortağı bilgileri',
    );

    expect(sema.required).toEqual(['sosyal_medya_hesabi', 'calisan_sayisi', 'bolge']);
    expect(sema.properties).toEqual({
      sosyal_medya_hesabi: { type: 'string', title: 'Sosyal medya hesabı', 'x-sira': 1 },
      is_e_postasi: {
        type: 'string',
        format: 'email',
        title: 'İş e-postası',
        description: 'Şirket adresi.',
        'x-sira': 2,
      },
      yillik_ciro: { type: 'number', title: 'Yıllık ciro', 'x-sira': 3 },
      calisan_sayisi: { type: 'integer', title: 'Çalışan sayısı', 'x-sira': 4 },
      baslangic_tarihi: {
        type: 'string',
        format: 'date',
        title: 'Başlangıç tarihi',
        'x-sira': 5,
      },
      demo_yapar: { type: 'boolean', title: 'Demo yapar', 'x-sira': 6 },
      bolge: {
        type: 'string',
        title: 'Bölge',
        enum: ['kuzey_ege', 'guney'],
        'x-etiketler': { kuzey_ege: 'Kuzey Ege', guney: 'Güney' },
        'x-sira': 7,
      },
    });
  });

  it('aynı başlıklı alanlara ve seçeneklere sayı eki verir', () => {
    const sema = alanlardanSema(
      [
        alan({ kimlik: '1', baslik: 'Not' }),
        alan({ kimlik: '2', baslik: 'not' }),
        alan({
          kimlik: '3',
          baslik: 'Not',
          tur: 'secenek',
          secenekler: [
            { kimlik: 'a', etiket: 'Evet' },
            { kimlik: 'b', etiket: 'evet' },
          ],
        }),
      ],
      'Deneme',
    );
    expect(Object.keys(sema.properties ?? {})).toEqual(['not', 'not_2', 'not_3']);
    expect(sema.properties?.not_3?.enum).toEqual(['evet', 'evet_2']);
  });
});
