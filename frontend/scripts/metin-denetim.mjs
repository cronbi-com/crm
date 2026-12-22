#!/usr/bin/env node
/**
 * Türkçe arayüz metni denetimi (`npm run denetim:metin`).
 *
 * `src/ceviri/tr/*.json` dosyalarındaki her metni denetler.
 * Kurallar AGENTS.md §6 ve ortak yalın Türkçe yazım politikasından gelir.
 *
 * Hata sayılanlar:
 * - noktalı virgül, uzun çizgi (— ve –),
 * - "-mektedir" ve "-maktadır" kalıbı,
 * - sayıyla yazılmış tarih (30.11.2026, 30/11/2026, 2026-11-30),
 * - fikir bağlayan orta nokta, ok ve boşluklu eğik çizgi,
 * - 25 kelimeyi aşan cümle,
 * - "TODO" ve "Lorem" gibi yer tutucular, boş metin,
 * - ASCII olmayan anahtar adı.
 *
 * Uyarı sayılanlar:
 * - 15 kelimeyi aşan cümle,
 * - boşluksuz eğik çizgiyle bağlanan kelimeler.
 *
 * `{{ad}}` biçimindeki yer tutucular denetlenmez ve kelime sayılmaz.
 * Hata varsa çıkış kodu 1 olur.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const UYARI_SINIRI = 15;
export const HATA_SINIRI = 25;

const RESMI_KALIP = /\p{L}+(mekte|makta)(d[ıi]r|yd[ıi]|ym[ıi]ş|ys[ae])\p{L}*/iu;
const SAYISAL_TARIH = [
  /(?<![\d.,/])\d{1,2}[./]\d{1,2}[./](\d{4}|\d{2})(?![\d.,/]?\d)/,
  /(?<![\d-])\d{4}-\d{2}-\d{2}(?![\d-])/,
];
const YER_TUTUCU = /\b(TODO|FIXME|TBD|XXX|Lorem|ipsum)\b/i;
const NOKTALAMA_KENAR = /^[“”"'‘’()[\]{}:,.!?…*_]+|[“”"'‘’()[\]{}:,.!?…*_]+$/gu;
const KISALTMALAR = ['Dr', 'Prof', 'Doç', 'vb', 'vs', 'örn', 'bkz', 'No', 'Sn'];

function yerTutuculariCikar(metin) {
  return metin.replace(/\{\{[^}]*\}\}/g, ' ');
}

/** Cümlelere böler. Ondalık ayırıcı, sıra sayısı ve bilinen kısaltma cümleyi bitirmez. */
export function cumlelereBol(metin) {
  let korunan = metin
    .replace(/(\d)\.(\d)/g, '$1§$2')
    .replace(/(\d+)\.(\s+)(?=[a-zçğıöşü“"])/gu, '$1§$2');
  for (const k of KISALTMALAR) {
    korunan = korunan.replace(new RegExp(`(^|\\s)${k}\\.`, 'gu'), `$1${k}§`);
  }
  return korunan
    .split(/(?<=[.!?…]["”’']?)\s+(?=["“'‘(]?[\p{Lu}\d"“])/u)
    .map((c) => c.replace(/§/g, '.').trim())
    .filter((c) => /\p{L}/u.test(c));
}

/** Boşlukla ayrılan kelime ve sayı birer kelimedir. Tek başına noktalama sayılmaz. */
export function kelimeSay(cumle) {
  return yerTutuculariCikar(cumle)
    .split(/\s+/)
    .map((k) => k.replace(NOKTALAMA_KENAR, ''))
    .filter((k) => k && /[\p{L}\p{N}\p{Sc}]/u.test(k)).length;
}

/** Tek bir metni denetler. Her bulgu `{ duzey: 'hata' | 'uyari', kural, parca }` olur. */
export function metniDenetle(hamMetin) {
  const bulgular = [];
  const ekle = (duzey, kural, parca = hamMetin) =>
    bulgular.push({ duzey, kural, parca: parca.slice(0, 120) });

  if (hamMetin.trim() === '') {
    ekle('hata', 'Boş metin bırakmayın.');
    return bulgular;
  }
  const metin = yerTutuculariCikar(hamMetin);

  if (metin.includes(';')) ekle('hata', 'Noktalı virgül kullanmayın.');
  if (/[—–]/.test(metin)) ekle('hata', 'Uzun çizgi kullanmayın. Cümleyi bölün.');
  if (RESMI_KALIP.test(metin)) ekle('hata', '-mektedir ve -maktadır kalıbını kullanmayın.');
  if (SAYISAL_TARIH.some((desen) => desen.test(metin))) {
    ekle('hata', 'Sayısal tarih yazmayın. "30 Kasım 2026 Pazartesi" biçimini kullanın.');
  }
  if (metin.includes('·')) ekle('hata', 'Orta nokta ile fikir bağlamayın.');
  if (/[→⇒]/.test(metin)) ekle('hata', 'Ok ile fikir bağlamayın.');
  if (/\p{L}\s+\/\s+\p{L}/u.test(metin)) {
    ekle('hata', 'Eğik çizgi ile fikir bağlamayın. "ve" ya da "veya" yazın.');
  } else if (/\p{L}\/\p{L}/u.test(metin)) {
    ekle('uyari', 'Eğik çizgi ile kelime bağlamayın. "ve" ya da "veya" yazın.');
  }
  if (YER_TUTUCU.test(metin)) ekle('hata', 'Yer tutucu metin kalmış. Gerçek Türkçe metni yazın.');

  for (const cumle of cumlelereBol(hamMetin)) {
    const sayi = kelimeSay(cumle);
    if (sayi > HATA_SINIRI) {
      ekle('hata', `Cümle ${sayi} kelime. En çok ${HATA_SINIRI} kelime olabilir.`, cumle);
    } else if (sayi > UYARI_SINIRI) {
      ekle('uyari', `Cümle ${sayi} kelime. Hedef en çok ${UYARI_SINIRI} kelime.`, cumle);
    }
  }
  return bulgular;
}

/** Bir çeviri ağacını denetler. Her bulguya dosya ve anahtar eklenir. */
export function agaciDenetle(dosya, agac, onek = '') {
  const bulgular = [];
  for (const [ad, deger] of Object.entries(agac)) {
    const anahtar = onek ? `${onek}.${ad}` : ad;
    if (!/^[\x20-\x7e]+$/.test(ad)) {
      bulgular.push({
        dosya,
        anahtar,
        duzey: 'hata',
        kural: 'Anahtar adında yalnız ASCII harf kullanın.',
        parca: ad,
      });
    }
    if (deger !== null && typeof deger === 'object') {
      bulgular.push(...agaciDenetle(dosya, deger, anahtar));
    } else if (typeof deger === 'string') {
      for (const bulgu of metniDenetle(deger)) bulgular.push({ dosya, anahtar, ...bulgu });
    } else {
      bulgular.push({
        dosya,
        anahtar,
        duzey: 'hata',
        kural: 'Çeviri değeri metin olmalı.',
        parca: String(deger),
      });
    }
  }
  return bulgular;
}

/** Depodaki çeviri dosyalarını okur ve denetler. */
export function calistir(kok = KOK) {
  const klasor = path.join(kok, 'src/ceviri/tr');
  const bulgular = [];
  for (const ad of readdirSync(klasor).filter((d) => d.endsWith('.json'))) {
    const dosya = `src/ceviri/tr/${ad}`;
    try {
      bulgular.push(
        ...agaciDenetle(dosya, JSON.parse(readFileSync(path.join(klasor, ad), 'utf8'))),
      );
    } catch (hata) {
      bulgular.push({
        dosya,
        anahtar: '',
        duzey: 'hata',
        kural: `Dosya okunamadı: ${hata.message}`,
        parca: '',
      });
    }
  }
  return bulgular;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bulgular = calistir();
  const hatalar = bulgular.filter((b) => b.duzey === 'hata');
  const uyarilar = bulgular.filter((b) => b.duzey === 'uyari');
  for (const b of uyarilar) console.log(`UYARI ${b.dosya} ${b.anahtar}: ${b.kural} "${b.parca}"`);
  for (const b of hatalar) console.error(`HATA ${b.dosya} ${b.anahtar}: ${b.kural} "${b.parca}"`);
  console.log(`Metin denetimi bitti. ${hatalar.length} hata ve ${uyarilar.length} uyarı var.`);
  process.exitCode = hatalar.length > 0 ? 1 : 0;
}
