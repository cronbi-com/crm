import { describe, expect, it } from 'vitest';
import { ROLLER } from '@/baglanti/oturum';
import { ADRESLER } from '@/uygulama/adresler';
import {
  adresGorunurMu,
  gorunurAdresler,
  hakedisEkraniKapaliMi,
  ortakKaydiGerekirMi,
  ROL_ADRESLERI,
  SISTEM_YONETICISI_ADRESLERI,
} from './rolGezinmesi';

/** Eski "Özet" adresi. Yalnız paylaşılmış bağlantılar için durur ve Dashboard'a yönlenir. Menüde yoktur. */
const ESKI_OZET = 'yonetim-ozet';
const yonetimAdresleri = ADRESLER.filter((a) => a.bolum === 'yonetim').map((a) => a.kimlik);
const acikAdresler = ADRESLER.filter((a) => a.acik).map((a) => a.kimlik);

describe('rolGezinmesi', () => {
  it('names only addresses from the route table', () => {
    const bilinen = new Set(ADRESLER.map((a) => a.kimlik));
    for (const rol of ROLLER) {
      for (const kimlik of ROL_ADRESLERI[rol]) {
        expect(bilinen.has(kimlik), `${rol}: ${kimlik}`).toBe(true);
      }
    }
  });

  it('gives every closed address to at least one role', () => {
    // Sistem yöneticisinin ekranı role bağlı değildir. İzni sunucu verir.
    const verilen = new Set([
      ...ROLLER.flatMap((rol) => [...ROL_ADRESLERI[rol]]),
      ...SISTEM_YONETICISI_ADRESLERI,
    ]);
    for (const adres of ADRESLER.filter((a) => !a.acik && a.kimlik !== ESKI_OZET)) {
      expect(verilen.has(adres.kimlik), adres.kimlik).toBe(true);
    }
  });

  it('shows open pages (login and error pages) to every role', () => {
    for (const rol of ROLLER) {
      for (const kimlik of acikAdresler) {
        expect(adresGorunurMu(rol, kimlik)).toBe(true);
      }
    }
  });

  it('shows every management page to the owner', () => {
    for (const kimlik of yonetimAdresleri.filter((k) => k !== ESKI_OZET)) {
      expect(adresGorunurMu('sahip', kimlik), kimlik).toBe(true);
    }
  });

  it('keeps the old summary address out of every menu', () => {
    for (const rol of ROLLER) {
      expect(adresGorunurMu(rol, ESKI_OZET), rol).toBe(false);
    }
  });

  it('never shows management pages to partners and network leaders', () => {
    for (const rol of ['ortak', 'ag-lideri'] as const) {
      for (const kimlik of yonetimAdresleri) {
        expect(adresGorunurMu(rol, kimlik), `${rol}: ${kimlik}`).toBe(false);
      }
    }
  });

  it('shows the network only to the network leader among partners', () => {
    expect(adresGorunurMu('ag-lideri', 'ag')).toBe(true);
    expect(adresGorunurMu('ag-lideri', 'ag-ortak')).toBe(true);
    expect(adresGorunurMu('ortak', 'ag')).toBe(false);
  });

  it('keeps the partner-only pages away from staff', () => {
    for (const rol of ['sahip', 'muhasebe', 'operasyon'] as const) {
      for (const kimlik of ['baglantilar', 'belgeler', 'odemeler']) {
        expect(adresGorunurMu(rol, kimlik), `${rol}: ${kimlik}`).toBe(false);
      }
    }
  });

  it.each(ROLLER)('%s "Hesabım" sayfasını açar, ortak kaydı olmasa da', (rol) => {
    expect(adresGorunurMu(rol, 'profil')).toBe(true);
    expect(adresGorunurMu(rol, 'profil', true)).toBe(true);
    expect(ortakKaydiGerekirMi('profil')).toBe(false);
  });

  it('splits management work between accounting and operations', () => {
    expect(adresGorunurMu('muhasebe', 'yonetim-vergi')).toBe(true);
    expect(adresGorunurMu('muhasebe', 'yonetim-odemeler')).toBe(true);
    expect(adresGorunurMu('muhasebe', 'yonetim-turler')).toBe(false);
    expect(adresGorunurMu('operasyon', 'yonetim-turler')).toBe(true);
    expect(adresGorunurMu('operasyon', 'yonetim-vergi')).toBe(false);
  });

  it('returns the visible routes in route-table order', () => {
    const sira = ADRESLER.map((a) => a.kimlik);
    const gorunen = gorunurAdresler('muhasebe').map((a) => a.kimlik);
    expect(gorunen).toEqual([...gorunen].sort((a, b) => sira.indexOf(a) - sira.indexOf(b)));
    // Menünün ilk öğesi Dashboard, ikinci öğesi "Bugün" olur.
    expect(gorunen.slice(0, 2)).toEqual(['dashboard', 'bugun']);
  });

  it('hakediş ve yönetim ekranları yalnız müşteri desteğine kapalıdır', () => {
    for (const kimlik of ['hakedis-ay', 'odemeler', 'ag', 'musteri', 'yonetim-odemeler']) {
      expect(hakedisEkraniKapaliMi('destek', kimlik)).toBe(true);
      expect(hakedisEkraniKapaliMi('operasyon', kimlik)).toBe(false);
    }
    for (const kimlik of ['bugun', 'dashboard', 'yonetim-ozet', 'crm-destek', 'profil']) {
      expect(hakedisEkraniKapaliMi('destek', kimlik)).toBe(false);
    }
  });
});
