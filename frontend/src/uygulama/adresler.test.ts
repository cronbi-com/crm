import { describe, expect, it } from 'vitest';
import { ADRESLER, surenIslerGorunurMu } from './adresler';

describe('adres tablosu', () => {
  it('ay seçimi yalnız sayfası bir ay olan ekranlarda sayfayı değiştirir', () => {
    const sayfaSecenler = ADRESLER.filter((a) => a.aySecimi === 'sayfa');
    expect(sayfaSecenler.map((a) => a.kimlik)).toEqual(['hakedis-ay', 'yonetim-ay-kapanisi']);
    // Seçim adresteki ayı değiştirir. Başka parametre isteyen adreste yeni ayın kaydı bilinemez.
    for (const adres of sayfaSecenler) expect(adres.yol.match(/\$\w+/g)).toEqual(['$ay']);
  });

  it('satış takibi ekranlarının hiçbirinde ay seçimi yoktur', () => {
    const satis = ADRESLER.filter((a) => a.ozellik === 'crm');
    expect(satis.length).toBeGreaterThan(20);
    expect(satis.filter((a) => a.aySecimi)).toEqual([]);
  });

  it('süren işler yalnız yönetim ve muhasebe sayfalarında görünür', () => {
    for (const kimlik of ['yonetim-kararlar', 'yonetim-ay-kapanisi', 'yonetim-vergi']) {
      expect([kimlik, surenIslerGorunurMu(kimlik)]).toEqual([kimlik, true]);
    }
    for (const kimlik of ['crm-adaylar', 'bugun', 'dashboard', 'musteriler', 'asistan', null]) {
      expect([kimlik, surenIslerGorunurMu(kimlik)]).toEqual([kimlik, false]);
    }
  });
});
