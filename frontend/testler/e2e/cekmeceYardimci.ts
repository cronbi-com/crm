import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Çekmeceyi klavyeyle açar ve açılış hareketi bitmeden Escape'e basar.
 * Çekmece kapanıp kalkmalı, odak onu açan düğmeye dönmelidir.
 *
 * Escape sayfanın içinden, çekmecenin ilk karesinde basılır. Makinenin hızı sonucu değiştirmez.
 * `hareket` açılış hareketinin sınıfıdır. Az hareket tercihinde hareket olmayabilir, `null` verilir.
 */
export async function erkenEscapeDene(
  page: Page,
  acan: Locator,
  hareket: 'right' | 'bottom' | null,
): Promise<void> {
  await acan.focus();
  await page.evaluate(() => {
    const gozcu = new MutationObserver(() => {
      if (!document.querySelector('.ant-drawer [role="dialog"]')) return;
      gozcu.disconnect();
      requestAnimationFrame(() => {
        const sarmal = document.querySelector('.ant-drawer-content-wrapper');
        document.documentElement.dataset.escapeAni = sarmal?.className ?? 'çekmece yok';
        document.documentElement.dataset.escapeOdagi = document.activeElement?.closest(
          '.ant-drawer',
        )
          ? 'çekmecede'
          : 'dışarıda';
        (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        );
      });
    });
    gozcu.observe(document.body, { childList: true, subtree: true });
  });
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute(
    'data-escape-ani',
    hareket ? new RegExp(`panel-motion-${hareket}-(appear|enter)`) : /ant-drawer-content-wrapper/,
  );
  // Odak çekmeceye hiç girmezse aşağıdaki "odak geri döndü" denetimi boşuna geçer.
  await expect(page.locator('html')).toHaveAttribute('data-escape-odagi', 'çekmecede');
  await expect(page.locator('.ant-drawer')).toHaveCount(0);
  await expect(acan).toBeFocused();
}
