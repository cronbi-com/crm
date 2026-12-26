/**
 * Kabul cümlesi: Kullanıcı müşteriye yanıt ile iç notu ayrı sekmelerde yazar ve karıştırmaz.
 * Ortak sorumlusu olmayan talebi üzerine alır. Masaüstünde "Çözüm süresi" sütunu kesilmez.
 */
import { expect, test } from '@playwright/test';
import { ac, axeDenetle, GENISLIKLER, ILK_GENISLIK, yerlesimiDenetle } from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') ?? ILK_GENISLIK;

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`yanıt ve iç not ayrı durur, dosyalı yanıt talebi çözer (${genislik.ad})`, async ({
    page,
  }, bilgi) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/destek/TLP-0003', { rol: 'ortak', genislik });
    await page.getByRole('button', { name: 'Üzerime alın' }).click();
    await expect(page.getByText('Talebi üzerinize aldınız.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Üzerime alın' })).toHaveCount(0);

    await ac(page, '/crm/destek/TLP-0001', { rol: 'ortak', genislik });
    const metin = page.getByRole('textbox', { name: /Metin/ });
    await metin.fill('Kılavuz ektedir.');
    await page
      .getByLabel('Yanıta eklenecek dosya')
      .setInputFiles({ name: 'kilavuz.txt', mimeType: 'text/plain', buffer: Buffer.from('metin') });
    await expect(
      page.getByRole('list', { name: 'Yanıtla gidecek dosyalar' }).getByText('kilavuz.txt'),
    ).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`yanit-${genislik.ad}.png`), fullPage: true });

    // Sekmeler klavyeyle de değişir. Yazılan metin yerinde kalır.
    await page.getByRole('tab', { name: 'Müşteriye yanıt' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tab', { name: 'İç not' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByText('Bu notu yalnız ekip görür. Not müşteriye gitmez.')).toBeVisible();
    await expect(metin).toHaveValue('');
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await metin.fill('Müşteri acele ediyor.');
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`not-${genislik.ad}.png`), fullPage: true });
    await page.getByRole('button', { name: 'İç notu kaydedin' }).click();
    await expect(page.getByText('İç notu eklediniz.')).toBeVisible();

    await page.getByRole('tab', { name: 'Müşteriye yanıt' }).click();
    await expect(metin).toHaveValue('Kılavuz ektedir.');
    await page.getByRole('button', { name: 'Gönderin ve çözüldü yapın' }).click();
    await expect(page.getByText('Yanıtı gönderdiniz. Talep çözüldü oldu.')).toBeVisible();
    await expect(page.getByText('Eklenen dosya: kilavuz.txt')).toBeVisible();
    await expect(page.getByText('Bu talep çözüldü.')).toBeVisible();
    await yerlesimiDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`cozuldu-${genislik.ad}.png`), fullPage: true });
  });
}

test('1440 pikselde "Çözüm süresi" sütunu tam görünür', async ({ page }) => {
  await ac(page, '/crm/destek?gorunum=tablo', { rol: 'ortak', genislik: MASAUSTU });
  const baslik = page.getByRole('columnheader', { name: /Çözüm süresi/ });
  await expect(baslik).toBeVisible();
  const [sutun, bolge] = await Promise.all([
    baslik.boundingBox(),
    page.locator('main table').locator('..').boundingBox(),
  ]);
  expect((sutun?.x ?? 0) + (sutun?.width ?? 0)).toBeLessThanOrEqual(
    (bolge?.x ?? 0) + (bolge?.width ?? 0) + 1,
  );
});
