/**
 * Kabul cümlesi: Modül ev sahibi sayfanın temasını izler. Panel karanlıksa modül de karanlıktır.
 * Panel temayı değiştirince modül yeniden yüklenmeden ve hemen değişir.
 *
 * Sınananlar:
 * - Modülün derlemesi en küçük bir ev sahibi sayfaya bağlanır (`testler/ev-sahibi/sunucu.ts`).
 * - `html.dark` varken modülün kökü ve açılır pencere katmanı karanlıktır. İlk karede de öyledir.
 * - Sınıf değişince modül aynı sayfada tema değiştirir. Ev sahibinin kendi renkleri değişmez.
 * - Karanlık temada modülün hiçbir yüzeyi açık renkte kalmaz. Belge önizlemeleri kâğıt rengindedir.
 * - Modülün stil dosyasındaki hiçbir kural modülün dışına sızmaz.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import postcss, { type Rule } from 'postcss';
import { hareketBitsin } from '../hareketYardimci';
import { seciciListesiniAyir } from '../../src/modul/derleme/stilKapsami';
import {
  evSahibiniBaslat,
  EV_SAHIBI_KARANLIK_GOVDE,
  EV_SAHIBI_KARANLIK_MENU,
  type EvSahibi,
} from '../ev-sahibi/sunucu';
import { durulmayiBekle, katmaniBekle } from './hareketOlcer';
import {
  BELGE_ONIZLEMELERI,
  grafikRenkleri,
  KARANLIK_YUZEY_SINIRI,
  yuzeyleriOrnekle,
} from './temaYardimci';
import { GENISLIKLER, IPHONE4, type Genislik } from './yonetimYardimci';

const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;

/** Test ekranı. İlk kabul ekranı 320 × 480 pikseldir (iPhone 4). */
type Ekran = { ad: string; width: number; height: number };
const GORUNTU_KLASORU = process.env.TEMA_GORUNTU_KLASORU;
const MODUL = '.sp-crm-modulu';

let evSahibi: EvSahibi;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  evSahibi = await evSahibiniBaslat();
});

test.afterAll(async () => {
  await evSahibi?.kapat();
});

/** Ev sahibi sayfayı açar. Tema ve örnek rol sayfa açılmadan önce seçilir. */
async function evSahibiniAc(
  page: Page,
  yol: string,
  secenek: { tema: 'dark' | 'light'; rol: string; genislik: Ekran },
): Promise<void> {
  await page.setViewportSize({ width: secenek.genislik.width, height: secenek.genislik.height });
  await page.addInitScript(
    ([tema, rol]) => {
      // Tema yalnız ilk açılışta yazılır. Sayfa içinde değişen tema korunur.
      if (!window.sessionStorage.getItem('tema-yazildi')) {
        window.localStorage.setItem('th-theme', tema);
        window.sessionStorage.setItem('tema-yazildi', '1');
      }
      window.localStorage.setItem('sp-ornek-rol', rol);
      // Modülün kökü her karede ölçülür. İlk çizimde yanlış tema görünmemelidir.
      const zeminler: string[] = [];
      (window as unknown as { modulZeminleri: string[] }).modulZeminleri = zeminler;
      const olc = () => {
        const kok = document.querySelector('[data-crm-modul-kok]');
        if (kok) zeminler.push(getComputedStyle(kok).backgroundColor);
        if (zeminler.length < 600) requestAnimationFrame(olc);
      };
      requestAnimationFrame(olc);
    },
    [secenek.tema, secenek.rol] as const,
  );
  await page.goto(`${evSahibi.adres}${yol}`);
  await expect(page.locator(`${MODUL} h1`)).toHaveCount(1, { timeout: 30_000 });
}

function parlaklik(renk: string): number | null {
  const eslesme = /rgba?\(([^)]+)\)/.exec(renk);
  if (!eslesme) return null;
  const [r, g, b, a = 1] = eslesme[1]
    .split(/[,\s/]+/)
    .filter(Boolean)
    .map(Number);
  if (a < 0.9) return null;
  const kanal = (deger: number) => {
    const oran = deger / 255;
    return oran <= 0.04045 ? oran / 12.92 : ((oran + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
}

async function goruntuAl(page: Page, ad: string, motor: string): Promise<void> {
  if (!GORUNTU_KLASORU || motor !== 'chromium') return;
  mkdirSync(GORUNTU_KLASORU, { recursive: true });
  await page.screenshot({
    path: path.join(GORUNTU_KLASORU, `${ad}.jpg`),
    type: 'jpeg',
    quality: 72,
  });
}

test.describe('Modül ev sahibinin temasını izler', () => {
  for (const genislik of [IPHONE4, MASAUSTU]) {
    test(`${genislik.ad}: karanlık ev sahibinde modül karanlık açılır ve ilk karede de karanlıktır`, async ({
      page,
    }, bilgi) => {
      test.setTimeout(120_000);
      await evSahibiniAc(page, '/crm/adaylar', { tema: 'dark', rol: 'ortak', genislik });
      await expect(page.getByText('6 açık adayınız var.')).toBeVisible({ timeout: 15_000 });
      await durulmayiBekle(page);

      const kok = page.locator('[data-crm-modul-kok]');
      const katman = page.locator('body > .sp-crm-modulu-katman');
      await expect(kok).toHaveAttribute('data-sp-tema', 'karanlik');
      await expect(katman).toHaveAttribute('data-sp-tema', 'karanlik');
      // Tema ev sahibinin sayfasına yazılmaz.
      await expect(page.locator('html')).not.toHaveAttribute('data-sp-tema');
      // Panelin eski kuralı modülü açık düzende tutmak ister. Modül kendi düzenini yazar.
      expect(await kok.evaluate((oge) => getComputedStyle(oge).colorScheme)).toBe('dark');
      expect(await katman.evaluate((oge) => getComputedStyle(oge).colorScheme)).toBe('dark');

      const yuzeyler = await yuzeyleriOrnekle(page, MODUL, BELGE_ONIZLEMELERI);
      expect(yuzeyler.length).toBeGreaterThan(0);
      expect(
        yuzeyler.filter((y) => y.parlaklik > KARANLIK_YUZEY_SINIRI),
        'karanlık temada modülde açık renkli yüzey kalmaz',
      ).toEqual([]);

      // İlk çizimden beri hiçbir karede açık zemin görünmedi.
      const zeminler = await page.evaluate(
        () => (window as unknown as { modulZeminleri: string[] }).modulZeminleri,
      );
      expect(zeminler.length).toBeGreaterThan(5);
      const acikKare = zeminler.filter((renk) => (parlaklik(renk) ?? 0) > KARANLIK_YUZEY_SINIRI);
      expect(acikKare, 'ilk çizimde yanlış tema parlamaz').toEqual([]);

      // Ev sahibinin kendi renkleri modülden etkilenmez.
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
        EV_SAHIBI_KARANLIK_GOVDE,
      );
      expect(
        await page.locator('#yan').evaluate((oge) => getComputedStyle(oge).backgroundColor),
      ).toBe(EV_SAHIBI_KARANLIK_MENU);

      await goruntuAl(page, `modul-aday-listesi-karanlik-${genislik.ad}`, bilgi.project.name);
      await hareketBitsin(page);
      const sonuc = await new AxeBuilder({ page: page as never })
        .include(MODUL)
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const agir = sonuc.violations
        .filter((i) => i.impact === 'serious' || i.impact === 'critical')
        .map((i) => ({ kural: i.id, ogeler: i.nodes.map((n) => n.target.join(' ')) }));
      expect(agir, 'modülde ciddi axe ihlali olmamalı').toEqual([]);
    });
  }

  test('ev sahibi temayı değiştirince modül yeniden yüklenmeden ve hemen değişir', async ({
    page,
  }, bilgi) => {
    test.setTimeout(120_000);
    await evSahibiniAc(page, '/ortaklik/yonetim/kararlar', {
      tema: 'light',
      rol: 'sahip',
      genislik: MASAUSTU,
    });
    await expect(page.getByText(/karar sizi bekliyor/).first()).toBeVisible({ timeout: 15_000 });
    await durulmayiBekle(page);
    const kok = page.locator('[data-crm-modul-kok]');
    const katman = page.locator('body > .sp-crm-modulu-katman');
    await expect(kok).toHaveAttribute('data-sp-tema', 'aydinlik');
    await goruntuAl(page, 'modul-kararlar-aydinlik-masaustu', bilgi.project.name);
    await page.evaluate(() => {
      (window as unknown as { temaIsareti?: string }).temaIsareti = 'duruyor';
    });

    await page.locator('#tema').click();
    await expect(kok).toHaveAttribute('data-sp-tema', 'karanlik');
    await expect(katman).toHaveAttribute('data-sp-tema', 'karanlik');
    // Değişimden hemen sonra ölçülür. Renkler geçişsiz değişir, arada açık yüzey kalmaz.
    const yuzeyler = await yuzeyleriOrnekle(page, MODUL, BELGE_ONIZLEMELERI);
    expect(yuzeyler.filter((y) => y.parlaklik > KARANLIK_YUZEY_SINIRI)).toEqual([]);
    expect(
      await page.evaluate(() => (window as unknown as { temaIsareti?: string }).temaIsareti),
      'sayfa yeniden yüklenmedi',
    ).toBe('duruyor');
    await goruntuAl(page, 'modul-kararlar-karanlik-masaustu', bilgi.project.name);

    await page.locator('#tema').click();
    await expect(kok).toHaveAttribute('data-sp-tema', 'aydinlik');
    await expect(katman).toHaveAttribute('data-sp-tema', 'aydinlik');
    const acik = await yuzeyleriOrnekle(page, MODUL, BELGE_ONIZLEMELERI);
    expect(
      acik.some((y) => y.parlaklik > 0.8),
      'açık temada yüzeyler açıktır',
    ).toBe(true);
  });

  test('modüldeki grafik ev sahibinin temasını izler', async ({ page }) => {
    // İnceleme bulgusu: grafik rengi html öğesinden okunuyordu. Modülde html temayı taşımaz.
    test.setTimeout(120_000);
    await evSahibiniAc(page, '/ortaklik/yonetim/karlilik', {
      tema: 'dark',
      rol: 'sahip',
      genislik: MASAUSTU,
    });
    await expect(page.locator(`${MODUL} [data-katalog="grafik"] svg`).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect.poll(() => grafikRenkleri(page, MODUL)).toContain('#9cc8ff');
    expect(await grafikRenkleri(page, MODUL)).not.toContain('#0a4a8f');

    await page.locator('#tema').click();
    await expect(page.locator('[data-crm-modul-kok]')).toHaveAttribute('data-sp-tema', 'aydinlik');
    await expect.poll(() => grafikRenkleri(page, MODUL)).toContain('#0a4a8f');
    expect(await grafikRenkleri(page, MODUL)).not.toContain('#9cc8ff');
  });

  test('karanlık temada çekmece ve açılan seçim listesi katmanda karanlık açılır', async ({
    page,
  }, bilgi) => {
    test.setTimeout(120_000);
    await evSahibiniAc(page, '/crm/ayarlar/kullanicilar', {
      tema: 'dark',
      rol: 'sahip',
      genislik: MASAUSTU,
    });
    await page.getByRole('button', { name: 'Kullanıcı davet edin' }).click();
    const cekmece = page.getByRole('dialog', { name: 'Kullanıcı davet edin' });
    await expect(cekmece.getByRole('textbox', { name: /Adı ve soyadı/ })).toBeVisible();
    // Çekmece açılışı bitince odağı kendine alır. Liste ondan önce açılırsa kapanır.
    await durulmayiBekle(page);
    await cekmece.getByRole('combobox', { name: /Rolü/ }).click();
    const liste = page.locator('.sp-crm-modulu-katman .ant-select-dropdown');
    await expect(liste).toBeVisible();
    await katmaniBekle(page, '.sp-crm-modulu-katman .ant-select-dropdown');
    // Çekmece ve liste ev sahibinin gövdesinde değil, modülün katmanındadır.
    await expect(page.locator('.sp-crm-modulu-katman .ant-drawer')).toHaveCount(1);
    const zemin = await liste.evaluate((oge) => getComputedStyle(oge).backgroundColor);
    expect(parlaklik(zemin) ?? 1).toBeLessThan(KARANLIK_YUZEY_SINIRI);
    const yuzeyler = await yuzeyleriOrnekle(page, MODUL, BELGE_ONIZLEMELERI);
    expect(yuzeyler.filter((y) => y.parlaklik > KARANLIK_YUZEY_SINIRI)).toEqual([]);
    await goruntuAl(page, 'modul-cekmece-ve-secim-karanlik-masaustu', bilgi.project.name);
  });
});

test.describe('Modülün stil dosyası', () => {
  /** CSS modülü sınıfı: `._ad_ozet`. Bu sınıf yalnız modülün kendi öğelerinde vardır. */
  const MODUL_SINIFI = /\._[\w-]+_[a-z0-9]{4,}/i;

  test('hiçbir kural modülün kökü ve katmanı dışına sızmaz', () => {
    const agac = postcss.parse(evSahibi.stil);
    const sizanlar: string[] = [];
    let kuralSayisi = 0;
    agac.walkRules((kural: Rule) => {
      // Kare ve yazı tipi kuralları öğe seçmez.
      let ust = kural.parent;
      while (ust && ust.type !== 'root') {
        if (
          ust.type === 'atrule' &&
          /keyframes$|^font-face$/.test((ust as { name: string }).name)
        ) {
          return;
        }
        // İç içe kural, kapsamı üstteki kuraldan alır.
        if (ust.type === 'rule') return;
        ust = ust.parent;
      }
      kuralSayisi += 1;
      for (const secici of seciciListesiniAyir(kural.selector)) {
        if (secici.includes('.sp-crm-modulu') || MODUL_SINIFI.test(secici)) continue;
        sizanlar.push(secici);
      }
    });
    expect(kuralSayisi).toBeGreaterThan(500);
    expect(sizanlar, 'kapsam dışı seçici olmamalı').toEqual([]);
    // Tema kuralları derlemede değil, çalışırken eklenir ve yalnız `data-sp-tema` taşıyan öğeyi seçer.
    expect(evSahibi.stil).toContain('sp-crm-modulu');
  });
});
