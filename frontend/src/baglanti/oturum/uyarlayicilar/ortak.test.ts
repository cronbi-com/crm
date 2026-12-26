/**
 * Kabul cümlesi: Proje kodunu backend verir. Frontend iki örnek projeyle sınırlı değildir.
 * Biçimi doğru her kod kabul edilir. Eksik ya da bozuk kod reddedilir.
 * Projenin adını da backend verir. Ad gelmezse ekranda kod yazar, boş etiket yazmaz.
 */
import { describe, expect, it } from 'vitest';
import { OTURUM_HATA_KODLARI, OturumHatasi, projeAdi } from '../port';
import { oturumaCevir } from './ortak';

const govde = (degisiklik: Record<string, unknown> = {}) => ({
  kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
  roller: ['sahip'],
  aktif_rol: 'sahip',
  ortak_kodu: null,
  proje: 'canli',
  csrf_belirteci: 'abc',
  ...degisiklik,
});

function hataKodu(deger: unknown): string | null {
  try {
    oturumaCevir(deger);
    return null;
  } catch (hata) {
    return hata instanceof OturumHatasi ? hata.kod : 'baska';
  }
}

describe('oturumaCevir: proje kodu', () => {
  it.each(['canli', 'thoptan', 'great-doers', 'proje2', 'istoc', 'segika', 'a', '9-lar'])(
    'biçimi doğru "%s" kodunu kabul eder',
    (proje) => {
      expect(oturumaCevir(govde({ proje })).oturum.proje).toBe(proje);
    },
  );

  it.each<[string, unknown]>([
    ['eksik kod', undefined],
    ['boş kod', ''],
    ['null', null],
    ['sayı', 7],
    ['büyük harf', 'Canli'],
    ['boşluk', 'canli proje'],
    ['Türkçe harf', 'canlı'],
    ['alt çizgi', 'canli_1'],
    ['eğik çizgi', 'canli/1'],
    ['nokta', 'canli.com'],
  ])('%s gelirse yanıtı geçersiz sayar', (_ad, proje) => {
    expect(hataKodu(govde({ proje }))).toBe(OTURUM_HATA_KODLARI.gecersizYanit);
  });
});

describe('oturumaCevir: proje adı', () => {
  it('backend adı gönderirse adı taşır ve ekran adı yazar', () => {
    const { oturum } = oturumaCevir(govde({ proje_adi: 'Canlı Deneme' }));
    expect(oturum.projeAdi).toBe('Canlı Deneme');
    expect(projeAdi(oturum)).toBe('Canlı Deneme');
  });

  it.each<[string, unknown]>([
    ['ad gelmezse', undefined],
    ['ad null ise', null],
    ['ad boşsa', ''],
    ['ad yalnız boşluksa', '   '],
    ['ad metin değilse', 12],
  ])('%s ekran kodu yazar, boş etiket yazmaz', (_ad, proje_adi) => {
    const { oturum } = oturumaCevir(govde({ proje_adi }));
    expect(oturum.projeAdi ?? null).toBeNull();
    expect(projeAdi(oturum)).toBe('canli');
  });

  it('adın başındaki ve sonundaki boşluğu atar', () => {
    expect(projeAdi(oturumaCevir(govde({ proje_adi: '  Thoptan ' })).oturum)).toBe('Thoptan');
  });
});

describe('oturumaCevir ile ortağın adı', () => {
  it('adı taşır, ad gelmezse ya da boşsa alanı hiç yazmaz', () => {
    const ortak = { roller: ['ortak'], aktif_rol: 'ortak', ortak_kodu: 'istoc-cozum-05' };
    const cevir = (ek: Record<string, unknown>) => oturumaCevir(govde({ ...ortak, ...ek })).oturum;
    expect(cevir({ ortak_adi: ' Seda Özdemir ' }).ortakAdi).toBe('Seda Özdemir');
    for (const ad of [undefined, null, '  ', 5]) {
      expect(cevir({ ortak_adi: ad })).not.toHaveProperty('ortakAdi');
    }
  });
});
