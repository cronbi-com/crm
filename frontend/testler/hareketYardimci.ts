import { expect, type Locator, type Page } from '@playwright/test';

/** Ekran art arda bu kadar karede durursa hareket bitmiş sayılır. */
const SAKIN_KARE = 3;
let beklemeSirasi = 0;

declare global {
  interface Window {
    /** Bir beklemenin art arda saydığı hareketsiz kareler. Yalnız testler yazar. */
    __sakinKare?: { bekleme: number; sayi: number };
  }
}

/**
 * Ekrandaki hareketin bitmesini bekler. Ölçüt gevşemez, yalnız ölçümün anı doğru seçilir.
 *
 * Tek kareye bakmak yetmez. Ant Design önce sınıfı ya da rengi değiştirir, hareketi sonraki karede başlatır.
 * O arada süren animasyon yoktur ama ekran da durmamıştır. Bu yüzden art arda birkaç kareye bakılır.
 * Seçili sekmenin zemini de yazının arkasına gelmiş olmalıdır.
 * Sonsuz döngüler (iskelet parıltısı, AI karakteri) beklenmez.
 */
export async function hareketBitsin(page: Page): Promise<void> {
  await page.waitForFunction(
    ({ bekleme, gereken }) => {
      /*
       * Açılan ya da kapanan parça önce hazırlık sınıfını alır, hareketi sonraki karelerde başlar.
       * O arada süren animasyon görünmez, yine de beklenir. Hareket başlayınca sınıf "-active" olur.
       * Başlayan hareketi `getAnimations` sayar. Görünmeyen parçada takılı kalan sınıf beklenmez.
       */
      const hazirlaniyor = Array.from(
        document.querySelectorAll('[class*="-enter"], [class*="-appear"], [class*="-leave"]'),
      ).some((oge) => {
        const siniflar = Array.from(oge.classList);
        return (
          siniflar.some((ad) => /-(enter|appear|leave)$/.test(ad)) &&
          !siniflar.some((ad) => /-(enter|appear|leave)-active$/.test(ad)) &&
          oge.checkVisibility()
        );
      });
      const hareketli =
        hazirlaniyor ||
        document
          .getAnimations()
          .some(
            (a) =>
              a.playState === 'running' &&
              a.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY,
          );
      const orta = (oge: Element) => {
        const kutu = oge.getBoundingClientRect();
        return kutu.left + kutu.width / 2;
      };
      // Yalnız yatay sekmeler vardır. Satıra sığmayan sekmelerde zemin gizlidir ve beklenmez.
      const zeminYolda = Array.from(document.querySelectorAll('.ant-tabs-ink-bar')).some(
        (zemin) => {
          const sekme = zemin.parentElement?.querySelector('.ant-tabs-tab-active');
          if (!sekme?.checkVisibility() || getComputedStyle(zemin).opacity === '0') return false;
          return Math.abs(orta(sekme) - orta(zemin)) > 2;
        },
      );
      // Her bekleme kendi sayacıyla başlar. Önceki beklemenin kareleri sayılmaz.
      const onceki = window.__sakinKare?.bekleme === bekleme ? window.__sakinKare.sayi : 0;
      const sayi = hareketli || zeminYolda ? 0 : onceki + 1;
      window.__sakinKare = { bekleme, sayi };
      return sayi >= gereken;
    },
    { bekleme: ++beklemeSirasi, gereken: SAKIN_KARE },
    { polling: 'raf' },
  );
}

/**
 * Açılır listedeki ya da takvimdeki bir öğeye, liste yerine oturduktan sonra tıklar.
 *
 * Playwright oynayan öğeyi yeniden dener ve her denemede sayfayı kaydırabilir. Sayfa kayınca liste de
 * yer değiştirir. O zaman düğmeye basma ve bırakma ayrı öğelere düşer ve seçim kaybolur.
 */
export async function acilirdanSec(oge: Locator): Promise<void> {
  await expect(oge).toBeVisible();
  await hareketBitsin(oge.page());
  await oge.click();
}
