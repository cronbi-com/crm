import { expect, test, type Page } from '@playwright/test';
import { acilirdanSec } from '../hareketYardimci';
import { adimaGit, isAlani, kaynagiAc } from './akisYardimci';
import { ac, anaDugmeSayisi, axeDenetle, yerlesimiDenetle } from './yonetimYardimci';

/**
 * Kabul cümlesi: Satışçı fırsatı açar, müşteriyi arar, notunu yazar, teklifi hazırlar ve aşamayı seçer.
 * Ekranda yalnız bir adım durur. Yazdığı not sayfadan ayrılırken sorulmadan kaybolmaz.
 */
const EKRANLAR = [
  { ad: 'telefon 320x480', width: 320, height: 480 },
  { ad: 'telefon 390', width: 390, height: 844 },
  { ad: 'yatay telefon', width: 844, height: 390 },
  { ad: 'masaüstü 1280', width: 1280, height: 900 },
] as const;
const ADIMLAR = ['gorusme', 'not', 'teklif', 'asama'] as const;
const notAlani = (page: Page) => page.getByRole('textbox', { name: 'Yeni not' });

/** `tel:` adresi dış programı açar. Test gidişi durdurur. */
const telefonuDurdur = (page: Page) =>
  page.evaluate(() => {
    window.addEventListener('click', (olay) => {
      if ((olay.target as Element).closest('a[href^="tel:"]')) olay.preventDefault();
    });
  });

for (const ekran of EKRANLAR) {
  test.describe(ekran.ad, () => {
    test('dört adımın her birinde yerleşim ve erişilebilirlik sağlamdır', async ({ page }) => {
      await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'ortak', genislik: ekran });
      await expect(isAlani(page)).toBeVisible();
      await expect(page.getByRole('link', { name: 'Telefonla arayın' })).toBeInViewport({
        ratio: 1,
      });
      for (const [sira, adim] of ADIMLAR.entries()) {
        if (sira > 0) await adimaGit(page, adim);
        await expect.poll(() => anaDugmeSayisi(page)).toBe(1);
        await yerlesimiDenetle(page);
        // Kaydırılan sayfada sabit şeritler düğme örter. Denetimde sayfa ekrana bütün sığar.
        await page.setViewportSize({ width: ekran.width, height: 4000 });
        await axeDenetle(page);
        await page.setViewportSize({ width: ekran.width, height: ekran.height });
      }
    });

    test('arayın, notu yazın, teklife geçin', async ({ page }) => {
      await ac(page, '/crm/firsatlar/FRS-0001', { rol: 'ortak', genislik: ekran });
      await expect(isAlani(page)).toBeVisible();
      await telefonuDurdur(page);
      await page.getByRole('link', { name: 'Telefonla arayın' }).click();
      await expect(page.getByRole('heading', { name: 'Görüşmeyi yazın' })).toBeFocused();
      await expect(page).toHaveURL(/akis=not$/);
      // Arayan kişinin yazısı görüşmedir. Son görüşmeyi yalnız görüşme kaydı günceller.
      await page.getByRole('textbox', { name: 'Görüşmede ne konuştunuz?' }).fill('Salı dönecek.');
      await page.getByRole('button', { name: 'Görüşmeyi kaydedin ve devam edin' }).click();
      await expect(
        page.getByRole('heading', { name: 'Müşterinin cevabını bekleyin' }),
      ).toBeFocused();
      await expect(page.locator('[data-adim="gorusme"]')).toHaveAccessibleName(/Aradınız/);
      await expect(page.locator('[data-adim="not"]')).toHaveAttribute('data-bitti', /.*/);
      const gecmis = await kaynagiAc(page, 'gecmis');
      await expect(gecmis.getByText('Salı dönecek.').last()).toBeVisible();
      await page.goBack();
      await expect(page.getByRole('heading', { name: 'Notu yazın' })).toBeVisible();
    });
  });
}

test('kaydeden kişi sıradaki fırsata geçer, soru sorulmaz', async ({ page }) => {
  await ac(page, '/crm/firsatlar/FRS-0001?akis=not', {
    rol: 'ortak',
    genislik: { width: 390, height: 844 },
  });
  await notAlani(page).fill('Salı dönecek.');
  await page.getByRole('button', { name: 'Kaydedin ve sıradaki fırsata geçin' }).click();
  await expect(page).not.toHaveURL(/FRS-0001/);
  await expect(page.locator('[data-adim="gorusme"]')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('yarım not ayrılırken sorulur, adım değişince sorulmaz', async ({ page }) => {
  await ac(page, '/crm/firsatlar/FRS-0001?akis=not', {
    rol: 'ortak',
    genislik: { width: 1280, height: 900 },
  });
  await notAlani(page).fill('Yarım kalan söz');
  await adimaGit(page, 'asama');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Yazdığınız notu kaydetmediniz.')).toBeVisible();
  await page.getByRole('link', { name: /^Sıradaki fırsat/ }).click();
  const soru = page.getByRole('dialog', { name: 'Yazdıklarınız kaydedilmedi' });
  await expect(soru).toBeVisible();
  await soru.getByRole('button', { name: 'Sayfada kalın' }).click();
  await adimaGit(page, 'not');
  await expect(notAlani(page)).toHaveValue('Yarım kalan söz');
});

test('işi bitiren kişi sıradaki fırsata geçer ve ilk adımda başlar', async ({ page }) => {
  await ac(page, '/crm/firsatlar/FRS-0001?akis=asama', {
    rol: 'ortak',
    genislik: { width: 1280, height: 900 },
  });
  await page.getByRole('button', { name: 'Sıradaki fırsata geçin' }).click();
  await expect(page).not.toHaveURL(/FRS-0001|akis=/);
  await expect(page.locator('[data-adim="gorusme"]')).toHaveAttribute('aria-current', 'step');
});

test('liste ve ayrıntı görünümünde adımlar seçili fırsatın içinde değişir', async ({ page }) => {
  await ac(page, '/crm/firsatlar?gorunum=bolunmus&secili=FRS-0001', {
    rol: 'ortak',
    genislik: { width: 1440, height: 900 },
  });
  await expect(isAlani(page)).toBeVisible();
  await adimaGit(page, 'not');
  await notAlani(page).fill('Yarım');
  await adimaGit(page, 'asama');
  await expect(page).toHaveURL(/secili=FRS-0001/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await adimaGit(page, 'not');
  await expect(notAlani(page)).toHaveValue('Yarım');
  await yerlesimiDenetle(page);
  // Başka fırsatı seçen kişiye yarım notu sorulur.
  await page
    .getByRole('link', { name: /Demirtaş Lojistik/ })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: 'Yazdıklarınız kaydedilmedi' })).toBeVisible();
  await expect(page).toHaveURL(/secili=FRS-0001/);
});

test('yalnız okuyan kişi adım çubuğu görmez', async ({ page }) => {
  await ac(page, '/crm/firsatlar/FRS-0001', {
    rol: 'muhasebe',
    genislik: { width: 320, height: 640 },
  });
  await expect(isAlani(page)).toBeVisible();
  await expect(page.locator('[data-adim]')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Satış aşaması' })).toBeVisible();
  await yerlesimiDenetle(page);
  await axeDenetle(page);
});

test('aşama kaydedilince odak kaybolmaz, kaybedilen fırsatta da', async ({ page }) => {
  await ac(page, '/crm/firsatlar/FRS-0001?akis=asama', {
    rol: 'ortak',
    genislik: { width: 1280, height: 900 },
  });
  const odakta = () => page.evaluate(() => document.activeElement?.tagName ?? 'BODY');
  await page.getByRole('button', { name: '“Pazarlık” aşamasına geçin' }).click();
  await expect(page.getByText('Fırsatı “Pazarlık” aşamasına taşıdınız.').first()).toBeVisible();
  await expect.poll(odakta).not.toBe('BODY');
  await page.getByRole('button', { name: 'Kaybedildi yapın' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('combobox').first().click();
  await acilirdanSec(page.locator('.ant-select-dropdown:visible .ant-select-item-option').first());
  await form.getByRole('button', { name: 'Fırsatı kaybedildi yapın' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Fırsatın sonucu' })).toBeVisible();
  await expect.poll(odakta).not.toBe('BODY');
});

/** Aşama isteğini tutar. Bırakılınca sunucu kaydı geri çevirmiş olur. */
const asamayiTut = (page: Page) =>
  page.evaluate(() => {
    const asil = window.fetch;
    const pencere = window as Window & { birak?: () => void };
    window.fetch = async (girdi, secenek) => {
      const istek = new Request(girdi, secenek);
      if (istek.method !== 'PATCH') return asil(istek);
      await new Promise<void>((cozul) => {
        pencere.birak = cozul;
      });
      return new Response(JSON.stringify({ kod: 'surum-eski', mesaj: 'Bu kayıt değişti.' }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      });
    };
  });
const birak = (page: Page) =>
  page.evaluate(() => (window as Window & { birak?: () => void }).birak?.());

for (const yuzey of ['sayfa', 'pencere'] as const) {
  test(`kayıt olmazsa çıkmak isteyen kişi kalır ve nedeni ekranda okur: ${yuzey}`, async ({
    page,
  }) => {
    const sayfada = yuzey === 'sayfa';
    await ac(page, sayfada ? '/crm/firsatlar/FRS-0001?akis=asama' : '/crm/firsatlar?gorunum=kart', {
      rol: 'ortak',
      genislik: { width: 320, height: 480 },
    });
    if (!sayfada) {
      await page
        .getByRole('button', { name: /^Aşama seçin: / })
        .first()
        .click();
    }
    const gecis = sayfada
      ? page.getByRole('button', { name: '“Pazarlık” aşamasına geçin' })
      : page.getByRole('dialog').getByRole('button', { name: 'Pazarlık' });
    await expect(gecis).toBeVisible();
    await asamayiTut(page);
    await gecis.click();
    await page
      .getByRole('button', { name: sayfada ? 'Sıradaki fırsata geçin' : 'Kartlara dönün' })
      .click();
    await expect(page.getByText('Kayıt sürüyor')).toBeVisible();
    await birak(page);
    const neden = page.getByRole('alert').filter({ hasText: 'Bu kayıt değişti.' });
    // Sabit çubuk ya da pencerenin alt alanı cümleyi örtmez.
    await expect
      .poll(() =>
        neden.evaluate((oge) => {
          const { left, top, bottom, width } = oge.getBoundingClientRect();
          return [top + 2, bottom - 2].every((y) =>
            oge.contains(document.elementFromPoint(left + Math.min(width / 2, 40), y)),
          );
        }),
      )
      .toBe(true);
    await expect(page.getByText('Kayıt sürüyor')).toHaveCount(0);
  });
}

for (const yuzey of ['sayfa', 'pencere'] as const) {
  test(`internet yokken kazanıldı yapılmaz, sonradan kendiliğinden yazılmaz: ${yuzey}`, async ({
    page,
    context,
  }) => {
    const sayfada = yuzey === 'sayfa';
    await ac(page, sayfada ? '/crm/firsatlar/FRS-0001?akis=asama' : '/crm/firsatlar?gorunum=kart', {
      rol: 'ortak',
      genislik: { width: 320, height: 480 },
    });
    if (!sayfada) {
      await page
        .getByRole('button', { name: /^Aşama seçin: / })
        .first()
        .click();
    }
    const kazan = sayfada
      ? page.getByRole('button', { name: 'Kazanıldı yapın' })
      : page.getByRole('dialog').getByRole('button', { name: 'Kazanıldı' });
    await expect(kazan).toBeVisible();
    const giden: string[] = [];
    page.on('request', (istek) => {
      if (istek.method() === 'PATCH') giden.push(istek.url());
    });
    await context.setOffline(true);
    await kazan.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Aşama değişmedi.' })).toBeVisible({
      timeout: 5_000,
    });
    await context.setOffline(false);
    await page.waitForTimeout(2_000);
    expect(giden).toEqual([]);
    await expect(page.getByText(/“Kazanıldı” aşamasına taşıdınız/)).toHaveCount(0);
  });
}

test('cevap hiç gelmese de kişi beklemeden çıkar', async ({ page }) => {
  await ac(page, '/crm/firsatlar/FRS-0001?akis=asama', {
    rol: 'ortak',
    genislik: { width: 320, height: 480 },
  });
  const gecis = page.getByRole('button', { name: '“Pazarlık” aşamasına geçin' });
  await expect(gecis).toBeVisible();
  await asamayiTut(page);
  await gecis.click();
  await page.getByRole('button', { name: 'Sıradaki fırsata geçin' }).click();
  const cik = page.getByRole('dialog').getByRole('button', { name: 'Beklemeden çıkın' });
  await expect(cik).toBeInViewport({ ratio: 1 });
  await cik.click();
  await expect(page).not.toHaveURL(/FRS-0001/);
});

test('kısa ekranda aşama penceresi kaydın sürdüğünü görünür yerde yazar', async ({ page }) => {
  await ac(page, '/crm/firsatlar?gorunum=kart', {
    rol: 'ortak',
    genislik: { width: 320, height: 480 },
  });
  await page
    .getByRole('button', { name: /^Aşama seçin: / })
    .first()
    .click();
  const pencere = page.getByRole('dialog');
  await expect(pencere.getByRole('button', { name: 'Pazarlık' })).toBeVisible();
  await asamayiTut(page);
  await pencere.getByRole('button', { name: 'Pazarlık' }).click();
  // Pencerenin sabit alt alanı cümleyi örtmez.
  await expect
    .poll(() =>
      pencere.getByText('Aşama kaydediliyor.').evaluate((oge) => {
        const { left, top, bottom } = oge.getBoundingClientRect();
        return [top + 2, bottom - 2].every((y) =>
          oge.contains(document.elementFromPoint(left + 20, y)),
        );
      }),
    )
    .toBe(true);
});
