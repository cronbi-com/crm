import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { GENISLIKLER, type Genislik } from '../genislikler';
import { BASLIK_BEKLEME, kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';

/**
 * Yönetim ekranlarının (P4) uçtan uca yardımcıları.
 *
 * Örnek API rolü tarayıcıdaki `sp-ornek-rol` anahtarından okur.
 * Örnek API durumu sayfa belleğindedir. Sayfa yenilenince her şey baştan başlar.
 */
export type OrnekRol = 'sahip' | 'muhasebe' | 'operasyon' | 'ag-lideri' | 'ortak';

export const YONETIM_ROLLERI: readonly OrnekRol[] = ['sahip', 'muhasebe', 'operasyon'];
export const ORTAK_ROLLERI: readonly OrnekRol[] = ['ag-lideri', 'ortak'];

export { GENISLIKLER, type Genislik };

/** Kabul sırası 320 pikselden başlar. İlk öğe her zaman 320 genişliğidir. */
export const ILK_GENISLIK = GENISLIKLER[0];

/**
 * İlk kabul ekranı: 320 × 480 CSS piksel (iPhone 4). Sahibin 23 Aralık 2026 kararıdır.
 * Yükseklik kısadır. Yapışan çubuklar ve katmanlar bu ekrana sığmalıdır.
 */
export const IPHONE4 = { ad: '320x480', width: 320, height: 480 } as const;

/** Sayfa açılmadan önce örnek rolü seçer. */
export async function rolSec(page: Page, rol: OrnekRol): Promise<void> {
  await page.addInitScript((secilen) => {
    try {
      window.localStorage.setItem('sp-ornek-rol', secilen);
    } catch {
      // Depo kapalıysa örnek API varsayılan rolü kullanır.
    }
  }, rol);
}

/**
 * Genişliği ayarlar, rolü seçer ve adresi açar. Tek `<h1>` görünene kadar bekler.
 * Geliştirme sunucusu ilk açılışta yavaş olabilir. Bu yüzden bekleme 60 saniyedir.
 */
export async function ac(
  page: Page,
  yol: string,
  {
    rol = 'sahip',
    genislik = ILK_GENISLIK,
  }: { rol?: OrnekRol; genislik?: { width: number; height: number } } = {},
): Promise<void> {
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await rolSec(page, rol);
  await page.goto(yol);
  await expect(page.locator('h1')).toHaveCount(1, { timeout: BASLIK_BEKLEME });
}

/**
 * Sayfanın yeniden yüklenip çizilmesini bekler: `page.goto` ya da `page.reload` sonrasında çağrılır.
 * Yeniden yüklenen sayfa bütün modülleri baştan ister. Yavaş makinede ilk çizim 5 saniyeyi aşar.
 * Yalnız ilk çizim beklenir. Ardından gelen denetimlerin süresi ve ölçütü değişmez.
 */
export async function yenidenCizilmeyiBekle(page: Page): Promise<void> {
  await expect(page.locator('h1')).toHaveCount(1, { timeout: BASLIK_BEKLEME });
}

/** Taşma, küçük metin ve küçük dokunma hedefi olmamalı. */
export async function yerlesimiDenetle(page: Page): Promise<void> {
  expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
  expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
  expect(await kucukHedefleriBul(page), '44 × 44 pikselden küçük hedef olmamalı').toEqual([]);
}

type AxeSayfasi = ConstructorParameters<typeof AxeBuilder>[0]['page'];
const ETIKETLER = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * WCAG 2.2 AA taraması. Ciddi ve kritik ihlal testi başarısız yapar.
 * `haric` seçicisi taramanın dışında kalır. Yalıtılmış önizleme çerçevesi böyle atlanır:
 * çerçevede betik çalışmaz, bu yüzden axe içine giremez.
 */
export async function axeDenetle(page: Page, haric?: string): Promise<void> {
  /*
   * Kontrast durulmuş ekranda ölçülür. Yeni içerik kısa bir süre yarı belirgin girer.
   * O anda ölçülen kontrast yanlış olur. Bu yüzden sonu olan hareketlerin bitmesi beklenir.
   * Sonsuz döngüler (iskelet parıltısı, AI karakteri) beklenmez.
   */
  await page.waitForFunction(
    () =>
      // Açılan menü önce hazırlık sınıfını alır, hareketi sonra başlar. O arada da beklenir.
      !document.querySelector('[class*="-enter"], [class*="-appear"]') &&
      document
        .getAnimations()
        .every(
          (a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity,
        ),
  );
  let tarama = new AxeBuilder({ page: page as unknown as AxeSayfasi }).withTags(ETIKETLER);
  if (haric) tarama = tarama.exclude(haric);
  const sonuc = await tarama.analyze();
  const agir = sonuc.violations
    .filter((i) => i.impact === 'serious' || i.impact === 'critical')
    .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
  expect(agir, 'ciddi ya da kritik axe ihlali olmamalı').toEqual([]);
}

/**
 * Sayfanın sonuna iner. Sabit alt çubuğun yarısını örttüğü düğme böylece bütünüyle görünür.
 * axe yarısı örtülü düğmeyi küçük hedef sayar.
 */
export const sonaIn = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

/**
 * Masaüstündeki sol menüyü sonuna kadar kaydırır. Hesap bölümü menünün altına yapışır ve
 * kaydırma ortada kalınca bir bağlantının yarısını örter. Kullanıcı menüyü kaydırıp bağlantıyı açar.
 * axe kaydırmaz ve yarısı örtülü bağlantıyı küçük hedef sayar.
 */
export const menuSonunaIn = (page: Page) =>
  page.getByRole('navigation', { name: 'Ana menü' }).evaluate((menu) => {
    menu.scrollTop = menu.scrollHeight;
  });

/** Ekrandaki ana düğme sayısı. Bir ekranda en çok bir ana düğme olur. */
export async function anaDugmeSayisi(page: Page): Promise<number> {
  return page.locator('main [data-katalog="ana-dugme"]:visible').count();
}
