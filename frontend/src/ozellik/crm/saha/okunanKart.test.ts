/** Kabul cümlesi: Kartvizitten okunan bilgi kişinin yazdığının üzerine hiçbir zaman yazılmaz. */
import { describe, expect, it } from 'vitest';
import { KART_OKUNMADI } from '@/baglanti/api/mock/kartvizit';
import {
  alanIsareti,
  bosAlanlaraYaz,
  eskiOkumayiSil,
  kartEki,
  karttanOneriler,
} from './okunanKart';

const KART = {
  ...KART_OKUNMADI,
  okundu: true,
  ad: 'Deniz',
  soyad: 'Aktaş',
  kurum: 'Aktaş Züccaciye',
  telefonlar: ['+90 555 010 20 30', '+90 212 555 01 02'],
  eposta: 'deniz@ornek.test',
};
const TASLAK = { alanlar: {}, okunan: {}, kontrol: [] };

describe('karttan okunan bilgi', () => {
  it('formun alanlarına çevrilir, boş alan öneri olmaz', () => {
    expect(karttanOneriler(KART, '+90 555 010 20 30')).toEqual({
      oneriler: {
        ad: 'Deniz Aktaş',
        kurum_adi: 'Aktaş Züccaciye',
        eposta: 'deniz@ornek.test',
        telefon: '+90 555 010 20 30',
      },
      kontrol: [],
    });
  });

  it('uymayan alan kontrol ister, ekranda olmayan alan istemez', () => {
    const kontrol = ['soyad', 'telefonlar', 'eposta', 'site'] as const;
    const kart = { ...KART, soyad: '', kontrol: [...kontrol] };
    expect(karttanOneriler(kart, '').kontrol).toEqual(['ad', 'eposta', 'telefon']);
    // Kartta okunan başka bir numara varsa telefon alanı dolar, kontrol istemez.
    expect(karttanOneriler(kart, '+90 555 010 20 30').kontrol).toEqual(['ad', 'eposta']);
    expect(karttanOneriler({ ...KART, soyad: 'x'.repeat(99) }, '')).toMatchObject({
      kontrol: ['ad'],
      oneriler: { kurum_adi: 'Aktaş Züccaciye' },
    });
  });

  it('yalnız boş alana yazılır', () => {
    const oneriler = { ad: 'Deniz Aktaş', kurum_adi: 'Aktaş Züccaciye' };
    const sonuc = bosAlanlaraYaz({ ad: 'Ege', kurum_adi: ' ' }, oneriler, null);
    expect(sonuc.kart).toEqual({ ad: 'Ege', kurum_adi: 'Aktaş Züccaciye' });
    expect(sonuc.yazilan).toEqual({ kurum_adi: 'Aktaş Züccaciye' });
  });

  it('imlecin durduğu boş alana yazılmaz, alan bekler', () => {
    const sonuc = bosAlanlaraYaz({}, { ad: 'Deniz Aktaş', kurum_adi: 'Aktaş' }, 'ad');
    expect(sonuc.kart).toEqual({ kurum_adi: 'Aktaş' });
    expect(sonuc.kalan).toEqual({ ad: 'Deniz Aktaş' });
  });

  it('yeni kart önceki kartın değerini bırakmaz, kişinin yazdığı kalır', () => {
    const kart = { ad: 'Ege Örnek', kurum_adi: 'Eski Firma', sehir: 'Bursa' };
    const okunan = { ad: 'Eski Ad', kurum_adi: 'Eski Firma' };
    expect(eskiOkumayiSil(kart, okunan)).toEqual({ ...kart, kurum_adi: '' });
  });

  it('işaret kişi değeri değiştirince kalkar', () => {
    const okunan = { ad: 'Deniz' };
    expect(alanIsareti({ ...TASLAK, okunan, alanlar: { ad: 'Deniz' } }, 'ad')).toBe('okundu');
    expect(alanIsareti({ ...TASLAK, okunan, alanlar: { ad: 'Deniz A' } }, 'ad')).toBeNull();
    expect(alanIsareti({ ...TASLAK, kontrol: ['ad'] }, 'ad')).toBe('kontrol');
    expect(alanIsareti({ ...TASLAK, kontrol: ['ad'], alanlar: { ad: 'Ege' } }, 'ad')).toBeNull();
  });

  it('adres ve internet adresi ayrı durur', () => {
    expect(kartEki({ ...KART, adres: 'İstoç 5. Ada', site: 'aktas.ornek.test' })).toBe(
      'İstoç 5. Ada\naktas.ornek.test',
    );
    expect(kartEki(KART)).toBe('');
  });
});
