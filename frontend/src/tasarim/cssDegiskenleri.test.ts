import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cssDegiskenleri, cssMetni, kebab } from './cssDegiskenleri';
import {
  acikDurumRenkleri,
  bosluk,
  hareket,
  koyuDurumRenkleri,
  markaliRenkler,
  yaricap,
  yazi,
  yerlesim,
} from './tokenlar';

describe('kebab', () => {
  it('deve yazımını tireli yazıma çevirir', () => {
    expect(kebab('birincilUstuMetin')).toBe('birincil-ustu-metin');
    expect(kebab('zemin')).toBe('zemin');
  });

  it('rakamın önüne tire koymaz', () => {
    expect(kebab('baslik1')).toBe('baslik1');
    expect(kebab('baslik3')).toBe('baslik3');
  });
});

describe('cssDegiskenleri', () => {
  it('açık sette renk sözleşmesindeki bütün adları üretir', () => {
    const harita = cssDegiskenleri('istoc', 'acik');
    const acik = markaliRenkler('istoc').acik;
    expect(harita['--sp-renk-zemin']).toBe(acik.zemin);
    expect(harita['--sp-renk-yuzey-ikincil']).toBe(acik.yuzeyIkincil);
    expect(harita['--sp-renk-birincil-ustu-metin']).toBe(acik.birincilUstuMetin);
    expect(harita['--sp-renk-birincil-uzerinde']).toBe(acik.birincilUzerinde);
    expect(harita['--sp-renk-vurgu-dolgu']).toBe(acik.vurguDolgu);
    expect(harita['--sp-renk-odak-gosterge']).toBe(acik.odakGosterge);
    expect(harita['--sp-renk-devre-disi-metin']).toBe(acik.devreDisiMetin);
    expect(Object.keys(harita).filter((ad) => ad.startsWith('--sp-renk-'))).toHaveLength(
      Object.keys(acik).length,
    );
  });

  it('durum renklerini üretir', () => {
    const harita = cssDegiskenleri('istoc', 'acik');
    expect(harita['--sp-durum-uyari-zemin']).toBe(acikDurumRenkleri.uyari.zemin);
    expect(harita['--sp-durum-hata-metin']).toBe(acikDurumRenkleri.hata.metin);
    expect(harita['--sp-durum-bilgi-ikon']).toBe(acikDurumRenkleri.bilgi.ikon);
    expect(cssDegiskenleri('istoc', 'koyu')['--sp-durum-basari-zemin']).toBe(
      koyuDurumRenkleri.basari.zemin,
    );
  });

  it('yazı, boşluk, yarıçap, dokunma, hareket, odak ve gölge değişkenlerini üretir', () => {
    const harita = cssDegiskenleri('istoc', 'acik');
    expect(harita['--sp-yazi-aile']).toBe(yazi.aile);
    expect(harita['--sp-yazi-aile-kod']).toBe(yazi.aileKod);
    expect(harita['--sp-yazi-govde']).toBe('16px');
    expect(harita['--sp-yazi-taban']).toBe('14px');
    expect(harita['--sp-yazi-cevap']).toBe(`${yazi.boyut.cevap}px`);
    expect(harita['--sp-satir-govde']).toBe('1.5');
    expect(harita['--sp-agirlik-kalin']).toBe('600');
    expect(harita['--sp-bosluk-b1']).toBe(`${bosluk.b1}px`);
    expect(harita['--sp-bosluk-b7']).toBe(`${bosluk.b7}px`);
    expect(harita['--sp-sayfa-kenari']).toBe('16px');
    expect(harita['--sp-oge-arasi']).toBe(`${yerlesim.ogeArasi.normal}px`);
    expect(harita['--sp-bolum-arasi']).toBe(`${yerlesim.bolumArasi.telefon}px`);
    expect(harita['--sp-tablo-dolgu']).toBe(`${yerlesim.tabloHucreDolgusu.rahat}px`);
    expect(harita['--sp-yaricap-orta']).toBe(`${yaricap.orta}px`);
    expect(harita['--sp-yaricap-tam']).toBe('999px');
    expect(harita['--sp-kontrol-yuksekligi']).toBe('44px');
    expect(harita['--sp-dokunma-alani']).toBe('44px');
    expect(harita['--sp-egri']).toBe(hareket.egri.varsayilan);
    expect(harita['--sp-egri-guclu']).toBe(hareket.egri.guclu);
    expect(harita['--sp-sure-kisa-acilis']).toBe(`${hareket.sure.kisaAcilis}ms`);
    expect(harita['--sp-sure-uzun-kapanis']).toBe(`${hareket.sure.uzunKapanis}ms`);
    expect(harita['--sp-gecikme-yukleniyor']).toBe(`${hareket.gecikme.yukleniyor}ms`);
    expect(harita['--sp-mesafe-giris']).toBe(`${hareket.mesafe.giris}px`);
    expect(harita['--sp-saydamlik-giris']).toBe(String(hareket.saydamlik.giris));
    expect(harita['--sp-odak-renk']).toBe(markaliRenkler('istoc').acik.odakGosterge);
    expect(harita['--sp-odak-kalinlik']).toBe('3px');
    expect(harita['--sp-golge-yuzey']).toBeTruthy();
    expect(harita['--sp-golge-acilir']).toBeTruthy();
  });

  it('koyu sette yalnız bölüme bağlı değişkenleri üretir', () => {
    const harita = cssDegiskenleri('segika', 'koyu');
    const koyu = markaliRenkler('segika').koyu;
    expect(harita['--sp-renk-zemin']).toBe(koyu.zemin);
    expect(harita['--sp-renk-vurgu-metin']).toBe(koyu.vurguMetin);
    expect(harita['--sp-odak-renk']).toBe(koyu.odakGosterge);
    expect(harita['--sp-yazi-govde']).toBeUndefined();
  });

  it('markaya göre vurgu rengini değiştirir', () => {
    expect(cssDegiskenleri('segika', 'acik')['--sp-renk-vurgu-dolgu']).toBe(
      markaliRenkler('segika').acik.vurguDolgu,
    );
    expect(cssDegiskenleri('istoc', 'acik')['--sp-renk-vurgu-dolgu']).not.toBe(
      cssDegiskenleri('segika', 'acik')['--sp-renk-vurgu-dolgu'],
    );
  });
});

describe('cssMetni', () => {
  const metin = cssMetni('istoc');

  it('açık seti :root üzerine, koyu seti .sp-koyu üzerine yazar', () => {
    const { acik, koyu } = markaliRenkler('istoc');
    expect(metin).toMatch(new RegExp(`:root\\s*\\{[^}]*--sp-renk-zemin:\\s*${acik.zemin};`));
    expect(metin).toMatch(new RegExp(`\\.sp-koyu\\s*\\{[^}]*--sp-renk-zemin:\\s*${koyu.zemin};`));
  });

  it('sayfa kenarını genişliğe göre 16, 24 ve 32 piksel yapar', () => {
    expect(metin).toContain(`@media (min-width: ${yerlesim.tabletEsigi}px)`);
    expect(metin).toMatch(/min-width: 768px\)\s*\{\s*:root\s*\{[^}]*--sp-sayfa-kenari:\s*24px/);
    expect(metin).toMatch(/min-width: 1024px\)\s*\{\s*:root\s*\{[^}]*--sp-sayfa-kenari:\s*32px/);
    expect(metin).toMatch(/min-width: 1024px\)\s*\{\s*:root\s*\{[^}]*--sp-bolum-arasi:\s*48px/);
  });

  it('kaba işaretçide dokunma alanını 48 piksel yapar', () => {
    expect(metin).toMatch(
      /@media \(pointer: coarse\)\s*\{\s*:root\s*\{\s*--sp-dokunma-alani:\s*48px/,
    );
  });

  it('azaltılmış harekette bütün süreleri 0ms yapar', () => {
    const blok = /@media \(prefers-reduced-motion: reduce\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(metin);
    expect(blok).not.toBeNull();
    const sureler = Object.keys(hareket.sure);
    for (const ad of sureler) {
      expect(blok?.[1]).toContain(`-${kebab(ad)}: 0ms;`);
    }
  });

  it('azaltılmış harekette giriş yolunu sıfırlar ama gecikmeyi korur', () => {
    const blok = /@media \(prefers-reduced-motion: reduce\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(metin);
    expect(blok?.[1]).toContain('--sp-mesafe-giris: 0px;');
    expect(blok?.[1]).not.toContain('--sp-gecikme-');
  });

  it('geçiş bildirimi içermez', () => {
    expect(metin).not.toMatch(/transition\s*:/);
  });
});

/** Klasördeki bütün CSS, TS ve TSX dosyalarını bulur. Test dosyalarını atlar. */
function kaynakDosyalari(klasor: string): string[] {
  const sonuc: string[] = [];
  for (const oge of readdirSync(klasor, { withFileTypes: true })) {
    const yol = join(klasor, oge.name);
    if (oge.isDirectory()) {
      sonuc.push(...kaynakDosyalari(yol));
    } else if (/\.(css|ts|tsx)$/.test(oge.name) && !/\.test\.tsx?$/.test(oge.name)) {
      sonuc.push(yol);
    }
  }
  return sonuc;
}

describe('katman değişkenleri', () => {
  /*
   * Çekmecenin iç kenarı ve başlık sırası kabuk yerleşimiyle aynı eşikte değişir.
   * Eşik tek tokendır: `yerlesim.masaustuEsigi`. `useYerlesim` de aynı tokenı kullanır.
   * Stil dosyasına "64em" yazılırsa tarayıcının yazı boyu 16 piksel değilken iki eşik ayrışır.
   */
  it('telefon değerlerini köke, masaüstü değerlerini masaüstü eşiğine yazar', () => {
    const kok = cssDegiskenleri('istoc', 'acik');
    expect(kok['--sp-katman-kenari']).toBe('var(--sp-sayfa-kenari)');
    expect(kok['--sp-katman-baslik-yonu']).toBe('row-reverse');
    const metin = cssMetni('istoc');
    const esik = new RegExp(
      `@media \\(min-width: ${yerlesim.masaustuEsigi}px\\) \\{[^@]*--sp-katman-kenari: ${bosluk.b5}px;[^@]*--sp-katman-baslik-yonu: row;`,
    );
    expect(metin).toMatch(esik);
  });
});

describe('kullanılan CSS değişkenleri', () => {
  it('kaynakta kullanılan her var(--sp-...) değişkeni tanımlıdır', () => {
    const tanimli = new Set([
      ...Object.keys(cssDegiskenleri('istoc', 'acik')),
      ...Object.keys(cssDegiskenleri('istoc', 'koyu')),
      // Bazı değişkenler tokenlardan hesaplanır ve temel stil dosyasında tanımlanır.
      ...Array.from(
        readFileSync('src/tasarim/temel.css', 'utf8').matchAll(/^\s*(--sp-[a-z0-9-]+):/gm),
        (eslesme) => eslesme[1] ?? '',
      ),
    ]);
    const tanimsiz: string[] = [];
    for (const dosya of kaynakDosyalari('src')) {
      const metin = readFileSync(dosya, 'utf8');
      for (const eslesme of metin.matchAll(/var\(\s*(--sp-[a-z0-9-]+)/g)) {
        const ad = eslesme[1];
        if (ad !== undefined && !tanimli.has(ad)) {
          tanimsiz.push(`${dosya}: ${ad}`);
        }
      }
    }
    expect(tanimsiz).toEqual([]);
  });
});
