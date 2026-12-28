import { expect, test } from '@playwright/test';
import { BASLIK_BEKLEME } from './yardimci';

/**
 * Yatay iPhone'da çentik ekranın yan kenarındadır. Sayfanın yazısı çentiğin altında kalmaz.
 * Çentik payını yalnız Chromium'un hata ayıklama ucu taklit eder. WebKit'te bu uç yoktur.
 */
const PAY = 62;

for (const yol of ['/', '/sohbet'])
  test(`yatay telefonda çentik ${yol} sayfasının içeriğini örtmez`, async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Çentik payını yalnız Chromium taklit eder.');
    const baglam = await browser.newContext({ viewport: { width: 874, height: 402 } });
    const sayfa = await baglam.newPage();
    const uc = await baglam.newCDPSession(sayfa);
    await uc.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { left: PAY, leftMax: PAY, right: PAY, rightMax: PAY },
    });
    await sayfa.goto(yol);
    await expect(sayfa.locator('main :is(h1, h2, h3, button)').first()).toBeVisible({
      timeout: BASLIK_BEKLEME,
    });

    const disaTasan = await sayfa.evaluate((pay) => {
      const yazilar: string[] = [];
      const gezgin = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (gezgin.nextNode()) {
        const metin = gezgin.currentNode.textContent?.trim();
        const oge = gezgin.currentNode.parentElement;
        if (!metin || !oge?.checkVisibility() || oge.closest('.ant-table, script, style')) continue;
        const aralik = document.createRange();
        aralik.selectNodeContents(gezgin.currentNode);
        const kutu = aralik.getBoundingClientRect();
        // Ekran okuyucuya ayrılan yazı bir pikseldir ve görünmez.
        if (kutu.width <= 1 || oge.getBoundingClientRect().width <= 1) continue;
        if (kutu.left < pay - 1 && kutu.right > 0) yazilar.push(metin.slice(0, 40));
      }
      return yazilar;
    }, PAY);
    expect(disaTasan).toEqual([]);
    expect(
      await sayfa.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await baglam.close();
  });
