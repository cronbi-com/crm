/**
 * Kabul cümlesi: Tablo ekrana sığmıyorsa kullanıcı yana kaydığını ilk bakışta anlar.
 * Alt satır uzun listede de ekranda kalır. Gizli sütunların kenarında gölge vardır, sonda kalkar.
 * Tablo yalnız 1024 piksel ve üstünde çizilir. Daha dar ekranda satır listesi vardır.
 *
 * `KANIT_KLASORU` verilirse ekran görüntüleri oraya yazılır.
 */
import { expect, test, type Page } from '@playwright/test';
import { hareketBitsin } from '../hareketYardimci';
import { serittekiRenkPayi } from './temaYardimci';
import { yatayTasma, yaziyiIkiKatinaCikar } from '../yardimci';
import { ac, axeDenetle, yerlesimiDenetle } from './yonetimYardimci';

const KANIT = process.env.KANIT_KLASORU;
const YOL = '/crm/kisiler?gorunum=tablo';
const DAR = { width: 1024, height: 768 };
const TEMALAR = ['light', 'dark'] as const;

const bolge = (page: Page) => page.locator('main [data-katalog="veri-tablosu"]');
const serit = (page: Page) => page.locator('main [data-parca="kaydirma-seridi"]');
const kenar = (page: Page, ad: 'sol' | 'sag') => page.locator(`main [data-kenar="${ad}"]`);
const dugme = (page: Page, yon: 'sola' | 'sağa') =>
  serit(page).getByRole('button', { name: new RegExp(`tablosunu ${yon} kaydırın$`) });
const kayma = (page: Page) => bolge(page).evaluate((b) => Math.round(b.scrollLeft));
const sonKayma = (page: Page) => bolge(page).evaluate((b) => b.scrollWidth - b.clientWidth);

async function tabloyuAc(page: Page, genislik = DAR) {
  await ac(page, YOL, { genislik });
  await expect(bolge(page).locator('tbody tr.ant-table-row').first()).toBeVisible();
}

/** Kenarın hemen dışındaki ve biraz uzağındaki zeminin ortalama parlaklığı. */
async function parlaklik(page: Page, x: number, y: number) {
  const veri = await page.screenshot({
    clip: { x, y, width: 4, height: 4 },
    animations: 'disabled',
  });
  return page.evaluate(async (b64) => {
    const resim = new Image();
    resim.src = `data:image/png;base64,${b64}`;
    await resim.decode();
    const tuval = document.createElement('canvas');
    tuval.width = resim.naturalWidth;
    tuval.height = resim.naturalHeight;
    const cizim = tuval.getContext('2d') as CanvasRenderingContext2D;
    cizim.drawImage(resim, 0, 0);
    const { data } = cizim.getImageData(0, 0, tuval.width, tuval.height);
    let toplam = 0;
    for (let i = 0; i < data.length; i += 4) toplam += data[i] + data[i + 1] + data[i + 2];
    return toplam / ((data.length / 4) * 3);
  }, veri.toString('base64'));
}

for (const tema of TEMALAR) {
  test(`kenar gölgesi gerçekten görünür ve sonda kalkar (${tema})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await tabloyuAc(page);
    await expect(kenar(page, 'sag')).toHaveAttribute('data-acik', 'true');
    await expect(kenar(page, 'sol')).toHaveAttribute('data-acik', 'false');
    await hareketBitsin(page);

    // Ölçüm başlık satırının üst boşluğundadır. Orada yazı yoktur.
    const kutu = await kenar(page, 'sag').boundingBox();
    if (!kutu) throw new Error('gölge çizilmedi');
    const y = kutu.y + 2;
    const kenarda = await parlaklik(page, kutu.x + kutu.width - 5, y);
    const uzakta = await parlaklik(page, kutu.x - 12, y);
    expect(uzakta - kenarda, 'gölge zemini gözle görülür koyultur').toBeGreaterThan(12);

    await bolge(page).evaluate((b) => b.scrollTo({ left: b.scrollWidth }));
    await expect(kenar(page, 'sag')).toHaveAttribute('data-acik', 'false');
    await expect(kenar(page, 'sag')).toHaveCSS('opacity', '0');
    await expect(kenar(page, 'sol')).toHaveCSS('opacity', '1');
    await axeDenetle(page);
    await yerlesimiDenetle(page);
  });
}

test('alt satır uzun listede ekranda kalır, sütunlar yerinde durur', async ({ page }) => {
  await tabloyuAc(page);
  await expect(serit(page)).toBeInViewport({ ratio: 1 });
  await expect(serit(page)).toContainText(/^Sağda \d+ sütun daha var\./);
  const islem = bolge(page).locator('tbody tr.ant-table-row').first().locator('td').last();
  const once = await islem.boundingBox();
  await dugme(page, 'sağa').click();
  await expect.poll(() => kayma(page)).toBeGreaterThan(100);
  expect((await islem.boundingBox())?.x).toBeCloseTo(once?.x ?? 0, 0);
  await expect(islem).toBeInViewport({ ratio: 1 });
});

test('klavye bölgeyi ve düğmeleri çalıştırır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tabloyuAc(page);
  await bolge(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => kayma(page)).toBeGreaterThan(0);
  await dugme(page, 'sağa').focus();
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('Enter');
  await expect.poll(async () => (await sonKayma(page)) - (await kayma(page))).toBeLessThan(2);
  await expect(dugme(page, 'sağa')).toHaveAttribute('aria-disabled', 'true');
  await expect(dugme(page, 'sağa')).toBeFocused();
});

type Tur = 'seçim' | 'bağlantı' | 'sıralama' | 'süzgeç' | 'düzenle' | 'sil';
interface Durak {
  ad: string;
  tur: Tur;
  sabit: boolean;
  kayma: number;
  /** Boşsa öğe ve odak çizgisi bütünüyle görünür. */
  ortenler: ('alt satır' | 'sağ kenar' | 'sol kenar')[];
}

/** Bölgeden başlayıp Tab ile tablonun içini gezer. Her durakta çizginin çizildiği öğeyi ölçer. */
async function tabloyuGez(page: Page, webkit: boolean, adim = 75): Promise<Durak[]> {
  // Her durakta iki kare beklenir. Yavaş makinede WebKit bir durakta bir saniyeyi aşar.
  test.setTimeout(240_000);
  await bolge(page).focus();
  const duraklar: Durak[] = [];
  for (let i = 0; i < adim; i += 1) {
    // WebKit bağlantıları Tab ile atlar. Alt+Tab bütün öğelerde durur.
    await page.keyboard.press(webkit ? 'Alt+Tab' : 'Tab');
    const durak = await page.evaluate(async () => {
      await new Promise((bitti) => requestAnimationFrame(() => requestAnimationFrame(bitti)));
      const oge = document.activeElement;
      const alt = document.querySelector('[data-parca="kaydirma-seridi"]');
      const hucre = oge?.closest<HTMLElement>('main :is(th, td)');
      const satir = hucre?.parentElement;
      const kutu = hucre?.closest('[data-katalog="veri-tablosu"]');
      if (!oge || !alt || !hucre || !satir || !kutu) return null;
      // Çizgi, gölgesi olan en yakın öğededir. Seçim kutusunda bu öğe kutunun kabuğudur.
      let cizgili: Element = oge;
      while (cizgili !== hucre && getComputedStyle(cizgili).boxShadow === 'none') {
        cizgili = cizgili.parentElement as Element;
      }
      const k = cizgili.getBoundingClientRect();
      const golge = (ad: string) => {
        const kenar = document.querySelector(`main [data-kenar="${ad}"]`);
        return kenar?.getAttribute('data-acik') === 'true' ? kenar.getBoundingClientRect() : null;
      };
      const sabit = hucre === satir.firstElementChild || hucre === satir.lastElementChild;
      const ortenler: string[] = [];
      if (k.bottom + 3 > alt.getBoundingClientRect().top + 0.5) ortenler.push('alt satır');
      if (!sabit && k.right > (golge('sag')?.left ?? Infinity) + 1) ortenler.push('sağ kenar');
      if (!sabit && k.left < (golge('sol')?.right ?? -Infinity) - 1) ortenler.push('sol kenar');
      const ad = oge.getAttribute('aria-label') || oge.textContent || oge.tagName;
      let tur = 'bağlantı';
      if (oge.matches('input')) tur = 'seçim';
      else if (oge.matches('th button'))
        tur = oge.matches('[title]:first-child') ? 'sıralama' : 'süzgeç';
      else if (oge.matches('button'))
        tur = hucre.querySelector('button') === oge ? 'düzenle' : 'sil';
      return { ad, tur, sabit, kayma: kutu.scrollLeft, ortenler };
    });
    if (durak) duraklar.push(durak as Durak);
  }
  return duraklar;
}

for (const dokunma of [false, true]) {
  test.describe(`klavye gezintisi, ${dokunma ? 48 : 44} piksel alan`, () => {
    test.use({ hasTouch: dokunma });

    test('odaklanan hiçbir öğe örtülmez ve sabit sütun tabloyu kaydırmaz', async ({
      page,
      browserName,
    }) => {
      await tabloyuAc(page);
      const alan = await dugme(page, 'sağa').evaluate((d) => d.getBoundingClientRect().height);
      expect(alan).toBe(dokunma ? 48 : 44);
      const duraklar = await tabloyuGez(page, browserName === 'webkit');
      const turler: Tur[] = ['bağlantı', 'düzenle', 'seçim', 'sil', 'süzgeç', 'sıralama'];
      expect([...new Set(duraklar.map((d) => d.tur))].sort()).toEqual([...turler].sort());
      const sicrayan = duraklar.filter(
        (d, i) => i > 0 && d.sabit && Math.abs(d.kayma - (duraklar[i - 1]?.kayma ?? 0)) > 1,
      );
      expect(sicrayan, 'sabit sütundaki öğe zaten görünür').toEqual([]);
      expect(duraklar.filter((d) => d.ortenler.length > 0)).toEqual([]);
    });
  });
}

/** Kabı daraltır. Alt satır iki sıraya iner ve uzar. */
const kabiDaralt = (page: Page, genislik: number) =>
  bolge(page).evaluate((b, en) => {
    (b.parentElement?.parentElement as HTMLElement).style.maxWidth = `${en}px`;
  }, genislik);

for (const [ad, yazi] of [
  ['olağan yazı', null],
  ['iki kat yazı', '32px'],
] as const) {
  test(`dar kapta uzayan alt satır odağı örtmez (${ad})`, async ({ page, browserName }) => {
    await tabloyuAc(page);
    if (yazi) await page.addStyleTag({ content: `:root { --sp-yazi-govde: ${yazi} !important; }` });
    await kabiDaralt(page, 500);
    await expect
      .poll(async () => (await serit(page).boundingBox())?.height ?? 0)
      .toBeGreaterThan(60);
    const duraklar = await tabloyuGez(page, browserName === 'webkit', 50);
    expect(duraklar.length).toBeGreaterThan(40);
    expect(duraklar.filter((d) => d.ortenler.includes('alt satır'))).toEqual([]);
  });
}

test('okların odak çizgisi ekranın içindedir', async ({ page, browserName }, bilgi) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await tabloyuAc(page);
  // Satır ekrana yapışıktır: tablo ekrandan uzundur. Son satırdan sonraki durak ilk oktur.
  await bolge(page)
    .locator('tbody button')
    .last()
    .evaluate((o) => o.focus({ preventScroll: true }));
  for (const yon of ['sola', 'sağa'] as const) {
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(dugme(page, yon)).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 0));
    const olcum = await dugme(page, yon).evaluate((d) => {
      const k = d.getBoundingClientRect();
      return {
        x: k.left,
        genislik: k.width,
        alt: k.bottom,
        ekran: window.innerHeight,
        cizgi: /^rgba?\([^)]*\)/.exec(getComputedStyle(d).boxShadow)?.[0] ?? '',
      };
    });
    expect(olcum.alt + 3).toBeLessThanOrEqual(olcum.ekran);
    const pay = await serittekiRenkPayi(
      page,
      { x: olcum.x + 2, y: olcum.alt, width: olcum.genislik - 4, height: 3 },
      olcum.cizgi,
    );
    expect(pay, 'çizgi görüntüde vardır').toBeGreaterThan(0.9);
    if (KANIT)
      await page.screenshot({
        path: `${KANIT}/odakli-ok-${yon === 'sola' ? 'sol' : 'sag'}-koyu-${bilgi.project.name}.png`,
      });
  }
});

for (const tema of TEMALAR) {
  test(`her öğenin odak çizgisi görüntüde bütündür (${tema})`, async ({
    page,
    browserName,
  }, bilgi) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
    await tabloyuAc(page);
    await bolge(page).focus();
    const paylar: Record<string, number> = {};
    const bak = async () => {
      const olcum = await page.evaluate(async () => {
        await new Promise((bitti) => requestAnimationFrame(() => requestAnimationFrame(bitti)));
        const oge = document.activeElement as HTMLElement;
        const hucre = oge.closest('main :is(th, td)');
        let cizgili: HTMLElement = oge;
        while (getComputedStyle(cizgili).boxShadow === 'none' && cizgili.parentElement) {
          cizgili = cizgili.parentElement;
        }
        let tur = 'öteki';
        if (oge.closest('[data-parca="kaydirma-seridi"]')) {
          tur = oge.nextElementSibling ? 'sol ok' : 'sağ ok';
        } else if (hucre?.matches('th')) {
          if (oge.matches('input')) tur = 'hepsini seçim';
          else tur = oge.matches('[title]:first-child') ? 'sıralama' : 'süzgeç';
        } else if (hucre) {
          if (oge.matches('input')) tur = 'seçim';
          else if (oge.matches('a')) tur = 'bağlantı';
          else tur = hucre.querySelector('button') === oge ? 'düzenle' : 'sil';
        }
        const k = cizgili.getBoundingClientRect();
        const renk = /^rgba?\([^)]*\)/.exec(getComputedStyle(cizgili).boxShadow)?.[0] ?? '';
        return { tur, renk, x: k.left, y: k.bottom, en: k.width };
      });
      if (olcum.tur === 'öteki' || olcum.tur in paylar) return;
      paylar[olcum.tur] = await serittekiRenkPayi(
        page,
        { x: olcum.x + 2, y: olcum.y, width: olcum.en - 4, height: 3 },
        olcum.renk,
      );
      if (KANIT && olcum.tur === 'süzgeç') {
        const ad = tema === 'dark' ? 'koyu' : 'acik';
        await page.screenshot({ path: `${KANIT}/odakli-suzgec-${ad}-${bilgi.project.name}.png` });
      }
    };
    for (let i = 0; i < 22; i += 1) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      await bak();
    }
    await bolge(page)
      .locator('tbody button')
      .last()
      .evaluate((o) => o.focus({ preventScroll: true }));
    for (let i = 0; i < 2; i += 1) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      await bak();
    }
    expect(Object.keys(paylar).sort()).toEqual(
      [
        'bağlantı',
        'düzenle',
        'hepsini seçim',
        'seçim',
        'sağ ok',
        'sil',
        'sol ok',
        'süzgeç',
        'sıralama',
      ].sort(),
    );
    expect(Object.entries(paylar).filter(([, pay]) => pay < 0.6)).toEqual([]);
  });
}

test('değerleri görünmeyen sayı sütunu gizli sayılır', async ({ page }) => {
  await tabloyuAc(page, { width: 1440, height: 900 });
  await expect(page.getByRole('columnheader', { name: 'Açık fırsat sayısı' })).toBeVisible();
  await expect(serit(page)).toContainText('Sağda 1 sütun daha var.');
});

test('satır yapışıkken alt köşeleri düzdür, tablonun sonunda yuvarlaktır', async ({ page }) => {
  await tabloyuAc(page);
  await expect(serit(page)).toHaveCSS('border-bottom-left-radius', '0px');
  await expect(serit(page)).toHaveCSS('border-bottom-right-radius', '0px');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(serit(page)).not.toHaveCSS('border-bottom-left-radius', '0px');
});

for (const telefon of [false, true]) {
  const yer = telefon ? '320x640' : 'masaustu';
  test(`Shift+Tab ile gelinen öğe toplu işlem çubuğunun altında kalmaz (${yer})`, async ({
    page,
    browserName,
  }, bilgi) => {
    test.setTimeout(180_000);
    if (telefon) {
      await ac(page, '/crm/adaylar', { genislik: { width: 320, height: 640 } });
      await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
      await page.getByRole('button', { name: 'Kayıt seçin' }).click();
      await page.getByRole('button', { name: 'Listeyi ayarlayın' }).click();
    } else {
      await tabloyuAc(page);
    }
    const kutular = page.locator('main [data-coklu-secim]');
    await kutular.first().click();
    const cubuk = page.getByRole('region', { name: 'Seçilen kayıtlar' });
    await expect(cubuk).toBeVisible();
    await kutular.nth(9).locator('xpath=self::input | descendant::input').first().focus();
    const ortulen: string[] = [];
    let gezilen = 0;
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
      const ustte = await cubuk.evaluate(async (c) => {
        await new Promise((bitti) => requestAnimationFrame(() => requestAnimationFrame(bitti)));
        const oge = document.activeElement;
        // Yalnız çubuktan sonra gelen liste ölçülür.
        const sonra =
          oge &&
          c.compareDocumentPosition(oge) & Node.DOCUMENT_POSITION_FOLLOWING &&
          oge.closest('main');
        if (!oge || !sonra) return null;
        const kutu = (oge.closest('label') ?? oge).getBoundingClientRect();
        return {
          ad: oge.getAttribute('aria-label') ?? oge.textContent,
          fark: kutu.top - c.getBoundingClientRect().bottom,
        };
      });
      if (!ustte) continue;
      gezilen += 1;
      if (ustte.fark < -0.5) ortulen.push(`${ustte.ad} ${Math.round(ustte.fark)}`);
      if (KANIT && gezilen === 30) {
        await page.screenshot({
          path: `${KANIT}/toplu-cubuk-shift-tab-${yer}-${bilgi.project.name}.png`,
        });
      }
    }
    expect(gezilen).toBeGreaterThan(20);
    expect(ortulen).toEqual([]);
  });
}

for (const genislik of [1024, 1440]) {
  for (const tema of TEMALAR) {
    test(`Adaylar tablosu taşmaz: ${genislik} ${tema}`, async ({ page }, bilgi) => {
      await page.emulateMedia({ colorScheme: tema });
      await ac(page, '/crm/adaylar?gorunum=tablo', { genislik: { width: genislik, height: 800 } });
      await expect(bolge(page).locator('tbody tr.ant-table-row').first()).toBeVisible();
      await hareketBitsin(page);
      await yerlesimiDenetle(page);
      const tasiyor = (await sonKayma(page)) > 1;
      await expect(serit(page)).toHaveCount(tasiyor ? 1 : 0);
      const ad = tema === 'dark' ? 'koyu' : 'acik';
      if (KANIT) {
        await page.screenshot({
          path: `${KANIT}/adaylar-${genislik}-${ad}-${bilgi.project.name}.png`,
        });
      }
    });
  }
}

test('kaydırma çubuğu fareyle sürüklenir, boş yerine basınca oraya gider', async ({ page }) => {
  await tabloyuAc(page);
  const yol = serit(page).locator('[data-parca="kaydirma-yolu"]');
  const tutamak = yol.locator('span');
  const k = await tutamak.boundingBox();
  const y = await yol.boundingBox();
  if (!k || !y) throw new Error('çubuk çizilmedi');
  await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
  await page.mouse.down();
  await page.mouse.move(y.x + y.width + 50, k.y + k.height / 2, { steps: 5 });
  await page.mouse.up();
  expect((await sonKayma(page)) - (await kayma(page))).toBeLessThan(2);
  await page.mouse.click(y.x + 2, y.y + y.height / 2);
  expect(await kayma(page)).toBe(0);
});

test.describe('dokunma', () => {
  test.use({ hasTouch: true });
  test('düğme parmakla çalışır', async ({ page }) => {
    await tabloyuAc(page);
    await dugme(page, 'sağa').tap();
    await expect.poll(() => kayma(page)).toBeGreaterThan(100);
    await yerlesimiDenetle(page);
  });
});

test('sığan tabloda hiçbir işaret yoktur', async ({ page }) => {
  await ac(page, '/hakedis', { genislik: { width: 1440, height: 900 } });
  await expect(bolge(page).locator('tbody tr.ant-table-row').first()).toBeVisible();
  expect(await sonKayma(page), 'bu tablo ekrana sığar').toBeLessThan(2);
  await expect(serit(page)).toHaveCount(0);
  await expect(page.locator('main [data-kenar]')).toHaveCount(0);
});

for (const genislik of [320, 768, 1024, 1440]) {
  for (const tema of TEMALAR) {
    test(`sayfa yana taşmaz: ${genislik} ${tema}`, async ({ page }, bilgi) => {
      await page.emulateMedia({ colorScheme: tema });
      await ac(page, YOL, {
        genislik: {
          width: genislik,
          height: genislik === 320 ? 480 : genislik < 1024 ? 1024 : 800,
        },
      });
      await expect(
        page.locator('main :is(li[data-satir], tr.ant-table-row)').first(),
      ).toBeVisible();
      await hareketBitsin(page);
      await yerlesimiDenetle(page);
      if (!KANIT) return;
      const ad = `${KANIT}/kisiler-${genislik}-${tema === 'dark' ? 'koyu' : 'acik'}-${bilgi.project.name}`;
      await page.screenshot({ path: `${ad}.png` });
      if (genislik < 1024) return;
      await bolge(page).evaluate((b) => b.scrollTo({ left: (b.scrollWidth - b.clientWidth) / 2 }));
      await hareketBitsin(page);
      await page.screenshot({ path: `${ad}-orta.png` });
      await bolge(page).evaluate((b) => b.scrollTo({ left: b.scrollWidth }));
      await hareketBitsin(page);
      await page.screenshot({ path: `${ad}-son.png` });
    });
  }
}

test('yazı iki kat büyükken satır kesilmez ve sayfa taşmaz', async ({ page }, bilgi) => {
  await tabloyuAc(page, { width: 1440, height: 900 });
  const boy = (secici: string) =>
    page
      .locator(secici)
      .first()
      .evaluate((o) => parseFloat(getComputedStyle(o).fontSize));
  const olculenler = [
    'main [data-parca="kaydirma-seridi"] p',
    'main tbody tr.ant-table-row a',
    'main thead th',
  ];
  const once = await Promise.all(olculenler.map(boy));
  await yaziyiIkiKatinaCikar(page);
  await expect.poll(() => Promise.all(olculenler.map(boy))).toEqual(once.map((deger) => deger * 2));

  await expect(serit(page)).toBeInViewport({ ratio: 1 });
  const kesilen = await serit(page).evaluate((s) =>
    [s, ...s.querySelectorAll<HTMLElement>('p, button')]
      .filter((o) => o.scrollWidth > o.clientWidth + 1 || o.scrollHeight > o.clientHeight + 1)
      .map((o) => o.outerHTML.slice(0, 80)),
  );
  expect(kesilen).toEqual([]);
  expect(await yatayTasma(page)).toBeNull();
  if (KANIT) await page.screenshot({ path: `${KANIT}/yazi-200-${bilgi.project.name}.png` });
});

test('zorunlu renklerde çubuk, oklar ve ayırıcı çizgiler görünür', async ({
  page,
  browserName,
}, bilgi) => {
  test.skip(browserName !== 'chromium', 'zorunlu renk öykünmesi yalnız Chromium ile denenir');
  await page.emulateMedia({ forcedColors: 'active' });
  await tabloyuAc(page);
  const olcu = await serit(page)
    .locator('[data-parca="kaydirma-yolu"]')
    .evaluate((yol) => {
      const yolu = getComputedStyle(yol, '::before');
      const tutamak = getComputedStyle(yol.firstElementChild as Element, '::before');
      return {
        renkler: [
          yolu.backgroundColor,
          tutamak.backgroundColor,
          getComputedStyle(document.body).backgroundColor,
        ],
        yol: parseFloat(yolu.height),
        tutamak: parseFloat(tutamak.height),
      };
    });
  expect(new Set(olcu.renkler).size, 'yol, tutamak ve zemin ayrı renktedir').toBe(3);
  expect(olcu.tutamak, 'tutamak yoldan kalındır').toBeGreaterThanOrEqual(olcu.yol * 2);
  const satir = bolge(page).locator('tbody tr.ant-table-row').first().locator('td');
  await expect(satir.last()).toHaveCSS('border-left-width', '1px');
  await expect(satir.last()).toHaveCSS('border-left-style', 'solid');
  await expect(satir.first()).toHaveCSS('border-right-width', '1px');
  await expect(serit(page)).toHaveCSS('border-top-width', '1px');
  await expect(serit(page)).toHaveCSS('border-top-style', 'solid');
  await expect(dugme(page, 'sağa')).toBeInViewport({ ratio: 1 });
  if (KANIT) await page.screenshot({ path: `${KANIT}/zorunlu-renkler-${bilgi.project.name}.png` });
});
