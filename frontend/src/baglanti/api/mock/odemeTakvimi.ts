/**
 * Ödeme takvimi ayarının denetimi ve anlatımı. Saf işlevlerdir.
 *
 * Gerçek sunucu aynı kuralları ve cümleleri `hakedis/taksit.py` dosyasında yazar.
 * İki dosya birlikte değişir. Kural `olay`, `kosul` ve `taksitler` alanlarından oluşur.
 * Eski iki taksitli ayar da okunur ve yeni biçime çevrilir.
 */
import type { Sema } from './tipler';
import { kurussuzTutarMetni } from './bicim';

export type OdemeTakvimiAyari = Sema<'OdemeTakvimiAyari'>;

const EN_COK_TAKSIT = 6;
const EN_COK_GUN = 365;
/** Oranlar on binde bir hassasiyetle toplanır. Böylece kayan nokta farkı çıkmaz. */
const TAM = 10_000;
const ALANLAR = new Set([
  'olay',
  'kosul',
  'taksitler',
  'asgari_tutar',
  'ilk_odeme_orani',
  'ilk_odeme_gunu',
  'kalan_odeme_gunu',
]);

const sayiBicimi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });

function nesneMi(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function sayiMi(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function yuzde(oran: number): string {
  return `%${sayiBicimi.format(Math.round(oran * TAM) / 100)}`;
}

/** Eski ayarı yeni biçime çevirir. Yeni ayarda eksik olayı ve koşulu doldurur. */
function yeniBicim(a: Record<string, unknown>): Record<string, unknown> {
  let taksitler = a.taksitler;
  if (!('taksitler' in a)) {
    const ilk = a.ilk_odeme_orani ?? 1;
    const kalanGun = a.kalan_odeme_gunu ?? null;
    if (!sayiMi(ilk) || ilk === 1 || kalanGun === null) {
      // Eski ayarda kalan gün yoksa tutarın tamamı ilk günde ödenirdi.
      const oran = sayiMi(ilk) && ilk > 0 && ilk <= 1 ? 1 : ilk;
      taksitler = [{ oran, gun: a.ilk_odeme_gunu }];
    } else {
      const kalan = Math.round((1 - ilk) * TAM) / TAM;
      taksitler = [
        { oran: ilk, gun: a.ilk_odeme_gunu },
        { oran: kalan, gun: kalanGun },
      ];
    }
  }
  return {
    olay: 'olay' in a ? a.olay : 'musteri_odemesi',
    kosul: 'kosul' in a ? a.kosul : 'iade_yoksa',
    taksitler,
    asgari_tutar: a.asgari_tutar ?? null,
  };
}

/** Ayarı denetler. Ayar doğruysa yeni biçimi, yanlışsa yalın Türkçe hata cümlesini döner. */
export function odemeTakvimiDenetle(ayarlar: unknown): OdemeTakvimiAyari | string {
  if (!nesneMi(ayarlar)) return 'Ödeme takviminin ayarlarını gönderin.';
  if (Object.keys(ayarlar).some((k) => !ALANLAR.has(k))) {
    return 'Ödeme takviminde bilinmeyen bir ayar var. Sayfayı yenileyin.';
  }
  const { olay, kosul, taksitler, asgari_tutar: asgari } = yeniBicim(ayarlar);
  if (olay !== 'musteri_odemesi' && olay !== 'ay_kapanisi') {
    return 'Gün sayımını başlatan olayı seçin. Müşterinin ödemesini ya da ay kapanışını seçebilirsiniz.';
  }
  if (kosul !== 'iade_yoksa') return 'Ödeme koşulu “iade yoksa” olmalı.';
  if (!Array.isArray(taksitler) || taksitler.length === 0) return 'En az bir taksit ekleyin.';
  if (taksitler.length > EN_COK_TAKSIT) return `En çok ${EN_COK_TAKSIT} taksit ekleyebilirsiniz.`;
  const temiz: OdemeTakvimiAyari['taksitler'] = [];
  for (const [i, t] of (taksitler as unknown[]).entries()) {
    const no = `${i + 1}. taksitin`;
    if (!nesneMi(t)) return `${no} oranını ve gününü yazın.`;
    const { oran, gun } = t;
    if (!sayiMi(oran) || oran <= 0 || oran > 1) {
      return `${no} oranı %0’dan büyük olmalı. Oran en çok %100 olabilir.`;
    }
    if (Math.abs(oran * TAM - Math.round(oran * TAM)) > 1e-7) {
      return `${no} oranında virgülden sonra en çok iki basamak yazın. Örnek: %33,33.`;
    }
    if (!sayiMi(gun) || !Number.isInteger(gun) || gun < 1) {
      return `${no} günü 1 ya da daha büyük bir tam sayı olmalı.`;
    }
    if (gun > EN_COK_GUN) return `${no} günü en çok ${EN_COK_GUN} olabilir.`;
    if (gun <= (temiz.at(-1)?.gun ?? 0)) {
      return `${no} günü önceki taksitin gününden sonra olmalı.`;
    }
    temiz.push({ oran, gun });
  }
  const toplam = temiz.reduce((n, t) => n + Math.round(t.oran * TAM), 0);
  if (toplam !== TAM) {
    return `Taksitlerin toplamı %100 olmalı. Şimdi toplam ${yuzde(toplam / TAM)}.`;
  }
  if (asgari !== null && (!sayiMi(asgari) || asgari < 0)) {
    return 'Asgari ödeme tutarı 0 ya da daha büyük bir sayı olmalı. Sınır yoksa alanı boş bırakın.';
  }
  return { olay, kosul, taksitler: temiz, asgari_tutar: asgari };
}

/** Takvimin yalın Türkçe anlatımı. Ayar anlaşılmazsa `null` döner. */
export function odemeTakvimiOzeti(ayarlar: unknown): string | null {
  const a = odemeTakvimiDenetle(ayarlar);
  if (typeof a === 'string') return null;
  const [ilk, ...sonrakiler] = a.taksitler;
  if (!ilk) return null;
  const baslangic = a.olay === 'musteri_odemesi' ? 'Müşterinin ödemesinden' : 'Ayın son gününden';
  const pay = sonrakiler.length === 0 ? 'tamamı' : `${yuzde(ilk.oran)} kısmı`;
  const cumleler = [
    `${baslangic} sonraki ${ilk.gun}. gün hakedişin ${pay} ödenir.`,
    ...sonrakiler.map((t) => `${t.gun}. gün ${yuzde(t.oran)} kısmı ödenir.`),
    'Tutar ay kapanınca kesinleşir. Vade erken gelirse taksit, tutar kesinleşince ödenir.',
    'İade olursa taksit azalır ya da iptal olur.',
  ];
  if (a.asgari_tutar) {
    cumleler.push(`${kurussuzTutarMetni(a.asgari_tutar)} altındaki ödeme sonraki ödemeye eklenir.`);
  }
  return cumleler.join(' ');
}
