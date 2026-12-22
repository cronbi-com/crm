#!/usr/bin/env node
/**
 * Çeviri anahtarı denetimi (`npm run denetim:ceviri`).
 *
 * Betik şunları denetler:
 * 1. Koddaki her `t('ad:anahtar')` ve `i18nKey="ad:anahtar"` anahtarı çeviri dosyasında vardır.
 * 2. Şablon anahtarı yalnız `rotalar.${...}` biçiminde olabilir.
 * 3. Her adresin `<ozellik>:rotalar.<kimlik>.baslik` ve `.soru` metni vardır.
 * 4. 404 sayfasının `hata:rotalar.hata-404.baslik` ve `.soru` metni vardır.
 * 5. Her özelliğin çeviri dosyası ve `index.tsx` sayfası vardır.
 *
 * Kullanılmayan anahtar yalnız uyarıdır. Hata varsa çıkış kodu 1 olur.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BULUNAMADI = { kimlik: 'hata-404', ozellik: 'hata' };
const COGUL_EKLERI = ['zero', 'one', 'two', 'few', 'many', 'other'];

/** İç içe çeviri ağacını `a.b.c` biçimindeki anahtarlara çevirir. */
export function anahtarlariDuzlestir(agac, onek = '') {
  const sonuc = [];
  for (const [ad, deger] of Object.entries(agac ?? {})) {
    const tam = onek ? `${onek}.${ad}` : ad;
    if (deger !== null && typeof deger === 'object') {
      sonuc.push(...anahtarlariDuzlestir(deger, tam));
    } else {
      sonuc.push(tam);
    }
  }
  return sonuc;
}

const DUZ_ANAHTAR = /(?<![\w$.])(?:i18n\.)?t\(\s*(['"])([^'"\n]+)\1/g;
const SABLON_ANAHTAR = /(?<![\w$.])(?:i18n\.)?t\(\s*`([^`\n]*)`/g;
const BILESEN_ANAHTARI = /\bi18nKey=(?:\{\s*)?(['"])([^'"\n]+)\1/g;

function satirNo(metin, konum) {
  return metin.slice(0, konum).split('\n').length;
}

/** Kaynak metindeki çeviri anahtarlarını bulur. */
export function anahtarlariBul(metin) {
  const bulunanlar = [];
  for (const desen of [DUZ_ANAHTAR, BILESEN_ANAHTARI]) {
    for (const eslesme of metin.matchAll(desen)) {
      bulunanlar.push({ anahtar: eslesme[2], konum: eslesme.index });
    }
  }
  const sablonlar = [];
  for (const eslesme of metin.matchAll(SABLON_ANAHTAR)) {
    const govde = eslesme[1];
    if (!govde.includes('${')) {
      bulunanlar.push({ anahtar: govde, konum: eslesme.index });
      continue;
    }
    sablonlar.push({
      sablon: govde,
      izinli: /^[^:]+:rotalar\.\$\{[^}]+\}\.[\w.-]+$/.test(govde),
      satir: satirNo(metin, eslesme.index),
    });
  }
  bulunanlar.sort((a, b) => a.konum - b.konum);
  return {
    anahtarlar: bulunanlar.map(({ anahtar, konum }) => ({ anahtar, satir: satirNo(metin, konum) })),
    sablonlar,
  };
}

function anahtarVarMi(kumeler, adAlani, anahtar) {
  const kume = kumeler.get(adAlani);
  if (!kume) return false;
  return kume.has(anahtar) || COGUL_EKLERI.some((ek) => kume.has(`${anahtar}_${ek}`));
}

/**
 * Saf denetim işlevi.
 * @param {object} girdi
 * @param {Record<string, object>} girdi.ceviriler ad alanı adı ile çeviri ağacı
 * @param {{dosya: string, metin: string}[]} girdi.kaynaklar taranan kaynak dosyalar
 * @param {readonly {kimlik: string, ozellik: string}[]} girdi.adresler adres tablosu
 * @param {readonly string[]} girdi.ozellikler özellik klasörlerinin adları
 * @param {(goreliYol: string) => boolean} girdi.dosyaVarMi dosya denetimi
 */
export function ceviriDenetle({ ceviriler, kaynaklar, adresler, ozellikler, dosyaVarMi }) {
  const hatalar = [];
  const uyarilar = [];
  const kumeler = new Map(
    Object.entries(ceviriler).map(([ad, agac]) => [ad, new Set(anahtarlariDuzlestir(agac))]),
  );
  const kullanilanlar = new Set();

  for (const { dosya, metin } of kaynaklar) {
    const { anahtarlar, sablonlar } = anahtarlariBul(metin);
    for (const { anahtar, satir } of anahtarlar) {
      const yer = `${dosya}:${satir}`;
      const ayrac = anahtar.indexOf(':');
      if (ayrac < 1) {
        hatalar.push(`${yer} "${anahtar}" anahtarında ad alanı yok. "ad:anahtar" yazın.`);
        continue;
      }
      const adAlani = anahtar.slice(0, ayrac);
      const yol = anahtar.slice(ayrac + 1);
      kullanilanlar.add(`${adAlani}:${yol}`);
      if (!kumeler.has(adAlani)) {
        hatalar.push(`${yer} "${anahtar}" için src/ceviri/tr/${adAlani}.json dosyası yok.`);
      } else if (!anahtarVarMi(kumeler, adAlani, yol)) {
        hatalar.push(`${yer} "${anahtar}" anahtarı çeviri dosyasında yok.`);
      }
    }
    for (const { sablon, izinli, satir } of sablonlar) {
      if (!izinli) {
        hatalar.push(
          `${dosya}:${satir} "${sablon}" şablon anahtarına izin yok. Yalnız "rotalar.\${...}" biçimi olur.`,
        );
      }
    }
  }

  for (const adres of [...adresler, BULUNAMADI]) {
    for (const alan of ['baslik', 'soru']) {
      const yol = `rotalar.${adres.kimlik}.${alan}`;
      kullanilanlar.add(`${adres.ozellik}:${yol}`);
      if (!anahtarVarMi(kumeler, adres.ozellik, yol)) {
        hatalar.push(`"${adres.ozellik}:${yol}" adres metni çeviri dosyasında yok.`);
      }
    }
  }

  for (const ozellik of ozellikler) {
    for (const yol of [`src/ceviri/tr/${ozellik}.json`, `src/ozellik/${ozellik}/index.tsx`]) {
      if (!dosyaVarMi(yol)) {
        hatalar.push(`"${ozellik}" özelliği için ${yol} dosyası yok.`);
      }
    }
  }

  for (const [adAlani, kume] of kumeler) {
    for (const anahtar of kume) {
      const kok = anahtar.replace(new RegExp(`_(${COGUL_EKLERI.join('|')})$`), '');
      if (!kullanilanlar.has(`${adAlani}:${anahtar}`) && !kullanilanlar.has(`${adAlani}:${kok}`)) {
        uyarilar.push(`"${adAlani}:${anahtar}" anahtarı kodda kullanılmıyor.`);
      }
    }
  }

  return { hatalar, uyarilar };
}

function kaynaklariTopla(klasor) {
  const sonuc = [];
  for (const oge of readdirSync(klasor, { withFileTypes: true })) {
    const tam = path.join(klasor, oge.name);
    if (oge.isDirectory()) {
      sonuc.push(...kaynaklariTopla(tam));
    } else if (
      /\.(ts|tsx)$/.test(oge.name) &&
      !/\.test\.(ts|tsx)$/.test(oge.name) &&
      !/\.d\.ts$/.test(oge.name) &&
      oge.name !== 'tipler.ts'
    ) {
      sonuc.push(tam);
    }
  }
  return sonuc;
}

/** Depodaki gerçek dosyaları okur ve denetler. */
export async function calistir(kok = KOK) {
  const ceviriKlasoru = path.join(kok, 'src/ceviri/tr');
  const ceviriler = {};
  const okumaHatalari = [];
  for (const ad of readdirSync(ceviriKlasoru).filter((d) => d.endsWith('.json'))) {
    try {
      ceviriler[ad.replace(/\.json$/, '')] = JSON.parse(
        readFileSync(path.join(ceviriKlasoru, ad), 'utf8'),
      );
    } catch (hata) {
      okumaHatalari.push(`src/ceviri/tr/${ad} okunamadı: ${hata.message}`);
    }
  }
  const kaynaklar = kaynaklariTopla(path.join(kok, 'src')).map((dosya) => ({
    dosya: path.relative(kok, dosya),
    metin: readFileSync(dosya, 'utf8'),
  }));
  const { ADRESLER, OZELLIKLER } = await import(
    pathToFileURL(path.join(kok, 'src/uygulama/adresler.ts')).href
  );
  const sonuc = ceviriDenetle({
    ceviriler,
    kaynaklar,
    adresler: ADRESLER,
    ozellikler: OZELLIKLER,
    dosyaVarMi: (goreli) => existsSync(path.join(kok, goreli)),
  });
  return { hatalar: [...okumaHatalari, ...sonuc.hatalar], uyarilar: sonuc.uyarilar };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { hatalar, uyarilar } = await calistir();
  for (const uyari of uyarilar) console.log(`UYARI ${uyari}`);
  for (const hata of hatalar) console.error(`HATA ${hata}`);
  console.log(`Çeviri denetimi bitti. ${hatalar.length} hata ve ${uyarilar.length} uyarı var.`);
  process.exitCode = hatalar.length > 0 ? 1 : 0;
}
