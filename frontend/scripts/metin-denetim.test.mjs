// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { agaciDenetle, cumlelereBol, kelimeSay, metniDenetle } from './metin-denetim.mjs';

const hatalar = (metin) => metniDenetle(metin).filter((b) => b.duzey === 'hata');
const uyarilar = (metin) => metniDenetle(metin).filter((b) => b.duzey === 'uyari');

describe('metniDenetle: iyi örnekler', () => {
  it.each([
    'Bu ay 12.450 ₺ kazandınız.',
    'Ödeme 30 Kasım 2026 Pazartesi günü yapılır.',
    'Ayı kapatın.',
    'Bu ay {{tutar}} kazandınız.',
    'Ay 2026-11 adresinde görünür.',
    'Sonuç %12,5 oldu.',
  ])('"%s" temiz geçer', (metin) => {
    expect(metniDenetle(metin)).toEqual([]);
  });
});

describe('metniDenetle: hatalı örnekler', () => {
  it.each([
    ['Rapor hazır; toplantı ertelendi.', 'Noktalı virgül'],
    ['Rapor hazır — toplantı ertelendi.', 'Uzun çizgi'],
    ['Rapor hazır – toplantı ertelendi.', 'Uzun çizgi'],
    ['Ödeme yapılmaktadır.', '-mektedir'],
    ['Belge incelenmektedir.', '-mektedir'],
    ['Ödeme 30.11.2026 günü yapılır.', 'Sayısal tarih'],
    ['Ödeme 30/11/2026 günü yapılır.', 'Sayısal tarih'],
    ['Ödeme 11/30/2026 günü yapılır.', 'Sayısal tarih'],
    ['Ödeme 2026-11-30 günü yapılır.', 'Sayısal tarih'],
    ['Hakediş · Ödeme', 'Orta nokta'],
    ['Hakediş → Ödeme', 'Ok'],
    ['Hakediş / Ödeme', 'Eğik çizgi'],
    ['TODO metni yazın.', 'Yer tutucu'],
    ['Lorem ipsum dolor.', 'Yer tutucu'],
    ['', 'Boş metin'],
  ])('"%s" hata verir (%s)', (metin, kural) => {
    const bulunan = hatalar(metin);
    expect(bulunan.length).toBeGreaterThan(0);
    expect(bulunan.some((b) => b.kural.includes(kural))).toBe(true);
  });

  it('15 kelimeyi aşan cümle uyarı verir', () => {
    const metin =
      'Bu ay sizin ağınızdaki bütün ortaklar birlikte çalıştı ve hepsi kendi müşterileriyle yeni bir satış yaptı.';
    expect(kelimeSay(metin)).toBe(16);
    expect(uyarilar(metin)).toHaveLength(1);
    expect(hatalar(metin)).toEqual([]);
  });

  it('25 kelimeyi aşan cümle hata verir', () => {
    const metin = Array.from({ length: 26 }, () => 'kelime').join(' ') + '.';
    expect(hatalar(metin).some((b) => b.kural.includes('25'))).toBe(true);
  });

  it('yer tutucuyu kelime saymaz', () => {
    expect(kelimeSay('Bu ay {{tutar}} kazandınız.')).toBe(3);
  });
});

describe('cumlelereBol', () => {
  it('ondalık sayıda bölmez', () => {
    expect(cumlelereBol('Toplam 12.450 ₺ oldu. Ödeme yarın yapılır.')).toEqual([
      'Toplam 12.450 ₺ oldu.',
      'Ödeme yarın yapılır.',
    ]);
  });
});

describe('agaciDenetle', () => {
  it('iç içe değerleri anahtarıyla denetler ve anahtar adını da denetler', () => {
    const bulgular = agaciDenetle('ornek.json', {
      iyi: { metin: 'Ayı kapatın.' },
      kotu: { metin: 'Rapor hazır; bitti.' },
      bugün: 'Bugün',
    });
    expect(bulgular.map((b) => b.anahtar)).toEqual(['kotu.metin', 'bugün']);
    expect(bulgular.every((b) => b.duzey === 'hata')).toBe(true);
  });

  it('metin olmayan değeri hata sayar', () => {
    const bulgular = agaciDenetle('ornek.json', { sayi: 3 });
    expect(bulgular).toHaveLength(1);
  });
});
