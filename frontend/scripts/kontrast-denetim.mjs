/**
 * Kontrast denetimi.
 *
 * Bu betik src/tasarim/tokenlar.ts dosyasını doğrudan okur.
 * Her metin çiftinin WCAG kontrast oranını hesaplar.
 * İki tema da denetlenir: aydınlık ve karanlık. Her temada sayfa ve koyu bölüm ayrı denetlenir.
 * Yani dört bölge vardır: acik, koyu, karanlik ve karanlikKoyu. İki marka da denetlenir.
 * Eşikler WCAG 2.2 AA eşiklerinden sıkıdır: gövde metni 7:1, devre dışı metin 4,5:1,
 * kenar, odak çizgisi ve durum simgesi 3:1.
 * Betik ayrıca src altındaki CSS dosyalarını tarar: "üstü" renkleri (vurgu üstü metin gibi)
 * yalnız kendi dolgusuyla birlikte kullanılabilir. Dolgusuz kullanım hatadır.
 * Bir çift eşiğin altında kalırsa ya da böyle bir kullanım bulunursa betik 1 koduyla çıkar.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ESIK_METIN = 7;
const ESIK_DEVRE_DISI = 4.5;
const ESIK_KENAR = 3;
/** Ayırıcı ve ızgara çizgisi siliktir ama görünür olmalıdır. Metin taşımaz. */
const ESIK_CIZGI = 1.2;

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
  // Ana yüzeydeki işaret: simge, odak çizgisi ve seçili nokta. Metin değildir.
  ekle('birincilUstuIsaret', 'birincil', ESIK_KENAR);
  ekle('birincilUstuIsaret', 'birincilUzerinde', ESIK_KENAR);
  // İpucu balonu. antd ipucu bu iki rengi kullanır (tema.ts).
  ekle('ipucuMetin', 'ipucuZemin', ESIK_METIN);
  // Anahtarın topuzu ana düğme üstü metin rengindedir. Açık yol ana yüzey, kapalı yol kenar rengidir.
  // Onay kutusunun işareti ve seçim noktası da aynı renktedir (birincilUstuMetin > birincil).
  ekle('birincilUstuMetin', 'kenar', ESIK_KENAR);
  for (const arka of ['zemin', 'yuzey']) {
    ekle('baglanti', arka, ESIK_METIN);
    // Koyu zeminli bölgelerde vurgu rengi metin olur. Açık sayfada marka rengi metin olmaz.
    if (set !== 'acik') {
      ekle('vurguMetin', arka, ESIK_METIN);
    }
    ekle('kenar', arka, ESIK_KENAR);
    // Ayırıcı çizgi ve grafiğin ızgarası. Grafiğin eksen yazısı ikincil metindir (yukarıda denetlenir).
    ekle('ayirici', arka, ESIK_CIZGI);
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
 * Modül tokenlar.ts ile aynı biçimdedir: markalar, markaliRenkler, durumRenkleri, BOLGELER ve belge.
 * Dönüş: { gecti, satirlar }. Her satır bir çifti ya da bir kuralı anlatır.
 */
export function denetle(tokenModulu) {
  const satirlar = [];
  for (const marka of Object.keys(tokenModulu.markalar)) {
    const renkSetleri = tokenModulu.markaliRenkler(marka);
    const { acik } = renkSetleri;
    const setler = tokenModulu.BOLGELER.map((bolge) => [
      bolge,
      renkSetleri[bolge],
      tokenModulu.durumRenkleri[bolge],
    ]);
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
  // Belge kâğıdı temaya bağlı değildir. Mürekkep kâğıtta her temada okunur.
  const kagitOrani = kontrastOrani(tokenModulu.belge.murekkep, tokenModulu.belge.kagit);
  satirlar.push({
    marka: '-',
    set: 'belge',
    on: 'belge.murekkep',
    arka: 'belge.kagit',
    onRenk: tokenModulu.belge.murekkep,
    arkaRenk: tokenModulu.belge.kagit,
    oran: kagitOrani,
    esik: ESIK_METIN,
    gecti: kagitOrani >= ESIK_METIN,
  });
  return { gecti: satirlar.every((satir) => satir.gecti), satirlar };
}

/**
 * "Üstü" renkleri ve dolguları. Bu renkler yalnız kendi dolgusunun üstünde okunur.
 * Örnek: vurgu üstü metin marka sarısının üstünde 11:1 verir, karanlık yüzeyde 1,04:1 verir.
 */
export const USTU_RENKLERI = {
  '--sp-renk-vurgu-ustu-metin': ['--sp-renk-vurgu-dolgu'],
  '--sp-renk-birincil-ustu-metin': ['--sp-renk-birincil', '--sp-renk-birincil-uzerinde'],
  '--sp-renk-birincil-ustu-isaret': ['--sp-renk-birincil', '--sp-renk-birincil-uzerinde'],
};

/**
 * Kayıtlı istisnalar. Dolguyu başka bir öğe boyuyorsa kural bunu göremez.
 * İstisna yalnız yazılı dosyada ve yazılı seçicide geçerlidir. Gerekçesi yanında yazar.
 */
export const USTU_ISTISNALARI = [
  {
    yol: 'src/katalog/SekmeGrubu/sekmeTasarimi.module.css',
    secici: '.grup :global(.ant-segmented-item-selected)',
    neden:
      'Seçili düğmenin dolgusunu kardeş öğe olan başparmak boyar (antd Segmented). ' +
      'Başparmağın rengi temada ana renktir (itemSelectedBg).',
  },
  {
    yol: 'src/katalog/SekmeGrubu/sekmeTasarimi.module.css',
    secici: '.grup :global(.ant-segmented-item-selected .ant-segmented-item-label)',
    neden: 'Seçili düğmenin yazısı. Dolguyu kardeş öğe olan başparmak boyar (antd Segmented).',
  },
  {
    yol: 'src/katalog/SekmeGrubu/sekmeTasarimi.module.css',
    secici: '.sekmeler :global(.ant-tabs-tab.ant-tabs-tab-active .ant-tabs-tab-btn)',
    neden:
      'Seçili sekmenin dolgusunu kardeş öğe olan başparmak boyar (.ant-tabs-ink-bar). ' +
      'Başparmak aynı dosyada ana renkle boyanır.',
  },
  {
    yol: 'src/ozellik/yonetim-ay-kapanisi/masaustu/masaustu.module.css',
    secici:
      ".izgaraYuzeyi[data-secim='var'] .takvim :global( .ant-picker-cell.ant-picker-cell-in-view.ant-picker-cell-selected .ant-picker-calendar-date-value )",
    neden:
      'Seçili günün sayısı. Dolgu bir üstteki kuraldadır: seçili günün kutusu ana renkle boyanır.',
  },
  {
    yol: 'src/ozellik/yonetim-ay-kapanisi/masaustu/masaustu.module.css',
    secici:
      ".izgaraYuzeyi[data-secim='var'] .takvim :global(.ant-picker-cell-selected) .hucreOlayi",
    neden: 'Seçili günün olayı. Olay, ana renkle boyanan seçili gün kutusunun içindedir.',
  },
];

const bosluksuz = (metin) => metin.replace(/\s+/g, ' ').trim();

/** CSS kurallarını bulur. Dönüş: { secici, govde, bas } listesi. At-kuralının içine de bakar. */
function kurallariBul(temiz) {
  const kurallar = [];
  const yigin = [];
  let sonSinir = 0;
  for (let i = 0; i < temiz.length; i += 1) {
    const harf = temiz[i];
    if (harf === '{') {
      yigin.push({ baslik: bosluksuz(temiz.slice(sonSinir, i)), bas: i });
      sonSinir = i + 1;
    } else if (harf === '}') {
      const blok = yigin.pop();
      if (blok && blok.baslik && !blok.baslik.startsWith('@')) {
        // İç içe blok yoksa gövde düz bildirimlerdir.
        kurallar.push({ secici: blok.baslik, govde: temiz.slice(blok.bas + 1, i), bas: blok.bas });
      }
      sonSinir = i + 1;
    } else if (harf === ';') {
      sonSinir = i + 1;
    }
  }
  return kurallar;
}

function secicileriBol(secici) {
  const parcalar = [];
  let derinlik = 0;
  let bas = 0;
  for (let i = 0; i < secici.length; i += 1) {
    if (secici[i] === '(' || secici[i] === '[') derinlik += 1;
    else if (secici[i] === ')' || secici[i] === ']') derinlik -= 1;
    else if (secici[i] === ',' && derinlik === 0) {
      parcalar.push(secici.slice(bas, i));
      bas = i + 1;
    }
  }
  parcalar.push(secici.slice(bas));
  return parcalar.map(bosluksuz).filter(Boolean);
}

/**
 * CSS modülünün `:global(...)` sarmalını açar. Sarmal seçicinin anlamını değiştirmez.
 * Örnek: ".a :global(.b:has(.c) .d)" şuna döner: ".a .b:has(.c) .d".
 */
function globalSarmaliniAc(secici) {
  let sonuc = '';
  let i = 0;
  while (i < secici.length) {
    if (!secici.startsWith(':global(', i)) {
      sonuc += secici[i];
      i += 1;
      continue;
    }
    let derinlik = 1;
    let j = i + ':global('.length;
    const bas = j;
    while (j < secici.length && derinlik > 0) {
      if (secici[j] === '(') derinlik += 1;
      else if (secici[j] === ')') derinlik -= 1;
      j += 1;
    }
    sonuc += secici.slice(bas, j - 1);
    i = j;
  }
  return bosluksuz(sonuc);
}

/** Gövde bu dolgulardan birini boyuyor mu? */
function dolguBoyar(govde, dolgular) {
  return dolgular.some((dolgu) =>
    new RegExp(`(?<![\\w-])background(-color)?\\s*:[^;]*var\\(\\s*${dolgu}\\s*\\)`).test(govde),
  );
}

/**
 * "Üstü" renklerinin dolgusuyla birlikte kullanıldığını denetler.
 * Üstü rengi şu iki yerde yazılabilir:
 * - dolguyu boyayan kuralın kendisinde,
 * - seçicisi o kuralın seçicisiyle başlayan bir kuralda (aynı öğenin durumu ya da içindeki öğe).
 * Başka bir öğe rengi miras almalıdır (`color: inherit`). Böylece dolgu kalkınca renk de kalkar.
 * Dönüş: { yol, satir, neden } listesi.
 */
export function ustuRenkleriDenetle(metin, yol) {
  const temiz = metin.replace(/\/\*[\s\S]*?\*\//g, (yorum) => yorum.replace(/[^\n]/g, ' '));
  const kurallar = kurallariBul(temiz);
  const hatalar = [];
  for (const [ustu, dolgular] of Object.entries(USTU_RENKLERI)) {
    // Dolguyu boyayan kuralların seçicileri.
    const dolgulular = kurallar
      .filter((kural) => dolguBoyar(kural.govde, dolgular))
      .flatMap((kural) => secicileriBol(kural.secici));
    const kullanim = new RegExp(`(?<![\\w-])[\\w-]+\\s*:[^;{}]*var\\(\\s*${ustu}\\s*\\)`);
    for (const kural of kurallar) {
      if (!kullanim.test(kural.govde)) continue;
      if (dolguBoyar(kural.govde, dolgular)) continue;
      for (const secici of secicileriBol(kural.secici)) {
        // Karşılaştırma :global() sarmalı açılmış seçiciyle yapılır.
        const duz = globalSarmaliniAc(secici);
        const ustKuralVar = dolgulular.some((ham) => {
          const ust = globalSarmaliniAc(ham);
          return duz.startsWith(ust) && /^[\s>+~:.[]/.test(duz.slice(ust.length));
        });
        if (ustKuralVar) continue;
        if (USTU_ISTISNALARI.some((i) => i.yol === yol && bosluksuz(i.secici) === secici)) continue;
        hatalar.push({
          yol,
          satir: temiz.slice(0, kural.bas).split('\n').length,
          neden:
            `"${secici}" kuralı ${ustu} rengini kullanıyor ama dolgusunu boyamıyor ` +
            `(${dolgular.join(' ya da ')}). Rengi dolguyu boyayan kurala yazın, ` +
            'öteki öğelerde "color: inherit" kullanın.',
        });
      }
    }
  }
  return hatalar;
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

/** src altındaki bütün CSS dosyalarında üstü renklerini denetler. */
async function kaynagiDenetle() {
  const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const girdiler = await readdir(path.join(kok, 'src'), { recursive: true, withFileTypes: true });
  const hatalar = [];
  const kullanilan = new Set();
  for (const girdi of girdiler) {
    if (!girdi.isFile() || !girdi.name.endsWith('.css')) continue;
    const tamYol = path.join(girdi.parentPath, girdi.name);
    const yol = path.relative(kok, tamYol).split(path.sep).join('/');
    const metin = await readFile(tamYol, 'utf8');
    hatalar.push(...ustuRenkleriDenetle(metin, yol));
    for (const istisna of USTU_ISTISNALARI) {
      if (istisna.yol === yol && bosluksuz(metin).includes(bosluksuz(istisna.secici))) {
        kullanilan.add(istisna);
      }
    }
  }
  // Kullanılmayan istisna listede kalmaz.
  for (const istisna of USTU_ISTISNALARI) {
    if (!kullanilan.has(istisna)) {
      hatalar.push({
        yol: istisna.yol,
        satir: 0,
        neden: `Kullanılmayan istisna: ${istisna.secici}`,
      });
    }
  }
  return hatalar;
}

async function calistir() {
  const tokenlar = await import('../src/tasarim/tokenlar.ts');
  const sonuc = denetle(tokenlar);
  tabloYaz(sonuc.satirlar);
  const kaynakHatalari = await kaynagiDenetle();
  for (const hata of kaynakHatalari) console.error(`${hata.yol}:${hata.satir}: ${hata.neden}`);
  if (kaynakHatalari.length > 0) {
    console.error(`Kontrast denetimi: ${kaynakHatalari.length} üstü rengi dolgusuz kullanılıyor.`);
    process.exit(1);
  }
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
