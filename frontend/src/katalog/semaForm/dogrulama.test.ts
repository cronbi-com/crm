import { describe, expect, it } from 'vitest';
import { semayaGoreDogrula } from './dogrulama';
import { kotaAyarSemasi, markaElcisiSemasi } from './ornekSemalar';
import type { JsonSema } from './sema';

const kisiSemasi: JsonSema = {
  type: 'object',
  required: ['ad', 'eposta'],
  properties: {
    ad: { type: 'string', title: 'Ad', minLength: 3, maxLength: 10 },
    eposta: { type: 'string', format: 'email', title: 'E-posta' },
    yas: { type: 'integer', title: 'Yaş', minimum: 18, maximum: 99 },
    puan: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 10, multipleOf: 0.5 },
    dogum: { type: 'string', format: 'date' },
    kod: { type: 'string', pattern: '^[A-Z]{3}$' },
    etiketler: { type: 'array', items: { type: 'string', enum: ['a', 'b'] }, maxItems: 1 },
    onay: { type: 'boolean' },
    adres: {
      type: 'object',
      required: ['il'],
      properties: { il: { type: 'string' } },
    },
  },
};

describe('semayaGoreDogrula', () => {
  it('geçerli veride hata vermez', () => {
    expect(
      semayaGoreDogrula(kisiSemasi, {
        ad: 'Ayşe',
        eposta: 'ayse@ornek.com',
        yas: 30,
        puan: 2.5,
        dogum: '2026-11-30',
        kod: 'ABC',
        etiketler: ['a'],
        onay: false,
        adres: { il: 'İstanbul' },
      }),
    ).toEqual([]);
  });

  it('zorunlu alan eksikse Türkçe mesaj verir', () => {
    expect(semayaGoreDogrula(kisiSemasi, { ad: '', adres: { il: 'Ankara' } })).toEqual([
      { yol: 'ad', mesaj: 'Bu alanı doldurun.' },
      { yol: 'eposta', mesaj: 'Bu alanı doldurun.' },
    ]);
  });

  it('karakter sınırlarını denetler', () => {
    const veri = { eposta: 'a@b.co', adres: { il: 'x' } };
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, ad: 'Al' })).toEqual([
      { yol: 'ad', mesaj: 'En az 3 karakter yazın.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, ad: 'Çok uzun bir ad' })).toEqual([
      { yol: 'ad', mesaj: 'En çok 10 karakter yazın.' },
    ]);
  });

  it('sayı kurallarını denetler', () => {
    const veri = { ad: 'Ayşe', eposta: 'a@b.co', adres: { il: 'x' } };
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, yas: 17 })).toEqual([
      { yol: 'yas', mesaj: 'En az 18 yazın.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, yas: 100 })).toEqual([
      { yol: 'yas', mesaj: 'En çok 99 yazın.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, yas: 20.5 })).toEqual([
      { yol: 'yas', mesaj: 'Tam sayı yazın.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, yas: 'otuz' })).toEqual([
      { yol: 'yas', mesaj: 'Tam sayı yazın.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, puan: 0 })).toEqual([
      { yol: 'puan', mesaj: '0 sayısından büyük bir sayı yazın.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, puan: 10 })).toEqual([
      { yol: 'puan', mesaj: '10 sayısından küçük bir sayı yazın.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, puan: 1.2 })).toEqual([
      { yol: 'puan', mesaj: '0,5 sayısının katı olan bir sayı yazın.' },
    ]);
  });

  it('binlik ayracı Türkçe yazar', () => {
    const sema: JsonSema = {
      type: 'object',
      properties: { ciro: { type: 'number', minimum: 1000 } },
    };
    expect(semayaGoreDogrula(sema, { ciro: 5 })).toEqual([
      { yol: 'ciro', mesaj: 'En az 1.000 yazın.' },
    ]);
  });

  it('biçimleri denetler', () => {
    const veri = { ad: 'Ayşe', adres: { il: 'x' } };
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, eposta: 'ayse' })).toEqual([
      { yol: 'eposta', mesaj: 'Geçerli bir e-posta yazın.' },
    ]);
    expect(
      semayaGoreDogrula(kisiSemasi, { ...veri, eposta: 'a@b.co', dogum: '30.11.2026' }),
    ).toEqual([{ yol: 'dogum', mesaj: 'Geçerli bir tarih seçin.' }]);
    expect(
      semayaGoreDogrula(kisiSemasi, { ...veri, eposta: 'a@b.co', dogum: '2026-02-30' }),
    ).toEqual([{ yol: 'dogum', mesaj: 'Geçerli bir tarih seçin.' }]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, eposta: 'a@b.co', kod: 'abc' })).toEqual([
      { yol: 'kod', mesaj: 'Bu alanı istenen biçimde yazın.' },
    ]);
    expect(
      semayaGoreDogrula(markaElcisiSemasi, {
        sosyal_medya_hesabi: 'instagram.com/ayse',
        uzmanlik: 'moda',
      }),
    ).toEqual([
      {
        yol: 'sosyal_medya_hesabi',
        mesaj: 'Geçerli bir internet adresi yazın. Örneğin https://ornek.com yazın.',
      },
    ]);
  });

  it('seçenek dışı değeri reddeder', () => {
    expect(
      semayaGoreDogrula(markaElcisiSemasi, {
        sosyal_medya_hesabi: 'https://instagram.com/ayse',
        uzmanlik: 'spor',
      }),
    ).toEqual([{ yol: 'uzmanlik', mesaj: 'Listeden bir seçenek seçin.' }]);
    expect(
      semayaGoreDogrula(markaElcisiSemasi, { sosyal_medya_hesabi: 'https://x.com/a' }),
    ).toEqual([{ yol: 'uzmanlik', mesaj: 'Listeden bir seçenek seçin.' }]);
  });

  it('çoklu seçim ve evet hayır alanlarını denetler', () => {
    const veri = { ad: 'Ayşe', eposta: 'a@b.co', adres: { il: 'x' } };
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, etiketler: ['a', 'b'] })).toEqual([
      { yol: 'etiketler', mesaj: 'En çok 1 seçenek seçin.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, etiketler: ['c'] })).toEqual([
      { yol: 'etiketler', mesaj: 'Listeden bir seçenek seçin.' },
    ]);
    expect(semayaGoreDogrula(kisiSemasi, { ...veri, onay: 'evet' })).toEqual([
      { yol: 'onay', mesaj: 'Evet ya da Hayır seçin.' },
    ]);
  });

  it('iç içe alanların yolunu noktayla yazar', () => {
    expect(semayaGoreDogrula(kisiSemasi, { ad: 'Ayşe', eposta: 'a@b.co', adres: {} })).toEqual([
      { yol: 'adres.il', mesaj: 'Bu alanı doldurun.' },
    ]);
    expect(
      semayaGoreDogrula(kotaAyarSemasi, {
        ciro_tanimi: 'yeni_satis',
        uygulama: 'dilim',
        esikler: [{ esik: 1000, oran: 5 }, { esik: 2000 }, { esik: 3000, oran: 150 }],
      }),
    ).toEqual([
      { yol: 'esikler.1.oran', mesaj: 'Bu alanı doldurun.' },
      { yol: 'esikler.2.oran', mesaj: 'En çok 100 yazın.' },
    ]);
  });

  it('satır sayısını denetler', () => {
    expect(
      semayaGoreDogrula(kotaAyarSemasi, {
        ciro_tanimi: 'yeni_satis',
        uygulama: 'dilim',
        esikler: [],
      }),
    ).toEqual([{ yol: 'esikler', mesaj: 'En az 1 satır ekleyin.' }]);
  });
});
