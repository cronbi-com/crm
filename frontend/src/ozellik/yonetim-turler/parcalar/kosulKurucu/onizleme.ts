/**
 * Koşulu ve sonucu düz Türkçe cümleye çevirir.
 * Sayı ve tutar ortak biçimlendiricilerle yazılır. Hesap yapılmaz.
 */
import type { TFunction } from 'i18next';
import { sayi, tutar, yuzde } from '@/uygulama/bicim';
import type { KosulDegiskeni, KosulModeli, KosulSatiri } from './model';

function kucukBasla(metin: string): string {
  return metin.charAt(0).toLocaleLowerCase('tr-TR') + metin.slice(1);
}

function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

/** Satırdaki değeri okunur yazıya çevirir. */
export function degerYazisi(
  satir: Pick<KosulSatiri, 'deger'>,
  degisken: KosulDegiskeni | undefined,
  t: TFunction,
): string {
  const { deger } = satir;
  if (deger === null || deger === '') {
    return t('yonetim-turler:kosul.onizleme.bosDeger');
  }
  if (!degisken || degisken.tur === 'secim' || typeof deger !== 'number') {
    return degisken?.secenekler?.[String(deger)] ?? String(deger);
  }
  if (degisken.tur === 'tutar') {
    return tutar(deger);
  }
  return degisken.birim ? `${sayi(deger)} ${degisken.birim}` : sayi(deger);
}

function satirOnizleme(satir: KosulSatiri, degiskenler: KosulDegiskeni[], t: TFunction): string {
  const degisken = degiskenler.find((d) => d.ad === satir.degisken);
  const secenek = {
    etiket: kucukBasla(degisken?.etiket ?? satir.degisken),
    deger: degerYazisi(satir, degisken, t),
  };
  switch (satir.islec) {
    case '==':
      return t('yonetim-turler:kosul.onizleme.esit', secenek);
    case '!=':
      return t('yonetim-turler:kosul.onizleme.esitDegil', secenek);
    case '<':
      return t('yonetim-turler:kosul.onizleme.kucuk', secenek);
    case '<=':
      return t('yonetim-turler:kosul.onizleme.enCok', secenek);
    case '>':
      return t('yonetim-turler:kosul.onizleme.buyuk', secenek);
    case '>=':
      return t('yonetim-turler:kosul.onizleme.enAz', secenek);
  }
}

function bagla(parcalar: string[], baglac: 'and' | 'or', t: TFunction): string {
  return parcalar.reduce((sol, sag) =>
    baglac === 'and'
      ? t('yonetim-turler:kosul.onizleme.ve', { sol, sag })
      : t('yonetim-turler:kosul.onizleme.veya', { sol, sag }),
  );
}

/** Koşulu cümle parçası olarak yazar. Örnek: "katkı Tanıştırma ise". Koşul yoksa boş verir. */
export function kosulOnizleme(
  model: KosulModeli,
  degiskenler: KosulDegiskeni[],
  t: TFunction,
): string {
  if (model.satirlar.length === 0) return '';
  return bagla(
    model.satirlar.map((satir) => satirOnizleme(satir, degiskenler, t)),
    model.baglac,
    t,
  );
}

/** Sonuç değerlerini cümle parçası olarak yazar. Örnek: "tanıştırma geçerli olsun". */
export function sonucOnizleme(
  sonuc: Record<string, unknown>,
  sonucSemasi: unknown,
  t: TFunction,
): string {
  const ozellikler =
    nesneMi(sonucSemasi) && nesneMi(sonucSemasi.properties) ? sonucSemasi.properties : {};
  const anahtarlar = [
    ...Object.keys(ozellikler),
    ...Object.keys(sonuc).filter((a) => !Object.hasOwn(ozellikler, a)),
  ];
  const parcalar: string[] = [];
  for (const anahtar of anahtarlar) {
    const deger = sonuc[anahtar];
    const sema = nesneMi(ozellikler[anahtar]) ? ozellikler[anahtar] : {};
    const etiket = kucukBasla(typeof sema.title === 'string' ? sema.title : anahtar);
    if (deger === true) {
      parcalar.push(etiket);
    } else if (typeof deger === 'number' && Number.isFinite(deger)) {
      const oranMi = sema.maximum === 1;
      parcalar.push(
        t('yonetim-turler:kosul.onizleme.sonucOlsun', {
          etiket,
          deger: oranMi ? yuzde(deger) : sayi(deger),
        }),
      );
    } else if (typeof deger === 'string' && deger !== '') {
      parcalar.push(t('yonetim-turler:kosul.onizleme.sonucOlsun', { etiket, deger }));
    }
  }
  if (parcalar.length === 0) {
    return t('yonetim-turler:kosul.onizleme.sonucYok');
  }
  return bagla(parcalar, 'and', t);
}

/** Bütün kuralı tek cümle yazar: "Eğer …, … olsun." */
export function kuralOnizleme(
  model: KosulModeli,
  degiskenler: KosulDegiskeni[],
  sonuc: Record<string, unknown>,
  sonucSemasi: unknown,
  t: TFunction,
): string {
  if (model.satirlar.length === 0) {
    return t('yonetim-turler:kosul.onizleme.kosulYok');
  }
  return t('yonetim-turler:kosul.onizleme.kural', {
    kosul: kosulOnizleme(model, degiskenler, t),
    sonuc: sonucOnizleme(sonuc, sonucSemasi, t),
  });
}
