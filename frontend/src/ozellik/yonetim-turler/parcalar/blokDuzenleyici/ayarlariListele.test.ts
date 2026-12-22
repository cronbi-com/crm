/**
 * Kabul cümlesi: Onaylı sürümde sahip bir bloğun ayarlarını okur.
 * Ayarlar şemadaki başlıklarla ve günlük sözlerle yazılır.
 * Oran yüzde olarak görünür. Liste sözle birleşir. Evet ve Hayır yazılır.
 */
import { describe, expect, it } from 'vitest';
import type { JsonSema } from '@/katalog/semaForm';
import { ayarlariListele, listeyiBirlestir } from './ayarlariListele';

const KOTA: JsonSema = {
  type: 'object',
  properties: {
    ciro_tanimi: {
      type: 'string',
      title: 'Aylık ciro neyi sayar?',
      enum: ['ortagin_tum_tahsilati', 'fatura_tutari'],
      'x-etiketler': {
        ortagin_tum_tahsilati: 'Ortağın o ayki bütün tahsilatı',
        fatura_tutari: 'Fatura tutarı',
      },
    },
    kapatir: {
      type: 'object',
      title: 'Satışı kapatanın eşikleri',
      properties: {
        esikler: {
          type: 'array',
          title: 'Eşikler',
          description: 'Seviye atlamak için gereken aylık ciro, ₺.',
          items: { type: 'number' },
        },
        oranlar: { type: 'array', title: 'Oranlar', items: { type: 'number' } },
      },
    },
  },
};

describe('ayarlariListele', () => {
  it('seçimi x-etiketler adıyla, iç içe nesneyi alt satırlarla yazar', () => {
    const satirlar = ayarlariListele(KOTA, {
      ciro_tanimi: 'ortagin_tum_tahsilati',
      kapatir: { esikler: [30000, 70000, 120000], oranlar: [0.15, 0.2, 0.25, 0.3] },
    });
    expect(satirlar).toEqual([
      {
        anahtar: 'ciro_tanimi',
        etiket: 'Aylık ciro neyi sayar?',
        deger: 'Ortağın o ayki bütün tahsilatı',
      },
      {
        anahtar: 'kapatir',
        etiket: 'Satışı kapatanın eşikleri',
        altSatirlar: [
          {
            anahtar: 'kapatir.esikler',
            etiket: 'Eşikler',
            deger: '30.000 ₺, 70.000 ₺ ve 120.000 ₺',
          },
          { anahtar: 'kapatir.oranlar', etiket: 'Oranlar', deger: '%15, %20, %25 ve %30' },
        ],
      },
    ]);
  });

  it('başlığında oran geçen 0 ile 1 arası sayıyı yüzde yazar, başka sayıyı düz yazar', () => {
    const sema: JsonSema = {
      type: 'object',
      properties: {
        prim_orani: { type: 'number', title: 'Prim oranı' },
        kota_carpani: { type: 'number', title: 'Kota çarpanı' },
        gecerlilik_ay: { type: 'integer', title: 'Geçerlilik süresi (ay)' },
      },
    };
    expect(
      ayarlariListele(sema, { prim_orani: 0.05, kota_carpani: 3, gecerlilik_ay: 6 }).map(
        (s) => s.deger,
      ),
    ).toEqual(['%5', '3', '6']);
  });

  it('evet hayır, boş değer ve boş listeyi sözle yazar', () => {
    const sema: JsonSema = {
      type: 'object',
      properties: {
        acik: { type: 'boolean', title: 'Açık mı?' },
        kapali: { type: 'boolean', title: 'Kapalı mı?' },
        asgari_tutar: { type: ['number', 'null'], title: 'Asgari ödeme tutarı' },
        seviye_oranlari: { type: 'array', title: 'Seviye oranları', items: { type: 'number' } },
      },
    };
    expect(
      ayarlariListele(sema, {
        acik: true,
        kapali: false,
        asgari_tutar: null,
        seviye_oranlari: [],
      }).map((s) => s.deger),
    ).toEqual(['Evet', 'Hayır', 'Seçilmedi', 'Değer yok.']);
  });

  it('JSONLogic düzenleyicili alanı listeye koymaz, şemasız nesneyi anahtarla yazar', () => {
    const sema = {
      type: 'object',
      properties: {
        kosul: { type: 'object', title: 'Koşul', 'x-duzenleyici': 'jsonlogic' },
        sonuc: { type: 'object', title: 'Sonuç' },
      },
    } as JsonSema;
    expect(
      ayarlariListele(sema, {
        kosul: { '==': [1, 1] },
        sonuc: { tanistirma_gecerli: true },
      }),
    ).toEqual([
      {
        anahtar: 'sonuc',
        etiket: 'Sonuç',
        altSatirlar: [
          { anahtar: 'sonuc.tanistirma_gecerli', etiket: 'Tanistirma gecerli', deger: 'Evet' },
        ],
      },
    ]);
  });

  it('listeyi Türkçe "ve" ile birleştirir', () => {
    expect(listeyiBirlestir(['a'])).toBe('a');
    expect(listeyiBirlestir(['a', 'b'])).toBe('a ve b');
    expect(listeyiBirlestir(['a', 'b', 'c'])).toBe('a, b ve c');
  });
});
