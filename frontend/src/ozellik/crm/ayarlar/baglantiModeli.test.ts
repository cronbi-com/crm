/**
 * Kabul cümlesi: Ekran yalnız güvenli yetki adresini açar. Uygulama içi adres sayfayı yenilemez.
 */
import { describe, expect, it } from 'vitest';
import { DURUM_EYLEMI, yetkiAdresiniCoz } from './baglantiModeli';

describe('yetkiAdresiniCoz', () => {
  it('uygulama içi adresi yola ve sorguya ayırır', () => {
    expect(yetkiAdresiniCoz('/crm/ayarlar/baglantilar/ornek-onay?tur=gmail')).toEqual({
      tur: 'ic',
      yol: '/crm/ayarlar/baglantilar/ornek-onay',
      arama: { tur: 'gmail' },
    });
  });

  it('sağlayıcının https adresini olduğu gibi verir', () => {
    const adres = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x&state=y';
    expect(yetkiAdresiniCoz(adres)).toEqual({ tur: 'dis', adres });
    expect(yetkiAdresiniCoz('http://localhost:8000/api/method/x')?.tur).toBe('dis');
  });

  it('güvensiz adresi açmaz', () => {
    for (const adres of [
      'javascript:alert(1)',
      'data:text/html,x',
      'http://kotu.example/izin',
      '//kotu.example/izin',
      '/\\kotu.example',
      'izin',
      '',
    ]) {
      expect(yetkiAdresiniCoz(adres)).toBeNull();
    }
  });
});

describe('DURUM_EYLEMI', () => {
  it('her durumun tek eylemi vardır, kurulmamış bağlantının eylemi yoktur', () => {
    expect(DURUM_EYLEMI).toEqual({
      kurulmadi: null,
      'bagli-degil': 'bagla',
      bagli: 'kaldir',
      hata: 'yeniden-bagla',
    });
  });
});
