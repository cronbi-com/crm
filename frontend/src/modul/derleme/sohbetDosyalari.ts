import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const GIRIS = 'kayit.js';

/**
 * Durağan sohbet dosyalarını modül çıktısına hazırlar.
 *
 * Klasörün adında içeriğin özeti vardır. Ev sahibi panel durağan dosyaları uzun süre önbellekte
 * tutar. Dosya değişince ad da değişir, böylece tarayıcı eski dosyayı kullanmaz.
 */
export function sohbetDosyalari(kaynak: string) {
  const adlar = readdirSync(kaynak)
    .filter((ad) => !ad.startsWith('.'))
    .sort();
  if (!adlar.includes(GIRIS)) throw new Error(`Sohbet klasöründe ${GIRIS} yok: ${kaynak}`);
  const icerikler = adlar.map((ad) => ({ ad, icerik: readFileSync(join(kaynak, ad)) }));
  const ozet = createHash('sha256');
  for (const { ad, icerik } of icerikler) ozet.update(`${ad}\0${icerik.length}\0`).update(icerik);
  const klasorAdi = `sohbet-modul-${ozet.digest('hex').slice(0, 12)}/`;
  return {
    klasorAdi,
    dosyalar: icerikler.map(({ ad, icerik }) => ({
      fileName: `${klasorAdi}${ad}`,
      source: icerik,
    })),
  };
}
