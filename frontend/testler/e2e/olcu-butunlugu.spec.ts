/**
 * Kabul cümlesi: Bütün ekranlarda düğme ve alanlar aynı ölçüdedir. Düğmeler birbirine yapışmaz.
 * Ölçü tek yerdedir: `docs/tasarim/SISTEM.md`. Bu test ölçüyü tarayıcıda, çizilmiş ekranda okur.
 */
import { expect, test, type Page } from '@playwright/test';
import { ac } from './yonetimYardimci';

const EKRANLAR = [
  '/',
  '/crm/adaylar',
  '/crm/adaylar/ADY-0001',
  '/crm/adaylar/yeni',
  '/crm/firsatlar/FRS-0001',
  '/crm/gorevler',
  '/crm/destek/TLP-0001',
  '/crm/teklifler/TKL-0001',
  '/crm/ayarlar',
  '/crm/ayarlar/urunler',
  '/crm/ayarlar/ozel-alanlar',
  '/yonetim/ortaklar',
] as const;

/** Düğme ve alan boyu, piksel. */
const BOY = 44;
/** Yan yana ya da alt alta duran iki düğmenin en az aralığı, piksel. */
const ARALIK = 8;

/** Kurala uymayan düğme ve alanları cümle olarak döner. */
function kusurlar(page: Page): Promise<string[]> {
  return page.evaluate(
    ({ boy, aralik }) => {
      const gorunen = (oge: Element) => {
        const k = oge.getBoundingClientRect();
        return k.width > 1 && k.height > 1 && getComputedStyle(oge).visibility !== 'hidden';
      };
      const ad = (oge: Element) =>
        (oge.getAttribute('aria-label') ?? oge.textContent ?? '').trim().slice(0, 40);
      const cikti: string[] = [];
      // Karo ve yalnız simgeli düğmenin boyu ayrıdır. Bağlantı görünüşlü düğme kutu değildir.
      const dugmeler = [...document.querySelectorAll('main .ant-btn:not(.ant-btn-link)')].filter(
        gorunen,
      );
      for (const dugme of dugmeler) {
        const kutu = dugme.getBoundingClientRect();
        const karo = dugme.closest('[data-bicim="karo"]') !== null;
        // Araç çubuğunda yazısı gizlenen düğme kare kalır. O da yalnız simge gösterir.
        const simge = dugme.classList.contains('ant-btn-icon-only') || kutu.width <= boy + 2;
        // Yazısı iki satıra taşan düğme uzar. En uzun ad iki satırdır.
        if (!karo && (kutu.height < boy - 1 || kutu.height > boy * 1.7))
          cikti.push(`"${ad(dugme)}" düğmesi ${Math.round(kutu.height)} piksel`);
        const yazi = parseFloat(getComputedStyle(dugme).fontSize);
        if (yazi !== 16 && !karo && !simge) cikti.push(`"${ad(dugme)}" yazısı ${yazi} piksel`);
      }
      dugmeler.forEach((a, sira) => {
        const x = a.getBoundingClientRect();
        for (const b of dugmeler.slice(sira + 1)) {
          if (a.closest('.ant-space-compact') && b.closest('.ant-space-compact')) continue;
          const y = b.getBoundingClientRect();
          const yatay = Math.max(y.left - x.right, x.left - y.right);
          const dikey = Math.max(y.top - x.bottom, x.top - y.bottom);
          // Aralık yalnız komşu düğmelerde ölçülür. Örtüşen kutular sabit çubuktandır.
          const komsu = Math.max(yatay, dikey);
          if (komsu >= -0.5 && komsu < aralik - 1)
            cikti.push(`"${ad(a)}" ile "${ad(b)}" arası ${Math.round(komsu)} piksel`);
        }
      });
      for (const alan of document.querySelectorAll('main .ant-select, main input.ant-input')) {
        if (!gorunen(alan) || alan.closest('.ant-input-affix-wrapper, .ant-select-multiple'))
          continue;
        const h = alan.getBoundingClientRect().height;
        if (Math.abs(h - boy) > 1.5) cikti.push(`"${ad(alan)}" alanı ${Math.round(h)} piksel`);
      }
      return [...new Set(cikti)];
    },
    { boy: BOY, aralik: ARALIK },
  );
}

for (const width of [320, 390, 1280]) {
  test(`${width} piksel genişlikte bütün ekranlar aynı ölçüyü kullanır`, async ({ page }) => {
    test.setTimeout(180_000);
    const sorunlar: Record<string, string[]> = {};
    for (const yol of EKRANLAR) {
      await ac(page, yol, { rol: 'sahip', genislik: { width, height: 800 } });
      await expect(page.locator('main [aria-busy="true"]:visible')).toHaveCount(0);
      const bulunan = await kusurlar(page);
      if (bulunan.length > 0) sorunlar[yol] = bulunan;
    }
    expect(sorunlar).toEqual({});
  });
}

test('yapışık ve kısa düğme yakalanır', async ({ page }) => {
  await ac(page, '/crm/ayarlar/urunler', { rol: 'sahip', genislik: { width: 390, height: 800 } });
  await expect(page.getByRole('button', { name: 'Ürünü düzenleyin' }).first()).toBeVisible();
  expect(await kusurlar(page)).toEqual([]);
  await page.addStyleTag({
    content:
      '[data-katalog="eylem-satiri"] { gap: 0 !important } .ant-btn { height: 30px !important; min-height: 0 !important }',
  });
  const bulunan = (await kusurlar(page)).join(' ');
  expect(bulunan).toContain('düğmesi 30 piksel');
  expect(bulunan).toContain('arası 0 piksel');
});
