import { describe, expect, it } from 'vitest';
import i18n from '@/uygulama/i18n';
import { ADRESLER } from '@/uygulama/adresler';
import type { Rol } from '@/baglanti/oturum';
import { adresGorunurMu, yalnizSatisMi } from '@/ozellik/giris/rolGezinmesi';
import { DAHA_FAZLA_KIMLIGI, gezinmeModeli, personelMi } from './gezinme';

const ROLLER: readonly Rol[] = ['sahip', 'muhasebe', 'operasyon', 'ag-lideri', 'ortak'];

const t = i18n.getFixedT('tr');

describe('gezinme modeli', () => {
  it('telefonda sırayla dört sekme vardır', () => {
    const model = gezinmeModeli('ag-lideri', t, '2026-11');
    expect(model.telefonSekmeleri.map((s) => s.etiket)).toEqual([
      'Dashboard',
      'Bugün',
      'Hakediş',
      'Daha fazla',
    ]);
    expect(model.telefonSekmeleri.map((s) => s.yol)).toEqual(['/dashboard', '/', '/hakedis', null]);
    // Ağ artık "Daha fazla" listesinin başındadır.
    expect(model.dahaFazla[0]).toMatchObject({ kimlik: 'ag', etiket: 'Ağım' });
  });

  it('her rolde menünün ilk öğesi Dashboard, ikinci öğesi Bugün olur', () => {
    for (const rol of ROLLER) {
      const model = gezinmeModeli(rol, t, '2026-11');
      expect([rol, model.masaustuAna.slice(0, 2).map((o) => o.kimlik)]).toEqual([
        rol,
        ['dashboard', 'bugun'],
      ]);
      expect([rol, model.telefonSekmeleri.slice(0, 2).map((s) => s.kimlik)]).toEqual([
        rol,
        ['dashboard', 'bugun'],
      ]);
    }
  });

  it('bütün yollar adres tablosundan gelir', () => {
    const model = gezinmeModeli('sahip', t, '2026-11');
    const yollar = ADRESLER.map((a) => a.yol);
    const ogeler = [...model.masaustuAna, ...model.yonetim, ...model.genel, ...model.dahaFazla];
    for (const oge of ogeler) {
      const adres = ADRESLER.find((a) => a.kimlik === oge.kimlik);
      expect(adres, oge.kimlik).toBeDefined();
      expect(yollar).toContain(adres?.yol);
    }
  });

  it('ay kapanışı bağlantısı seçili ayı kullanır', () => {
    const model = gezinmeModeli('sahip', t, '2026-10');
    const kapanis = model.yonetim.find((o) => o.kimlik === 'yonetim-ay-kapanisi');
    expect(kapanis?.yol).toBe('/yonetim/ay-kapanisi/2026-10');
  });

  it.each(['sahip', 'muhasebe', 'operasyon'] as const)('%s yönetim grubunu görür', (rol) => {
    const model = gezinmeModeli(rol, t, '2026-11');
    expect(personelMi(rol)).toBe(true);
    expect(model.yonetim.length).toBeGreaterThan(0);
    expect(model.dahaFazla.some((o) => o.kimlik === 'yonetim-kararlar')).toBe(true);
    // Özet artık Dashboard sayfasındadır. Menüde ayrı "Özet" yoktur.
    expect(model.dahaFazla.some((o) => o.kimlik === 'yonetim-ozet')).toBe(false);
    expect(model.yonetim.some((o) => o.kimlik === 'yonetim-ozet')).toBe(false);
  });

  it.each(['ortak', 'ag-lideri'] as const)('%s yönetim grubunu görmez', (rol) => {
    const model = gezinmeModeli(rol, t, '2026-11');
    expect(personelMi(rol)).toBe(false);
    expect(model.yonetim).toEqual([]);
    expect(model.dahaFazla.some((o) => o.kimlik.startsWith('yonetim'))).toBe(false);
  });

  it('daha fazla listesinde yardım, profil ve asistan vardır', () => {
    const model = gezinmeModeli('ortak', t, '2026-11');
    const kimlikler = model.dahaFazla.map((o) => o.kimlik);
    expect(kimlikler).toEqual(expect.arrayContaining(['yardim', 'profil', 'asistan']));
    expect(kimlikler).not.toContain('bugun');
  });

  it.each(ROLLER)('%s yalnız rolünün görebileceği adresleri görür', (rol) => {
    const model = gezinmeModeli(rol, t, '2026-11');
    const ogeler = [
      ...model.telefonSekmeleri.filter((s) => s.yol !== null),
      ...model.masaustuAna,
      ...model.yonetim,
      ...model.genel,
      ...model.dahaFazla,
    ];
    for (const oge of ogeler) {
      expect(adresGorunurMu(rol, oge.kimlik), `${rol}: ${oge.kimlik}`).toBe(true);
    }
  });

  it('ortak Ağım öğesini görmez, ödemeleri "Daha fazla" listesinde bulur', () => {
    const model = gezinmeModeli('ortak', t, '2026-11');
    expect(model.telefonSekmeleri.map((s) => s.kimlik)).toEqual([
      'dashboard',
      'bugun',
      'hakedis-aylar',
      'daha-fazla',
    ]);
    expect(model.dahaFazla.map((o) => o.kimlik)).toContain('odemeler');
    expect(model.dahaFazla.map((o) => o.kimlik)).not.toContain('ag');
    expect(model.masaustuAna.map((o) => o.kimlik)).not.toContain('ag');
  });

  it('yönetim ekibi ortağa özel ekranları görmez', () => {
    const model = gezinmeModeli('muhasebe', t, '2026-11');
    const kimlikler = [...model.masaustuAna, ...model.dahaFazla, ...model.genel].map(
      (o) => o.kimlik,
    );
    for (const kimlik of ['baglantilar', 'odemeler', 'belgeler', 'profil']) {
      expect(kimlikler).not.toContain(kimlik);
    }
    expect(model.yonetim.map((o) => o.kimlik)).not.toContain('yonetim-turler');
  });

  it('hakediş ortağı kaydı olmayan satışçı yalnız satış ekranlarını görür', () => {
    const model = gezinmeModeli('ortak', (a) => a, '2026-11', { yalnizSatis: true });
    expect(model.masaustuAna.map((o) => o.kimlik)).toEqual(['dashboard', 'bugun']);
    expect(model.telefonSekmeleri.map((s) => s.kimlik)).toEqual([
      'dashboard',
      'bugun',
      'crm-adaylar',
      DAHA_FAZLA_KIMLIGI,
    ]);
    expect(model.dahaFazla.map((o) => o.kimlik)).not.toContain('crm-adaylar');
    expect(model.dahaFazla.map((o) => o.kimlik)).toContain('crm-firsatlar');
    expect(model.genel.map((o) => o.kimlik)).not.toContain('profil');
    expect(yalnizSatisMi('ortak', null)).toBe(true);
    expect(yalnizSatisMi('ortak', 'segika-01')).toBe(false);
    expect(yalnizSatisMi('sahip', null)).toBe(false);
  });
});
