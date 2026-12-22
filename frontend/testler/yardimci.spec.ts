import { expect, test } from '@playwright/test';
import { kucukHedefleriBul } from './yardimci';

/**
 * Ortak yardımcının kendi testi.
 * Görünür boyu küçük ama `::after` ile büyütülmüş hedef geçer.
 * Tıklanamayan sözde öğe hedefi büyütmez.
 */
const SAYFA = `
<style>
  body { margin: 40px; }
  button { position: relative; width: 48px; height: 24px; padding: 0; border: 0; }
  .genis::after {
    content: ''; position: absolute; top: 50%; left: 50%;
    width: 48px; height: 48px; transform: translate(-50%, -50%);
  }
  .tiklanamaz::after {
    content: ''; position: absolute; top: 50%; left: 50%;
    width: 48px; height: 48px; transform: translate(-50%, -50%); pointer-events: none;
  }
  .yetersiz::after {
    content: ''; position: absolute; top: 50%; left: 50%;
    width: 48px; height: 30px; transform: translate(-50%, -50%);
  }
</style>
<button role="switch" aria-checked="false" aria-label="geniş" class="genis"></button>
<button role="switch" aria-checked="false" aria-label="tıklanamaz" class="tiklanamaz"></button>
<button role="switch" aria-checked="false" aria-label="yetersiz" class="yetersiz"></button>
<button aria-label="düz"></button>
`;

test('sözde öğeyle büyütülen dokunma alanını sayar', async ({ page }) => {
  await page.setContent(SAYFA);
  const adlar = (await kucukHedefleriBul(page)).map((h) => h.ad);
  expect(adlar).not.toContain('geniş');
  expect(adlar).toEqual(['tıklanamaz', 'yetersiz', 'düz']);
});

/**
 * Açılan seçim listesi. antd görünen seçeneğe rol koymaz ve listeyi açarken küçülterek çizer.
 * Yardımcı görünen seçeneği ölçer, açılış ölçeğine aldanmaz ve gizli kopyayı saymaz.
 */
const SECIM_LISTESI = `
<style>
  body { margin: 40px; }
  .ant-select-dropdown { width: 240px; }
  .aciliyor { transform: scaleY(0.8); transform-origin: top; }
  .ant-select-item-option { display: flex; align-items: center; min-height: 44px; }
  .kisa .ant-select-item-option { min-height: 0; height: 35px; }
  .gizli-kopya { width: 0; height: 0; overflow: hidden; }
</style>
<div class="ant-select-dropdown aciliyor">
  <div class="gizli-kopya">
    <div role="option" aria-label="gizli kopya" aria-selected="false">Yeni</div>
  </div>
  <div class="ant-select-item ant-select-item-option">Açılırken ölçülen</div>
</div>
<div class="ant-select-dropdown kisa">
  <div class="ant-select-item ant-select-item-option">Kısa seçenek</div>
</div>
`;

test('açılan seçim listesinde yalnız gerçekten kısa seçeneği bulur', async ({ page }) => {
  await page.setContent(SECIM_LISTESI);
  const kucukler = await kucukHedefleriBul(page);
  // 44 piksellik seçenek açılış ölçeğiyle 35 piksel çizilir. Yardımcı yerleşim boyunu ölçer.
  // Sıfır boyutlu kutudaki ekran okuyucu kopyası görünmez, bu yüzden sayılmaz.
  expect(kucukler.map((h) => [h.ad, h.yukseklik])).toEqual([['Kısa seçenek', 35]]);
});
