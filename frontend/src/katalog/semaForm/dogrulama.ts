import type { FormRule } from 'antd';
import i18next from 'i18next';
import { sayi } from '@/uygulama/bicim';
import { alanTuruBelirle } from './eslestirme';
import { telefonSorunu } from '@/katalog/TelefonGirisi';
import { asilTur, nesneMi, siraliAlanlar, type JsonSema } from './sema';

/**
 * Şemadan doğrulama.
 *
 * Bu denetim yalnız kullanıcıya yardım eder. Hatayı gönderimden önce gösterir.
 * Asıl doğrulamayı sunucu yapar. Sunucu her kaydı aynı şemayla yeniden doğrular.
 * Sunucunun hata mesajı bu denetimden önce gelir.
 */

export interface DogrulamaHatasi {
  /** Alanın noktalı yolu, örneğin `esikler.1.oran`. */
  yol: string;
  mesaj: string;
}

export type Ceviri = (anahtar: string, secenek?: Record<string, unknown>) => string;

const varsayilanCeviri: Ceviri = (anahtar, secenek) => i18next.t(anahtar, secenek);

const EPOSTA_DESENI = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TARIH_DESENI = /^(\d{4})-(\d{2})-(\d{2})$/;

export function bosMu(deger: unknown): boolean {
  return (
    deger === undefined ||
    deger === null ||
    (typeof deger === 'string' && deger.trim() === '') ||
    (Array.isArray(deger) && deger.length === 0)
  );
}

function gecerliTarihMi(deger: string): boolean {
  const eslesme = TARIH_DESENI.exec(deger);
  if (!eslesme) {
    return false;
  }
  const [yil, ay, gun] = [Number(eslesme[1]), Number(eslesme[2]), Number(eslesme[3])];
  const tarih = new Date(Date.UTC(yil, ay - 1, gun));
  return (
    tarih.getUTCFullYear() === yil && tarih.getUTCMonth() === ay - 1 && tarih.getUTCDate() === gun
  );
}

function gecerliAdresMi(deger: string): boolean {
  try {
    const adres = new URL(deger);
    return adres.protocol === 'https:' || adres.protocol === 'http:';
  } catch {
    return false;
  }
}

function desenUyarMi(desen: string, deger: string): boolean {
  try {
    return new RegExp(desen, 'u').test(deger);
  } catch {
    // Sunucu bozuk desen gönderirse istemci engellemez. Sunucu yine doğrular.
    return true;
  }
}

function katMi(deger: number, kat: number): boolean {
  const bolum = deger / kat;
  return Math.abs(bolum - Math.round(bolum)) < 1e-9;
}

function secenekteMi(sema: JsonSema, deger: unknown): boolean {
  if (!sema.enum) {
    return true;
  }
  return sema.enum.some((secenek) => secenek === deger);
}

/** Boş alanın mesajı. Seçimli alanlarda "Listeden bir seçenek seçin." olur. */
function zorunluMesaji(sema: JsonSema, t: Ceviri): string {
  const tur = alanTuruBelirle(sema);
  if (tur === 'secim' || tur === 'cokluSecim') {
    return t('form:dogrulama.secim');
  }
  if (tur === 'liste') {
    return t('form:dogrulama.enAzSatir', { sayi: sayi(Math.max(sema.minItems ?? 1, 1)) });
  }
  return t('form:dogrulama.zorunlu');
}

function sayiHatasi(sema: JsonSema, deger: unknown, t: Ceviri): string | null {
  const tamSayiMi = asilTur(sema) === 'integer';
  if (typeof deger !== 'number' || !Number.isFinite(deger)) {
    return tamSayiMi ? t('form:dogrulama.tamSayi') : t('form:dogrulama.sayi');
  }
  if (tamSayiMi && !Number.isInteger(deger)) {
    return t('form:dogrulama.tamSayi');
  }
  if (sema.minimum !== undefined && deger < sema.minimum) {
    return t('form:dogrulama.enAz', { sayi: sayi(sema.minimum) });
  }
  if (sema.maximum !== undefined && deger > sema.maximum) {
    return t('form:dogrulama.enCok', { sayi: sayi(sema.maximum) });
  }
  if (sema.exclusiveMinimum !== undefined && deger <= sema.exclusiveMinimum) {
    return t('form:dogrulama.buyukOlmali', { sayi: sayi(sema.exclusiveMinimum) });
  }
  if (sema.exclusiveMaximum !== undefined && deger >= sema.exclusiveMaximum) {
    return t('form:dogrulama.kucukOlmali', { sayi: sayi(sema.exclusiveMaximum) });
  }
  if (sema.multipleOf !== undefined && sema.multipleOf > 0 && !katMi(deger, sema.multipleOf)) {
    return t('form:dogrulama.katOlmali', { sayi: sayi(sema.multipleOf) });
  }
  return null;
}

function metinHatasi(sema: JsonSema, deger: unknown, t: Ceviri): string | null {
  if (typeof deger !== 'string') {
    return t('form:dogrulama.metin');
  }
  const uzunluk = [...deger].length;
  if (sema.minLength !== undefined && uzunluk < sema.minLength) {
    return t('form:dogrulama.enAzKarakter', { sayi: sayi(sema.minLength) });
  }
  if (sema.maxLength !== undefined && uzunluk > sema.maxLength) {
    return t('form:dogrulama.enCokKarakter', { sayi: sayi(sema.maxLength) });
  }
  if (sema.format === 'email' && !EPOSTA_DESENI.test(deger)) {
    return t('form:dogrulama.eposta');
  }
  if (sema.format === 'uri' && !gecerliAdresMi(deger)) {
    return t('form:dogrulama.adres');
  }
  if (sema.format === 'date' && !gecerliTarihMi(deger)) {
    return t('form:dogrulama.tarih');
  }
  if (sema.pattern !== undefined && !desenUyarMi(sema.pattern, deger)) {
    return t('form:dogrulama.desen');
  }
  return null;
}

function telefonHatasi(sema: JsonSema, deger: unknown, t: Ceviri): string | null {
  const sorun = typeof deger === 'string' ? telefonSorunu(deger) : null;
  if (sorun) {
    return t(sorun === 'turkiye' ? 'form:dogrulama.telefonTurkiye' : 'form:dogrulama.telefon');
  }
  return metinHatasi(sema, deger, t);
}

function satirHatasi(sema: JsonSema, deger: unknown, t: Ceviri, secimMi: boolean): string | null {
  if (!Array.isArray(deger)) {
    return t('form:dogrulama.zorunlu');
  }
  if (sema.minItems !== undefined && deger.length < sema.minItems) {
    return secimMi
      ? t('form:dogrulama.enAzSecim', { sayi: sayi(sema.minItems) })
      : t('form:dogrulama.enAzSatir', { sayi: sayi(sema.minItems) });
  }
  if (sema.maxItems !== undefined && deger.length > sema.maxItems) {
    return secimMi
      ? t('form:dogrulama.enCokSecim', { sayi: sayi(sema.maxItems) })
      : t('form:dogrulama.enCokSatir', { sayi: sayi(sema.maxItems) });
  }
  if (secimMi && sema.items && !deger.every((oge) => secenekteMi(sema.items ?? {}, oge))) {
    return t('form:dogrulama.secim');
  }
  return null;
}

/**
 * Tek bir alanın ilk hatasını verir. Hata yoksa `null` döner.
 * Nesne ve liste satırlarının iç alanlarına bakmaz. Onları `semayaGoreDogrula` dolaşır.
 */
export function alanHatasi(
  sema: JsonSema,
  deger: unknown,
  zorunlu: boolean,
  t: Ceviri = varsayilanCeviri,
): string | null {
  if (bosMu(deger)) {
    return zorunlu ? zorunluMesaji(sema, t) : null;
  }
  const tur = alanTuruBelirle(sema);
  switch (tur) {
    case 'secim':
      return secenekteMi(sema, deger) ? null : t('form:dogrulama.secim');
    case 'metin':
    case 'eposta':
    case 'adres':
    case 'tarih':
    case 'parola':
    case 'cokSatir':
      return metinHatasi(sema, deger, t);
    case 'telefon':
      return telefonHatasi(sema, deger, t);
    case 'sayi':
    case 'tamSayi':
      return sayiHatasi(sema, deger, t);
    case 'evetHayir':
      return typeof deger === 'boolean' ? null : t('form:dogrulama.evetHayir');
    case 'cokluSecim':
      return satirHatasi(sema, deger, t, true);
    case 'liste':
      return satirHatasi(sema, deger, t, false);
    case 'nesne':
    case 'bilinmeyen':
      return null;
  }
}

function dolas(
  sema: JsonSema,
  deger: unknown,
  zorunlu: boolean,
  yol: string,
  t: Ceviri,
  hatalar: DogrulamaHatasi[],
): void {
  const tur = alanTuruBelirle(sema);
  if (tur === 'nesne') {
    const nesne = nesneMi(deger) ? deger : {};
    if (zorunlu || nesneMi(deger)) {
      nesneyiDolas(sema, nesne, yol, t, hatalar);
    }
    return;
  }
  const hata = alanHatasi(sema, deger, zorunlu, t);
  if (hata) {
    hatalar.push({ yol, mesaj: hata });
    return;
  }
  if (tur === 'liste' && Array.isArray(deger) && sema.items) {
    const satirSemasi = sema.items;
    deger.forEach((satir, sira) => {
      dolas(satirSemasi, satir, true, `${yol}.${sira}`, t, hatalar);
    });
  }
}

function nesneyiDolas(
  sema: JsonSema,
  nesne: Record<string, unknown>,
  yol: string,
  t: Ceviri,
  hatalar: DogrulamaHatasi[],
): void {
  const zorunlular = sema.required ?? [];
  for (const [ad, altSema] of siraliAlanlar(sema)) {
    const altYol = yol === '' ? ad : `${yol}.${ad}`;
    dolas(altSema, nesne[ad], zorunlular.includes(ad), altYol, t, hatalar);
  }
}

/**
 * Bütün veriyi şemaya göre denetler. Hataları form sırasıyla verir.
 * Testlerde ve gönderim öncesi denetimde kullanılır.
 * Sunucu yine kendi doğrulamasını yapar. Bu sonuç ona yardımcıdır.
 */
export function semayaGoreDogrula(
  sema: JsonSema,
  veri: unknown,
  t: Ceviri = varsayilanCeviri,
): DogrulamaHatasi[] {
  const hatalar: DogrulamaHatasi[] = [];
  dolas(sema, veri, true, '', t, hatalar);
  return hatalar;
}

/**
 * Şemadan antd Form kuralları kurar.
 * `required` kuralı antd'ye alanın zorunlu olduğunu söyler. Böylece `aria-required` eklenir.
 * Öteki kurallar `alanHatasi` ile aynı mesajları verir.
 */
export function antdKurallari(
  sema: JsonSema,
  zorunlu: boolean,
  t: Ceviri = varsayilanCeviri,
  /** Denetim anında kullanılacak şema. Verilmezse `sema` kullanılır. */
  anlikSema: () => JsonSema = () => sema,
): FormRule[] {
  const kurallar: FormRule[] = [];
  if (zorunlu) {
    kurallar.push({
      required: true,
      validator: (_kural, deger: unknown) =>
        bosMu(deger) ? Promise.reject(new Error(zorunluMesaji(sema, t))) : Promise.resolve(),
    });
  }
  kurallar.push({
    validator: (_kural, deger: unknown) => {
      if (bosMu(deger)) {
        return Promise.resolve();
      }
      const hata = alanHatasi(anlikSema(), deger, false, t);
      return hata ? Promise.reject(new Error(hata)) : Promise.resolve();
    },
  });
  return kurallar;
}
