/**
 * Tokenlardan CSS değişkenleri üretir.
 *
 * Açık set :root üzerine yazılır. Koyu set .sp-koyu sınıfına yazılır.
 * Böylece koyu bölümün içinde aynı değişken adları koyu değerleri taşır.
 *
 * Karanlık tema `data-sp-tema="karanlik"` özniteliğiyle açılır. Özniteliği `temaSecimi.ts` yazar.
 * Tek başına çalışan uygulamada öznitelik `html` öğesindedir.
 * Modülde öznitelik modülün kökünde ve açılır pencere katmanındadır. Ev sahibinin sayfası etkilenmez.
 */
import {
  belge,
  bosluk,
  dokunma,
  durumRenkleri,
  golge,
  golgeler,
  hareket,
  markaliRenkler,
  odak,
  simgeDairesi,
  yaricap,
  yazi,
  yerlesim,
  type BolgeAdi,
  type DurumRenkleri,
  type MarkaKimligi,
  type RenkSeti,
  type TemaModu,
} from './tokenlar';

export type Bolge = BolgeAdi;

/** Temanın yazıldığı öznitelik. Değeri "aydinlik" ya da "karanlik" olur. */
export const TEMA_OZNITELIGI = 'data-sp-tema';

export type CssDegiskenHaritasi = Record<string, string>;

/** Koyu bölümün sınıf adı. KoyuBolum bu sınıfı kullanır. */
export const KOYU_SINIF = 'sp-koyu';

/**
 * "birincilUstuMetin" yazımını "birincil-ustu-metin" yapar.
 * Rakamın önüne tire konmaz. Örneğin "baslik1" adı "--sp-yazi-baslik1" olur.
 */
export function kebab(ad: string): string {
  return ad.replace(/[A-Z]/g, (harf) => `-${harf.toLowerCase()}`);
}

const px = (deger: number): string => `${deger}px`;

function renkDegiskenleri(renkler: RenkSeti): CssDegiskenHaritasi {
  const harita: CssDegiskenHaritasi = {};
  for (const [ad, deger] of Object.entries(renkler)) {
    harita[`--sp-renk-${kebab(ad)}`] = deger;
  }
  return harita;
}

function durumDegiskenleri(durumlar: DurumRenkleri): CssDegiskenHaritasi {
  const harita: CssDegiskenHaritasi = {};
  for (const [durum, renk] of Object.entries(durumlar)) {
    harita[`--sp-durum-${durum}-zemin`] = renk.zemin;
    harita[`--sp-durum-${durum}-metin`] = renk.metin;
    harita[`--sp-durum-${durum}-ikon`] = renk.ikon;
  }
  return harita;
}

/** Bölüme bağlı olmayan değişkenler. Yalnız :root üzerine yazılır. */
function ortakDegiskenler(): CssDegiskenHaritasi {
  const harita: CssDegiskenHaritasi = {
    '--sp-yazi-aile': yazi.aile,
    '--sp-yazi-aile-kod': yazi.aileKod,
    '--sp-satir-govde': String(yazi.satirYuksekligi.govde),
    '--sp-satir-baslik': String(yazi.satirYuksekligi.baslik),
    '--sp-sayfa-kenari': px(yerlesim.sayfaKenari.telefon),
    '--sp-oge-arasi': px(yerlesim.ogeArasi.normal),
    '--sp-bolum-arasi': px(yerlesim.bolumArasi.telefon),
    /*
     * Katman sözleşmesinin (`katman.css`) telefon değerleri: iç kenar sayfa kenarıdır,
     * başlıkta ad solda ve kapatma düğmesi sağdadır. Masaüstü değerleri aşağıda masaüstü eşiğinde
     * yazılır. Eşik `useYerlesim` ile aynı tokendır: iki karar hiçbir yazı boyunda ayrışmaz.
     */
    '--sp-katman-kenari': 'var(--sp-sayfa-kenari)',
    '--sp-katman-baslik-yonu': 'row-reverse',
    '--sp-katman-baslik-araligi': px(bosluk.b2),
    '--sp-katman-kapat-payi': 'calc((var(--sp-yazi-govde) - var(--sp-dokunma-alani)) / 2)',
    '--sp-tablo-dolgu': px(yerlesim.tabloHucreDolgusu.rahat),
    '--sp-kontrol-yuksekligi': px(dokunma.kontrolYuksekligi),
    '--sp-dokunma-alani': px(dokunma.alanInce),
    '--sp-egri': hareket.egri.varsayilan,
    '--sp-egri-guclu': hareket.egri.guclu,
    '--sp-odak-kalinlik': px(odak.cizgiKalinligi),
    '--sp-odak-aralik': px(odak.cizgiAraligi),
    '--sp-belge-kagit': belge.kagit,
    '--sp-belge-murekkep': belge.murekkep,
    '--sp-golge-yuzey': golge.yuzey,
    '--sp-golge-acilir': golge.acilir,
    '--sp-golge-cizgi': golge.cizgi,
    '--sp-golge-mikro': golge.mikro,
  };
  for (const [ad, deger] of Object.entries(yazi.boyut)) {
    harita[`--sp-yazi-${kebab(ad)}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(yazi.agirlik)) {
    harita[`--sp-agirlik-${ad}`] = String(deger);
  }
  for (const [ad, deger] of Object.entries(bosluk)) {
    harita[`--sp-bosluk-${ad}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(yaricap)) {
    harita[`--sp-yaricap-${ad}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(simgeDairesi)) {
    harita[`--sp-simge-${ad}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(hareket.sure)) {
    harita[`--sp-sure-${kebab(ad)}`] = `${deger}ms`;
  }
  for (const [ad, deger] of Object.entries(hareket.gecikme)) {
    harita[`--sp-gecikme-${kebab(ad)}`] = `${deger}ms`;
  }
  for (const [ad, deger] of Object.entries(hareket.mesafe)) {
    harita[`--sp-mesafe-${kebab(ad)}`] = px(deger);
  }
  for (const [ad, deger] of Object.entries(hareket.saydamlik)) {
    harita[`--sp-saydamlik-${kebab(ad)}`] = String(deger);
  }
  return harita;
}

function golgeDegiskenleri(mod: TemaModu): CssDegiskenHaritasi {
  const harita: CssDegiskenHaritasi = {};
  for (const [ad, deger] of Object.entries(golgeler[mod])) {
    harita[`--sp-golge-${ad}`] = deger;
  }
  return harita;
}

/**
 * Bir marka ve bölge için CSS değişken haritasını üretir.
 * Açık bölge bütün değişkenleri verir. Koyu bölgeler yalnız renk, durum ve odak rengini verir.
 * Karanlık sayfa bunlara gölgeleri de ekler. Koyu zeminde gölge başka çizilir.
 */
export function cssDegiskenleri(marka: MarkaKimligi, bolge: Bolge = 'acik'): CssDegiskenHaritasi {
  const renkler = markaliRenkler(marka)[bolge];
  const bolgeyeBagli: CssDegiskenHaritasi = {
    ...renkDegiskenleri(renkler),
    ...durumDegiskenleri(durumRenkleri[bolge]),
    '--sp-odak-renk': renkler.odakGosterge,
  };
  if (bolge === 'acik') return { ...bolgeyeBagli, ...ortakDegiskenler() };
  if (bolge === 'karanlik') return { ...bolgeyeBagli, ...golgeDegiskenleri('karanlik') };
  return bolgeyeBagli;
}

function kural(secici: string, harita: CssDegiskenHaritasi): string {
  const satirlar = Object.entries(harita).map(([ad, deger]) => `  ${ad}: ${deger};`);
  return `${secici} {\n${satirlar.join('\n')}\n}`;
}

function medya(sorgu: string, harita: CssDegiskenHaritasi): string {
  const ic = kural(':root', harita)
    .split('\n')
    .map((satir) => `  ${satir}`)
    .join('\n');
  return `@media ${sorgu} {\n${ic}\n}`;
}

/** Bütün değişkenleri içeren stil metnini üretir. TasarimSaglayici bu metni bir kez ekler. */
export function cssMetni(marka: MarkaKimligi): string {
  // Az hareket tercihinde süre ve yol sıfırdır. Gecikme kalır, çünkü gecikme bir hareket değildir.
  const sifirSure: CssDegiskenHaritasi = {};
  for (const ad of Object.keys(hareket.sure)) {
    sifirSure[`--sp-sure-${kebab(ad)}`] = '0ms';
  }
  for (const ad of Object.keys(hareket.mesafe)) {
    sifirSure[`--sp-mesafe-${kebab(ad)}`] = '0px';
  }
  const karanlik = `[${TEMA_OZNITELIGI}='karanlik']`;
  return [
    kural(':root', cssDegiskenleri(marka, 'acik')),
    kural(`.${KOYU_SINIF}`, cssDegiskenleri(marka, 'koyu')),
    /*
     * Tema. Tarayıcının kendi denetimleri ve kaydırma çubuğu da temaya uyar (color-scheme).
     * Karanlık kurallar açık kurallardan sonra gelir ve aynı adları yeniden yazar.
     * Karanlık temadaki koyu bölüm yükseltilmiş yüzeydir. Seçicisi daha özgüldür.
     */
    kural(`[${TEMA_OZNITELIGI}='aydinlik']`, { 'color-scheme': 'light' }),
    kural(karanlik, { 'color-scheme': 'dark', ...cssDegiskenleri(marka, 'karanlik') }),
    kural(`${karanlik} .${KOYU_SINIF}`, cssDegiskenleri(marka, 'karanlikKoyu')),
    medya(`(min-width: ${yerlesim.tabletEsigi}px)`, {
      '--sp-sayfa-kenari': px(yerlesim.sayfaKenari.tablet),
    }),
    medya(`(min-width: ${yerlesim.masaustuEsigi}px)`, {
      '--sp-sayfa-kenari': px(yerlesim.sayfaKenari.masaustu),
      '--sp-bolum-arasi': px(yerlesim.bolumArasi.masaustu),
      // Masaüstünde çekmece yan paneldir: iç kenar 24 piksel, kapatma düğmesi adın solunda.
      '--sp-katman-kenari': px(bosluk.b5),
      '--sp-katman-baslik-yonu': 'row',
      '--sp-katman-baslik-araligi': '0px',
      '--sp-katman-kapat-payi': px(bosluk.b2),
    }),
    medya('(pointer: coarse)', { '--sp-dokunma-alani': px(dokunma.alanKaba) }),
    medya('(prefers-reduced-motion: reduce)', sifirSure),
  ].join('\n\n');
}
