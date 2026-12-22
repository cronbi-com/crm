/**
 * Kontrast denetimi.
 *
 * Bu betik src/tasarim/tokenlar.ts dosyasını doğrudan okur.
 * Her metin çiftinin WCAG kontrast oranını hesaplar.
 * Açık sayfa ve koyu bölüm ayrı denetlenir. İki marka da denetlenir.
 * Bir çift eşiğin altında kalırsa betik 1 koduyla çıkar.
 */
import { pathToFileURL } from 'node:url';

const ESIK_METIN = 7;
const ESIK_DEVRE_DISI = 4.5;
const ESIK_KENAR = 3;

/** "#rgb" ya da "#rrggbb" yazımını [r, g, b] dizisine çevirir. */
export function hexRgb(renk) {
  const eslesme = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(renk).trim());
  if (!eslesme) {
    throw new Error(`Renk onaltılık yazımda değil: ${renk}`);
  }
  let deger = eslesme[1];
  if (deger.length === 3) {
    deger = deger
      .split('')
      .map((harf) => harf + harf)
      .join('');
  }
  return [0, 2, 4].map((bas) => parseInt(deger.slice(bas, bas + 2), 16));
}

function kanal(deger) {
  const oran = deger / 255;
  return oran <= 0.04045 ? oran / 12.92 : ((oran + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x göreli parlaklık. */
export function parlaklik(renk) {
  const [r, g, b] = hexRgb(renk);
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
}

/** WCAG 2.x kontrast oranı (1 ile 21 arası). */
export function kontrastOrani(on, arka) {
  const a = parlaklik(on);
  const b = parlaklik(arka);
  const acik = Math.max(a, b);
  const koyu = Math.min(a, b);
  return (acik + 0.05) / (koyu + 0.05);
}

function ciftler(set, renkler, durumlar) {
  const liste = [];
  const ekle = (on, arka, esik) => {
    liste.push({ on, arka, esik, onRenk: renkler[on], arkaRenk: renkler[arka] });
  };
  for (const on of ['metin', 'metinIkincil', 'baslik']) {
    for (const arka of ['zemin', 'yuzey', 'yuzeyIkincil']) {
      ekle(on, arka, ESIK_METIN);
    }
  }
  ekle('birincilUstuMetin', 'birincil', ESIK_METIN);
  ekle('birincilUstuMetin', 'birincilUzerinde', ESIK_METIN);
  ekle('vurguUstuMetin', 'vurguDolgu', ESIK_METIN);
  for (const arka of ['zemin', 'yuzey']) {
    ekle('baglanti', arka, ESIK_METIN);
    if (set === 'koyu') {
      ekle('vurguMetin', arka, ESIK_METIN);
    }
    ekle('kenar', arka, ESIK_KENAR);
    ekle('odakGosterge', arka, ESIK_KENAR);
    ekle('devreDisiMetin', arka, ESIK_DEVRE_DISI);
  }
  for (const [durum, renk] of Object.entries(durumlar)) {
    liste.push({
      on: `durum.${durum}.metin`,
      arka: `durum.${durum}.zemin`,
      esik: ESIK_METIN,
      onRenk: renk.metin,
      arkaRenk: renk.zemin,
    });
    liste.push({
      on: `durum.${durum}.ikon`,
      arka: `durum.${durum}.zemin`,
      esik: ESIK_KENAR,
      onRenk: renk.ikon,
      arkaRenk: renk.zemin,
    });
  }
  return liste;
}

/**
 * Bir token modülünü denetler.
 * Modül tokenlar.ts ile aynı biçimdedir: markalar, markaliRenkler, acikDurumRenkleri, koyuDurumRenkleri.
 * Dönüş: { gecti, satirlar }. Her satır bir çifti ya da bir kuralı anlatır.
 */
export function denetle(tokenModulu) {
  const satirlar = [];
  for (const marka of Object.keys(tokenModulu.markalar)) {
    const { acik, koyu } = tokenModulu.markaliRenkler(marka);
    const setler = [
      ['acik', acik, tokenModulu.acikDurumRenkleri],
      ['koyu', koyu, tokenModulu.koyuDurumRenkleri],
    ];
    for (const [set, renkler, durumlar] of setler) {
      for (const cift of ciftler(set, renkler, durumlar)) {
        const oran = kontrastOrani(cift.onRenk, cift.arkaRenk);
        satirlar.push({
          marka,
          set,
          on: cift.on,
          arka: cift.arka,
          onRenk: cift.onRenk,
          arkaRenk: cift.arkaRenk,
          oran,
          esik: cift.esik,
          gecti: oran >= cift.esik,
        });
      }
    }
    // Marka dolgusu açık sayfada metin rengi olarak kullanılmaz.
    const dolgu = acik.vurguDolgu.toLowerCase();
    for (const on of ['metin', 'metinIkincil', 'baslik', 'baglanti', 'vurguMetin']) {
      satirlar.push({
        marka,
        set: 'acik',
        on,
        arka: 'kural: marka dolgusu metin olamaz',
        onRenk: acik[on],
        arkaRenk: acik.vurguDolgu,
        oran: null,
        esik: null,
        gecti: acik[on].toLowerCase() !== dolgu,
      });
    }
  }
  return { gecti: satirlar.every((satir) => satir.gecti), satirlar };
}

function tabloYaz(satirlar) {
  const bicimli = satirlar.map((satir) => ({
    durum: satir.gecti ? 'geçti' : 'KALDI',
    marka: satir.marka,
    set: satir.set,
    on: `${satir.on} ${satir.onRenk}`,
    arka: `${satir.arka} ${satir.arkaRenk}`,
    oran: satir.oran === null ? '-' : satir.oran.toFixed(2),
    esik: satir.esik === null ? '-' : String(satir.esik),
  }));
  console.table(bicimli);
}

async function calistir() {
  const tokenlar = await import('../src/tasarim/tokenlar.ts');
  const sonuc = denetle(tokenlar);
  tabloYaz(sonuc.satirlar);
  const kalan = sonuc.satirlar.filter((satir) => !satir.gecti).length;
  if (kalan > 0) {
    console.error(`Kontrast denetimi: ${kalan} çift eşiğin altında kaldı.`);
    process.exit(1);
  }
  console.log(`Kontrast denetimi: ${sonuc.satirlar.length} denetimin hepsi geçti.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await calistir();
}
