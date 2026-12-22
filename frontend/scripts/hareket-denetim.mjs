/**
 * Hareket denetimi.
 *
 * Bu betik src altındaki CSS, TS ve TSX dosyalarını tarar.
 * Geçiş ve animasyon bildirimlerinde yalnız hareket tokenlarına izin verir.
 * Şunlar yasaktır:
 * - "transition: all" ve "transition-property: all",
 * - token eğrileri dışında bir cubic-bezier,
 * - ease, ease-in, ease-out, ease-in-out, linear ve steps anahtar kelimeleri,
 * - var(--sp-sure-*) yerine yazılmış sabit süre (ms ya da s).
 * Betik ayrıca tokenlar.ts içindeki eğriyi ve sürelerin pozitif olduğunu denetler.
 * Bir hata bulunursa betik 1 koduyla çıkar.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VARSAYILAN_EGRI = 'cubic-bezier(.65, 0, .35, 1)';
export const GUCLU_EGRI = 'cubic-bezier(.76, 0, .24, 1)';

const UZANTILAR = ['.css', '.ts', '.tsx'];

const OZELLIK =
  /(?<![\w-])(transition-property|transition-timing-function|transition-duration|transition-delay|transitionProperty|transitionTimingFunction|transitionDuration|transitionDelay|transition|animation-timing-function|animation-duration|animation-delay|animationTimingFunction|animationDuration|animationDelay|animation)\s*:\s*/g;

const ANAHTAR_KELIME =
  /(?<![\w-])(ease-in-out|ease-in|ease-out|ease|linear|step-start|step-end|steps)(?![\w-])/;
const SABIT_SURE = /(?<![\w.#-])(\d*\.?\d+)(ms|s)(?![\w-])/g;
const EGRI = /cubic-bezier\(([^)]*)\)/g;

/** Bir yolun taranıp taranmayacağını söyler. Yol src ile başlayan göreli yoldur. */
export function denetlenirMi(goreliYol) {
  const yol = goreliYol.split(path.sep).join('/');
  if (!UZANTILAR.some((uzanti) => yol.endsWith(uzanti))) return false;
  if (/\.test\.(ts|tsx)$/.test(yol)) return false;
  if (yol.endsWith('src/baglanti/api/tipler.ts')) return false;
  return true;
}

function egriAnahtari(govde) {
  return govde
    .split(',')
    .map((sayi) => String(parseFloat(sayi)))
    .join(',');
}

function egriGovdesi(egri) {
  const eslesme = /cubic-bezier\(([^)]*)\)/.exec(egri);
  return eslesme ? egriAnahtari(eslesme[1]) : null;
}

/** Yorumları siler ama satır sayısını korur. */
function yorumlariSil(metin) {
  const bloksuz = metin.replace(/\/\*[\s\S]*?\*\//g, (yorum) => yorum.replace(/[^\n]/g, ' '));
  return bloksuz.replace(/^[ \t]*\/\/.*$/gm, (satir) => ' '.repeat(satir.length));
}

function degeriOku(metin, bas) {
  const ilk = metin[bas];
  if (ilk === "'" || ilk === '"' || ilk === '`') {
    const son = metin.indexOf(ilk, bas + 1);
    return metin.slice(bas + 1, son === -1 ? undefined : son);
  }
  const kalan = metin.slice(bas);
  const son = kalan.search(/[;}\n]/);
  return son === -1 ? kalan : kalan.slice(0, son);
}

/** Bir dosya metnini denetler. Dönüş: { yol, satir, neden, deger } listesi. */
export function metniDenetle(metin, yol, izinliEgriler) {
  const izinli = new Set(izinliEgriler.map(egriGovdesi).filter(Boolean));
  const temiz = yorumlariSil(metin);
  const hatalar = [];
  for (const eslesme of temiz.matchAll(OZELLIK)) {
    const ozellik = eslesme[1];
    const deger = degeriOku(temiz, eslesme.index + eslesme[0].length).trim();
    const satir = temiz.slice(0, eslesme.index).split('\n').length;
    const ekle = (neden) => hatalar.push({ yol, satir, neden, deger: `${ozellik}: ${deger}` });
    const kucuk = deger.toLowerCase();
    const degiskensiz = kucuk.replace(/var\([^()]*\)/g, ' ');

    if (/^transition(-property|Property)?$/.test(ozellik) && /(?<![\w-])all(?![\w-])/.test(kucuk)) {
      ekle('"all" yasak. Geçen özellikleri tek tek yazın.');
    }
    for (const egri of degiskensiz.matchAll(EGRI)) {
      if (!izinli.has(egriAnahtari(egri[1]))) {
        ekle(`İzin dışı cubic-bezier(${egri[1]}). var(--sp-egri) kullanın.`);
      }
    }
    const kelime = ANAHTAR_KELIME.exec(degiskensiz);
    if (kelime) {
      ekle(`"${kelime[1]}" anahtar kelimesi yasak. var(--sp-egri) kullanın.`);
    }
    for (const sure of degiskensiz.replace(EGRI, ' ').matchAll(SABIT_SURE)) {
      if (parseFloat(sure[1]) !== 0) {
        ekle(`Sabit süre "${sure[0]}" yasak. var(--sp-sure-*) kullanın.`);
      }
    }
  }
  return hatalar;
}

/** tokenlar.ts içindeki hareket nesnesini denetler. Dönüş: hata metinleri listesi. */
export function tokenlariDenetle(hareket) {
  const hatalar = [];
  if (hareket.egri.varsayilan !== VARSAYILAN_EGRI) {
    hatalar.push(`Varsayılan eğri ${VARSAYILAN_EGRI} olmalı. Bulunan: ${hareket.egri.varsayilan}`);
  }
  if (hareket.egri.guclu !== GUCLU_EGRI) {
    hatalar.push(`Güçlü eğri ${GUCLU_EGRI} olmalı. Bulunan: ${hareket.egri.guclu}`);
  }
  for (const [ad, sure] of Object.entries(hareket.sure)) {
    if (typeof sure !== 'number' || !Number.isFinite(sure) || sure <= 0) {
      hatalar.push(`"${ad}" süresi pozitif bir sayı olmalı. Bulunan: ${sure}`);
    }
  }
  return hatalar;
}

async function dosyalariTopla(kok) {
  const girdiler = await readdir(path.join(kok, 'src'), { recursive: true, withFileTypes: true });
  return girdiler
    .filter((girdi) => girdi.isFile())
    .map((girdi) => path.relative(kok, path.join(girdi.parentPath, girdi.name)))
    .filter(denetlenirMi)
    .sort();
}

async function calistir() {
  const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { hareket } = await import('../src/tasarim/tokenlar.ts');
  const tokenHatalari = tokenlariDenetle(hareket);
  const izinli = [hareket.egri.varsayilan, hareket.egri.guclu];
  const dosyalar = await dosyalariTopla(kok);
  const hatalar = [];
  for (const yol of dosyalar) {
    const metin = await readFile(path.join(kok, yol), 'utf8');
    hatalar.push(...metniDenetle(metin, yol, izinli));
  }
  for (const hata of tokenHatalari) {
    console.error(`src/tasarim/tokenlar.ts: ${hata}`);
  }
  for (const hata of hatalar) {
    console.error(`${hata.yol}:${hata.satir}: ${hata.neden} (${hata.deger})`);
  }
  const toplam = tokenHatalari.length + hatalar.length;
  if (toplam > 0) {
    console.error(`Hareket denetimi: ${toplam} hata bulundu.`);
    process.exit(1);
  }
  console.log(`Hareket denetimi: ${dosyalar.length} dosya tarandı. Hata yok.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await calistir();
}
