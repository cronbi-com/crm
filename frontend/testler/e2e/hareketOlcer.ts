import type { Page } from '@playwright/test';

/**
 * Hareket ölçeri. Sayfada her karede (requestAnimationFrame) ayrıntı bölgesini ölçer.
 *
 * Ölçer şunları kaydeder:
 * - bölgede aynı anda görünen başlıkları ve ana düğmeleri,
 * - eylem satırının kutusunu,
 * - bölgede süren animasyonları ve hareket eden özellikleri,
 * - hareket eden bir üst öğenin kırptığı metinleri,
 * - adresi, odaktaki öğeyi ve seçili liste öğesini.
 *
 * "Görünür" sözü gözle görünen demektir. `inert` ya da `aria-hidden` öğe de ekranda görünebilir.
 */
export interface OlcerAyari {
  /** Ayrıntı bölgesinin CSS seçicisi. */
  bolge: string;
  /** Bölgede sayılan başlığın seçicisi. Örnek: "h2". */
  baslik: string;
  /** Bölgede sayılan ana düğmenin seçicisi. */
  anaDugme: string;
  /** Eylem satırının seçicisi. Kutusu her karede ölçülür. Bölgenin içinde aranır. */
  eylem: string;
  /** Seçili liste öğesinin seçicisi. Örnek: `[aria-current="true"]`. */
  secili: string;
  /** Yükleniyor iskeletinin seçicisi. Verilmezse katalogdaki yükleniyor parçası aranır. */
  iskelet?: string;
}

export interface Kutu {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Kare {
  /** Ölçerin başlangıcından beri geçen süre, milisaniye. */
  t: number;
  /** Bu kareden önce gelen tıklama sayısı. */
  tik: number;
  /** O tıklamanın gerçek anı. Yavaş makinede ilk kare tıklamadan çok sonra çizilebilir. */
  tikAni: number;
  adres: string;
  basliklar: string[];
  anaDugmeler: number;
  eylemKutusu: Kutu | null;
  /** Bölgede süren ve sonu olan animasyon sayısı. */
  animasyon: number;
  /** Süren animasyonların en uzunu, gecikmesiyle birlikte, milisaniye. Makinenin hızından etkilenmez. */
  animasyonBoyu: number;
  /** Hareket eden özellikler. Örnek: "opacity", "transform", "clipPath". */
  ozellikler: string[];
  /** Hareket eden bir üst öğenin kırptığı metin sayısı. */
  kirpilanMetin: number;
  /** Kırpılan ilk metin. Hata iletisinde örnek olur. */
  kirpilanOrnek: string | null;
  odak: string;
  secili: string;
  /** Bölgenin kutusu. */
  bolgeKutusu: Kutu | null;
  /** Bölgede yükleniyor iskeleti görünüyor mu? */
  iskelet: boolean;
}

declare global {
  interface Window {
    __hareketOlcer?: { kareler: readonly Kare[]; durdur: () => Kare[] };
  }
}

/** Ölçeri başlatır. Ölçer `olcumuBitir` çağrılana kadar her kareyi kaydeder. */
export async function olcumuBaslat(page: Page, ayar: OlcerAyari): Promise<void> {
  await page.evaluate((a: OlcerAyari) => {
    const kareler: Kare[] = [];
    const bas = performance.now();
    let tik = 0;
    let tikAni = 0;
    let suruyor = true;
    const tikDinle = () => {
      tik += 1;
      tikAni = yuvarla(performance.now() - bas);
    };
    // Fare tıklaması ve klavye seçimi aynı sayaca yazılır.
    document.addEventListener('click', tikDinle, true);

    const yuvarla = (n: number) => Math.round(n * 10) / 10;
    const kutu = (r: DOMRect): Kutu => ({
      x: yuvarla(r.x),
      y: yuvarla(r.y),
      w: yuvarla(r.width),
      h: yuvarla(r.height),
    });

    /** `inset(...)` kırpmasını piksel kutusuna çevirir. Kırpma yoksa null döner. */
    function kirpmaKutusu(oge: Element): DOMRect | null {
      const deger = getComputedStyle(oge).clipPath;
      const eslesme = /^inset\(([^)]*)\)/.exec(deger);
      if (!eslesme) return null;
      const r = oge.getBoundingClientRect();
      const parcalar = eslesme[1]
        .split(/\s+round\s+/)[0]
        .trim()
        .split(/\s+/);
      const oku = (metin: string, boy: number) =>
        metin.endsWith('%') ? (parseFloat(metin) / 100) * boy : parseFloat(metin);
      const ust = oku(parcalar[0], r.height);
      const sag = oku(parcalar[1] ?? parcalar[0], r.width);
      const alt = oku(parcalar[2] ?? parcalar[0], r.height);
      const sol = oku(parcalar[3] ?? parcalar[1] ?? parcalar[0], r.width);
      return new DOMRect(r.x + sol, r.y + ust, r.width - sol - sag, r.height - ust - alt);
    }

    /** İki kutunun kesişen alanı. */
    function kesisim(a: DOMRect, b: DOMRect): number {
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return w > 0 && h > 0 ? w * h : 0;
    }

    /** Öğenin gözle görünen payı. 0 hiç görünmez, 1 tam görünür demektir. */
    function gorunenPay(oge: Element, kok: Element): number {
      const r = oge.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return 0;
      let saydamlik = 1;
      let pay = 1;
      for (let n: Element | null = oge; n; n = n.parentElement) {
        const stil = getComputedStyle(n);
        if (stil.display === 'none' || stil.visibility !== 'visible') return 0;
        saydamlik *= parseFloat(stil.opacity);
        const kirpma = kirpmaKutusu(n);
        if (kirpma) pay = Math.min(pay, kesisim(r, kirpma) / (r.width * r.height));
        if (n === kok) break;
      }
      if (saydamlik < 0.02) return 0;
      return pay;
    }

    function metniOlan(kok: Element): Element[] {
      const sonuc: Element[] = [];
      const gezgin = document.createTreeWalker(kok, NodeFilter.SHOW_TEXT);
      const gorulen = new Set<Element>();
      for (let n = gezgin.nextNode(); n; n = gezgin.nextNode()) {
        const ust = n.parentElement;
        if (!ust || gorulen.has(ust) || !(n.textContent ?? '').trim()) continue;
        gorulen.add(ust);
        sonuc.push(ust);
      }
      return sonuc;
    }

    const BOYUT_OZELLIKLERI = [
      'height',
      'maxHeight',
      'minHeight',
      'width',
      'maxWidth',
      'blockSize',
      'inlineSize',
      'maxBlockSize',
      'gridTemplateRows',
      'gridTemplateColumns',
    ];

    function olc(): Kare {
      const bolge = document.querySelector(a.bolge);
      const kare: Kare = {
        t: yuvarla(performance.now() - bas),
        tik,
        tikAni,
        adres: location.pathname + location.search,
        basliklar: [],
        anaDugmeler: 0,
        eylemKutusu: null,
        animasyon: 0,
        animasyonBoyu: 0,
        ozellikler: [],
        kirpilanMetin: 0,
        kirpilanOrnek: null,
        odak: '',
        secili: '',
        bolgeKutusu: null,
        iskelet: false,
      };
      const odakta = document.activeElement;
      kare.odak =
        odakta && odakta !== document.body
          ? `${odakta.tagName.toLowerCase()}:${(odakta.textContent ?? '').trim().slice(0, 60)}`
          : 'body';
      kare.secili = (document.querySelector(a.secili)?.textContent ?? '').trim().slice(0, 80);
      if (!bolge) return kare;
      kare.bolgeKutusu = kutu(bolge.getBoundingClientRect());

      const iskelet = bolge.querySelector(a.iskelet ?? '[data-katalog="yukleniyor-durumu"]');
      kare.iskelet = iskelet !== null && gorunenPay(iskelet, bolge) > 0.05;

      for (const baslik of bolge.querySelectorAll(a.baslik)) {
        if (gorunenPay(baslik, bolge) > 0.05) {
          kare.basliklar.push((baslik.textContent ?? '').trim());
        }
      }
      for (const dugme of bolge.querySelectorAll(a.anaDugme)) {
        if (gorunenPay(dugme, bolge) > 0.05) kare.anaDugmeler += 1;
      }
      // Eylem satırı yeni içeriğin satırıdır. Çıkan içerik `inert` olur ve sayılmaz.
      for (const satir of bolge.querySelectorAll(a.eylem)) {
        if (satir.closest('[inert]')) continue;
        kare.eylemKutusu = kutu(satir.getBoundingClientRect());
        break;
      }

      // Süren animasyonlar. Sonsuz döngüler (örneğin AI karakteri) sayılmaz.
      const kirpanlar: { oge: Element; tur: 'kirpma' | 'boyut' }[] = [];
      const ozellikler = new Set<string>();
      for (const animasyon of document.getAnimations()) {
        if (animasyon.playState !== 'running') continue;
        const etki = animasyon.effect;
        if (!(etki instanceof KeyframeEffect) || !etki.target) continue;
        if (!bolge.contains(etki.target)) continue;
        const zamanlama = etki.getComputedTiming();
        if (zamanlama.iterations === Infinity) continue;
        // Süresi sıfır olan animasyon hareket değildir. Az hareket tercihinde süreler sıfırdır.
        if (Number(zamanlama.duration) === 0) continue;
        kare.animasyon += 1;
        kare.animasyonBoyu = Math.max(kare.animasyonBoyu, Number(zamanlama.endTime));
        const adlar = new Set<string>();
        for (const anahtarKare of etki.getKeyframes()) {
          for (const ad of Object.keys(anahtarKare)) {
            if (!['offset', 'easing', 'composite', 'computedOffset'].includes(ad)) adlar.add(ad);
          }
        }
        for (const ad of adlar) ozellikler.add(ad);
        if (adlar.has('clipPath')) kirpanlar.push({ oge: etki.target, tur: 'kirpma' });
        if (BOYUT_OZELLIKLERI.some((ad) => adlar.has(ad))) {
          kirpanlar.push({ oge: etki.target, tur: 'boyut' });
        }
      }
      kare.ozellikler = [...ozellikler].sort();

      // Hareket eden üst öğenin kırptığı metinler. Yarım görünen metin kırpılmış sayılır.
      const sayilan = new Set<Element>();
      for (const { oge, tur } of kirpanlar) {
        let sinir: DOMRect | null = null;
        if (tur === 'kirpma') {
          sinir = kirpmaKutusu(oge);
        } else {
          const stil = getComputedStyle(oge);
          if (stil.overflowX !== 'visible' || stil.overflowY !== 'visible') {
            sinir = oge.getBoundingClientRect();
          }
        }
        if (!sinir) continue;
        for (const metin of metniOlan(oge)) {
          if (sayilan.has(metin)) continue;
          const r = metin.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) continue;
          const pay = kesisim(r, sinir) / (r.width * r.height);
          // Hiç görünmeyen metin okunmaz. Yarım görünen metin kusurdur.
          if (pay > 0.02 && pay < 0.98) {
            sayilan.add(metin);
            kare.kirpilanMetin += 1;
            kare.kirpilanOrnek ??= (metin.textContent ?? '').trim().slice(0, 60);
          }
        }
      }
      return kare;
    }

    function dongu() {
      if (!suruyor) return;
      kareler.push(olc());
      requestAnimationFrame(dongu);
    }
    requestAnimationFrame(dongu);

    window.__hareketOlcer = {
      kareler,
      durdur() {
        suruyor = false;
        document.removeEventListener('click', tikDinle, true);
        return kareler;
      },
    };
  }, ayar);
}

/**
 * Son tıklamadan sonra en az `enAz` kare çizilmesini bekler.
 * Grafik kartı olmayan CI makinesinde WebKit bir kareyi 200 milisaniyeden uzun sürede çizebilir.
 * Yalnız süre beklenirse iki tıklama arasına hiç kare düşmez ve ölçülecek bir şey kalmaz.
 */
export async function kareBekle(page: Page, tik: number, enAz = 1): Promise<void> {
  await page.waitForFunction(
    ([istenenTik, adet]) =>
      (window.__hareketOlcer?.kareler ?? []).filter((k) => k.tik >= istenenTik).length >= adet,
    [tik, enAz] as const,
    { timeout: 15_000 },
  );
}

/**
 * Bir karenin süreye eklediği en çok pay, milisaniye. Üç kare boyudur.
 * Makine takılınca iki kare arası uzar. Takılma hareketin süresi değildir.
 */
const KARE_PAYI = 50;

/** Kare zamanlarından geçen süreyi hesaplar. Takılan karelerin fazlası sayılmaz. */
function takilmasizSure(zamanlar: readonly number[]): number {
  let sure = 0;
  for (let i = 1; i < zamanlar.length; i += 1) {
    sure += Math.min(zamanlar[i] - zamanlar[i - 1], KARE_PAYI);
  }
  return Math.round(sure);
}

/** Ölçeri durdurur ve kareleri döndürür. */
export async function olcumuBitir(page: Page): Promise<Kare[]> {
  return page.evaluate(() => window.__hareketOlcer?.durdur() ?? []);
}

export interface OlcumOzeti {
  kare: number;
  /** Tıklamalardan sonraki kare sayısı. */
  tikSonrasiKare: number;
  /** Bir karede aynı anda görünen en çok başlık. */
  enCokBaslik: number;
  /** Birden çok başlığın göründüğü kare sayısı. */
  ciftBaslikKaresi: number;
  enCokAnaDugme: number;
  ciftAnaDugmeKaresi: number;
  /** Bir karede süren en çok animasyon. */
  enCokAnimasyon: number;
  /** Ölçüm boyunca hareket eden özellikler. */
  ozellikler: string[];
  /** Metnin kırpıldığı kare sayısı. */
  kirpilanKare: number;
  enCokKirpilanMetin: number;
  kirpilanOrnek: string | null;
  /** Eylem satırının son yerine göre en büyük sapması, piksel. Son tıklamadan sonraki kareler ölçülür. */
  eylemSapmasi: number;
  /** Bölge yüksekliğinin son tıklamadan sonra aldığı farklı değer sayısı. */
  bolgeYukseklikAdimi: number;
  /**
   * Son tıklamadan son hareketli kareye kadar geçen süre, milisaniye. Takılan kareler kırpılır.
   * Bir animasyonun kendi boyu daha uzunsa o yazılır: yavaş makine uzun animasyonu gizleyemez.
   */
  durulmaSuresi: number;
  /** Bölgenin üst kenarının tıklamalardan sonraki en büyük kayması, piksel. Sayfa kaymamalıdır. */
  bolgeKaymasi: number;
  /** Yükleniyor iskeletinin göründüğü kare sayısı. */
  iskeletKaresi: number;
  /** Başlığın hiç görünmediği kare sayısı. Boş kare demektir. */
  bosKare: number;
  /**
   * Tıklamadan sonraki ilk `ISKELET_GECIKMESI` milisaniyede iskeletin göründüğü kare sayısı.
   * İskelet bu süreden önce görünmez. Hızlı cevapta iskelet hiç parlamaz.
   */
  erkenIskeletKaresi: number;
}

/** İskeletin görünmeden önce beklediği süre, milisaniye. Token: `hareket.gecikme.yukleniyor`. */
export const ISKELET_GECIKMESI = 300;
/** Ölçüm payı, milisaniye. Kare zamanı ile gecikmenin başlangıcı birkaç kare ayrışabilir. */
const ISKELET_PAYI = 40;

/** Kareleri özetler. Sayılar hareket sözleşmesinin kabul ölçütleridir. */
export function ozetle(kareler: readonly Kare[]): OlcumOzeti {
  const sonra = kareler.filter((k) => k.tik > 0);
  const sonTik = Math.max(0, ...kareler.map((k) => k.tik));
  const sonTiktan = kareler.filter((k) => k.tik === sonTik && sonTik > 0);
  const sonKutu = sonTiktan.at(-1)?.eylemKutusu ?? null;
  let sapma = 0;
  if (sonKutu) {
    for (const kare of sonTiktan) {
      if (!kare.eylemKutusu) continue;
      sapma = Math.max(
        sapma,
        Math.abs(kare.eylemKutusu.x - sonKutu.x),
        Math.abs(kare.eylemKutusu.y - sonKutu.y),
      );
    }
  }
  const ozellikler = new Set<string>();
  for (const kare of sonra) for (const ad of kare.ozellikler) ozellikler.add(ad);
  const kirpilan = sonra.filter((k) => k.kirpilanMetin > 0);
  const hareketli = sonTiktan.filter((k) => k.animasyon > 0);
  const yukseklikler = new Set(sonTiktan.map((k) => k.bolgeKutusu?.h ?? 0));
  const ilkUst = kareler[0]?.bolgeKutusu?.y ?? 0;
  const kayma = Math.max(0, ...sonra.map((k) => Math.abs((k.bolgeKutusu?.y ?? ilkUst) - ilkUst)));
  return {
    kare: kareler.length,
    tikSonrasiKare: sonra.length,
    enCokBaslik: Math.max(0, ...sonra.map((k) => k.basliklar.length)),
    ciftBaslikKaresi: sonra.filter((k) => k.basliklar.length > 1).length,
    enCokAnaDugme: Math.max(0, ...sonra.map((k) => k.anaDugmeler)),
    ciftAnaDugmeKaresi: sonra.filter((k) => k.anaDugmeler > 1).length,
    enCokAnimasyon: Math.max(0, ...sonra.map((k) => k.animasyon)),
    ozellikler: [...ozellikler].sort(),
    kirpilanKare: kirpilan.length,
    enCokKirpilanMetin: Math.max(0, ...sonra.map((k) => k.kirpilanMetin)),
    kirpilanOrnek: kirpilan[0]?.kirpilanOrnek ?? null,
    eylemSapmasi: Math.round(sapma * 10) / 10,
    bolgeYukseklikAdimi: yukseklikler.size,
    durulmaSuresi:
      hareketli.length > 0 && sonTiktan.length > 0
        ? Math.max(
            takilmasizSure(
              sonTiktan.slice(0, sonTiktan.indexOf(hareketli.at(-1) as Kare) + 1).map((k) => k.t),
            ),
            ...hareketli.map((k) => Math.round(k.animasyonBoyu)),
          )
        : 0,
    bolgeKaymasi: Math.round(kayma * 10) / 10,
    iskeletKaresi: sonra.filter((k) => k.iskelet).length,
    erkenIskeletKaresi: sonra.filter((kare) => {
      if (!kare.iskelet) return false;
      return kare.t - kare.tikAni < ISKELET_GECIKMESI - ISKELET_PAYI;
    }).length,
    bosKare: sonra.filter((k) => k.basliklar.length === 0).length,
  };
}

/** Sonu olan bütün animasyonlar bitene kadar bekler. Sonsuz döngüler (AI karakteri, iskelet) sayılmaz. */
export async function durulmayiBekle(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .every(
          (a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity,
        ),
    undefined,
    { timeout: 10_000 },
  );
}

/** Bir öğenin tıklanacak noktası. Nokta öğenin sol yarısındadır, satır sonundaki AI düğmesine gelmez. */
export async function tiklamaNoktasi(
  page: Page,
  secici: string,
  sira: number,
): Promise<{ x: number; y: number }> {
  const kutu = await page.locator(secici).nth(sira).boundingBox();
  if (!kutu) throw new Error(`${secici} öğesi ${sira} bulunamadı.`);
  return { x: kutu.x + Math.min(kutu.width / 2, 80), y: kutu.y + kutu.height / 2 };
}

/** Her tıklamadan sonraki ilk kare. Anlamın hareketi beklemediği bu karelerde sınanır. */
export function tikSonrasiIlkKareler(kareler: readonly Kare[]): Kare[] {
  const ilkler: Kare[] = [];
  let tik = 0;
  for (const kare of kareler) {
    if (kare.tik !== tik) {
      tik = kare.tik;
      ilkler.push(kare);
    }
  }
  return ilkler;
}

/**
 * Açılan katmanın yerine oturmasını bekler: katman tam görünür olur ve hareketi biter.
 * antd katmanı hareketten önce bir iki kare saydam bekletir. O anda süren animasyon yoktur.
 * Yalnız animasyona bakan bekleyiş bu yüzden erken döner ve kontrast yarı saydam yazıda ölçülür.
 */
export async function katmaniBekle(page: Page, secici: string): Promise<void> {
  await page.waitForFunction(
    (s) => {
      const katmanlar = Array.from(document.querySelectorAll(s)).filter(
        (oge) => getComputedStyle(oge).display !== 'none',
      );
      const katman = katmanlar.at(-1);
      if (!katman) return false;
      if (parseFloat(getComputedStyle(katman).opacity) < 1) return false;
      return katman.getAnimations({ subtree: true }).every((a) => a.playState !== 'running');
    },
    secici,
    { timeout: 10_000 },
  );
  await durulmayiBekle(page);
}
