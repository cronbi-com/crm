/**
 * Kabul cümlesi: Hareket beklemesi ölçümün anını seçer, ölçütü gevşetmez.
 * Kalıcı kusur beklemeden sonra da yakalanır. Oynayan listede tıklama doğru öğeye gider.
 */
import { expect, test } from '@playwright/test';
import { acilirdanSec, hareketBitsin } from './hareketYardimci';
import { axeDenetle } from './e2e/yonetimYardimci';

const SEKME = `<!doctype html><html lang="tr"><head><title>Deneme</title><style>
  body { margin: 0; background: #fff; }
  .ant-tabs-nav-list { position: relative; display: flex; background: #eae6dc; }
  .ant-tabs-tab { position: relative; z-index: 1; width: 120px; padding: 16px 0; color: #000; font-size: 16px; }
  .ant-tabs-tab-active { color: #fff; }
  .ant-tabs-ink-bar { position: absolute; inset-block: 0; left: 0; width: 120px; background: #141414; }
</style></head><body><main><h1>Deneme</h1><div class="ant-tabs-nav-list">
  <div class="ant-tabs-tab">Yanıt</div><div class="ant-tabs-tab ant-tabs-tab-active">Not</div>
  <div class="ant-tabs-ink-bar"></div></div></main></body></html>`;

test('seçili sekmenin zemini yerine gelmeden ölçüm başlamaz', async ({ page }) => {
  await page.setContent(SEKME);
  await page.evaluate(() => {
    setTimeout(() => {
      document.querySelector<HTMLElement>('.ant-tabs-ink-bar')?.style.setProperty('left', '120px');
    }, 400);
  });
  await axeDenetle(page);
  expect(
    await page.evaluate(() => document.querySelector<HTMLElement>('.ant-tabs-ink-bar')?.style.left),
  ).toBe('120px');
});

test('kalıcı kontrast kusuru beklemeden sonra da yakalanır', async ({ page }) => {
  await page.setContent(
    SEKME.replace('left: 0;', 'left: 120px;').replace('background: #141414', 'background: #ccc'),
  );
  await expect(axeDenetle(page)).rejects.toThrow(/color-contrast/);
});

test('hareket sonraki karede başlasa da beklenir', async ({ page }) => {
  await page.setContent('<div id="kutu" style="width:40px;height:40px;background:#000"></div>');
  await page.evaluate(() => {
    requestAnimationFrame(() => {
      document
        .querySelector('#kutu')
        ?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 })
        .finished.then(() => {
          document.body.dataset.bitti = 'evet';
        });
    });
  });
  await hareketBitsin(page);
  await expect(page.locator('body')).toHaveAttribute('data-bitti', 'evet', { timeout: 1 });
});

test('açılan listede tıklama, liste durunca seçilen öğeye gider', async ({ page }) => {
  await page.setContent(`<style>@keyframes in { from { transform: translateY(-80px); } }
    #liste { animation: in 500ms linear; } button { display: block; height: 44px; }</style>
    <div id="liste"><button>Bir</button><button>İki</button></div>`);
  await page.evaluate(() => {
    document.addEventListener('click', (olay) => {
      const suren = document.getAnimations().length;
      document.body.dataset.secilen = `${(olay.target as HTMLElement).textContent ?? ''} ${suren}`;
    });
  });
  await acilirdanSec(page.getByRole('button', { name: 'İki' }));
  await expect(page.locator('body')).toHaveAttribute('data-secilen', 'İki 0');
});

test('görünmeyen zemin ve takılı kalan hareket sınıfı beklemeyi kilitlemez', async ({ page }) => {
  await page.setContent(
    SEKME.replace('background: #141414', 'opacity: 0').replace(
      '<h1>',
      '<i class="x-appear x-appear-active">a</i><i class="x-enter" style="display:none"></i><h1>',
    ),
  );
  await hareketBitsin(page);
  await expect(page.locator('h1')).toBeVisible();
});

test('kapanmaya hazırlanan parça beklenir', async ({ page }) => {
  await page.setContent('<div id="kutu" class="x-leave x-leave-start">a</div>');
  await page.evaluate(() => {
    setTimeout(() => document.querySelector('#kutu')?.remove(), 400);
  });
  await hareketBitsin(page);
  expect(await page.locator('#kutu').count()).toBe(0);
});
