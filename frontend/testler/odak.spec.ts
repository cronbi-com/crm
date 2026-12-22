import { expect, test, type Page } from '@playwright/test';
import { GOSTERGE_YOK_SORUNU, odakDegerlendir } from '../src/tasarim/odak/degerlendir';
import { BASLIK_BEKLEME } from './yardimci';

/**
 * Odak sistemi uçtan uca testleri (AGENTS.md §5).
 * Her odaklı öğenin hesaplanmış stili saf değerlendiriciyle denetlenir.
 * Bileşik antd denetiminde gösterge dıştaki kabuktadır. Bu kabuk da denetlenir.
 */

interface OdakStili {
  etiket: string;
  outlineStyle: string;
  outlineWidth: string;
  boxShadow: string;
}

interface OdakOlcumu {
  oge: OdakStili | null;
  kabuklar: OdakStili[];
  klavyeModu: boolean;
  forcedColors: boolean;
}

const KABUK_SINIFI =
  /(^|\s)ant-(input-affix-wrapper|input-number|input-number-affix-wrapper|picker|select|mentions|checkbox-wrapper|radio-wrapper|radio-button-wrapper)(\s|$)/;

async function odagiOlc(sayfa: Page): Promise<OdakOlcumu> {
  return sayfa.evaluate((kabukKaynagi) => {
    const kabukDeseni = new RegExp(kabukKaynagi);
    const stilOku = (oge: Element) => {
      const stil = getComputedStyle(oge);
      return {
        etiket: `${oge.tagName.toLowerCase()}.${String(oge.className)}`.slice(0, 120),
        outlineStyle: stil.outlineStyle,
        outlineWidth: stil.outlineWidth,
        boxShadow: stil.boxShadow,
      };
    };
    const etkin = document.activeElement;
    const oge = etkin && etkin !== document.body ? stilOku(etkin) : null;
    const kabuklar: ReturnType<typeof stilOku>[] = [];
    let ata = etkin?.parentElement ?? null;
    for (let adim = 0; ata && adim < 4; adim += 1, ata = ata.parentElement) {
      if (kabukDeseni.test(String(ata.className))) kabuklar.push(stilOku(ata));
    }
    return {
      oge,
      kabuklar,
      klavyeModu: document.documentElement.getAttribute('data-klavye') === 'acik',
      forcedColors: matchMedia('(forced-colors: active)').matches,
    };
  }, KABUK_SINIFI.source);
}

/** Öğe ya da bir kabuk göstergeyi taşır. Hiçbiri çevreleyen halka çizmez. */
function olcumuDegerlendir(olcum: OdakOlcumu): { gecti: boolean; sorunlar: string[] } {
  if (!olcum.oge) return { gecti: true, sorunlar: [] };
  const ortak = { forcedColors: olcum.forcedColors, klavyeModu: olcum.klavyeModu };
  const adaylar = [olcum.oge, ...olcum.kabuklar].map((stil) => ({
    stil,
    sonuc: odakDegerlendir({ ...stil, ...ortak }),
  }));
  const halkaSorunlari = adaylar.flatMap(({ stil, sonuc }) =>
    sonuc.sorunlar.filter((s) => s !== GOSTERGE_YOK_SORUNU).map((s) => `${stil.etiket}: ${s}`),
  );
  const gostergeVar = !olcum.klavyeModu || adaylar.some(({ sonuc }) => sonuc.gecti);
  const sorunlar = gostergeVar
    ? halkaSorunlari
    : [...halkaSorunlari, `${olcum.oge.etiket}: ${GOSTERGE_YOK_SORUNU}`];
  return { gecti: sorunlar.length === 0, sorunlar };
}

/** Tab ile en az 8 öğe gezer. Sayfa başa sararsa durur. */
async function tablaGez(sayfa: Page, tus = 'Tab'): Promise<OdakOlcumu[]> {
  const olcumler: OdakOlcumu[] = [];
  const gorulen = new Set<string>();
  for (let i = 0; i < 20; i += 1) {
    await sayfa.keyboard.press(tus);
    const olcum = await odagiOlc(sayfa);
    if (!olcum.oge) continue;
    const anahtar = await sayfa.evaluate(() => {
      const yol: number[] = [];
      let oge = document.activeElement;
      while (oge?.parentElement) {
        yol.push([...oge.parentElement.children].indexOf(oge));
        oge = oge.parentElement;
      }
      return yol.join('/');
    });
    if (gorulen.has(anahtar) && olcumler.length >= 8) break;
    gorulen.add(anahtar);
    olcumler.push(olcum);
  }
  return olcumler;
}

/** Sayfayı açar. Vite hata katmanı varsa test anlamsızdır ve başarısız olur. */
async function sayfayiAc(sayfa: Page, adres: string): Promise<void> {
  await sayfa.goto(adres);
  await sayfa.waitForLoadState('networkidle');
  await expect(sayfa.locator('vite-error-overlay'), 'Uygulama hatasız açılmalı').toHaveCount(0);
  // Sayfa tembel yüklenir. Odak gezintisi sayfa başlığı görününce başlar.
  await expect(sayfa.locator('h1').first(), 'Sayfa başlığı görünmeli').toBeVisible({
    timeout: BASLIK_BEKLEME,
  });
}

const SAYFALAR = ['/giris', '/'];
const GORUNUMLER = [
  { ad: '320', width: 320, height: 640 },
  { ad: 'masaustu', width: 1440, height: 900 },
];

for (const gorunum of GORUNUMLER) {
  for (const adres of SAYFALAR) {
    test(`${adres} ${gorunum.ad}: Tab ile her odakta yalnız alt çizgi görünür`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: gorunum.width, height: gorunum.height });
      await sayfayiAc(page, adres);
      const olcumler = await tablaGez(page);
      expect(olcumler.length, 'Sayfada odaklanabilir öğe bulunmalı').toBeGreaterThan(0);
      for (const olcum of olcumler) {
        expect(olcum.klavyeModu).toBe(true);
        const sonuc = olcumuDegerlendir(olcum);
        expect(sonuc.sorunlar, olcum.oge?.etiket).toEqual([]);
      }
    });
  }
}

test('/giris: Shift+Tab da modu açar ve alt çizgi gösterir', async ({ page }) => {
  await sayfayiAc(page, '/giris');
  const olcumler = await tablaGez(page, 'Shift+Tab');
  expect(olcumler.length).toBeGreaterThan(0);
  for (const olcum of olcumler) {
    expect(olcum.klavyeModu).toBe(true);
    expect(olcumuDegerlendir(olcum).sorunlar, olcum.oge?.etiket).toEqual([]);
  }
});

test('/giris: fareyle tıklanan girdide mod kapalıdır ve çizgi yoktur', async ({ page }) => {
  await sayfayiAc(page, '/giris');
  await page.keyboard.press('Tab');
  const girdi = page.locator('input').first();
  await girdi.click();
  await expect(page.locator('html')).not.toHaveAttribute('data-klavye');
  await expect(girdi).toBeFocused();
  const olcum = await odagiOlc(page);
  const sonuc = olcumuDegerlendir(olcum);
  expect(sonuc.sorunlar).toEqual([]);
  for (const stil of [olcum.oge, ...olcum.kabuklar]) {
    expect(stil?.boxShadow ?? 'none').not.toMatch(/0px [1-9]\d*px 0px 0px/);
  }
});

test('/giris: forced-colors ve klavye modunda 2px düz outline görünür', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await sayfayiAc(page, '/giris');
  const destekli = await page.evaluate(() => matchMedia('(forced-colors: active)').matches);
  test.skip(!destekli, 'Bu tarayıcı forced-colors öykünmesini desteklemiyor.');
  const olcumler = await tablaGez(page);
  expect(olcumler.length).toBeGreaterThan(0);
  for (const olcum of olcumler) {
    const tasiyan = [olcum.oge, ...olcum.kabuklar].find((s) => s && s.outlineStyle !== 'none');
    expect(tasiyan?.outlineStyle, olcum.oge?.etiket).toBe('solid');
    expect(tasiyan?.outlineWidth, olcum.oge?.etiket).toBe('2px');
    expect(olcumuDegerlendir(olcum).sorunlar, olcum.oge?.etiket).toEqual([]);
  }
});

test('kötü örnek: sayfaya eklenen halka yakalanır', async ({ page }) => {
  await sayfayiAc(page, '/giris');
  await page.addStyleTag({ content: '*:focus{outline:2px solid red !important}' });
  await page.keyboard.press('Tab');
  const olcum = await odagiOlc(page);
  expect(olcum.oge, 'Tab bir öğeye odaklanmalı').not.toBeNull();
  const sonuc = olcumuDegerlendir(olcum);
  expect(sonuc.gecti).toBe(false);
});
