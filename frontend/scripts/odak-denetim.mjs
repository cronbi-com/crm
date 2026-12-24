/**
 * Odak denetimi (AGENTS.md §5).
 *
 * Bu betik src altındaki CSS, TS ve TSX dosyalarını tarar.
 * Şunlar yasaktır:
 * - "none" ya da "0" dışında bir outline bildirimi.
 *   Tek istisna: @media (forced-colors: active) içinde "outline: 2px solid CanvasText".
 * - Sıfırdan büyük outline-offset.
 * - :focus, :focus-visible ya da :focus-within seçicisinde çevreleyen box-shadow.
 *   İzinli değerler "none", saf alt çizgi ("0 <uzunluk> 0 0 <renk>") ve uzun bölgenin
 *   üstündeki tek çizgidir ("0 -<uzunluk> 0 0 <renk>").
 * - TS ve TSX stil nesnelerinde outline metni ve "0 0 0 Npx" halkası.
 * Bir hata bulunursa betik 1 koduyla çıkar.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UZANTILAR = ['.css', '.ts', '.tsx'];

/** Bir yolun taranıp taranmayacağını söyler. */
export function denetlenirMi(goreliYol) {
  const yol = goreliYol.split(path.sep).join('/');
  if (!UZANTILAR.some((uzanti) => yol.endsWith(uzanti))) return false;
  if (/\.test\.(ts|tsx)$/.test(yol)) return false;
  if (yol.endsWith('src/baglanti/api/tipler.ts')) return false;
  return true;
}

/** Yorumları siler ama satır sayısını korur. */
function yorumlariSil(metin) {
  return metin.replace(/\/\*[\s\S]*?\*\//g, (yorum) => yorum.replace(/[^\n]/g, ' '));
}

/** Virgül ya da boşlukla böler. Parantez içini bölmez. */
function ustDuzeydeBol(metin, ayirici) {
  const parcalar = [];
  let derinlik = 0;
  let parca = '';
  for (const karakter of metin) {
    if (karakter === '(') derinlik += 1;
    if (karakter === ')') derinlik -= 1;
    const ayiriyor = ayirici === ' ' ? /\s/.test(karakter) : karakter === ayirici;
    if (derinlik === 0 && ayiriyor) {
      parcalar.push(parca);
      parca = '';
    } else {
      parca += karakter;
    }
  }
  parcalar.push(parca);
  return parcalar.map((p) => p.trim()).filter(Boolean);
}

const temizDeger = (deger) =>
  deger
    .replace(/!important/i, '')
    .trim()
    .toLowerCase();
const sifirMi = (deger) => /^-?0*\.?0+(px|rem|em)?$/.test(deger);
const pozitifUzunlukMu = (deger) =>
  /^var\(--[\w-]+\)$/.test(deger) || /^(\d*\.?\d+)(px|rem|em)$/.test(deger)
    ? !/^0*\.?0+(px|rem|em)$/.test(deger)
    : false;

const negatifUzunlukMu = (deger) =>
  /^calc\(var\(--[\w-]+\) \* -1\)$/.test(deger) ||
  (/^-(\d*\.?\d+)(px|rem|em)$/.test(deger) && !/^-0*\.?0+(px|rem|em)$/.test(deger));

/**
 * box-shadow değeri izinli bir odak çizgisi mi?
 * İki biçim izinlidir: öğenin altındaki düz çizgi ve uzun bölgenin üstündeki düz çizgi.
 * Üst çizgi tek katmandır: "0 -<uzunluk> 0 0 <renk>". Öğeyi çevrelemez.
 * İç gölge (inset) izinli değildir: öğenin içeriği onu örter ve çizgi görünmez.
 */
export function altCizgiMi(deger) {
  const temiz = temizDeger(deger);
  if (temiz === 'none') return true;
  const katmanlar = ustDuzeydeBol(temiz, ',');
  if (katmanlar.length === 1) {
    const parcalar = ustDuzeydeBol(katmanlar[0], ' ');
    if (parcalar.length === 5 && negatifUzunlukMu(parcalar[1])) {
      const [x, , bulanik, yayilma, renk] = parcalar;
      return sifirMi(x) && sifirMi(bulanik) && sifirMi(yayilma) && renk !== 'transparent';
    }
  }
  return katmanlar.every((katman) => {
    const parcalar = ustDuzeydeBol(katman, ' ');
    if (parcalar.length !== 5) return false;
    const [x, y, bulanik, yayilma, renk] = parcalar;
    return (
      sifirMi(x) &&
      pozitifUzunlukMu(y) &&
      sifirMi(bulanik) &&
      sifirMi(yayilma) &&
      renk !== 'transparent' &&
      renk !== 'inset'
    );
  });
}

function outlineIzinliMi(ozellik, deger, zorunluRenk) {
  const temiz = temizDeger(deger);
  if (ozellik === 'outline-offset') return sifirMi(temiz);
  if (ozellik === 'outline-color') return true;
  if (temiz === 'none' || sifirMi(temiz)) return true;
  if (ozellik === 'outline-style') return temiz === 'none';
  return zorunluRenk && ozellik === 'outline' && /^2px\s+solid\s+canvastext$/.test(temiz);
}

/**
 * CSS metnini denetler. İç içe bloklar ve @media desteklenir.
 * Dönüş: { yol, satir, neden, deger } listesi.
 */
export function cssDenetle(metin, yol) {
  const temiz = yorumlariSil(metin);
  const hatalar = [];
  const yigin = [];
  let bas = 0;
  const satirBul = (konum) => temiz.slice(0, konum).split('\n').length;

  const bildirimiIsle = (son) => {
    const ham = temiz.slice(bas, son);
    const ikiNokta = ham.indexOf(':');
    if (ikiNokta === -1) return;
    const ozellik = ham.slice(0, ikiNokta).trim().toLowerCase();
    const deger = ham.slice(ikiNokta + 1).trim();
    const konum = bas + ham.search(/\S/);
    const ekle = (neden) =>
      hatalar.push({ yol, satir: satirBul(konum), neden, deger: `${ozellik}: ${deger}` });
    const zorunluRenk = yigin.some((p) => /@media[^{]*forced-colors\s*:\s*active/i.test(p));
    const odakSecici = yigin.some(
      (p) => !p.startsWith('@') && /:focus(-visible|-within)?\b/.test(p),
    );

    if (/^outline(-style|-width|-offset|-color)?$/.test(ozellik)) {
      if (!outlineIzinliMi(ozellik, deger, zorunluRenk)) {
        ekle('Çevreleyen outline yasak. Odak göstergesini odak.css çizer.');
      }
    }
    if (ozellik === 'box-shadow' && odakSecici && !altCizgiMi(deger)) {
      ekle(
        'Odakta çevreleyen box-shadow yasak. Yalnız "0 <uzunluk> 0 0 <renk>" ve tek "0 -<uzunluk> 0 0 <renk>" izinli.',
      );
    }
  };

  for (let i = 0; i < temiz.length; i += 1) {
    const karakter = temiz[i];
    if (karakter === '{') {
      yigin.push(temiz.slice(bas, i).trim());
      bas = i + 1;
    } else if (karakter === ';') {
      bildirimiIsle(i);
      bas = i + 1;
    } else if (karakter === '}') {
      bildirimiIsle(i);
      yigin.pop();
      bas = i + 1;
    }
  }
  return hatalar;
}

const KOD_OUTLINE =
  /(?<![\w-])(outline|outlineStyle|outlineWidth|outlineOffset)\s*:\s*(?:(['"`])([^'"`]*)\2|(-?\d*\.?\d+)(?![\w.]))/g;
const KOD_GOLGE = /(?<![\w-])boxShadow\s*:\s*(['"`])([^'"`]*)\1/g;
const OZELLIK_ADI = {
  outline: 'outline',
  outlineStyle: 'outline-style',
  outlineWidth: 'outline-width',
  outlineOffset: 'outline-offset',
};

/** TS ve TSX dosyalarındaki stil nesnelerini denetler. */
export function kodDenetle(metin, yol) {
  const hatalar = [];
  const satirBul = (konum) => metin.slice(0, konum).split('\n').length;
  for (const eslesme of metin.matchAll(KOD_OUTLINE)) {
    const deger = eslesme[3] ?? eslesme[4] ?? '';
    if (!outlineIzinliMi(OZELLIK_ADI[eslesme[1]], deger, false)) {
      hatalar.push({
        yol,
        satir: satirBul(eslesme.index),
        neden: 'Stil nesnesinde outline yasak.',
        deger: eslesme[0],
      });
    }
  }
  for (const eslesme of metin.matchAll(KOD_GOLGE)) {
    const halka = ustDuzeydeBol(eslesme[2].toLowerCase(), ',').some((katman) => {
      const [x, y, bulanik, yayilma] = ustDuzeydeBol(katman.replace(/^inset\s+/, ''), ' ');
      return (
        sifirMi(x ?? '') &&
        sifirMi(y ?? '') &&
        sifirMi(bulanik ?? '') &&
        pozitifUzunlukMu(yayilma ?? '')
      );
    });
    if (halka) {
      hatalar.push({
        yol,
        satir: satirBul(eslesme.index),
        neden: 'Stil nesnesinde "0 0 0 Npx" halkası yasak.',
        deger: eslesme[0],
      });
    }
  }
  return hatalar;
}

async function dosyalariTopla(klasor) {
  const girdiler = await readdir(klasor, { withFileTypes: true });
  const dosyalar = [];
  for (const girdi of girdiler) {
    const tam = path.join(klasor, girdi.name);
    if (girdi.isDirectory()) dosyalar.push(...(await dosyalariTopla(tam)));
    else dosyalar.push(tam);
  }
  return dosyalar;
}

/** Bir klasörü tarar ve bütün hataları verir. */
export async function odakDenetimi(kaynakKlasoru) {
  const kok = path.dirname(kaynakKlasoru);
  const hatalar = [];
  for (const dosya of await dosyalariTopla(kaynakKlasoru)) {
    const goreli = path.relative(kok, dosya);
    if (!denetlenirMi(goreli)) continue;
    const metin = await readFile(dosya, 'utf8');
    const bulunan = dosya.endsWith('.css') ? cssDenetle(metin, goreli) : kodDenetle(metin, goreli);
    hatalar.push(...bulunan);
  }
  return hatalar;
}

const dogrudanCalisti = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (dogrudanCalisti) {
  const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const hatalar = await odakDenetimi(path.join(kok, 'src'));
  if (hatalar.length > 0) {
    for (const hata of hatalar) {
      console.error(`${hata.yol}:${hata.satir}: ${hata.neden} (${hata.deger})`);
    }
    console.error(`Odak denetimi başarısız: ${hatalar.length} sorun bulundu.`);
    process.exit(1);
  }
  console.log('Odak denetimi geçti. Çevreleyen odak halkası bulunmadı.');
}
