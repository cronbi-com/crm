/*
 * Kabul cümlesi:
 * Murat Bey /yonetim/kararlar ekranında bekleyen her kararı bir kartta görür.
 * Kart kararın ne olduğunu, neden beklediğini ve para etkisini cümleyle söyler.
 * Telefonda "Karar verin" düğmesi alttan bir sayfa açar. Murat Bey orada onaylar ya da reddeder.
 * Masaüstünde solda karar listesi, sağda seçili kararın ayrıntısı durur.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  GENISLIKLER,
  ORTAK_ROLLERI,
  ac,
  anaDugmeSayisi,
  axeDenetle,
  yerlesimiDenetle,
} from './yonetimYardimci';

const YOL = '/yonetim/kararlar';
const PRIM_KARARI = 'Kadrolu uzman prim oranını belirleyin';
const MASAUSTU = GENISLIKLER[GENISLIKLER.length - 1];
const TELEFON_390 = GENISLIKLER[3];

function kart(page: Page, baslik: string): Locator {
  return page.locator('main article').filter({ hasText: baslik });
}

function kararSayisi(page: Page): Locator {
  return page.getByText(/^\d+ karar sizi bekliyor\.$/);
}

/** Masaüstünde soldaki listeden kararı seçer. Telefonda bütün kartlar zaten açıktır. */
async function karariGoster(page: Page, baslik: string, masaustu: boolean): Promise<Locator> {
  if (masaustu) {
    await page
      .locator('main')
      .getByRole('navigation', { name: 'Bekleyen' })
      .getByRole('button', { name: new RegExp(`^(?!Yapay zekâ).*${baslik}`) })
      .click();
  }
  await expect(kart(page, baslik)).toBeVisible();
  return kart(page, baslik);
}

/** Pencerenin açılış hareketi bitene kadar bekler. Yarı saydam metin kontrastı yanlış ölçer. */
async function pencereAcildi(page: Page): Promise<void> {
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().length === 0);
}

async function bekleyenSayisi(page: Page): Promise<number> {
  const metin = (await kararSayisi(page).first().textContent()) ?? '';
  return Number(/\d+/.exec(metin)?.[0]);
}

test.describe('Kararlar ekranı', () => {
  test('320: kartlar görünür, Sahip bir kararı onaylar ve sayı bir düşer', async ({ page }) => {
    await ac(page, YOL);
    await expect(page.locator('h1')).toHaveText('Kararlarım');
    await expect(kararSayisi(page)).toBeVisible();
    const once = await bekleyenSayisi(page);
    expect(once).toBeGreaterThan(0);

    const prim = kart(page, PRIM_KARARI);
    await expect(prim).toBeVisible();
    await expect(prim.getByText(/^Bu taslakla şirket .+ ₺ daha az ödeme yapardı\.$/)).toBeVisible();
    await expect(prim.getByText('Taslak kural onayınız olmadan yürürlüğe girmez.')).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);

    await prim.getByRole('button', { name: 'Karar verin' }).click();
    const pencere = page.getByRole('dialog', { name: 'Kararınızı verin' });
    await expect(pencere).toBeVisible();
    await expect(pencere).toContainText(PRIM_KARARI);
    await expect(pencere).toContainText('Bu işlem geri alınamaz.');
    await pencere.getByRole('button', { name: 'Onaylayın' }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Kararı onayladınız.' })).toBeVisible();
    await expect(kararSayisi(page)).toHaveText(`${once - 1} karar sizi bekliyor.`);
    // Onaylanan karar bekleyenlerden çıkar ve "Tamamlanan" sekmesine geçer.
    await expect(prim).toHaveCount(0);
    await page
      .getByRole('radiogroup', { name: 'Hangi kararları görmek istiyorsunuz?' })
      .getByText('Tamamlanan')
      .click();
    await expect(prim.getByText('Bu kararı onayladınız.')).toBeVisible();
    await expect(prim.getByRole('button', { name: 'Karar verin' })).toHaveCount(0);
  });

  test('320: sayfayı kapatmak kararı değiştirmez', async ({ page }) => {
    await ac(page, YOL);
    await expect(kararSayisi(page)).toBeVisible();
    const once = await bekleyenSayisi(page);
    const prim = kart(page, PRIM_KARARI);
    const dugme = prim.getByRole('button', { name: 'Karar verin' });
    await dugme.click();
    const pencere = page.getByRole('dialog', { name: 'Kararınızı verin' });
    await expect(pencere.getByRole('button', { name: 'Reddedin' })).toBeVisible();
    await pencere.locator('.ant-drawer-close').click();
    await expect(pencere).toBeHidden();
    await expect(kararSayisi(page)).toHaveText(`${once} karar sizi bekliyor.`);
    await expect(dugme).toBeVisible();
  });

  test('1440: Reddedin penceresinde Vazgeçin kararı değiştirmez', async ({ page }) => {
    await ac(page, YOL, { genislik: MASAUSTU });
    await expect(kararSayisi(page)).toBeVisible();
    const once = await bekleyenSayisi(page);
    const prim = await karariGoster(page, PRIM_KARARI, true);
    await prim.getByRole('button', { name: 'Reddedin' }).click();
    const pencere = page.getByRole('dialog');
    await expect(pencere.getByText('Bu kararı reddediyor musunuz?')).toBeVisible();
    await pencere.getByRole('button', { name: 'Vazgeçin' }).click();
    await expect(pencere).toBeHidden();
    await expect(kararSayisi(page)).toHaveText(`${once} karar sizi bekliyor.`);
    await expect(prim.getByRole('button', { name: 'Reddedin' })).toBeVisible();
  });

  test('320: kapanış kararı ilk sıradadır ve kapanış ekranına götürür', async ({ page }) => {
    await ac(page, YOL);
    const ilk = page.locator('main article').first();
    await expect(ilk).toContainText('Ekim 2026 ayını kapatın');
    // Bu karar burada verilmez. Kartta yalnız yapay zekâ düğmesi ve bağlantı vardır.
    await expect(ilk.getByRole('button', { name: 'Karar verin' })).toHaveCount(0);
    await ilk.getByRole('link', { name: 'Kapanışı açın' }).click();
    await expect(page).toHaveURL(/\/yonetim\/ay-kapanisi\/2026-10$/);
  });

  for (const genislik of GENISLIKLER) {
    test(`yerleşim ${genislik.ad}`, async ({ page }) => {
      await ac(page, YOL, { genislik });
      await karariGoster(page, PRIM_KARARI, genislik.width >= 1024);
      await yerlesimiDenetle(page);
      expect(await anaDugmeSayisi(page)).toBeLessThanOrEqual(1);
    });
  }

  for (const rol of ['muhasebe', 'operasyon'] as const) {
    test(`${rol} kartları görür ama seçim yapamaz`, async ({ page }) => {
      await ac(page, YOL, { rol });
      const prim = kart(page, PRIM_KARARI);
      await expect(prim).toBeVisible();
      await expect(prim.getByText('Bu kararı Sahip verir.')).toBeVisible();
      const ana = page.locator('main');
      for (const ad of ['Karar verin', 'Onaylayın', 'Reddedin', 'Taslak hazırlayın']) {
        await expect(ana.getByRole('button', { name: ad, exact: true })).toHaveCount(0);
      }
    });
  }

  for (const rol of ORTAK_ROLLERI) {
    test(`${rol} yetki yok ekranına gider`, async ({ page }) => {
      await ac(page, YOL, { rol });
      await expect(page).toHaveURL(/\/yetki-yok$/);
    });
  }

  test('axe 320 ve pencere açıkken', async ({ page }) => {
    await ac(page, YOL);
    await expect(kart(page, PRIM_KARARI)).toBeVisible();
    await axeDenetle(page);
    await kart(page, PRIM_KARARI).getByRole('button', { name: 'Karar verin' }).click();
    await pencereAcildi(page);
    await axeDenetle(page);
  });

  test('axe 1440 ve pencere açıkken', async ({ page }) => {
    await ac(page, YOL, { genislik: MASAUSTU });
    await karariGoster(page, PRIM_KARARI, true);
    await axeDenetle(page);
    await kart(page, PRIM_KARARI).getByRole('button', { name: 'Reddedin' }).click();
    await pencereAcildi(page);
    await axeDenetle(page);
  });

  test('klavye: Tab ile Karar verin, Enter açar, Escape kapatır ve odak döner', async ({
    page,
    browserName,
  }) => {
    // Safari Tab ile düğmelere yalnız Alt+Tab basılınca gider.
    const tus = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await ac(page, YOL);
    const dugme = kart(page, PRIM_KARARI).getByRole('button', { name: 'Karar verin' });
    await expect(dugme).toBeVisible();
    let bulundu = false;
    for (let i = 0; i < 60 && !bulundu; i += 1) {
      await page.keyboard.press(tus);
      bulundu = await dugme.evaluate((oge) => oge === document.activeElement);
    }
    expect(bulundu, 'Tab Karar verin düğmesine ulaşmalı').toBe(true);
    await page.keyboard.press('Enter');
    const pencere = page.getByRole('dialog');
    await expect(pencere).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pencere).toBeHidden();
    await expect(dugme).toBeFocused();
  });
});

test.describe('Karar kuyruğu yuvası', () => {
  test('1440: Sahip başka ekranda kuyruğu görür ve bağlantı çalışır', async ({ page }) => {
    await ac(page, '/yonetim/vergi', { genislik: MASAUSTU });
    const yuva = page.locator('[data-yuva="karar-kuyrugu"]');
    await expect(yuva.getByText(/^\d+ karar sizi bekliyor\.$/)).toBeVisible();
    await expect(yuva.locator('[data-katalog="ana-dugme"]')).toHaveCount(0);
    await yuva.getByRole('link', { name: /karar sizi bekliyor/ }).click();
    await expect(page).toHaveURL(/\/yonetim\/kararlar$/);
    await expect(page.locator('h1')).toHaveText('Kararlarım');
    await expect(page.getByRole('link', { name: /karar sizi bekliyor/ })).toHaveCount(0);
  });

  test('1440: kararlar ekranında kuyruk görünmez', async ({ page }) => {
    await ac(page, YOL, { genislik: MASAUSTU });
    await karariGoster(page, PRIM_KARARI, true);
    await expect(page.getByRole('link', { name: /karar sizi bekliyor/ })).toHaveCount(0);
  });

  test('1440: ortak rolü kuyruğu görmez', async ({ page }) => {
    await ac(page, '/', { rol: 'ortak', genislik: MASAUSTU });
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('link', { name: /karar sizi bekliyor/ })).toHaveCount(0);
  });

  test('390: telefon kabuğunda kuyruk yoktur', async ({ page }) => {
    await ac(page, '/yonetim/vergi', { genislik: TELEFON_390 });
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('link', { name: /karar sizi bekliyor/ })).toHaveCount(0);
  });
});
