/**
 * Kabul cümlesi: Sistem yöneticisi "Yapay zekâ" ekranında sağlayıcıları, sırasını ve anahtarlarını
 * yönetir. Ekran 320 × 480 pikselde fareyle, dokunmayla ve klavyeyle çalışır. Başka kullanıcı
 * ekranı açamaz ve menüde görmez. Anahtarın değeri ekranda, adreste ve tarayıcı deposunda kalmaz.
 *
 * Sınananlar:
 * - Yetki: menü öğesi ve sayfa yalnız sistem yöneticisine açılır.
 * - 320 × 480: cevap cümlesi ve ana düğme sabit çubukların arasına sığar. Taşma, küçük metin ve
 *   küçük dokunma hedefi yoktur.
 * - Fare, dokunma ve klavye akışları: sıra, anahtar ekleme, deneme, kapatma, silme ve seçim listesi.
 * - Klavye odağı çevreleyen halka çizmez. Çekmece kapanınca odak onu açan düğmeye döner.
 * - İki tema: karanlık temada hiçbir yüzey açık kalmaz. axe iki temada ciddi ihlal bulmaz.
 * Örnek API durumu sayfa belleğindedir. Sayfa yenilenince örnek veri başa döner.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { GOSTERGE_YOK_SORUNU, odakDegerlendir } from '../../src/tasarim/odak/degerlendir';
import { hareketBitsin } from '../hareketYardimci';
import { kucukHedefleriBul, kucukMetinleriBul, yatayTasma } from '../yardimci';
import { erkenEscapeDene } from './cekmeceYardimci';
import { durulmayiBekle } from './hareketOlcer';
import { KARANLIK_YUZEY_SINIRI, yuzeyleriOrnekle } from './temaYardimci';
import { ac, axeDenetle, GENISLIKLER, type Genislik, type OrnekRol } from './yonetimYardimci';

const YOL = '/crm/ayarlar/yapay-zeka';
/** iPhone 4 ekranı. Ekran önce bu boyutta kabul edilir. */
const KUCUK: Genislik = { ad: '320', width: 320, height: 480 } as unknown as Genislik;
const MASAUSTU = GENISLIKLER.find((g) => g.ad === 'masaustu') as Genislik;
/** Örnek değer. Gerçek bir anahtar değildir. */
const ORNEK_DEGER = 'ornek-deger-abcd-9876';

type Tema = 'light' | 'dark';

/** Safari Tab ile düğmelere yalnız Alt+Tab basılınca gider. */
function sekmeTusu(tarayici: string, geri = false): string {
  const tus = geri ? 'Shift+Tab' : 'Tab';
  return tarayici === 'webkit' ? `Alt+${tus}` : tus;
}

/** Sayfayı açar. `yonetici` doğruysa örnek API kullanıcıyı sistem yöneticisi sayar. */
async function ekraniAc(
  page: Page,
  {
    genislik = KUCUK,
    yonetici = true,
    rol = 'sahip',
    tema = 'light',
    yol = YOL,
  }: { genislik?: Genislik; yonetici?: boolean; rol?: OrnekRol; tema?: Tema; yol?: string } = {},
): Promise<void> {
  await page.emulateMedia({ colorScheme: tema });
  await page.addInitScript((secili) => {
    try {
      if (secili) window.localStorage.setItem('sp-ornek-sistem-yoneticisi', '1');
      else window.localStorage.removeItem('sp-ornek-sistem-yoneticisi');
    } catch {
      // Depo kapalıysa örnek API kullanıcıyı sistem yöneticisi saymaz.
    }
  }, yonetici);
  await ac(page, yol, { rol, genislik });
}

async function hazirBekle(page: Page): Promise<void> {
  await expect(page.locator('[data-genel-cumle]')).toHaveText('Yapay zekâ kullanıma hazır.', {
    timeout: 20_000,
  });
  await page.evaluate(() => document.fonts.ready);
}

const saglayici = (page: Page, kod: string): Locator => page.locator(`[data-saglayici="${kod}"]`);
const anahtar = (page: Page, kimlik: string): Locator => page.locator(`[data-anahtar="${kimlik}"]`);
const sira = (page: Page) =>
  page.getByRole('list', { name: 'Sağlayıcılar, öncelik sırasıyla' }).locator('> li h3');

/** Sağlayıcının anahtarlarını ve modellerini açar. Telefonda bu bölüm kapalı başlar. */
async function ayrintiyiAc(page: Page, kod: string): Promise<void> {
  const dugme = saglayici(page, kod).locator('button[aria-expanded]');
  if ((await dugme.getAttribute('aria-expanded')) === 'false') await dugme.click();
  await expect(dugme).toHaveAttribute('aria-expanded', 'true');
}

/**
 * Kaydedilen formun çekmecesi kapandı mı? Önce kaydın sonucu görünür, sonra kapanış hareketi biter.
 * Ekran kartı olmayan yavaş makinede tek kare saniyeler sürebilir. O süre çekmecenin kusuru değildir.
 */
async function kaydedipKapansin(page: Page, cekmece: Locator, sonuc: Locator): Promise<void> {
  await expect(sonuc).toBeVisible();
  await hareketBitsin(page);
  await expect(cekmece).toBeHidden();
}

/** Odaklı öğenin stili. Bileşik antd denetiminde gösterge dıştaki kabuktadır. */
async function odakSorunlari(page: Page): Promise<string[]> {
  const olcum = await page.evaluate(() => {
    const kabukDeseni =
      /(^|\s)ant-(input-affix-wrapper|input-number|picker|select|checkbox-wrapper)(\s|$)/;
    const stilOku = (oge: Element) => {
      const stil = getComputedStyle(oge);
      return {
        etiket: `${oge.tagName.toLowerCase()}.${String(oge.className)}`.slice(0, 80),
        outlineStyle: stil.outlineStyle,
        outlineWidth: stil.outlineWidth,
        boxShadow: stil.boxShadow,
      };
    };
    const etkin = document.activeElement;
    if (!etkin || etkin === document.body) return null;
    const adaylar = [stilOku(etkin)];
    let ata = etkin.parentElement;
    for (let adim = 0; ata && adim < 4; adim += 1, ata = ata.parentElement) {
      if (kabukDeseni.test(String(ata.className))) adaylar.push(stilOku(ata));
    }
    return {
      adaylar,
      klavyeModu: document.documentElement.getAttribute('data-klavye') === 'acik',
      forcedColors: matchMedia('(forced-colors: active)').matches,
    };
  });
  if (!olcum) return ['Odak hiçbir öğede değil.'];
  const sonuclar = olcum.adaylar.map((stil) => ({
    stil,
    sonuc: odakDegerlendir({
      ...stil,
      forcedColors: olcum.forcedColors,
      klavyeModu: olcum.klavyeModu,
    }),
  }));
  const halkalar = sonuclar.flatMap(({ stil, sonuc }) =>
    sonuc.sorunlar.filter((s) => s !== GOSTERGE_YOK_SORUNU).map((s) => `${stil.etiket}: ${s}`),
  );
  const gostergeVar = sonuclar.some(({ sonuc }) => sonuc.gecti);
  return gostergeVar ? halkalar : [...halkalar, `${olcum.adaylar[0]?.etiket}: gösterge yok`];
}

test.describe('Yapay zekâ ayarı: yetki', () => {
  test('işletme sahibi menüde öğeyi görmez ve sayfada sunucunun cümlesini görür', async ({
    page,
  }) => {
    await ekraniAc(page, { genislik: MASAUSTU, yonetici: false });
    await expect(page.getByText('Bu ekranı yalnız sistem yöneticisi açabilir.')).toBeVisible();
    await expect(page.locator('h1')).toHaveText('Yapay zekâ');
    await expect(page.locator('[data-saglayici]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Anahtar ekleyin', exact: true })).toHaveCount(0);
    const menu = page.getByRole('navigation', { name: 'Ana menü' });
    await expect(menu.getByRole('link', { name: 'Hesap bağlantıları' })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Yapay zekâ' })).toHaveCount(0);
  });

  test('ortak 320 pikselde "Daha fazla" listesinde öğeyi görmez', async ({ page }) => {
    await ekraniAc(page, { yonetici: false, rol: 'ortak' });
    await expect(page.getByText('Bu ekranı yalnız sistem yöneticisi açabilir.')).toBeVisible();
    await page.getByRole('button', { name: 'Daha fazla' }).click();
    const cekmece = page.getByRole('navigation', { name: 'Diğer sayfalar' });
    await expect(cekmece.getByRole('link', { name: 'Adaylar' })).toBeVisible();
    await expect(cekmece.getByRole('link', { name: 'Yapay zekâ' })).toHaveCount(0);
    expect(await yatayTasma(page)).toBeNull();
    await axeDenetle(page);
  });

  test('sistem yöneticisi sayfayı “Ayarlar” içinden fareyle açar', async ({ page }) => {
    await ekraniAc(page, { genislik: MASAUSTU, yol: '/crm/adaylar' });
    await page
      .getByRole('navigation', { name: 'Ana menü' })
      .getByRole('link', { name: 'Ayarlar', exact: true })
      .click();
    const genel = page.getByRole('region', { name: 'Genel ayarlar' });
    await genel.getByRole('link', { name: /^Yapay zekâ/ }).click({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/crm\/ayarlar\/yapay-zeka$/);
    await hazirBekle(page);
  });
});

test.describe('Yapay zekâ ayarı: 320 × 480', () => {
  test('cevap cümlesi ve ana düğme sabit çubukların arasına sığar', async ({ page }) => {
    await ekraniAc(page);
    await hazirBekle(page);
    const olcu = () =>
      page.evaluate(() => {
        const kutu = (secici: string) => {
          const k = document.querySelector(secici)?.getBoundingClientRect();
          return k ? { ust: k.top, alt: k.bottom } : null;
        };
        return {
          ustCubuk: kutu('header'),
          altCubuk: kutu('nav[aria-label="Ana sekmeler"]'),
          serit: kutu('[data-yuva="ornek-veri-seridi"]'),
          cumle: kutu('[data-genel-cumle]'),
          dugme: kutu('main [data-katalog="ana-dugme"]'),
          pencere: window.innerHeight,
        };
      });
    // Sayfa açılınca: cevap cümlesi kaydırmadan, alt çubuğun üstünde görünür.
    const ilk = await olcu();
    expect(ilk.pencere).toBe(480);
    expect(ilk.cumle?.alt ?? 999, 'cümle alt çubuğun üstünde biter').toBeLessThanOrEqual(
      ilk.altCubuk?.ust ?? 0,
    );
    // Örnek veri şeridi kayınca üst çubuk yapışır. Gerçek sunucuda şerit hiç yoktur.
    // Bu durumda cümle ve ana düğme birlikte, iki sabit çubuğun arasında görünür.
    await page.evaluate(() => {
      const serit = document.querySelector('[data-yuva="ornek-veri-seridi"]');
      window.scrollTo(0, (serit?.getBoundingClientRect().bottom ?? 0) + window.scrollY + 8);
    });
    const sonra = await olcu();
    const serbestUst = sonra.ustCubuk?.alt ?? 999;
    const serbestAlt = sonra.altCubuk?.ust ?? 0;
    expect(sonra.cumle?.ust ?? 0, 'cümle üst çubuğun altında başlar').toBeGreaterThanOrEqual(
      serbestUst,
    );
    expect(sonra.dugme?.alt ?? 999, 'ana düğme alt çubuğun üstünde biter').toBeLessThanOrEqual(
      serbestAlt,
    );
    // Sabit çubuklar ekranın yarısından azını kaplar.
    const sabit = serbestUst + (sonra.pencere - serbestAlt);
    expect(sabit, 'sabit çubukların toplam yüksekliği').toBeLessThan(240);
    expect(await page.locator('main [data-katalog="ana-dugme"]:visible').count()).toBe(1);
  });

  for (const tema of ['light', 'dark'] as const) {
    test(`bütün bölümler açıkken taşma, küçük metin ve küçük hedef yoktur (${tema})`, async ({
      page,
    }) => {
      await ekraniAc(page, { tema });
      await hazirBekle(page);
      for (const kod of ['anthropic', 'openai', 'gemini']) await ayrintiyiAc(page, kod);
      await page.getByRole('button', { name: 'Kullanım satırlarını gösterin' }).click();
      await expect(page.getByRole('list', { name: 'Kullanım satırları' })).toBeVisible();
      await durulmayiBekle(page);
      expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
      expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
      expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
      await axeDenetle(page);
    });
  }

  test('telefonda ayrıntı kapalı başlar ve kapalı bölüm odak almaz', async ({ page }) => {
    await ekraniAc(page);
    await hazirBekle(page);
    const dugme = saglayici(page, 'anthropic').locator('button[aria-expanded]');
    await expect(dugme).toHaveAttribute('aria-expanded', 'false');
    await expect(anahtar(page, 'yz-0a1b2c3d4e5f')).toBeHidden();
    await dugme.click();
    await expect(anahtar(page, 'yz-0a1b2c3d4e5f')).toBeVisible();
    await expect(anahtar(page, 'yz-0a1b2c3d4e5f').getByText('•••• 1111')).toBeVisible();
    await dugme.click();
    await expect(anahtar(page, 'yz-0a1b2c3d4e5f')).toBeHidden();
  });
});

test.describe('Yapay zekâ ayarı: dokunma (320 × 480)', () => {
  test.use({ hasTouch: true });

  test('dokunmayla sırayı değiştirir, anahtarı dener, kapatmaktan vazgeçer ve siler', async ({
    page,
  }) => {
    await ekraniAc(page);
    await hazirBekle(page);
    await expect(sira(page)).toHaveText([
      'Claude (Anthropic)',
      'ChatGPT (OpenAI)',
      'Gemini (Google)',
    ]);

    // Sıra: sürükleme yoktur, düğmeye dokunmak yeter.
    await page.getByRole('button', { name: 'ChatGPT (OpenAI) sağlayıcısını yukarı taşıyın' }).tap();
    await expect(sira(page)).toHaveText([
      'ChatGPT (OpenAI)',
      'Claude (Anthropic)',
      'Gemini (Google)',
    ]);
    await expect(saglayici(page, 'openai').getByText('Birincil')).toBeVisible();
    await expect(
      saglayici(page, 'openai').getByText(
        'Sırayı değiştirdiniz. Sistem önce ChatGPT (OpenAI) sağlayıcısını kullanır.',
      ),
    ).toBeVisible();
    await expect(saglayici(page, 'anthropic').getByText('Birincil')).toHaveCount(0);

    // Deneme: sonuç cümlesini sunucu yazar.
    await saglayici(page, 'openai').locator('button[aria-expanded]').tap();
    const eski = anahtar(page, 'yz-3d4e5f6a7b8c');
    await eski.getByRole('button', { name: '“Eski anahtar” anahtarını şimdi deneyin' }).tap();
    await expect(eski.getByRole('alert')).toHaveText('Sağlayıcı bu anahtarı kabul etmedi.');

    // Yeniden açma: tükenen anahtar hazır olur.
    const ekip = anahtar(page, 'yz-2c3d4e5f6a7b');
    await ekip.getByRole('button', { name: '“Ekip anahtarı” anahtarını yeniden açın' }).tap();
    await expect(ekip.getByText('“Ekip anahtarı” anahtarını yeniden açtınız.')).toBeVisible();
    await expect(ekip.getByText('Bu anahtar kullanıma hazır.')).toBeVisible();
    await expect(ekip).toHaveAttribute('data-durum', 'hazir');

    // Kapatma onay ister. Vazgeçince anahtar açık kalır.
    const salter = ekip.getByRole('switch', { name: '“Ekip anahtarı” açık' });
    await salter.tap();
    await expect(
      ekip.getByText('“Ekip anahtarı” anahtarını kapatmak istiyor musunuz?'),
    ).toBeVisible();
    await ekip.getByRole('button', { name: 'Vazgeçin' }).tap();
    await expect(salter).toBeChecked();

    // Silme onay ister ve ne olacağını söyler.
    await eski.getByRole('button', { name: '“Eski anahtar” anahtarını silin' }).tap();
    await expect(
      eski.getByText('Sistem bu anahtarı bir daha kullanamaz. Silinen anahtar geri gelmez.'),
    ).toBeVisible();
    await eski.getByRole('button', { name: 'Anahtarı silin' }).tap();
    await expect(eski).toHaveCount(0);
    await expect(
      saglayici(page, 'openai').getByText('“Eski anahtar” anahtarını sildiniz.'),
    ).toBeVisible();
    expect(await yatayTasma(page)).toBeNull();
  });

  test('dokunmayla ana şalteri kapatır ve yeniden açar', async ({ page }) => {
    await ekraniAc(page);
    await hazirBekle(page);
    const salter = page.getByRole('switch', { name: 'Yapay zekâ açık' });
    await salter.tap();
    await expect(page.getByText('Yapay zekâyı kapatmak istiyor musunuz?')).toBeVisible();
    await expect(salter).toBeChecked();
    await page.getByRole('button', { name: 'Yapay zekâyı kapatın' }).tap();
    await expect(page.locator('[data-genel-cumle]')).toHaveText('Bu sitede yapay zekâ kapalı.');
    await expect(salter).not.toBeChecked();
    await expect(page.getByText('Yapay zekâyı kapattınız.')).toBeVisible();
    await salter.tap();
    await expect(page.locator('[data-genel-cumle]')).toHaveText('Yapay zekâ kullanıma hazır.');
  });

  test('Frappe ekranındaki anahtar salt okunurdur', async ({ page }) => {
    await ekraniAc(page);
    await hazirBekle(page);
    await saglayici(page, 'anthropic').locator('button[aria-expanded]').tap();
    const frappe = anahtar(page, 'flow:anthropic');
    await expect(frappe.getByText('Salt okunur')).toBeVisible();
    await expect(frappe.getByText('Bu anahtar sistem yönetimi ekranında durur.')).toBeVisible();
    await expect(frappe.getByRole('button', { name: /silin/ })).toHaveCount(0);
    await expect(frappe.getByRole('button', { name: /Değeri değiştirin/ })).toHaveCount(0);
    await expect(frappe.getByRole('switch')).toHaveCount(0);
    await frappe.getByRole('button', { name: /şimdi deneyin/ }).tap();
    await expect(
      frappe.getByText('Anahtar çalışıyor. Sağlayıcı deneme isteğini yanıtladı.'),
    ).toBeVisible();
  });
});

test.describe('Yapay zekâ ayarı: klavye', () => {
  for (const genislik of [KUCUK, MASAUSTU]) {
    test(`klavyeyle anahtar ekler, değer hiçbir yerde kalmaz (${genislik.ad})`, async ({
      page,
      browserName,
    }) => {
      const adresler: string[] = [];
      const govdeler: string[] = [];
      page.on('request', (istek) => {
        adresler.push(istek.url());
        govdeler.push(istek.postData() ?? '');
      });
      await ekraniAc(page, { genislik });
      await hazirBekle(page);
      const ekle = page.getByRole('button', { name: 'Anahtar ekleyin', exact: true });
      await ekle.focus();
      // Odak göstergesi yalnız klavyeyle açılır. Tab ve Shift+Tab aynı düğmeye geri getirir.
      await page.keyboard.press(sekmeTusu(browserName));
      await page.keyboard.press(sekmeTusu(browserName, true));
      await expect(ekle).toBeFocused();
      expect(await odakSorunlari(page), 'odak çevreleyen halka çizmez').toEqual([]);
      await page.keyboard.press('Enter');
      const cekmece = page.getByRole('dialog');
      await expect(cekmece).toBeVisible();
      await durulmayiBekle(page);

      // Markalı seçim: ok tuşu listeyi açar, oklar gezer, Enter seçer. Tarayıcının listesi açılmaz.
      const secim = cekmece.getByRole('combobox', {
        name: 'Hangi sağlayıcıya anahtar ekliyorsunuz?',
      });
      await secim.focus();
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('.ant-select-dropdown:visible')).toBeVisible();
      expect(await page.locator('select').count(), 'yerel seçim kutusu yoktur').toBe(0);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
      await expect(cekmece.locator('.ant-select')).toContainText('ChatGPT (OpenAI)');
      expect(await odakSorunlari(page), 'seçim kutusunda halka yoktur').toEqual([]);

      await page.keyboard.press(sekmeTusu(browserName));
      await expect(cekmece.getByLabel('Anahtarın adı')).toBeFocused();
      await page.keyboard.type('Klavye anahtarı');
      await page.keyboard.press(sekmeTusu(browserName));
      const kutu = cekmece.getByLabel('Anahtarın değeri');
      await expect(kutu).toBeFocused();
      await expect(kutu).toHaveAttribute('type', 'password');
      expect(await odakSorunlari(page), 'parola kutusunda halka yoktur').toEqual([]);
      await page.keyboard.type(ORNEK_DEGER);
      await page.keyboard.press('Enter');

      await kaydedipKapansin(
        page,
        cekmece,
        saglayici(page, 'openai').getByText('“Klavye anahtarı” anahtarını eklediniz.'),
      );
      // Çekmece kapanınca odak onu açan düğmeye döner.
      await expect(ekle).toBeFocused();

      // Değer yalnız tek isteğin gövdesinde gitti. Adreste, ekranda ve depoda yoktur.
      expect(govdeler.filter((g) => g.includes(ORNEK_DEGER))).toHaveLength(1);
      expect(adresler.join(' ')).not.toContain(ORNEK_DEGER);
      const izler = await page.evaluate(() => ({
        govde: document.documentElement.outerHTML,
        kutular: Array.from(document.querySelectorAll('input, textarea')).map(
          (k) => (k as HTMLInputElement).value,
        ),
        yerel: JSON.stringify({ ...window.localStorage }),
        oturum: JSON.stringify({ ...window.sessionStorage }),
        adres: window.location.href,
        cerez: document.cookie,
      }));
      expect(JSON.stringify(izler)).not.toContain(ORNEK_DEGER);
      await ayrintiyiAc(page, 'openai');
      await expect(saglayici(page, 'openai').getByText('•••• 9876')).toBeVisible();
    });
  }

  test('klavyeyle sırayı değiştirir, odak taşınan sağlayıcıda kalır', async ({
    page,
    browserName,
  }) => {
    await ekraniAc(page, { genislik: MASAUSTU });
    await hazirBekle(page);
    const asagi = page.getByRole('button', {
      name: 'Claude (Anthropic) sağlayıcısını aşağı taşıyın',
    });
    await asagi.focus();
    await page.keyboard.press(sekmeTusu(browserName, true));
    await page.keyboard.press(sekmeTusu(browserName));
    await expect(asagi).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sira(page)).toHaveText([
      'ChatGPT (OpenAI)',
      'Claude (Anthropic)',
      'Gemini (Google)',
    ]);
    await expect(asagi).toBeFocused();
    expect(await odakSorunlari(page)).toEqual([]);
    await page.keyboard.press('Enter');
    await expect(sira(page)).toHaveText([
      'ChatGPT (OpenAI)',
      'Gemini (Google)',
      'Claude (Anthropic)',
    ]);
    // En alta gelen sağlayıcının aşağı düğmesi kapanır. Odak aynı sağlayıcının yukarı düğmesine geçer.
    await expect(
      page.getByRole('button', { name: 'Claude (Anthropic) sağlayıcısını yukarı taşıyın' }),
    ).toBeFocused();
    await expect(asagi).toBeDisabled();
    await expect(saglayici(page, 'anthropic').locator('[data-oncelik]')).toHaveText(
      'Bu sağlayıcı 3. sırada.',
    );
  });

  test('Escape onaydan vazgeçer ve çekmeceyi kapatır, odak geri döner', async ({
    page,
    browserName,
  }) => {
    await ekraniAc(page, { genislik: MASAUSTU });
    await hazirBekle(page);
    await ayrintiyiAc(page, 'openai');
    const sil = page.getByRole('button', { name: '“Eski anahtar” anahtarını silin' });
    await sil.focus();
    await page.keyboard.press(sekmeTusu(browserName, true));
    await page.keyboard.press(sekmeTusu(browserName));
    await page.keyboard.press('Enter');
    const vazgec = anahtar(page, 'yz-3d4e5f6a7b8c').getByRole('button', { name: 'Vazgeçin' });
    await expect(vazgec).toBeFocused();
    expect(await odakSorunlari(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(vazgec).toHaveCount(0);
    await expect(sil).toBeFocused();
    await expect(anahtar(page, 'yz-3d4e5f6a7b8c')).toBeVisible();

    const degistir = page.getByRole('button', {
      name: 'Değeri değiştirin, “Eski anahtar”',
    });
    await degistir.focus();
    await page.keyboard.press('Enter');
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    await expect(cekmece.getByText(/Eski değer görünmez. Yeni değeri baştan yazın./)).toBeVisible();
    // Çekmecenin açılışı bitince odak çekmecededir. Escape o zaman odağı açan düğmeye döndürür.
    await durulmayiBekle(page);
    await page.keyboard.press('Escape');
    await hareketBitsin(page);
    await expect(cekmece).toBeHidden();
    await expect(degistir).toBeFocused();
  });

  for (const [ad, genislik, hareket] of [
    ['320 × 480', KUCUK, 'bottom'],
    ['masaüstü', MASAUSTU, 'right'],
  ] as const) {
    for (const azHareket of [false, true]) {
      test(`${ad}: Escape açılış hareketi bitmeden basılırsa odak açan düğmeye döner${
        azHareket ? ' (az hareket)' : ''
      }`, async ({ page }) => {
        await ekraniAc(page, { genislik });
        if (azHareket) await page.emulateMedia({ reducedMotion: 'reduce' });
        await hazirBekle(page);
        await ayrintiyiAc(page, 'openai');
        await erkenEscapeDene(
          page,
          page.getByRole('button', { name: 'Değeri değiştirin, “Eski anahtar”' }),
          azHareket ? null : hareket,
        );
      });
    }
  }

  test('klavyeyle anahtarı siler, odak sonuç cümlesine gider', async ({ page, browserName }) => {
    await ekraniAc(page, { genislik: MASAUSTU });
    await hazirBekle(page);
    await ayrintiyiAc(page, 'openai');
    const sil = page.getByRole('button', { name: '“Eski anahtar” anahtarını silin' });
    await sil.focus();
    await page.keyboard.press(sekmeTusu(browserName, true));
    await page.keyboard.press(sekmeTusu(browserName));
    await page.keyboard.press('Enter');
    const satir = anahtar(page, 'yz-3d4e5f6a7b8c');
    await expect(satir.getByRole('button', { name: 'Vazgeçin' })).toBeFocused();
    await page.keyboard.press(sekmeTusu(browserName, true));
    await expect(satir.getByRole('button', { name: 'Anahtarı silin' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(satir).toHaveCount(0);
    // Silinen anahtarın düğmesi ekrandan kalktı. Odak kaybolmaz, sonuç cümlesine gider.
    const sonuc = page.locator('[data-islem-sonucu="saglayici:openai"]');
    await expect(sonuc).toHaveText('“Eski anahtar” anahtarını sildiniz.');
    await expect(sonuc).toBeFocused();
    expect(await odakSorunlari(page)).toEqual([]);
  });

  test('klavyeyle sağlayıcıyı kapatır: Boşluk onayı açar, Enter onaylar', async ({
    page,
    browserName,
  }) => {
    await ekraniAc(page, { genislik: MASAUSTU });
    await hazirBekle(page);
    const salter = page.getByRole('switch', { name: 'Claude (Anthropic) açık' });
    await salter.focus();
    await page.keyboard.press('Space');
    const kart = saglayici(page, 'anthropic');
    await expect(kart.getByRole('button', { name: 'Vazgeçin' })).toBeFocused();
    await page.keyboard.press(sekmeTusu(browserName, true));
    await expect(kart.getByRole('button', { name: 'Sağlayıcıyı kapatın' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(kart.getByText('Claude (Anthropic) sağlayıcısını kapattınız.')).toBeVisible();
    await expect(salter).not.toBeChecked();
    await expect(kart.locator('[data-oncelik]')).toHaveText(
      'Bu sağlayıcı kapalı. Sistem bu sağlayıcıyı kullanmaz.',
    );
    // Birincil sağlayıcı sıradaki ilk açık sağlayıcıdır.
    await expect(saglayici(page, 'openai').getByText('Birincil')).toBeVisible();
    await expect(salter).toBeFocused();
  });
});

test.describe('Yapay zekâ ayarı: fare (masaüstü)', () => {
  test('sağlayıcı ekler: adres yalnız gereken sağlayıcıda sorulur', async ({ page }) => {
    await ekraniAc(page, { genislik: MASAUSTU });
    await hazirBekle(page);
    await page.getByRole('button', { name: 'Sağlayıcı ekleyin' }).click();
    const cekmece = page.getByRole('dialog');
    await expect(cekmece).toBeVisible();
    // İlk seçenek OpenRouter'dır. Adresi bellidir, adres sorulmaz.
    await expect(cekmece.getByLabel('Sağlayıcının adresi')).toHaveCount(0);
    await cekmece.getByRole('combobox', { name: 'Hangi sağlayıcıyı ekliyorsunuz?' }).click();
    await page
      .locator('.ant-select-item-option')
      .filter({ hasText: /^Azure \(Microsoft\)$/ })
      .click();
    await expect(cekmece.getByLabel('Sağlayıcının adresi')).toBeVisible();
    await cekmece.getByRole('button', { name: 'Sağlayıcıyı ekleyin' }).click();
    await expect(cekmece.getByText('Sağlayıcının adresini yazın.')).toBeVisible();
    await cekmece.getByLabel('Sağlayıcının adresi').fill('http://ornek.test/openai/v1');
    await cekmece.getByRole('button', { name: 'Sağlayıcıyı ekleyin' }).click();
    // Sunucunun cümlesi yazar. Çekmece açık kalır.
    await expect(cekmece.getByRole('alert')).toHaveText(
      'Sağlayıcının adresi `https://` ile başlamalı.',
    );
    await cekmece.getByLabel('Sağlayıcının adresi').fill('https://ornek.test/openai/v1');
    await cekmece.getByRole('button', { name: 'Sağlayıcıyı ekleyin' }).click();
    await kaydedipKapansin(
      page,
      cekmece,
      saglayici(page, 'azure').getByText(
        'Azure (Microsoft) sağlayıcısını eklediniz. Şimdi bir anahtar ekleyin.',
      ),
    );
    await expect(sira(page)).toHaveText([
      'Claude (Anthropic)',
      'ChatGPT (OpenAI)',
      'Gemini (Google)',
      'Azure (Microsoft)',
    ]);
    await ayrintiyiAc(page, 'azure');
    await expect(saglayici(page, 'azure').getByText('Model yazılmadı')).toHaveCount(3);
  });

  test('modelleri ve günlük sınırı değiştirir, kullanım günlerini seçer', async ({ page }) => {
    await ekraniAc(page, { genislik: MASAUSTU });
    await hazirBekle(page);
    // Geniş ekranda yalnız birincil sağlayıcının ayrıntısı açık başlar.
    await expect(saglayici(page, 'anthropic').locator('button[aria-expanded]')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await ayrintiyiAc(page, 'openai');
    await page.getByRole('button', { name: 'Modelleri değiştirin, ChatGPT (OpenAI)' }).click();
    const cekmece = page.getByRole('dialog');
    await cekmece.getByLabel('Güçlü kademenin modeli').fill('gpt-ornek-guclu');
    await cekmece.getByRole('button', { name: 'Modelleri kaydedin' }).click();
    await kaydedipKapansin(
      page,
      cekmece,
      saglayici(page, 'openai').getByText('ChatGPT (OpenAI) modellerini kaydettiniz.'),
    );
    await expect(saglayici(page, 'openai').locator('[data-kademe="guclu"] dd')).toHaveText(
      'gpt-ornek-guclu',
    );

    await expect(page.getByText('Kullanıcıların günlük sınırı yok.')).toBeVisible();
    await page.getByLabel('Bir kullanıcının günlük sınırı').fill('40');
    await page.getByRole('button', { name: 'Sınırları kaydedin' }).click();
    await expect(page.getByText('Günlük sınırları kaydettiniz.')).toBeVisible();
    await expect(page.getByText('Bir kullanıcı günde en çok 40 istek yapar.')).toBeVisible();

    // Kullanım: geniş ekranda tablo kendi alanında durur. Sayfa yana taşmaz.
    await expect(page.getByText('Son 7 günde 63 deneme yapıldı.')).toBeVisible();
    await expect(page.getByText('Sağlayıcılar 59 isteği yanıtladı.')).toBeVisible();
    await page.getByRole('combobox', { name: 'Hangi günleri görmek istiyorsunuz?' }).click();
    await page
      .locator('.ant-select-item-option')
      .filter({ hasText: /^Yalnız bugün$/ })
      .click();
    await expect(page.getByText('Son 1 günde 44 deneme yapıldı.')).toBeVisible();
    expect(await yatayTasma(page)).toBeNull();

    // Son geçişler: hangi anahtar hangisine geçti, ne zaman ve neden.
    const gecis = page.locator('[data-gecis-kodu="YZG-0003"]');
    await expect(gecis.getByText('18 Kasım 2026 Çarşamba günü saat 13.55')).toBeVisible();
    await expect(gecis.getByText(/“Yedek anahtar” .* anahtarından “Ana anahtar”/)).toBeVisible();
  });
});

test.describe('Yapay zekâ ayarı: genişlikler ve temalar', () => {
  for (const genislik of GENISLIKLER) {
    test(`${genislik.ad} genişlikte sayfa yana taşmaz`, async ({ page }) => {
      await ekraniAc(page, { genislik });
      await hazirBekle(page);
      expect(await yatayTasma(page), 'sayfada yatay taşma olmamalı').toBeNull();
      expect(await kucukMetinleriBul(page), '14 pikselden küçük metin olmamalı').toEqual([]);
      expect(await kucukHedefleriBul(page), '44 pikselden küçük hedef olmamalı').toEqual([]);
      expect(await page.locator('main [data-katalog="ana-dugme"]:visible').count()).toBe(1);
    });
  }

  for (const genislik of [KUCUK, MASAUSTU]) {
    test(`karanlık temada hiçbir yüzey açık kalmaz (${genislik.ad})`, async ({ page }) => {
      await ekraniAc(page, { genislik, tema: 'dark' });
      await hazirBekle(page);
      await expect(page.locator('html')).toHaveAttribute('data-sp-tema', 'karanlik');
      await ayrintiyiAc(page, 'anthropic');
      await page.getByRole('button', { name: 'Anahtar ekleyin', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await durulmayiBekle(page);
      const yuzeyler = await yuzeyleriOrnekle(page, 'body', '[data-yok]');
      const aciklar = yuzeyler.filter((y) => y.parlaklik > KARANLIK_YUZEY_SINIRI);
      expect(aciklar, 'karanlık temada açık yüzey olmamalı').toEqual([]);
      // Parola kutusu da temaya uyar.
      const kutu = page.getByRole('dialog').getByLabel('Anahtarın değeri');
      const zemin = await kutu.evaluate((k) => getComputedStyle(k).backgroundColor);
      const [r = 255, g = 255, b = 255] = (zemin.match(/\d+/g) ?? []).map(Number);
      expect(Math.max(r, g, b), `parola kutusunun zemini: ${zemin}`).toBeLessThan(80);
      await axeDenetle(page);
    });

    test(`aydınlık temada sayfa açıktır ve axe ihlal bulmaz (${genislik.ad})`, async ({ page }) => {
      await ekraniAc(page, { genislik, tema: 'light' });
      await hazirBekle(page);
      await expect(page.locator('html')).toHaveAttribute('data-sp-tema', 'aydinlik');
      await ayrintiyiAc(page, 'openai');
      await page.evaluate(() => window.scrollTo(0, 0));
      await axeDenetle(page);
      await page
        .getByRole('button', { name: 'Bu sağlayıcıya anahtar ekleyin, ChatGPT (OpenAI)' })
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await durulmayiBekle(page);
      // Arkadaki sayfa yukarıda ayrıca denetlendi. Kayan sayfada bir düğme üst çubuğun altında yarım kalabilir.
      await axeDenetle(page, '#ana-icerik');
    });
  }
});
