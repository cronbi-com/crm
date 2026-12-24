import i18n from 'i18next';
import { describe, expect, it } from 'vitest';
import { OturumHatasi, OTURUM_HATA_KODLARI } from '@/baglanti/oturum';
import { GIRIS_HATA_KODLARI } from '@/baglanti/oturum/girisHatalari';
import { hataMetni, hedefAdresiSec } from './girisModeli';

const t = i18n.getFixedT('tr');

describe('hedefAdresiSec', () => {
  it('prefers a safe ?donus= address', () => {
    expect(hedefAdresiSec('/ag?tur=x', '/hakedis')).toBe('/ag?tur=x');
  });

  it('uses the address saved when the session expired', () => {
    expect(hedefAdresiSec(undefined, '/hakedis/2026-11')).toBe('/hakedis/2026-11');
  });

  it('ignores an unsafe ?donus= address and falls back', () => {
    expect(hedefAdresiSec('https://kotu.ornek.test', '/hakedis')).toBe('/hakedis');
    expect(hedefAdresiSec('//kotu.ornek.test', null)).toBe('/dashboard');
  });

  it('goes to the landing page (Dashboard, the first menu item) when nothing is known', () => {
    expect(hedefAdresiSec(undefined, null)).toBe('/dashboard');
  });

  it('treats the root address as "no page asked for" and opens the landing page', () => {
    expect(hedefAdresiSec('/', null)).toBe('/dashboard');
    expect(hedefAdresiSec(undefined, '/')).toBe('/dashboard');
  });
});

describe('hataMetni', () => {
  it('returns null when there is no error', () => {
    expect(hataMetni(null, t)).toBeNull();
  });

  it.each([
    [GIRIS_HATA_KODLARI.girisHatali, 'E-posta ya da parola yanlış'],
    [GIRIS_HATA_KODLARI.cokDeneme, 'Biraz bekleyin'],
    [GIRIS_HATA_KODLARI.oturumAcilamadi, 'Çerezlere izin verin'],
    [GIRIS_HATA_KODLARI.kimlikDogrulanamadi, 'yeniden basın'],
    [GIRIS_HATA_KODLARI.hesapYok, 'Yöneticinize yazın'],
    [OTURUM_HATA_KODLARI.baglantiYok, 'İnternet bağlantınızı kontrol edin'],
    [OTURUM_HATA_KODLARI.sunucuHatasi, 'Birkaç dakika bekleyin'],
    [OTURUM_HATA_KODLARI.hazirDegil, 'Yöneticinize yazın'],
    ['bilinmeyen-kod', 'Giriş yapılamadı'],
  ])('tells the user what to do for %s', (kod, beklenen) => {
    const metin = hataMetni(new OturumHatasi(kod, 'x'), t);
    expect(metin).toContain(beklenen);
  });

  it('never shows the raw English server message', () => {
    const metin = hataMetni(new Error('Invalid Login. Try again.'), t);
    expect(metin).not.toContain('Invalid');
  });
});
