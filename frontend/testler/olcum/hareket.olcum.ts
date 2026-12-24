/*
 * Hareket ölçümü. Kabul testi değildir. Bir ekranda liste öğelerine tıklar ve kareleri ölçer.
 * Çıktı `HAREKET_OLCUM_CIKTI` klasörüne yazılır: her senaryo için sayılar ve ara kare görüntüleri.
 * Aynı ölçüm değişiklikten önce ve sonra çalışır. Böylece sayılar karşılaştırılır.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  durulmayiBekle,
  olcumuBaslat,
  olcumuBitir,
  ozetle,
  tiklamaNoktasi,
  type OlcerAyari,
} from '../e2e/hareketOlcer';
import { ac, GENISLIKLER, type OrnekRol } from '../e2e/yonetimYardimci';

const CIKTI = process.env.HAREKET_OLCUM_CIKTI ?? 'test-results/hareket-olcum';
const MASAUSTU = GENISLIKLER[GENISLIKLER.length - 1];

interface Senaryo {
  ad: string;
  yol: string;
  rol: OrnekRol;
  /** Liste öğelerinin seçicisi. */
  oge: string;
  olcer: OlcerAyari;
}

const SENARYOLAR: readonly Senaryo[] = [
  {
    ad: 'kararlar',
    yol: '/yonetim/kararlar',
    rol: 'sahip',
    oge: 'main nav li > button:first-child',
    olcer: {
      bolge: 'main nav + *',
      baslik: 'h2',
      anaDugme: '[data-katalog="ana-dugme"]',
      eylem: '[data-katalog="ana-dugme"], a[aria-describedby]',
      secili: 'main nav [aria-current]',
    },
  },
  {
    ad: 'crm-firsatlar',
    yol: '/crm/firsatlar?gorunum=bolunmus',
    rol: 'ortak',
    oge: 'main nav a[data-kod]',
    olcer: {
      bolge: 'main nav + section',
      // Kaydın adı. Bölüm başlıkları da h2'dir, onlar sayılmaz.
      baslik: 'h2[class*="kayitAdi"]',
      anaDugme: '[data-katalog="ana-dugme"]',
      eylem: '[data-katalog="ana-dugme"]',
      secili: 'main nav [aria-current]',
    },
  },
];

for (const senaryo of SENARYOLAR) {
  test(`hareket ölçümü: ${senaryo.ad}`, async ({ page }, bilgi) => {
    test.setTimeout(120_000);
    const klasor = path.join(CIKTI, bilgi.project.name, senaryo.ad);
    await mkdir(klasor, { recursive: true });
    await ac(page, senaryo.yol, { rol: senaryo.rol, genislik: MASAUSTU });
    await expect(page.locator(senaryo.oge).nth(2)).toBeVisible({ timeout: 15_000 });
    // Liste ve ayrıntı görünür olsun diye bölge ekranın üstüne getirilir.
    // Yapışan üst çubuk öğeleri örtmesin diye ikinci öğe ekranın ortasına getirilir.
    await page
      .locator(senaryo.oge)
      .nth(1)
      .evaluate((oge) => {
        oge.scrollIntoView({ block: 'center' });
      });
    await page.waitForTimeout(1500);
    await durulmayiBekle(page);

    const noktalar = [
      await tiklamaNoktasi(page, senaryo.oge, 0),
      await tiklamaNoktasi(page, senaryo.oge, 1),
      await tiklamaNoktasi(page, senaryo.oge, 2),
    ];

    // 1. Tek tıklama.
    await olcumuBaslat(page, senaryo.olcer);
    await page.waitForTimeout(100);
    await page.mouse.click(noktalar[1].x, noktalar[1].y);
    await page.waitForTimeout(1500);
    const tek = await olcumuBitir(page);
    await durulmayiBekle(page);

    // 2. Hızlı tıklama: dört tıklama, aralarında 70 milisaniye.
    await olcumuBaslat(page, senaryo.olcer);
    await page.waitForTimeout(100);
    for (const sira of [2, 0, 1, 2]) {
      await page.mouse.click(noktalar[sira].x, noktalar[sira].y);
      await page.waitForTimeout(70);
    }
    await page.waitForTimeout(1500);
    const hizli = await olcumuBitir(page);
    await durulmayiBekle(page);

    // 3. Ara kareler. Aynı tıklama, aynı an. Animasyonlar o anda dondurulur.
    for (const an of [60, 120, 190, 300]) {
      await page.mouse.click(noktalar[0].x, noktalar[0].y);
      await page.waitForTimeout(1200);
      await durulmayiBekle(page);
      await page.mouse.click(noktalar[1].x, noktalar[1].y);
      // Yeni seçim çizilene kadar beklenir. Sonra animasyonlar aynı ana getirilir.
      await page.evaluate(
        ([secili, hedef]) =>
          new Promise<void>((bitti) => {
            const bas = performance.now();
            function bak() {
              const yeni = document.querySelectorAll(secili);
              const animasyonlar = document
                .getAnimations()
                .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
              const gecen = performance.now() - bas;
              if ((yeni.length > 0 && animasyonlar.length > 0) || gecen > 400) {
                for (const a of animasyonlar) {
                  a.pause();
                  a.currentTime = hedef as number;
                }
                bitti();
                return;
              }
              requestAnimationFrame(bak);
            }
            requestAnimationFrame(bak);
          }),
        [`${senaryo.oge}[aria-current]`, an] as const,
      );
      await page.screenshot({ path: path.join(klasor, `ara-kare-${an}ms.png`) });
      await page.evaluate(() => {
        for (const a of document.getAnimations()) {
          if (a.effect?.getComputedTiming().iterations !== Infinity) a.finish();
        }
      });
      await page.waitForTimeout(300);
    }

    const sonuc = { tek: ozetle(tek), hizli: ozetle(hizli) };
    await writeFile(path.join(klasor, 'ozet.json'), `${JSON.stringify(sonuc, null, 2)}\n`);
    await writeFile(path.join(klasor, 'kareler.json'), JSON.stringify({ tek, hizli }));
    await bilgi.attach('ozet', {
      body: JSON.stringify(sonuc, null, 2),
      contentType: 'application/json',
    });
  });
}
