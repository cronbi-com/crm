import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { acilirdanSec } from '../hareketYardimci';
import { BASLIK_BEKLEME, yatayTasma } from '../yardimci';
import { kaynagiAc } from './akisYardimci';
import { cek, dugme, kartFotografi, saklananFotograflar, soru } from './kartYardimci';

/**
 * Kabul cümlesi: İnternet yokken pencere kilitlenmez ve iş sonradan kendiliğinden gitmez.
 * İki sekme birbirinin hızlı kaydını ve kart fotoğrafını silmez. Yazılanlar sorulmadan silinmez.
 */
test.describe.configure({ timeout: 90_000 });

const HIZLI = '/crm/hizli-kayit';
const INTERNET_YOK = 'İnternet yok. Bağlantı gelince yeniden deneyin.';
/** Pencere bu sürede yanıt vermezse kilitli sayılır. */
const HEMEN = { timeout: 5_000 };

async function ac(page: Page, yol: string, rol = 'ortak') {
  await page.addInitScript((r) => localStorage.setItem('sp-ornek-rol', r), rol);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(yol);
  await expect(page.locator('h1').first()).toBeVisible({ timeout: BASLIK_BEKLEME });
}
/** Sunucuya giden yazma isteklerini sayar. */
function yazmalar(page: Page, yol: string): string[] {
  const giden: string[] = [];
  page.on('request', (istek) => {
    if (istek.method() !== 'GET' && istek.url().includes(yol)) giden.push(istek.url());
  });
  return giden;
}
const kapatVeBak = async (page: Page, ad: string) => {
  await dugme(page, 'Pencereyi kapatın').click();
  await expect(page.getByRole('dialog', { name: ad })).toBeHidden(HEMEN);
};
const adKutusu = (page: Page) => page.getByRole('textbox', { name: 'Ad ve soyad' });

test('internet yokken kişi penceresi hata verir ve kapanır', async ({ page, context }) => {
  await ac(page, '/crm/adaylar/ADY-0001');
  await kaynagiAc(page, 'kisiler');
  await dugme(page, 'Kişi ekleyin').click();
  await adKutusu(page).fill('Ege Kartlı');
  await context.setOffline(true);
  await dugme(page, 'Kişiyi kaydedin').click();
  await expect(page.getByRole('alert').getByText(INTERNET_YOK)).toBeVisible(HEMEN);
  expect(await yatayTasma(page)).toBeNull();
  await kapatVeBak(page, 'Kişi ekleyin');
  // Yazı cihazda durur. Bağlantı gelince kişi kendisi kaydeder.
  await context.setOffline(false);
  await dugme(page, 'Kişi ekleyin').click();
  await expect(adKutusu(page)).toHaveValue('Ege Kartlı');
  await dugme(page, 'Kişiyi kaydedin').click();
  await expect(page.getByText('Ege Kartlı eklendi.')).toBeVisible();
});

test('internet yokken ana kişi penceresi hata verir ve kapanır', async ({ page, context }) => {
  await ac(page, '/crm/adaylar/ADY-0001');
  await kaynagiAc(page, 'kisiler');
  await dugme(page, 'Kişi ekleyin').click();
  await adKutusu(page).fill('Ege Kartlı');
  await page.getByRole('textbox', { name: /Telefon/ }).fill('5559998877');
  await dugme(page, 'Kişiyi kaydedin').click();
  await expect(page.getByText('Ege Kartlı eklendi.')).toBeVisible();
  await dugme(page, 'Kişiyi değiştirin').click();
  await page.getByRole('radio', { name: 'Ege Kartlı' }).click();
  await context.setOffline(true);
  await dugme(page, 'Bu kişiyle devam edin').click();
  await expect(page.getByRole('alert').getByText(INTERNET_YOK)).toBeVisible(HEMEN);
  await kapatVeBak(page, 'En çok kiminle konuştunuz?');
});

test('internet yokken toplu devir hata verir, kapanır ve sonradan kendiliğinden gitmez', async ({
  page,
  context,
}) => {
  await ac(page, '/crm/adaylar', 'sahip');
  await dugme(page, 'Listeyi ayarlayın').click();
  await dugme(page, 'Kayıt seçin').click();
  await dugme(page, 'Listeyi ayarlayın').click();
  await page
    .getByRole('checkbox', { name: /^Seçin: / })
    .first()
    .check();
  await dugme(page, 'Devredin').click();
  const pencere = page.getByRole('dialog', { name: 'Adayları devredin' });
  await pencere.getByRole('combobox', { name: 'Yeni temsilci' }).click();
  await acilirdanSec(page.locator('.ant-select-item-option').nth(1));
  const giden = yazmalar(page, '/crm/toplu-islemler');
  await context.setOffline(true);
  await pencere.getByRole('button', { name: '1 adayı devredin' }).click();
  await expect(pencere.getByRole('alert')).toHaveText(INTERNET_YOK, HEMEN);
  await pencere.getByRole('button', { name: 'Vazgeçin' }).click();
  await expect(pencere).toBeHidden(HEMEN);
  await context.setOffline(false);
  await page.waitForTimeout(2_000);
  expect(giden).toEqual([]);
  await expect(page.getByRole('region', { name: 'Toplu işlemin sonucu' })).toHaveCount(0);
});

test('internet yokken posta kutusu hata verir ve form yeniden açılır', async ({
  page,
  context,
}) => {
  await ac(page, '/crm/ayarlar/baglantilar', 'muhasebe');
  const bolum = page.getByRole('region', { name: 'Şirket e-postanız' });
  await bolum.getByLabel('E-posta parolası').fill('ornek-parola-1');
  const giden = yazmalar(page, '/crm/posta-kutusu');
  await context.setOffline(true);
  await bolum.getByRole('button', { name: 'E-postanızı bağlayın' }).click();
  await expect(bolum.getByRole('alert')).toContainText(INTERNET_YOK, HEMEN);
  await expect(bolum.getByRole('button', { name: 'E-postanızı bağlayın' })).toBeEnabled();
  await context.setOffline(false);
  await page.waitForTimeout(1_500);
  // Parola, bağlantı gelince kullanıcı istemeden gönderilmez.
  expect(giden).toEqual([]);
});

const kartlar = async (page: Page, sayi: number) => {
  for (let sira = 0; sira < sayi; sira += 1) {
    const ad = sira === 0 ? 'Kartın ön yüzünü çekin' : 'Aynı firmadan kart ekleyin';
    await cek(page, ad, await kartFotografi(page, `Kart ${String(sira + 1)}`));
    await soru(page, sira === 0 ? 'Kartın arkası dolu mu?' : `${String(sira + 1)} kart çektiniz`);
  }
};
/** Cihazdaki hızlı kayıtların kişi ve fotoğraf sayısı. Kaydın deponun neresinde durduğuna bakmaz. */
const cihazdakiKartlar = (page: Page) =>
  page.evaluate(() => {
    const [, ham = '{}'] =
      Object.entries(localStorage).find(([ad]) => ad.startsWith('sp:saha:')) ?? [];
    return new Set(ham.match(/"foto":"[^"]+"/g) ?? []).size;
  });
async function ikiSekme(context: BrowserContext) {
  const bir = await context.newPage();
  const iki = await context.newPage();
  await ac(bir, HIZLI);
  await ac(iki, HIZLI);
  return { bir, iki };
}

test('açık duran sekme kapanınca öteki sekmenin beş kartı durur', async ({ context }) => {
  // 1. Birinci sekmede bir numara yazılır ve ekran açık kalır. İkinci sekme aynı kaydı gösterir.
  const { bir, iki } = await ikiSekme(context);
  await bir.getByRole('textbox', { name: /Telefon numarası/ }).pressSequentially('5550102030');
  await iki.reload();
  // Yenilenen sayfa bütün dosyaları yeniden ister. Yavaş makinede ilk çizim 5 saniyeyi aşar.
  await expect(iki.getByRole('textbox', { name: /Telefon numarası/ })).toHaveValue(
    '555 010 20 30',
    { timeout: BASLIK_BEKLEME },
  );
  // 2. İkinci sekmede beş kart çekilir.
  await kartlar(iki, 5);
  await expect.poll(() => cihazdakiKartlar(iki)).toBe(5);
  await iki.waitForTimeout(1_000);
  // 3. Birinci sekme bir şey yazmadan hızlı kaydı kapatır.
  await dugme(bir, 'Hızlı kaydı kapatın').click();
  await expect(bir).toHaveURL(/\/crm\/adaylar$/);
  await bir.waitForTimeout(1_000);
  expect(await cihazdakiKartlar(iki)).toBe(5);
  // 4. Birinci sekme hızlı kaydı yeniden açar.
  await bir.goto(HIZLI);
  await soru(bir, '5 kart çektiniz');
  // 5. İkinci sekme yenilenir. Beş kart ve beş fotoğraf durur.
  await iki.reload();
  await soru(iki, '5 kart çektiniz');
  await expect(iki.getByRole('button', { name: /kartın ön yüzünü büyütün/ })).toHaveCount(5);
  expect(await cihazdakiKartlar(iki)).toBe(5);
  expect(await saklananFotograflar(iki)).toHaveLength(5);
});

test('iki sekmede iki ayrı müşteri yazılır, biri ötekinin kartını silmez', async ({ context }) => {
  const { bir, iki } = await ikiSekme(context);
  await bir.getByRole('textbox', { name: /Telefon numarası/ }).pressSequentially('5550102030');
  await expect
    .poll(() => bir.evaluate(() => JSON.stringify({ ...localStorage })))
    .toMatch(/555 010 20 30/);
  await kartlar(iki, 5);
  // Birinci sekme kendi müşterisini yazmayı sürdürür ve kaydeder.
  await dugme(bir, 'Devam edin').click();
  await adKutusu(bir).fill('Deniz Örnek');
  await dugme(bir, 'Müşteriyi kaydedin').click();
  await soru(bir, 'Ne konuştunuz?');
  await dugme(bir, 'Randevu yok, bitirin').click();
  await soru(bir, 'Kayıt tamam');
  await dugme(bir, 'Hızlı kaydı kapatın').click();
  // Fotoğraf temizliği sayfa açılışında çalışır. Eski fotoğraf da silinmez.
  await iki.evaluate(async () => {
    const depo = await new Promise<IDBDatabase>((coz) => {
      const istek = indexedDB.open('sp-saha');
      istek.onsuccess = () => coz(istek.result);
    });
    const alan = depo.transaction('fotolar', 'readwrite').objectStore('fotolar');
    await new Promise<void>((coz) => {
      const istek = alan.openCursor();
      istek.onsuccess = () => {
        const imlec = istek.result;
        if (!imlec) return coz();
        imlec.update({ ...(imlec.value as object), zaman: Date.now() - 3_600_000 });
        imlec.continue();
      };
    });
    depo.close();
  });
  await bir.reload();
  await bir.waitForTimeout(1_000);
  await iki.reload();
  await soru(iki, '5 kart çektiniz');
  expect(await saklananFotograflar(iki)).toHaveLength(5);
});

test('yeni müşteriye başlarken yazılanlar sorulmadan silinmez', async ({ page }) => {
  await ac(page, HIZLI);
  await page.getByRole('textbox', { name: /Telefon numarası/ }).pressSequentially('5550102030');
  await dugme(page, 'Devam edin').click();
  await adKutusu(page).fill('Deniz Örnek');
  await page.reload();
  await dugme(page, 'Yeni müşteriye başlayın').click();
  const yarim = page.getByRole('group', {
    name: 'Yazdıklarınız kaydedilmedi. Yeni müşteriye başlarsanız silinir.',
  });
  await expect(yarim).toBeVisible(HEMEN);
  expect(await yatayTasma(page)).toBeNull();
  await yarim.getByRole('button', { name: 'Bu kayda devam edin' }).click();
  await expect(dugme(page, 'Yeni müşteriye başlayın')).toBeFocused();
  await expect(adKutusu(page)).toHaveValue('Deniz Örnek');

  await dugme(page, 'Müşteriyi kaydedin').click();
  await soru(page, 'Ne konuştunuz?');
  await dugme(page, 'Başka not yazın').click();
  await page.getByRole('textbox', { name: 'Notunuz' }).fill('Yarın arayın.');
  await page.reload();
  await dugme(page, 'Yeni müşteriye başlayın').click();
  await dugme(page, 'Yazdıklarınızı silin').click();
  await expect(page.getByRole('textbox', { name: /Telefon numarası/ })).toHaveValue('');
});

test('320 pikselde alt menünün yazıları kenara değmez', async ({ page }) => {
  await ac(page, '/crm/adaylar');
  const kutular = await page.locator('[data-kabuk-cubugu="alt"] li, nav li').evaluateAll((ogeler) =>
    ogeler
      .filter((o) => getComputedStyle(o.closest('nav') ?? o).position === 'fixed')
      .flatMap((o) => {
        const yazilar: DOMRect[] = [];
        const gezgin = document.createTreeWalker(o, NodeFilter.SHOW_TEXT);
        for (let dugum = gezgin.nextNode(); dugum; dugum = gezgin.nextNode()) {
          const alan = document.createRange();
          alan.selectNodeContents(dugum);
          yazilar.push(...[...alan.getClientRects()].filter((k) => k.width > 1));
        }
        if (yazilar.length === 0) return [];
        const sol = Math.min(...yazilar.map((k) => k.left));
        const sag = Math.max(...yazilar.map((k) => k.right));
        const satir = new Set(yazilar.map((k) => Math.round(k.top))).size;
        return [{ ad: o.textContent, sol, sag: window.innerWidth - sag, satir }];
      }),
  );
  expect(kutular.length).toBeGreaterThanOrEqual(4);
  for (const { ad, sol, sag, satir } of kutular) {
    expect(satir, `${ad ?? ''} tek satırda`).toBe(1);
    expect(sol, `${ad ?? ''} solda`).toBeGreaterThanOrEqual(4);
    expect(sag, `${ad ?? ''} sağda`).toBeGreaterThanOrEqual(4);
  }
});
