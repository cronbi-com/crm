/*
 * "Yapay zekâ" ayar ekranının ölçümü. Kabul testi değildir. Ekranı açar, piksel sayar ve görüntü alır.
 * Çıktı `YZ_OLCUM_CIKTI` klasörüne yazılır: görüntüler ve her tarayıcı için bir sayı dosyası.
 * Komut:
 * `E2E_PORT=5685 YZ_OLCUM_CIKTI=docs/tasarim/kanit/yapay-zeka-ayar npx playwright test -c playwright.olcum.config.ts yapay-zeka-ayar`
 * Sunucu önceden açık olmalıdır. Ölçüm Roboto yazı tipi yüklenmeden başlamaz.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { durulmayiBekle } from '../e2e/hareketOlcer';

const CIKTI = process.env.YZ_OLCUM_CIKTI ?? 'test-results/yapay-zeka-ayar-olcum';
const YOL = '/crm/ayarlar/yapay-zeka';

const BOYUTLAR = [
  { ad: '320x480', width: 320, height: 480 },
  { ad: '1440x900', width: 1440, height: 900 },
] as const;
const TEMALAR = [
  { ad: 'aydinlik', sema: 'light' },
  { ad: 'karanlik', sema: 'dark' },
] as const;

interface Olcum {
  tarayici: string;
  boyut: string;
  tema: string;
  robotoYuklu: boolean;
  /** İçeriğin ekranın sol ve sağ kenarına uzaklığı. */
  kenarSol: number;
  kenarSag: number;
  /** Sayfadaki blokların arasındaki dikey boşluklar, yukarıdan aşağıya. */
  blokAraliklari: { arasi: string; piksel: number }[];
  /** Sağlayıcı yüzeylerinin arasındaki boşluk ve yüzeyin iç dolgusu. */
  saglayiciAraligi: number;
  saglayiciDolgusu: number;
  enKucukHedef: { ad: string; genislik: number; yukseklik: number };
  enKucukMetin: { metin: string; piksel: number };
  govdeMetni: number;
  /** Ekrana yapışık çubukların yüksekliği. Bu çubuklar kaydırınca da yerinde kalır. */
  ustSabitCubuk: number;
  altSabitCubuk: number;
  sabitToplam: number;
  /** Örnek veri şeridi. Sabit değildir, kaydırınca gider. Gerçek sunucuda hiç yoktur. */
  ornekVeriSeridi: number;
  /** Sayfa açılınca: cevap cümlesinin ve ana düğmenin alt kenarı. */
  ilkGorunum: { pencere: number; cumleAlti: number; anaDugmeAlti: number; serbestAlt: number };
  /** Şerit kayınca: cümle ve ana düğme sabit çubukların arasında mı? */
  cubukYapisik: {
    serbestUst: number;
    serbestAlt: number;
    cumleUstu: number;
    anaDugmeAlti: number;
    sigiyor: boolean;
  };
  yatayTasma: number;
  sayfaYuksekligi: number;
}

async function sayilariOlc(page: Page): Promise<Omit<Olcum, 'tarayici' | 'boyut' | 'tema'>> {
  return page.evaluate(() => {
    const kutu = (secici: string) => document.querySelector(secici)?.getBoundingClientRect();
    const yuvarla = (sayi: number) => Math.round(sayi * 10) / 10;
    const gorunur = (oge: Element) => {
      for (let o: Element | null = oge; o; o = o.parentElement) {
        const stil = getComputedStyle(o);
        if (stil.display === 'none' || stil.visibility === 'hidden') return false;
        if (o.getAttribute('aria-hidden') === 'true' || o.hasAttribute('inert')) return false;
      }
      const k = oge.getBoundingClientRect();
      return k.width > 0 && k.height > 0;
    };

    // Kenar boşluğu: sayfanın bloklarının ekran kenarına uzaklığı.
    const sayfa = document.querySelector('[data-ekran="yapay-zeka"]');
    const bloklar = sayfa ? Array.from(sayfa.children).filter(gorunur) : [];
    const sollar = bloklar.map((b) => b.getBoundingClientRect().left);
    const saglar = bloklar.map((b) => b.getBoundingClientRect().right);
    // İçerik alanı: sayfayı saran, kenar dolgusu olan en yakın kap. Masaüstünde sol menü dışındadır.
    let kap: Element | null = sayfa?.parentElement ?? null;
    while (kap && parseFloat(getComputedStyle(kap).paddingLeft) === 0) kap = kap.parentElement;
    const icerik = (kap ?? document.body).getBoundingClientRect();

    // Blok aralıkları: başlık, cevap bölümü ve bölümler.
    const ad = (oge: Element) =>
      oge.querySelector('h1, h2')?.textContent?.trim().slice(0, 28) ?? oge.tagName.toLowerCase();
    const sirali = [
      ...Array.from(document.querySelectorAll('[data-katalog="sayfa-basligi"]')),
      ...Array.from(document.querySelectorAll('[data-katalog="cevap-bolumu"]')),
      ...bloklar.slice(1),
    ].filter(gorunur);
    const blokAraliklari = sirali.slice(1).map((blok, yer) => {
      const onceki = sirali[yer] as Element;
      return {
        arasi: `${ad(onceki)} → ${ad(blok)}`,
        piksel: yuvarla(blok.getBoundingClientRect().top - onceki.getBoundingClientRect().bottom),
      };
    });
    const saglayicilar = Array.from(document.querySelectorAll('[data-saglayici]'));
    const ilk = saglayicilar[0]?.getBoundingClientRect();
    const ikinci = saglayicilar[1]?.getBoundingClientRect();

    // En küçük dokunma hedefi. Sözde öğenin (::after) tıklanabilir alanı da sayılır.
    const SECICI =
      'button, a[href], input:not([type="hidden"]), [role="switch"], [role="combobox"], textarea';
    let enKucukHedef = { ad: '', genislik: 9999, yukseklik: 9999 };
    for (const oge of Array.from(document.querySelectorAll(SECICI))) {
      if (!gorunur(oge) || oge.closest('[disabled], [aria-disabled="true"]')) continue;
      const sarmal = oge.closest('.ant-select, .ant-input-number, label') ?? oge;
      const k = oge.getBoundingClientRect();
      const s = sarmal.getBoundingClientRect();
      const sozde = getComputedStyle(oge, '::after');
      const sozdeVar = sozde.content !== 'none' && sozde.pointerEvents !== 'none';
      const genislik = Math.max(k.width, s.width, sozdeVar ? parseFloat(sozde.width) || 0 : 0);
      const yukseklik = Math.max(k.height, s.height, sozdeVar ? parseFloat(sozde.height) || 0 : 0);
      if (Math.min(genislik, yukseklik) < Math.min(enKucukHedef.genislik, enKucukHedef.yukseklik)) {
        enKucukHedef = {
          ad: (oge.getAttribute('aria-label') ?? oge.textContent ?? oge.tagName)
            .trim()
            .slice(0, 40),
          genislik: yuvarla(genislik),
          yukseklik: yuvarla(yukseklik),
        };
      }
    }

    // En küçük metin: görünen her metnin hesaplanmış yazı boyutu.
    let enKucukMetin = { metin: '', piksel: 9999 };
    for (const oge of Array.from(document.body.querySelectorAll('*'))) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(oge.tagName)) continue;
      const metin = Array.from(oge.childNodes)
        .filter((d) => d.nodeType === Node.TEXT_NODE)
        .map((d) => d.textContent ?? '')
        .join('')
        .trim();
      if (!metin || !gorunur(oge)) continue;
      const piksel = parseFloat(getComputedStyle(oge).fontSize);
      if (piksel < enKucukMetin.piksel) enKucukMetin = { metin: metin.slice(0, 40), piksel };
    }

    // Sabit çubuk: yapışık ya da sabit duran, ekranın enine yayılan öğe. Kaydırınca da yerinde kalır.
    // Masaüstündeki sol menü dikeydir ve sayılmaz.
    let ustSabitCubuk = 0;
    let altSabitCubuk = 0;
    for (const oge of Array.from(document.querySelectorAll('body *'))) {
      const konum = getComputedStyle(oge).position;
      if (konum !== 'fixed' && konum !== 'sticky') continue;
      const k = oge.getBoundingClientRect();
      if (
        k.width < window.innerWidth * 0.6 ||
        k.height === 0 ||
        k.height > window.innerHeight / 2
      ) {
        continue;
      }
      if (!gorunur(oge)) continue;
      if (k.top + k.height / 2 < window.innerHeight / 2) ustSabitCubuk += k.height;
      else altSabitCubuk += k.height;
    }
    const alt = kutu('nav[aria-label="Ana sekmeler"]');
    const serit = document.querySelector('[data-yuva="ornek-veri-seridi"]')?.closest('aside');
    const cumle = kutu('[data-genel-cumle]');
    const dugme = kutu('main [data-katalog="ana-dugme"]');
    return {
      robotoYuklu: document.fonts.check('16px Roboto'),
      kenarSol: yuvarla(Math.min(...sollar) - icerik.left),
      kenarSag: yuvarla(icerik.right - Math.max(...saglar)),
      blokAraliklari,
      saglayiciAraligi: ilk && ikinci ? yuvarla(ikinci.top - ilk.bottom) : 0,
      saglayiciDolgusu: saglayicilar[0]
        ? parseFloat(getComputedStyle(saglayicilar[0]).paddingLeft)
        : 0,
      enKucukHedef,
      enKucukMetin,
      govdeMetni: parseFloat(getComputedStyle(document.body).fontSize),
      ustSabitCubuk: yuvarla(ustSabitCubuk),
      altSabitCubuk: yuvarla(altSabitCubuk),
      sabitToplam: yuvarla(ustSabitCubuk + altSabitCubuk),
      ornekVeriSeridi: yuvarla(serit?.getBoundingClientRect().height ?? 0),
      ilkGorunum: {
        pencere: window.innerHeight,
        cumleAlti: yuvarla(cumle?.bottom ?? 0),
        anaDugmeAlti: yuvarla(dugme?.bottom ?? 0),
        serbestAlt: yuvarla(alt ? alt.top : window.innerHeight),
      },
      cubukYapisik: { serbestUst: 0, serbestAlt: 0, cumleUstu: 0, anaDugmeAlti: 0, sigiyor: false },
      yatayTasma: document.documentElement.scrollWidth - window.innerWidth,
      sayfaYuksekligi: document.documentElement.scrollHeight,
    };
  });
}

const olcumler: Olcum[] = [];

for (const boyut of BOYUTLAR) {
  for (const tema of TEMALAR) {
    test(`ölçüm ${boyut.ad} ${tema.ad}`, async ({ page, browserName }) => {
      await mkdir(CIKTI, { recursive: true });
      await page.setViewportSize({ width: boyut.width, height: boyut.height });
      await page.emulateMedia({ colorScheme: tema.sema });
      await page.addInitScript(() => {
        window.localStorage.setItem('sp-ornek-rol', 'sahip');
        window.localStorage.setItem('sp-ornek-sistem-yoneticisi', '1');
      });
      await page.goto(YOL);
      await expect(page.locator('[data-genel-cumle]')).toHaveText('Yapay zekâ kullanıma hazır.', {
        timeout: 60_000,
      });
      // Yazı tipi yüklenmeden ölçüm yapılmaz. Yedek yazı tipinin ölçüsü farklıdır.
      await page.evaluate(() => document.fonts.ready);
      await expect
        .poll(() => page.evaluate(() => document.fonts.check('16px Roboto')), { timeout: 15_000 })
        .toBe(true);
      await expect(page.locator('[data-gecis-kodu]').first()).toBeVisible();
      await durulmayiBekle(page);

      const sayilar = await sayilariOlc(page);
      const dosya = (ad: string) => path.join(CIKTI, `${ad}-${boyut.ad}-${tema.ad}.jpg`);
      const goruntuAl = browserName === 'chromium';
      if (goruntuAl) {
        await page.screenshot({ path: dosya('1-ilk-gorunum'), type: 'jpeg', quality: 85 });
        await page.screenshot({
          path: dosya('5-tam-sayfa'),
          type: 'jpeg',
          quality: 75,
          fullPage: true,
        });
      }

      // Şerit kayınca üst çubuk yapışır. Cümle ve ana düğme iki sabit çubuğun arasında mı?
      await page.evaluate(() => {
        const serit = document.querySelector('[data-yuva="ornek-veri-seridi"]')?.closest('aside');
        window.scrollTo(0, (serit?.getBoundingClientRect().bottom ?? 0) + window.scrollY + 8);
      });
      const yapisik = await page.evaluate(() => {
        const kutu = (secici: string) => document.querySelector(secici)?.getBoundingClientRect();
        // Üstte yapışan çubukların en alt kenarı ve altta duran çubuğun üst kenarı.
        let serbestUst = 0;
        let serbestAlt = window.innerHeight;
        for (const oge of Array.from(document.querySelectorAll('body *'))) {
          const konum = getComputedStyle(oge).position;
          if (konum !== 'fixed' && konum !== 'sticky') continue;
          const k = oge.getBoundingClientRect();
          if (k.width < window.innerWidth * 0.6 || k.height === 0) continue;
          if (k.height > window.innerHeight / 2) continue;
          if (k.top <= 0.5) serbestUst = Math.max(serbestUst, k.bottom);
          else if (k.bottom >= window.innerHeight - 0.5) serbestAlt = Math.min(serbestAlt, k.top);
        }
        const cumleUstu = kutu('[data-genel-cumle]')?.top ?? 0;
        const anaDugmeAlti = kutu('main [data-katalog="ana-dugme"]')?.bottom ?? 0;
        const yuvarla = (sayi: number) => Math.round(sayi * 10) / 10;
        return {
          serbestUst: yuvarla(serbestUst),
          serbestAlt: yuvarla(serbestAlt),
          cumleUstu: yuvarla(cumleUstu),
          anaDugmeAlti: yuvarla(anaDugmeAlti),
          sigiyor: cumleUstu >= serbestUst && anaDugmeAlti <= serbestAlt,
        };
      });
      if (goruntuAl) {
        await page.screenshot({ path: dosya('2-cubuk-yapisik'), type: 'jpeg', quality: 85 });
      }

      // Açık sağlayıcı: anahtarlar ve modeller.
      const ayrinti = page.locator('[data-saglayici="anthropic"] button[aria-expanded]');
      if ((await ayrinti.getAttribute('aria-expanded')) === 'false') await ayrinti.click();
      await page.locator('[data-anahtar="yz-1b2c3d4e5f6a"]').scrollIntoViewIfNeeded();
      await durulmayiBekle(page);
      if (goruntuAl) {
        await page.screenshot({ path: dosya('3-anahtarlar'), type: 'jpeg', quality: 85 });
      }

      // Anahtar ekleme çekmecesi: parola kutusu.
      await page.getByRole('button', { name: 'Anahtar ekleyin', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await durulmayiBekle(page);
      if (goruntuAl) {
        await page.screenshot({ path: dosya('4-anahtar-cekmecesi'), type: 'jpeg', quality: 85 });
      }

      olcumler.push({
        tarayici: browserName,
        boyut: boyut.ad,
        tema: tema.ad,
        ...sayilar,
        cubukYapisik: yapisik,
      });
      expect(sayilar.robotoYuklu, 'Roboto yüklü olmalı').toBe(true);
      expect(sayilar.yatayTasma, 'yatay taşma').toBeLessThanOrEqual(0);
    });
  }
}

test.afterAll(async ({ browserName }) => {
  if (olcumler.length === 0) return;
  await mkdir(CIKTI, { recursive: true });
  await writeFile(
    path.join(CIKTI, `olcumler-${browserName}.json`),
    `${JSON.stringify(olcumler, null, 2)}\n`,
  );
});
