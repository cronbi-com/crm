/**
 * Kabul cümlesi: Kullanıcı müşteriye yanıt ile iç notu ayrı sekmelerde yazar ve karıştırmaz.
 * Ortak sorumlusu olmayan talebi üzerine alır. Masaüstünde "Çözüm süresi" sütunu kesilmez.
 */
import { expect, test } from '@playwright/test';
import { acilirdanSec } from '../hareketYardimci';
import { BASLIK_BEKLEME } from '../yardimci';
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
    await expect(
      page.getByText(
        'Yanıtınızı gönderim sırasına aldık. Sonuç, yanıtın altında yazar. Talep “Çözüldü” oldu.',
      ),
    ).toBeVisible();
    await expect(page.getByText('Eklenen dosya: kilavuz.txt')).toBeVisible();
    await expect(page.getByText('Bu talep çözüldü.')).toBeVisible();
    await yerlesimiDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`cozuldu-${genislik.ad}.png`), fullPage: true });
  });
}

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`gitmeyen yanıt nedenini yazar ve yeniden gönderilir (${genislik.ad})`, async ({
    page,
  }, bilgi) => {
    test.setTimeout(90_000);
    await ac(page, '/crm/destek/yeni', { rol: 'sahip', genislik });
    await page.getByRole('textbox', { name: /Talebin konusu/ }).fill('Fatura sorusu');
    await page.getByRole('textbox', { name: /Müşteri ne istiyor/ }).fill('Fatura gelmedi.');
    await page.getByRole('combobox', { name: /Talep hangi konuda/ }).click();
    await acilirdanSec(
      page.locator('.ant-select-item-option:visible', { hasText: 'Satış öncesi soru' }),
    );
    await page
      .getByRole('textbox', { name: /Müşterinin e-posta adresi/ })
      .fill('ulasmayan@ornek.test');
    await page.getByRole('button', { name: 'Talebi açın' }).click();
    await expect(page).toHaveURL(/\/crm\/destek\/TLP-0011$/);

    await page.getByRole('textbox', { name: /Metin/ }).fill('Fatura yola çıktı.');
    await page.getByRole('button', { name: 'Müşteriye gönderin' }).click();
    await expect(page.getByText(/^Yanıtınızı gönderim sırasına aldık\./)).toBeVisible();
    const yazisma = page.getByRole('log', { name: 'Talebin yazışması' });
    await expect(yazisma.getByText('Gönderim sırasında')).toBeVisible();
    await yerlesimiDenetle(page);

    // Ekran sonucu kendisi sorar. Sayfa yenilenmez.
    const yeniden = yazisma.getByRole('button', { name: 'Yeniden gönderin' });
    await expect(yeniden).toBeVisible({ timeout: 15_000 });
    await expect(yazisma.getByText(/^Müşteriyi arayın ve e-posta adresini/)).toBeVisible();
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await yeniden.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: bilgi.outputPath(`gitmedi-${genislik.ad}.png`) });
    await yeniden.focus();
    await page.keyboard.press('Enter');
    await expect(yazisma.getByText('Gönderim sırasında')).toBeVisible();
  });

  test(`liste telefonla bulur, talepler topluca atanır (${genislik.ad})`, async ({
    page,
  }, bilgi) => {
    test.setTimeout(90_000);
    // Selin Akın'ın telefonu +90 555 000 02 01. Yazım farkı aramayı bozmaz.
    await ac(page, '/crm/destek?ara=0555%200000201', { rol: 'sahip', genislik });
    await expect(page.getByText('Selin Akın').first()).toBeVisible();

    await ac(page, '/crm/destek?gorunum=tablo&ara=0555%200000201', { rol: 'sahip', genislik });
    if (genislik === ILK_GENISLIK) {
      await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
      await page.getByRole('button', { name: 'Kayıt seçin' }).click();
    }
    const kutular = page.getByRole('checkbox', { name: /^Seçin: / });
    await kutular.nth(0).click();
    await kutular.nth(1).click();
    await expect(page.getByText('2 talep seçtiniz.')).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`secim-${genislik.ad}.png`) });
    await page.getByRole('button', { name: 'Sorumlu seçin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Taleplerin sorumlusunu değiştirin' });
    await pencere.getByRole('combobox', { name: 'Yeni sorumlu' }).click();
    // Bu talepler Seda Özdemir'dedir. Listedeki ilk kişi başka biridir.
    const kisi = page.locator('.ant-select-item-option:visible').first();
    const ad = (await kisi.textContent()) ?? '';
    expect(ad).not.toContain('Seda Özdemir');
    await acilirdanSec(kisi);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`pencere-${genislik.ad}.png`) });
    await pencere.getByRole('button', { name: '2 talebin sorumlusunu değiştirin' }).click();
    const sonuc = page.getByRole('region', { name: 'Toplu işlemin sonucu' });
    await expect(sonuc).toContainText(`2 talebin sorumlusunu değiştirdiniz. Yeni sorumlu: ${ad}.`);
    await yerlesimiDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`sonuc-${genislik.ad}.png`) });
  });
}

test('1440 pikselde "Çözüm süresi" sütunu seçim kutusuyla da tam görünür', async ({ page }) => {
  for (const rol of ['ortak', 'sahip'] as const) {
    await ac(page, '/crm/destek?gorunum=tablo', { rol, genislik: MASAUSTU });
    const baslik = page.getByRole('columnheader', { name: /Çözüm süresi/ });
    await expect(baslik).toBeVisible();
    const [sutun, bolge] = await Promise.all([
      baslik.boundingBox(),
      page.locator('main table').locator('..').boundingBox(),
    ]);
    expect((sutun?.x ?? 0) + (sutun?.width ?? 0)).toBeLessThanOrEqual(
      (bolge?.x ?? 0) + (bolge?.width ?? 0) + 1,
    );
  }
});

for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
  test(`hazır yanıt yazıyı sormadan silmez, ekran kapatma adımını söyler (${genislik.ad})`, async ({
    page,
  }, bilgi) => {
    // Test üç kez seçim yapar ve talebi kapatır. CI'da 31 saniyeyi aşar. Tek tek beklemeler aynıdır.
    test.setTimeout(60_000);
    await ac(page, '/crm/destek/TLP-0001', { rol: 'ortak', genislik });
    const metin = page.getByRole('textbox', { name: /Metin/ });
    const hazirSec = async () => {
      await page.getByRole('combobox', { name: 'Hazır yanıt kullanmak ister misiniz?' }).click();
      await acilirdanSec(
        page.locator('.ant-select-item-option:visible', { hasText: 'Talebinizi aldık' }),
      );
      // Seçimden sonra liste kapanır.
      await expect(page.locator('.ant-select-item-option:visible')).toHaveCount(0);
    };
    await metin.fill('Elle yazdım.');
    await hazirSec();
    const soru = page.getByRole('status').filter({ hasText: 'Kutuda yazınız var' });
    await expect(soru).toBeVisible();
    await expect(metin).toHaveValue('Elle yazdım.');
    await expect(page.locator('main .ant-btn-primary:visible')).toHaveCount(1);
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await soru.scrollIntoViewIfNeeded();
    await page.screenshot({ path: bilgi.outputPath(`hazir-soru-${genislik.ad}.png`) });

    await page.getByRole('button', { name: 'Vazgeçin' }).focus();
    await page.keyboard.press('Enter');
    await expect(soru).toHaveCount(0);
    await expect(metin).toHaveValue('Elle yazdım.');
    await expect(metin).toBeFocused();

    await hazirSec();
    await page.getByRole('button', { name: 'Sonuna ekleyin' }).click();
    await expect(metin).toHaveValue(/^Elle yazdım\.\n\nMerhaba Selin Akın,/);
    await expect(metin).toBeFocused();

    await hazirSec();
    await page.getByRole('button', { name: 'Yazıyı değiştirin' }).click();
    await expect(metin).toHaveValue(/^Merhaba Selin Akın,/);

    await expect(page.getByText('Kapatma sonraki ayrı adımdır.')).toBeVisible();
    await page.getByRole('button', { name: 'Gönderin ve çözüldü yapın' }).click();
    await expect(page.getByText('Talep çözüldü ama daha kapanmadı.')).toBeVisible();
    await page.getByRole('button', { name: 'Talebi kapatın' }).click();
    await expect(page.getByText('Talep kapandı. Kapalı talebe yanıt yazılmaz.')).toBeVisible();
    await yerlesimiDenetle(page);
  });

  test(`raporun "Sorumlusu yok" satırı o talepleri açar (${genislik.ad})`, async ({
    page,
  }, bilgi) => {
    await ac(page, '/crm/destek/rapor', { rol: 'sahip', genislik });
    const satir = page.getByRole('link', { name: /Sorumlusu yok/ });
    await expect(satir).toBeVisible();
    await yerlesimiDenetle(page);
    await axeDenetle(page);
    await page.screenshot({ path: bilgi.outputPath(`rapor-${genislik.ad}.png`), fullPage: true });
    await satir.click();
    await expect(page).toHaveURL(/kapsam=atanmamis/);
    // Bağlantı sayfayı baştan yükler. İlk açılıştaki süre burada da tanınır.
    await expect(page.getByText(/^2 talep/).first()).toBeVisible({ timeout: BASLIK_BEKLEME });
  });
}
