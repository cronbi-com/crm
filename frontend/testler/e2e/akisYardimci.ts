import { expect, type Locator, type Page } from '@playwright/test';
import { axeDenetle } from './yonetimYardimci';

/** Aday ve fırsat sayfasının adımları. Kod adreste de yazar. */
export type AkisAdimi = 'arama' | 'sonuc' | 'not' | 'sonrasi' | 'gorusme' | 'teklif' | 'asama';

/** Açık adımın işi. */
export const isAlani = (page: Page) => page.locator('[data-parca="adim"]');

/** Adım çubuğundan bir adıma gider. */
export async function adimaGit(page: Page, adim: AkisAdimi): Promise<void> {
  const dugme = page.locator(`[data-adim="${adim}"]`);
  await dugme.click();
  await expect(dugme).toHaveAttribute('aria-current', 'step');
}

/** "Gerekirse bakın" altındaki satırı açar ve satırın tamamını verir. */
export async function kaynagiAc(page: Page, kod: string): Promise<Locator> {
  const satir = page.locator(`[data-kaynak="${kod}"]`);
  const dugme = satir.locator('h3 > button');
  if ((await dugme.getAttribute('aria-expanded')) === 'false') await dugme.click();
  await expect(dugme).toHaveAttribute('aria-expanded', 'true');
  return satir;
}

/**
 * Aday sayfasını erişilebilirlik için denetler. Alt çubuk sabittir ve uzun sayfada bir düğmeyi örter.
 * Kaydırınca düğme açılır. Bu yüzden sayfa denetim sırasında ekrana bütün sığar.
 */
export async function butunSayfayiDenetle(page: Page) {
  const ekran = page.viewportSize();
  await page.setViewportSize({ width: ekran?.width ?? 320, height: 6000 });
  await axeDenetle(page);
  if (ekran) await page.setViewportSize(ekran);
}
