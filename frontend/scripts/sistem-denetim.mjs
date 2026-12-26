// Tasarım sisteminin kapısı. Kurallar `docs/tasarim/SISTEM.md` dosyasındadır.
// Ekranlar düğmenin ölçüsünü yazmaz. Ölçü yalnız `src/katalog/dugme.module.css` dosyasındadır.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const OLCULER =
  /^(min-|max-)?(height|block-size)$|^padding(-.+)?$|^font-size$|^line-height$|^border-radius$/;
const DUGMELER = 'AnaDugme|IkincilDugme|SecimDugmesi';

/** CSS metnindeki kuralları seçici ve bildirim olarak verir. İç içe `@media` da okunur. */
export function kurallariOku(css) {
  const temiz = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const kurallar = [];
  for (const m of temiz.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const bosluk = m[1].length - m[1].trimStart().length;
    kurallar.push({
      secici: m[1].trim(),
      satir: temiz.slice(0, m.index + bosluk).split('\n').length,
      ozellikler: m[2]
        .split(';')
        .map((b) => b.split(':')[0].trim())
        .filter(Boolean),
    });
  }
  return kurallar;
}

const olcuVar = (kural) => kural.ozellikler.filter((o) => OLCULER.test(o));

/** `.ant-btn` seçicisiyle düğme ölçüsü yazan kurallar. */
export function cssSorunlari(css) {
  return kurallariOku(css).flatMap((kural) =>
    /\.ant-btn(?![\w-])/.test(kural.secici) && olcuVar(kural).length > 0
      ? [{ satir: kural.satir, mesaj: `düğme ölçüsü yazılmış: ${olcuVar(kural).join(', ')}` }]
      : [],
  );
}

/** Açılan etiketin metni. Süslü ayraçların içindeki `>` etiketi kapatmaz. */
function acilanEtiket(tsx, bas) {
  let derinlik = 0;
  for (let i = bas; i < tsx.length; i += 1) {
    if (tsx[i] === '{') derinlik += 1;
    else if (tsx[i] === '}') derinlik -= 1;
    else if (tsx[i] === '>' && derinlik === 0) return tsx.slice(bas, i);
  }
  return tsx.slice(bas);
}

/** Ortak düğmeye verilen sınıflar. `className={stiller.x}` ve şablon yazımı okunur. */
export function dugmeSiniflari(tsx) {
  const siniflar = new Set();
  for (const m of tsx.matchAll(new RegExp(`<(?:${DUGMELER})\\b`, 'g'))) {
    const etiket = acilanEtiket(tsx, m.index);
    const yer = etiket.search(/\sclassName=\{/);
    if (yer < 0) continue;
    let derinlik = 0;
    let son = etiket.indexOf('{', yer);
    const bas = son;
    do {
      if (etiket[son] === '{') derinlik += 1;
      if (etiket[son] === '}') derinlik -= 1;
      son += 1;
    } while (derinlik > 0 && son < etiket.length);
    for (const s of etiket.slice(bas, son).matchAll(/stiller\.(\w+)/g)) siniflar.add(s[1]);
  }
  return siniflar;
}

export function tsxSorunlari(tsx, css) {
  const sorunlar = [];
  const antd = /import\s*\{([^}]*)\}\s*from 'antd'/.exec(tsx);
  if (antd && /(^|[\s,])Button(\s|,|$)/.test(antd[1])) {
    sorunlar.push({
      satir: 1,
      mesaj: "antd 'Button' kullanılmış. AnaDugme ya da IkincilDugme kullanın",
    });
  }
  for (const sinif of dugmeSiniflari(tsx)) {
    for (const kural of kurallariOku(css)) {
      const kendisi = kural.secici
        .split(',')
        .some((s) => new RegExp(`\\.${sinif}(?![\\w-])[^ >+~]*$`).test(s.trim()));
      if (kendisi && olcuVar(kural).length > 0) {
        sorunlar.push({
          satir: kural.satir,
          mesaj: `ortak düğmenin .${sinif} sınıfı ölçü yazıyor: ${olcuVar(kural).join(', ')}`,
        });
      }
    }
  }
  return sorunlar;
}

function dosyalar(klasor) {
  return readdirSync(klasor, { withFileTypes: true }).flatMap((g) => {
    const yol = path.join(klasor, g.name);
    return g.isDirectory() ? dosyalar(yol) : [yol];
  });
}

export function denetle(kok) {
  const sonuc = [];
  for (const yol of dosyalar(kok)) {
    const ekle = (sorunlar) =>
      sonuc.push(
        ...sorunlar.map((s) => `${path.relative(process.cwd(), yol)}:${s.satir} ${s.mesaj}`),
      );
    if (yol.endsWith('.css')) ekle(cssSorunlari(readFileSync(yol, 'utf8')));
    if (yol.endsWith('.tsx') && !yol.endsWith('.test.tsx')) {
      const tsx = readFileSync(yol, 'utf8');
      const stil = /import stiller from '([^']+\.css)'/.exec(tsx)?.[1];
      const stilYolu = stil?.startsWith('.') ? path.resolve(path.dirname(yol), stil) : null;
      ekle(
        tsxSorunlari(tsx, stilYolu && existsSync(stilYolu) ? readFileSync(stilYolu, 'utf8') : ''),
      );
    }
  }
  return sonuc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sonuc = denetle(path.join(process.cwd(), 'src', 'ozellik'));
  if (sonuc.length > 0) {
    console.error(sonuc.join('\n'));
    console.error(`\nTasarım sistemi denetimi: ${sonuc.length} sorun var.`);
    process.exit(1);
  }
  console.log('Tasarım sistemi denetimi: sorun yok.');
}
