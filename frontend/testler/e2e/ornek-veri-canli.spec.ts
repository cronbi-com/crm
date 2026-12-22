import { expect, test } from '@playwright/test';
import { GENISLIKLER } from '../genislikler';

/**
 * Kabul cümlesi: Sekme arka planda bekleyip geri gelince ekranlar örnek veriyi almaya devam eder.
 *
 * Tarayıcı, arka planda bekleyen sekmenin servis çalışanını durdurur. Çalışan açık sayfaların
 * listesini yalnız bellekte tutar. Çalışan yeniden başlayınca açık sayfayı tanımaz.
 * O zaman istekler örnek veriye uğramaz ve uygulama "Bir sorun oldu" ekranını açar.
 * Sayfa yeniden görününce kendini çalışana yeniden tanıtmalıdır.
 *
 * Çalışanı durdurmak için Chromium'un geliştirici protokolü gerekir.
 * Bu yüzden test yalnız Chromium'da çalışır.
 */

/** Ortak geliştirme sunucusu ilk derlemede yavaş açılabilir. Bu yüzden süre geniş tutulur. */
test.describe.configure({ timeout: 120_000 });

const TELEFON = GENISLIKLER[0];

test('sekme geri gelince örnek veri sürer (320 piksel)', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Servis çalışanını yalnız Chromium protokolü durdurur.');

  await page.setViewportSize({ width: TELEFON.width, height: TELEFON.height });
  await page.goto('/', { timeout: 90_000 });
  await expect(page.locator('h1')).toHaveText('Bugün', { timeout: 60_000 });

  const oturumYanitTuru = () =>
    page.evaluate(async () => (await fetch('/api/v1/oturum')).headers.get('content-type'));
  expect(await oturumYanitTuru()).toContain('application/json');

  // Tarayıcı çalışanı durdurur. Çalışan sonraki istekte boş listeyle yeniden başlar.
  const protokol = await context.newCDPSession(page);
  await protokol.send('ServiceWorker.enable');
  await protokol.send('ServiceWorker.stopAllWorkers');

  // Kullanıcı sekmeye geri döner.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  // Çalışanın sayfayı yeniden tanıması kısa sürer. Bu yüzden yanıt yeniden sorulur.
  await expect.poll(oturumYanitTuru, { timeout: 10_000 }).toContain('application/json');
});
