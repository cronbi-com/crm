import { expect, type Page } from '@playwright/test';

/** Hızlı kayıt ve kartvizit testlerinin ortak parçaları. Kişiler ve firmalar uydurmadır. */
export const KART = {
  ad: 'Ege',
  soyad: 'Kartlı',
  unvan: 'Satın Alma Müdürü',
  kurum: 'Kart Firması',
  telefonlar: ['+90 555 999 88 77'],
  eposta: 'ege@ornek.test',
  adres: 'İstoç 5. Ada No 12, İstanbul',
  site: 'kart.ornek.test',
};

export const dugme = (page: Page, ad: string | RegExp) =>
  page.getByRole('button', { name: ad, exact: typeof ad === 'string' });
export const secenek = (page: Page, ad: string | RegExp) => page.getByRole('radio', { name: ad });
export const soru = (page: Page, ad: string) =>
  expect(page.getByRole('heading', { level: 2, name: ad })).toBeVisible({ timeout: 15_000 });

/** Örnek API kartı okumaz. Test kendi cevabını aynı modüle yazar. */
export async function kartCevabi(
  page: Page,
  cevap: Partial<typeof KART> & { kontrol?: string[]; cok_kart?: boolean },
) {
  await page.evaluate(async (c) => {
    const yol = '/src/baglanti/api/mock/kartvizit.ts';
    const modul = (await import(yol)) as { kartvizitCevabiSec: (c: unknown) => void };
    modul.kartvizitCevabiSec(c);
  }, cevap);
}

/** Üzerinde yazı olan bir kart fotoğrafı. Konum bilgisi taşır, bilgi EXIF bölümündedir. */
export async function kartFotografi(page: Page, yazi = 'Ege Kartlı'): Promise<Buffer> {
  const jpeg = await page.evaluate((metin) => {
    const tuval = document.createElement('canvas');
    tuval.width = 900;
    tuval.height = 520;
    const kalem = tuval.getContext('2d');
    if (kalem) {
      kalem.fillStyle = '#ffffff';
      kalem.fillRect(0, 0, 900, 520);
      kalem.fillStyle = '#222222';
      kalem.font = '72px sans-serif';
      kalem.fillText(metin, 60, 160);
      kalem.fillText('Kart Firması', 60, 280);
    }
    return tuval.toDataURL('image/jpeg').split(',')[1] ?? '';
  }, yazi);
  const ham = Buffer.from(jpeg, 'base64');
  const exif = Buffer.from('Exif\0\0II*\0\x08\0\0\0\0\0\0\0\0\0GizliKonum', 'latin1');
  const boy = Buffer.alloc(2);
  boy.writeUInt16BE(exif.length + 2);
  return Buffer.concat([ham.subarray(0, 2), Buffer.from([0xff, 0xe1]), boy, exif, ham.subarray(2)]);
}

/** Kişi düğmeye dokunur, kamera açılır ve fotoğraf gelir. Kamera testte dosya seçicidir. */
export async function cek(page: Page, ad: string | RegExp, buffer: Buffer) {
  const basilan = dugme(page, ad).first();
  await expect(basilan).not.toHaveClass(/ant-btn-loading/);
  const secim = page.waitForEvent('filechooser');
  await basilan.click();
  await (await secim).setFiles({ name: 'kart.jpg', mimeType: 'image/jpeg', buffer });
}

/** Cihazda bekleyen işin ve taslağın durumu. Kayıt kişiye ve projeye özeldir. */
export interface Saklanan {
  taslak?: { kisiler: { yuzler: Record<string, { foto: string; okuma: string }> }[] };
  isler: { durum: string; govde: { tur: string } }[];
}
export const saklanan = (page: Page): Promise<Saklanan> =>
  page.evaluate(() => {
    const kayit = Object.entries(window.localStorage).find(([ad]) => ad.startsWith('sp:saha:'));
    return JSON.parse(kayit?.[1] ?? '{"isler":[]}') as never;
  });

/** Çekilen fotoğrafların cihazdaki içeriği. */
export const saklananFotograflar = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const depo = await new Promise<IDBDatabase>((coz, at) => {
      const istek = indexedDB.open('sp-saha');
      istek.onsuccess = () => coz(istek.result);
      istek.onerror = () => at(new Error('depo açılmadı'));
    });
    const hepsi = await new Promise<unknown[]>((coz) => {
      const istek = depo.transaction('fotolar').objectStore('fotolar').getAll();
      istek.onsuccess = () => coz(istek.result);
    });
    depo.close();
    const metin = async (o: unknown): Promise<string> => {
      if (o instanceof Blob) return new TextDecoder('latin1').decode(await o.arrayBuffer());
      if (o instanceof ArrayBuffer) return new TextDecoder('latin1').decode(o);
      if (o && typeof o === 'object')
        return (await Promise.all(Object.values(o).map(metin))).join('');
      return '';
    };
    return Promise.all(hepsi.map(metin));
  });
