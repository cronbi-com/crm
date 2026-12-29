import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/uygulama/i18n';
import { ADRESLER } from '@/uygulama/adresler';
import type * as RolGezinmesi from '@/ozellik/giris/rolGezinmesi';
import type { MenuTercihi } from '@/baglanti/api/menuTercihi';
import type { Rol } from '@/baglanti/oturum';
import { gorunenAyarGruplari } from '@/uygulama/hooks/ayarGruplari';
import { adresGorunurMu, yalnizSatisMi } from '@/ozellik/giris/rolGezinmesi';
import { DAHA_FAZLA_KIMLIGI, gezinmeModeli, personelMi } from './gezinme';

vi.mock('@/ozellik/giris/rolGezinmesi', async (asil) => {
  const modul = await asil<typeof RolGezinmesi>();
  return { ...modul, adresGorunurMu: vi.fn(modul.adresGorunurMu) };
});
const { adresGorunurMu: gercekAdresGorunurMu } = await vi.importActual<typeof RolGezinmesi>(
  '@/ozellik/giris/rolGezinmesi',
);

beforeEach(() => {
  vi.mocked(adresGorunurMu).mockImplementation(gercekAdresGorunurMu);
});

const ROLLER: readonly Rol[] = ['sahip', 'muhasebe', 'operasyon', 'destek', 'ag-lideri', 'ortak'];

const t = i18n.getFixedT('tr');

describe('gezinme modeli', () => {
  it('satış ekranlarını gören rolde telefonun sekmeleri satış işiyle başlar', () => {
    const model = gezinmeModeli('ag-lideri', t, '2026-11');
    expect(model.telefonSekmeleri.map((s) => s.etiket)).toEqual([
      'Bugün',
      'Adaylar',
      'Fırsatlar',
      'Daha fazla',
    ]);
    expect(model.telefonSekmeleri.map((s) => s.yol)).toEqual([
      '/',
      '/crm/adaylar',
      '/crm/firsatlar',
      null,
    ]);
    // Dashboard, Hakediş ve Ağım "Daha fazla" listesinin başındadır.
    expect(model.dahaFazla.slice(0, 3).map((o) => o.etiket)).toEqual([
      'Genel özet',
      'Hakediş',
      'Ağım',
    ]);
  });

  it('satış ekranı olmayan rolde telefonun sekmeleri değişmez', () => {
    vi.mocked(adresGorunurMu).mockImplementation(
      (rol, kimlik, yalnizSatis) =>
        !kimlik.startsWith('crm-') && gercekAdresGorunurMu(rol, kimlik, yalnizSatis),
    );
    const model = gezinmeModeli('ag-lideri', t, '2026-11');
    expect(model.telefonSekmeleri.map((s) => s.kimlik)).toEqual([
      'dashboard',
      'bugun',
      'hakedis-aylar',
      DAHA_FAZLA_KIMLIGI,
    ]);
    expect(model.dahaFazla[0]?.kimlik).toBe('ag');
  });

  const TERCIH: MenuTercihi = {
    secenekler: ['crm-adaylar', 'crm-firsatlar', 'crm-gorevler', 'crm-destek', 'dashboard'],
    sekmeler: ['crm-gorevler', 'dashboard'],
    surum: '1',
  };

  it('kullanıcı telefonun 2. ve 3. sekmesini seçer, "Bugün" ve "Daha fazla" yerinde kalır', () => {
    const model = gezinmeModeli('ortak', t, '2026-11', {}, TERCIH);
    expect(model.telefonSekmeleri.map((s) => s.etiket)).toEqual([
      'Bugün',
      'Görevler',
      'Genel özet',
      'Daha fazla',
    ]);
    const listede = model.dahaFazla.map((o) => o.kimlik);
    expect(listede).toEqual(expect.arrayContaining(['crm-adaylar', 'crm-firsatlar']));
    expect(listede).not.toContain('crm-gorevler');
    expect(listede).not.toContain('dashboard');
  });

  it('görünmeyen ekran listelenmez ve yerine hazır ekran gelir', () => {
    vi.mocked(adresGorunurMu).mockImplementation(
      (rol, kimlik, yalnizSatis) =>
        kimlik !== 'crm-destek' && gercekAdresGorunurMu(rol, kimlik, yalnizSatis),
    );
    const model = gezinmeModeli(
      'ortak',
      t,
      '2026-11',
      {},
      {
        ...TERCIH,
        sekmeler: ['crm-adaylar', 'crm-destek'],
      },
    );
    expect(model.altMenu?.secenekler.map((o) => o.kimlik)).not.toContain('crm-destek');
    expect(model.altMenu?.secili).toEqual(['crm-adaylar', 'crm-firsatlar']);
  });

  it('seçim okunamadıysa hazır sıra kalır ve ayar görünmez', () => {
    const model = gezinmeModeli('ortak', t, '2026-11');
    expect(model.altMenu).toBeNull();
    expect(model.telefonSekmeleri[1]?.kimlik).toBe('crm-adaylar');
  });

  it('yalnız satış takibi açıksa boş kalan sekmeyi Görevler doldurur', () => {
    vi.mocked(adresGorunurMu).mockImplementation(
      (rol, kimlik, yalnizSatis) =>
        kimlik.startsWith('crm-') && gercekAdresGorunurMu(rol, kimlik, yalnizSatis),
    );
    const model = gezinmeModeli('sahip', t, '2026-11');
    expect(model.telefonSekmeleri.map((s) => s.kimlik)).toEqual([
      'crm-adaylar',
      'crm-firsatlar',
      'crm-gorevler',
      DAHA_FAZLA_KIMLIGI,
    ]);
    expect(model.dahaFazla.map((o) => o.kimlik)).not.toContain('dashboard');
  });

  it('her rolde menünün ilk öğesi Dashboard, ikinci öğesi Bugün olur', () => {
    for (const rol of ROLLER) {
      const model = gezinmeModeli(rol, t, '2026-11');
      expect([rol, model.masaustuAna.slice(0, 2).map((o) => o.kimlik)]).toEqual([
        rol,
        ['dashboard', 'bugun'],
      ]);
      // Telefonda Dashboard "Daha fazla" listesinin ilk öğesidir.
      expect([rol, model.dahaFazla[0]?.kimlik]).toEqual([rol, 'dashboard']);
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

  it('müşteri desteğinde destek ekranları satış ekranlarından önce gelir', () => {
    const model = gezinmeModeli('destek', t, '2026-11');
    expect(model.telefonSekmeleri.map((s) => s.etiket)).toEqual([
      'Bugün',
      'Destek talepleri',
      'Görevler',
      'Daha fazla',
    ]);
    expect(model.satisGruplari.map((g) => g.kimlik)).toEqual(['destek', 'satis']);
    // Tek ayarı hazır yanıtlardır. Ona "Ayarlar" sayfasından girer.
    expect(model.genel.map((o) => o.kimlik)).toContain('crm-ayarlar');
    expect(gorunenAyarGruplari('destek', false).flatMap((g) => g.ogeler)).toEqual([
      'crm-destek-hazir-yanitlar',
    ]);
    expect(model.satis[0]?.kimlik).toBe('crm-destek');
    const hepsi = [...model.masaustuAna, ...model.satis, ...model.yonetim, ...model.genel].map(
      (o) => o.kimlik,
    );
    // Göremediği ekran menüde yer almaz.
    for (const kimlik of [
      'hakedis-aylar',
      'ag',
      'musteriler',
      'odemeler',
      'belgeler',
      'crm-raporlar',
      'crm-kullanicilar',
      'crm-urunler',
      'crm-silinenler',
      'crm-denetim-kaydi',
      'crm-abonelik',
    ]) {
      expect(hepsi, kimlik).not.toContain(kimlik);
    }
    expect(model.yonetim).toEqual([]);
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

  it('daha fazla listesinde yardım ve asistan vardır, hesap girişi ayrıdır', () => {
    const model = gezinmeModeli('ortak', t, '2026-11');
    const kimlikler = model.dahaFazla.map((o) => o.kimlik);
    expect(kimlikler).toEqual(expect.arrayContaining(['yardim', 'asistan']));
    // "Hesabım" listede değil, çıkış düğmesinin yanında kendi bağlantısıyla durur.
    expect(kimlikler).not.toContain('profil');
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
      'bugun',
      'crm-adaylar',
      'crm-firsatlar',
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
    for (const kimlik of ['baglantilar', 'odemeler', 'belgeler']) {
      expect(kimlikler).not.toContain(kimlik);
    }
    expect(model.yonetim.map((o) => o.kimlik)).not.toContain('yonetim-turler');
  });

  it('hakediş ortağı kaydı olmayan satışçı yalnız satış ekranlarını görür', () => {
    const model = gezinmeModeli('ortak', (a) => a, '2026-11', { yalnizSatis: true });
    expect(model.masaustuAna.map((o) => o.kimlik)).toEqual(['dashboard', 'bugun']);
    expect(model.telefonSekmeleri.map((s) => s.kimlik)).toEqual([
      'bugun',
      'crm-adaylar',
      'crm-firsatlar',
      DAHA_FAZLA_KIMLIGI,
    ]);
    expect(model.dahaFazla.map((o) => o.kimlik)).not.toContain('crm-adaylar');
    expect(model.dahaFazla[0]?.kimlik).toBe('dashboard');
    expect(model.dahaFazla.map((o) => o.kimlik)).not.toContain('hakedis-aylar');
    expect(model.dahaFazla.map((o) => o.kimlik)).toContain('crm-gorevler');
    expect(yalnizSatisMi('ortak', null)).toBe(true);
    expect(yalnizSatisMi('ortak', 'segika-01')).toBe(false);
    expect(yalnizSatisMi('sahip', null)).toBe(false);
  });
});
