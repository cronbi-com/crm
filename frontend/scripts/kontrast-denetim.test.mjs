import { describe, expect, it } from 'vitest';
import * as tokenlar from '../src/tasarim/tokenlar.ts';
import {
  denetle,
  kontrastOrani,
  hexRgb,
  USTU_ISTISNALARI,
  ustuRenkleriDenetle,
} from './kontrast-denetim.mjs';

/** Gerçek tokenları bozan kötü örnek: gri gövde metni ve açık zeminde sarı metin. */
function kotuOrnek() {
  return {
    ...tokenlar,
    markaliRenkler(marka) {
      const gercek = tokenlar.markaliRenkler(marka);
      return {
        ...gercek,
        acik: { ...gercek.acik, metin: '#777777', vurguMetin: gercek.acik.vurguDolgu },
      };
    },
  };
}

/**
 * Karanlık temayı bozan kötü örnek. Açık tema sağlamdır, yalnız karanlık renkler kötüdür:
 * soluk ikincil metin, zeminde kaybolan kenar ve koyu bölümde okunmayan durum metni.
 */
function kotuKaranlikOrnek() {
  return {
    ...tokenlar,
    markaliRenkler(marka) {
      const gercek = tokenlar.markaliRenkler(marka);
      return {
        ...gercek,
        karanlik: { ...gercek.karanlik, metinIkincil: '#6B675F', kenar: '#2A2823' },
      };
    },
    durumRenkleri: {
      ...tokenlar.durumRenkleri,
      karanlikKoyu: {
        ...tokenlar.durumRenkleri.karanlikKoyu,
        hata: { zemin: '#3D1010', metin: '#8A4A4A', ikon: '#5A2020' },
      },
    },
  };
}

describe('kontrastOrani', () => {
  it('siyah ve beyaz için 21 verir', () => {
    expect(kontrastOrani('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });

  it('aynı renk için 1 verir', () => {
    expect(kontrastOrani('#FFC20E', '#FFC20E')).toBeCloseTo(1, 5);
  });

  it('kısa onaltılık yazımı okur', () => {
    expect(hexRgb('#fff')).toEqual([255, 255, 255]);
  });

  it('geçersiz rengi reddeder', () => {
    expect(() => hexRgb('kirmizi')).toThrow();
  });
});

describe('denetle', () => {
  it('kötü örnekte başarısız olur', () => {
    const sonuc = denetle(kotuOrnek());
    expect(sonuc.gecti).toBe(false);
    const kalanlar = sonuc.satirlar.filter((satir) => !satir.gecti);
    expect(kalanlar.some((satir) => satir.on === 'metin' && satir.set === 'acik')).toBe(true);
    expect(kalanlar.some((satir) => satir.on === 'vurguMetin' && satir.set === 'acik')).toBe(true);
  });

  it('kötü karanlık örnekte başarısız olur ve açık temayı suçlamaz', () => {
    const sonuc = denetle(kotuKaranlikOrnek());
    expect(sonuc.gecti).toBe(false);
    const kalanlar = sonuc.satirlar.filter((satir) => !satir.gecti);
    expect(kalanlar.some((s) => s.on === 'metinIkincil' && s.set === 'karanlik')).toBe(true);
    expect(kalanlar.some((s) => s.on === 'kenar' && s.set === 'karanlik')).toBe(true);
    expect(kalanlar.some((s) => s.on === 'durum.hata.metin' && s.set === 'karanlikKoyu')).toBe(
      true,
    );
    expect(kalanlar.some((s) => s.on === 'durum.hata.ikon' && s.set === 'karanlikKoyu')).toBe(true);
    expect(kalanlar.every((s) => s.set === 'karanlik' || s.set === 'karanlikKoyu')).toBe(true);
  });

  it('iki markayı ve iki temanın dört bölgesini denetler', () => {
    const sonuc = denetle(tokenlar);
    const anahtarlar = new Set(
      sonuc.satirlar.filter((s) => s.marka !== '-').map((satir) => `${satir.marka}/${satir.set}`),
    );
    const beklenen = new Set();
    for (const marka of ['istoc', 'segika']) {
      for (const set of ['acik', 'koyu', 'karanlik', 'karanlikKoyu'])
        beklenen.add(`${marka}/${set}`);
    }
    expect(anahtarlar).toEqual(beklenen);
    // Her çift iki temada da denetlenir: açık sayfanın her çifti karanlık sayfada da vardır.
    const ciftler = (set) =>
      sonuc.satirlar
        .filter((s) => s.marka === 'istoc' && s.set === set && s.esik !== null)
        .map((s) => `${s.on}>${s.arka}`);
    for (const cift of ciftler('acik')) expect(ciftler('karanlik')).toContain(cift);
    for (const cift of ciftler('koyu')) expect(ciftler('karanlikKoyu')).toContain(cift);
  });

  it('ana yüzeydeki işareti, ipucunu ve anahtar topuzunu her bölgede denetler', () => {
    const sonuc = denetle(tokenlar);
    for (const set of ['acik', 'koyu', 'karanlik', 'karanlikKoyu']) {
      const satirlar = sonuc.satirlar.filter((s) => s.marka === 'istoc' && s.set === set);
      const cift = (on, arka) => satirlar.find((s) => s.on === on && s.arka === arka);
      expect(cift('birincilUstuIsaret', 'birincil')?.esik, set).toBe(3);
      expect(cift('birincilUstuIsaret', 'birincilUzerinde')?.esik, set).toBe(3);
      expect(cift('ipucuMetin', 'ipucuZemin')?.esik, set).toBe(7);
      // Anahtarın topuzu ana düğme üstü metin rengindedir. Kapalı yol kenar rengindedir.
      expect(cift('birincilUstuMetin', 'kenar')?.esik, set).toBe(3);
    }
  });

  it('karanlık sayfada ana yüzeyde sarı işareti ve soluk ipucunu yakalar', () => {
    // İnceleme bulgusu: kâğıt rengi ana yüzeyde marka sarısı 1,4:1 kalır. İpucu yazısı 1,8:1 kalır.
    const kotu = {
      ...tokenlar,
      markaliRenkler(marka) {
        const gercek = tokenlar.markaliRenkler(marka);
        return {
          ...gercek,
          karanlik: {
            ...gercek.karanlik,
            birincilUstuIsaret: gercek.karanlik.vurguDolgu,
            ipucuZemin: '#424242',
            ipucuMetin: '#14171C',
          },
        };
      },
    };
    const kalanlar = denetle(kotu).satirlar.filter((s) => !s.gecti);
    expect(kalanlar.some((s) => s.on === 'birincilUstuIsaret' && s.set === 'karanlik')).toBe(true);
    expect(kalanlar.some((s) => s.on === 'ipucuMetin' && s.set === 'karanlik')).toBe(true);
    expect(kalanlar.every((s) => s.set === 'karanlik')).toBe(true);
  });

  it('grafiğin eksen yazısını ve ızgara çizgisini her bölgede denetler', () => {
    // Grafik eksen ve gösterge yazısını ikincil metin rengiyle, ızgarayı ayırıcı rengiyle çizer.
    const sonuc = denetle(tokenlar);
    for (const set of ['acik', 'koyu', 'karanlik', 'karanlikKoyu']) {
      const satirlar = sonuc.satirlar.filter((s) => s.marka === 'istoc' && s.set === set);
      const cift = (on, arka) => satirlar.find((s) => s.on === on && s.arka === arka);
      for (const arka of ['zemin', 'yuzey']) {
        expect(cift('metinIkincil', arka)?.esik, set).toBeGreaterThanOrEqual(4.5);
        // Izgara çizgisi siliktir ama görünür: yüzeyden ayırt edilir.
        expect(cift('ayirici', arka)?.esik, set).toBe(1.2);
        expect(cift('ayirici', arka)?.gecti, set).toBe(true);
      }
    }
    const kotu = {
      ...tokenlar,
      markaliRenkler(marka) {
        const gercek = tokenlar.markaliRenkler(marka);
        return { ...gercek, karanlik: { ...gercek.karanlik, ayirici: gercek.karanlik.yuzey } };
      },
    };
    const kalanlar = denetle(kotu).satirlar.filter((s) => !s.gecti);
    expect(
      kalanlar.some((s) => s.on === 'ayirici' && s.arka === 'yuzey' && s.set === 'karanlik'),
    ).toBe(true);
  });

  it('belge kâğıdındaki mürekkebi de denetler', () => {
    const sonuc = denetle(tokenlar);
    expect(sonuc.satirlar.some((s) => s.on === 'belge.murekkep' && s.gecti)).toBe(true);
  });

  it('gerçek tokenlarda geçer', () => {
    const sonuc = denetle(tokenlar);
    const kalanlar = sonuc.satirlar.filter((satir) => !satir.gecti);
    expect(kalanlar).toEqual([]);
    expect(sonuc.gecti).toBe(true);
  });
});

/*
 * "Üstü" renkleri: vurgu üstü metin, ana düğme üstü metin ve ana yüzey üstü işaret.
 * Bu renkler yalnız kendi dolgusunun üstünde okunur. Dolgu yoksa yazı zeminde kaybolur.
 * Ekran ölçümünün bulgusu (R2): açıklama sonucunun dolgusu kaldırılmış ama yazı rengi kalmıştı.
 * Karanlık temada yazı 1,04:1 kontrastla görünmez oldu. Token denetimi bunu göremez:
 * iki token da geçerlidir, yanlış olan eşleşmedir.
 */
describe('ustuRenkleriDenetle', () => {
  const yol = 'src/katalog/Yeni/Yeni.module.css';
  const nedenler = (css, dosya = yol) =>
    ustuRenkleriDenetle(css, dosya)
      .map((h) => h.neden)
      .join('\n');

  it('dolgusu olmayan kuralda üstü rengini reddeder (R2 örneği)', () => {
    const kotu = `
      .sonucKarti { background: var(--sp-renk-vurgu-dolgu); color: var(--sp-renk-vurgu-ustu-metin); }
      .bolum[data-yuzey='yok'] .sonucKarti { background: none; color: var(--sp-renk-metin); }
      .sonuc .cumle { color: var(--sp-renk-vurgu-ustu-metin); }
    `;
    const hatalar = ustuRenkleriDenetle(kotu, yol);
    expect(hatalar).toHaveLength(1);
    expect(hatalar[0].satir).toBe(4);
    expect(hatalar[0].neden).toContain('.sonuc .cumle');
    expect(hatalar[0].neden).toContain('--sp-renk-vurgu-dolgu');
  });

  it('dolguyla aynı kuraldaki ve dolgulu üst kuralın altındaki üstü rengini kabul eder', () => {
    const iyi = `
      .kart { background: var(--sp-renk-vurgu-dolgu); color: var(--sp-renk-vurgu-ustu-metin); }
      .dugme { background-color: var(--sp-renk-birincil); color: var(--sp-renk-birincil-ustu-metin); }
      .menu[aria-current='page'] { background: var(--sp-renk-birincil); }
      .menu[aria-current='page'] .ikon { color: var(--sp-renk-birincil-ustu-isaret); }
      .cubuk { background: var(--sp-renk-birincil); --sp-odak-renk: var(--sp-renk-birincil-ustu-isaret); }
      .kart .yazi { color: inherit; }
    `;
    expect(nedenler(iyi)).toBe('');
  });

  it('aynı :global() içinde yazılan alt öğeyi dolgulu kuralın altında sayar', () => {
    // CSS modülünde alt öğe çoğu zaman aynı :global() sarmalının içinde yazılır.
    // Sarmal seçicinin anlamını değiştirmez. Kural dolgulu kuralın altındadır.
    const iyi = `
      .grup[data-sarili] :global(.ant-item:has(.ant-input:checked)) {
        background: var(--sp-renk-birincil);
        color: var(--sp-renk-birincil-ustu-metin);
      }
      .grup[data-sarili]
        :global(.ant-item:has(.ant-input:checked) .ant-label) {
        color: var(--sp-renk-birincil-ustu-metin);
      }
    `;
    expect(nedenler(iyi)).toBe('');
    // Sarmal yanlış kuralı kurtarmaz: başka öğenin altındaki kullanım yine hatadır.
    const kotu = `
      .grup :global(.ant-item-secili) { background: var(--sp-renk-birincil); }
      .grup :global(.ant-item-secilmemis .ant-label) { color: var(--sp-renk-birincil-ustu-metin); }
    `;
    expect(ustuRenkleriDenetle(kotu, yol)).toHaveLength(1);
  });

  it('ana düğme üstü metni ve işareti de yalnız ana yüzeyde kabul eder', () => {
    expect(nedenler('.a { color: var(--sp-renk-birincil-ustu-metin); }')).toContain(
      '--sp-renk-birincil',
    );
    expect(nedenler('.a { fill: var(--sp-renk-birincil-ustu-isaret); }')).toContain(
      '--sp-renk-birincil',
    );
    // Başka bir dolgunun üstünde de geçersizdir.
    expect(
      nedenler('.a { background: var(--sp-renk-yuzey); color: var(--sp-renk-vurgu-ustu-metin); }'),
    ).toContain('--sp-renk-vurgu-dolgu');
  });

  it('istisna yalnız kayıtlı dosyada ve kayıtlı seçicide geçerlidir, gerekçesi yazılıdır', () => {
    for (const istisna of USTU_ISTISNALARI) expect(istisna.neden.length).toBeGreaterThan(20);
    const istisna = USTU_ISTISNALARI[0];
    const css = `${istisna.secici} { color: var(--sp-renk-birincil-ustu-metin); }`;
    expect(nedenler(css, istisna.yol)).toBe('');
    expect(nedenler(css, yol)).not.toBe('');
  });
});
