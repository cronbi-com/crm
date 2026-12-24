/*
 * Kabul cümlesi:
 * Murat Bey /yonetim/odemeler ekranında bir ayın bütün ödeme taleplerini görür.
 * Her talepte KDV hariç tutar, KDV, stopaj, ödenecek tutar ve belge durumu ayrı ayrı yazar.
 * Süzgeçler adreste durur. Telefonda yalnız ay seçilir, öteki süzgeçler cümleyle yazılır.
 * Murat Bey bekleyen talepleri bir onay penceresinden sonra topluca onaylar.
 */
import { expect as temelExpect, test, type Locator, type Page } from '@playwright/test';
import { BASLIK_BEKLEME } from '../yardimci';
import {
  GENISLIKLER,
  ILK_GENISLIK,
  ORTAK_ROLLERI,
  anaDugmeSayisi,
  axeDenetle,
  rolSec,
  yerlesimiDenetle,
  type Genislik,
  type OrnekRol,
} from './yonetimYardimci';

/*
 * Paylaşılan geliştirme sunucusu yük altında yavaş açılabilir.
 * Bekleme süreleri bu yüzden uzundur. Denetimlerin kendisi gevşemez.
 */
const expect = temelExpect.configure({ timeout: 20_000 });
test.describe.configure({ timeout: 180_000 });

/** `ac` yardımcısıyla aynı işi yapar. Yalnız ilk açılışta daha uzun bekler. */
async function ac(
  page: Page,
  yol: string,
  { rol = 'sahip', genislik = ILK_GENISLIK }: { rol?: OrnekRol; genislik?: Genislik } = {},
): Promise<void> {
  await page.setViewportSize({ width: genislik.width, height: genislik.height });
  await rolSec(page, rol);
  await page.goto(yol);
  await expect(page.locator('h1')).toHaveCount(1, { timeout: BASLIK_BEKLEME });
}

const EYLUL = '/yonetim/odemeler?ay=2026-09';
const MASAUSTU = GENISLIKLER[GENISLIKLER.length - 1];

/** Açılış hareketi bitmeden erişilebilirlik taraması yapılmaz. */
async function hareketBitsin(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
}

function ana(page: Page): Locator {
  return page.locator('main');
}

/** Telefonda talep kartları, masaüstünde tablonun satırları. */
function satirlar(page: Page): Locator {
  const kartlar = ana(page).getByRole('article');
  const tablo = ana(page).locator('tbody tr.ant-table-row');
  return kartlar.or(tablo);
}

function secimKutusu(page: Page, etiket: string): Locator {
  return ana(page).getByRole('combobox', { name: etiket, exact: true });
}

async function secenekSec(page: Page, etiket: string, secenek: string): Promise<void> {
  await secimKutusu(page, etiket).click();
  const aranan = page.locator(`.ant-select-item-option[title="${secenek}"]:visible`);
  await expect(aranan).toBeVisible();
  // Liste açılırken seçili satıra kayar. Tıklama liste durunca yapılır.
  await hareketBitsin(page);
  await aranan.click();
}

/** Ekim 2026 taleplerini sayfa içinden açar. Sayfa yenilenmez, örnek durum korunur. */
async function ekimTalepleriniAc(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await fetch('/api/v1/ay-kapanisi/2026-10/baslat', { method: 'POST' });
    for (const islem of ['kapat', 'odeme_talebi_ac']) {
      await fetch('/api/v1/yonetim/ay-kapanisi/2026-10', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ islem }),
      });
    }
  });
}

async function ekimeGec(page: Page): Promise<void> {
  await ekimTalepleriniAc(page);
  await secenekSec(page, 'Ay', 'Ekim 2026');
  await expect(page).toHaveURL(/ay=2026-10/);
  await expect(ana(page).getByText(/^Ekim 2026 için \d+ talep var\.$/)).toBeVisible();
}

test.describe('ödeme talepleri 320 piksel', () => {
  test('Eylül 2026 taleplerinde vergi ayrıntısı ayrı ayrı yazar', async ({ page }) => {
    await ac(page, EYLUL);
    await expect(ana(page).getByText(/^Eylül 2026 için \d+ talep var\.$/)).toBeVisible();
    await expect(satirlar(page).first()).toBeVisible();
    const kartlar = await satirlar(page).allInnerTexts();
    expect(kartlar.length).toBeGreaterThan(0);
    // Her kart tutarı, vergiyi, stopajı, ödeme gününü ve belgenin durumunu cümleyle söyler.
    for (const metin of kartlar) {
      expect(metin).toMatch(/Ortağa .+ ₺ ödenecek\./);
      expect(metin).toMatch(/KDV/);
      expect(metin).toMatch(/[Ss]topaj/);
      expect(metin).toMatch(/Belge /);
      expect(metin).toMatch(/Ödeme .+ günü yapılır\./);
    }
    await expect(
      ana(page)
        .getByText(/Stopaj yok\./)
        .first(),
    ).toBeVisible();
    await expect(
      ana(page)
        .getByText(/Stopaj oranını muhasebe belirleyecek\./)
        .first(),
    ).toBeVisible();
    await yerlesimiDenetle(page);
  });

  test('ay seçilmezse Ekim 2026 için talepler henüz açılmadı', async ({ page }) => {
    await ac(page, '/yonetim/odemeler');
    await expect(
      ana(page).getByText('Ekim 2026 için ödeme talepleri henüz açılmadı. Önce ayı kapatın.'),
    ).toBeVisible();
    await expect(ana(page).getByRole('link', { name: 'Ay kapanışını açın' })).toHaveAttribute(
      'href',
      '/yonetim/ay-kapanisi/2026-10',
    );
    await expect(
      secimKutusu(page, 'Ay').locator('xpath=ancestor::*[contains(@class,"ant-select")][1]'),
    ).toContainText('Ekim 2026');
    await yerlesimiDenetle(page);
  });

  test('1440: Durum süzgeci adrese yazılır, geri tuşu önceki listeye döner', async ({ page }) => {
    await ac(page, EYLUL, { genislik: MASAUSTU });
    await expect(satirlar(page).first()).toBeVisible();
    const ilkSayi = await satirlar(page).count();
    await secenekSec(page, 'Durum', 'Onay bekliyor');
    await expect(page).toHaveURL(/durum=bekliyor/);
    await expect(page).toHaveURL(/ay=2026-09/);
    await expect(ana(page).getByRole('button', { name: 'Süzgeçleri temizleyin' })).toBeVisible();
    await page.goBack();
    await expect(page).not.toHaveURL(/durum=/);
    await expect(satirlar(page)).toHaveCount(ilkSayi);
    await expect(ana(page).getByText('Onay bekliyor', { exact: true })).toHaveCount(0);
  });

  test('320: paylaşılan adresin süzgeçleri telefonda da uygulanır', async ({ page }) => {
    await ac(page, '/yonetim/odemeler?ay=2026-09&durum=odendi&belge=geldi');
    await expect(satirlar(page).first()).toBeVisible();
    for (const metin of await satirlar(page).allInnerTexts()) {
      expect(metin).toContain('Ödendi');
      expect(metin).toContain('Belge geldi');
    }
  });

  test('1440: paylaşılan adres aynı süzgeçlerle açılır', async ({ page }) => {
    await ac(page, '/yonetim/odemeler?ay=2026-09&durum=odendi&belge=geldi', { genislik: MASAUSTU });
    const kutu = (etiket: string) =>
      secimKutusu(page, etiket).locator('xpath=ancestor::*[contains(@class,"ant-select")][1]');
    await expect(kutu('Ay')).toContainText('Eylül 2026');
    await expect(kutu('Durum')).toContainText('Ödendi');
    await expect(kutu('Belge')).toContainText('Belge geldi');
    await expect(satirlar(page).first()).toBeVisible();
    const sayi = await satirlar(page).count();
    expect(sayi, 'süzgece uyan satır olmalı').toBeGreaterThan(0);
    for (let i = 0; i < sayi; i += 1) {
      await expect(satirlar(page).nth(i)).toContainText('Belge geldi');
    }
  });

  test('Sahip bekleyen talepleri onay penceresinden sonra topluca onaylar', async ({ page }) => {
    await ac(page, EYLUL);
    await expect(satirlar(page).first()).toBeVisible();
    await ekimeGec(page);
    const dugme = ana(page).getByRole('button', { name: 'Bekleyen talepleri onaylayın' });
    await expect(dugme).toBeVisible();
    expect(await anaDugmeSayisi(page)).toBe(1);
    const bekleyenCumlesi = ana(page).getByText(/^\d+ talep onay bekliyor\.$/);
    const bekleyenMetni = await bekleyenCumlesi.textContent();

    await dugme.click();
    const pencere = page.getByRole('dialog', { name: 'Bekleyen talepleri onaylıyor musunuz?' });
    await expect(pencere).toBeVisible();
    await expect(pencere).toContainText('Bu işlem geri alınamaz.');
    await pencere.getByRole('button', { name: 'Vazgeçin' }).click();
    await expect(pencere).toBeHidden();
    await expect(dugme).toBeFocused();
    await expect(bekleyenCumlesi).toHaveText(bekleyenMetni ?? '');

    await dugme.click();
    await expect(pencere).toBeVisible();
    await pencere.getByRole('button', { name: 'Talepleri onaylayın' }).click();
    await expect(pencere).toBeHidden();
    await expect(
      ana(page)
        .getByRole('status')
        .filter({ hasText: /^\d+ talep onaylandı\. Toplam .+ ₺ ödenecek\.$/ }),
    ).toBeVisible();
    await expect(ana(page).getByText('Onay bekleyen talep yok.')).toBeVisible();
    await expect(dugme).toHaveCount(0);
    expect(await anaDugmeSayisi(page)).toBe(0);
  });
});

test.describe('ödeme talepleri bütün genişlikler', () => {
  for (const genislik of GENISLIKLER) {
    test(`${genislik.ad} genişliğinde yerleşim bozulmaz`, async ({ page }) => {
      await ac(page, EYLUL, { genislik });
      await expect(satirlar(page).first()).toBeVisible();
      await yerlesimiDenetle(page);
      if (genislik.width >= 1024) {
        const bolge = ana(page).getByRole('region', { name: /ödeme talepleri tablosu$/ });
        await expect(bolge.locator('table')).toBeVisible();
        const tasma = await bolge.evaluate((el) => getComputedStyle(el).overflowX);
        expect(['auto', 'scroll']).toContain(tasma);
        const bolunen = await bolge.evaluate((el) => {
          const sorunlu: string[] = [];
          for (const th of Array.from(el.querySelectorAll('th'))) {
            const metin = th.textContent ?? '';
            const dugum = Array.from(th.querySelectorAll('*'))
              .concat(th)
              .flatMap((e) => Array.from(e.childNodes))
              .find((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim());
            if (!dugum) continue;
            let konum = 0;
            for (const kelime of metin.split(' ')) {
              const bas = (dugum.textContent ?? '').indexOf(kelime, konum);
              if (bas < 0) continue;
              const aralik = document.createRange();
              aralik.setStart(dugum, bas);
              aralik.setEnd(dugum, bas + kelime.length);
              const satirlar = new Set(
                Array.from(aralik.getClientRects()).map((r) => Math.round(r.top)),
              );
              if (satirlar.size > 1) sorunlu.push(kelime);
              konum = bas + kelime.length;
            }
          }
          return sorunlu;
        });
        expect(bolunen, 'başlık kelimeleri bölünmemeli').toEqual([]);
      } else {
        await expect(ana(page).locator('table')).toHaveCount(0);
      }
    });
  }
});

test.describe('ödeme talepleri roller', () => {
  for (const rol of ['muhasebe', 'operasyon'] as const) {
    test(`${rol} listeyi görür, onay düğmesini görmez`, async ({ page }) => {
      await ac(page, EYLUL, { rol });
      await expect(satirlar(page).first()).toBeVisible();
      await expect(
        ana(page).getByRole('button', { name: 'Bekleyen talepleri onaylayın' }),
      ).toHaveCount(0);
      expect(await anaDugmeSayisi(page)).toBe(0);
    });
  }

  for (const rol of ORTAK_ROLLERI) {
    test(`${rol} yetki yok ekranına gider`, async ({ page }) => {
      await ac(page, EYLUL, { rol });
      await expect(page).toHaveURL(/\/yetki-yok$/);
    });
  }
});

test.describe('ödeme talepleri erişilebilirlik', () => {
  for (const genislik of [ILK_GENISLIK, MASAUSTU]) {
    test(`${genislik.ad} genişliğinde axe ihlali yok, pencere ve seçim açıkken de`, async ({
      page,
    }) => {
      await ac(page, EYLUL, { genislik });
      await expect(satirlar(page).first()).toBeVisible();
      await axeDenetle(page);
      await ekimeGec(page);
      if (genislik.width >= 1024) {
        // Masaüstünde toplu onay tablodan satır seçilerek yapılır.
        await ana(page).getByRole('table').getByRole('checkbox').nth(1).click();
        await ana(page).getByRole('button', { name: 'Seçilen talepleri onaylayın' }).click();
      } else {
        await ana(page).getByRole('button', { name: 'Bekleyen talepleri onaylayın' }).click();
      }
      await expect(page.getByRole('dialog')).toBeVisible();
      await hareketBitsin(page);
      await axeDenetle(page);
      await page.getByRole('dialog').getByRole('button', { name: 'Vazgeçin' }).click();
      await expect(page.getByRole('dialog')).toBeHidden();
      await secimKutusu(page, genislik.width >= 1024 ? 'Durum' : 'Ay').click();
      await expect(page.locator('.ant-select-item-option:visible').first()).toBeVisible();
      await hareketBitsin(page);
      await axeDenetle(page);
    });
  }

  test('1440: klavyeyle Durum süzgeci seçilir ve adres değişir', async ({ page }) => {
    await ac(page, EYLUL, { genislik: MASAUSTU });
    await expect(satirlar(page).first()).toBeVisible();
    const kutu = secimKutusu(page, 'Durum');
    let bulundu = false;
    for (let i = 0; i < 60 && !bulundu; i += 1) {
      await page.keyboard.press('Tab');
      bulundu = await kutu.evaluate((el) => el === document.activeElement);
    }
    expect(bulundu, 'Tab Durum süzgecine ulaşmalı').toBe(true);
    await page.keyboard.press('ArrowDown');
    await expect(kutu).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/durum=/);
  });
});
