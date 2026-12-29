/**
 * Düzenleme formu açıkken kayıt değişirse iki tarafın bilgisini birleştiren saf işlevler.
 * Kullanıcının değiştirdiği alan formda kalır. Dokunmadığı alan kaydın yeni bilgisini alır.
 */
import type { TFunction } from 'i18next';
import { secenekEtiketi, type JsonSema } from '@/katalog/semaForm';
import { sayi, tarih } from '@/uygulama/bicim';
import type { FormVerisi } from '../sorgular';

export interface Birlesme {
  degerler: FormVerisi;
  /** İki tarafın da değiştirdiği alanlar. Formda kullanıcınınki durur. */
  cakisan: string[];
  /** Yalnız başkasının değiştirdiği alanlar. Formda yeni bilgi yazar. */
  yenilenen: string[];
}

/** Boş metin, boş liste, kapalı anahtar ve eksik alan aynı şeydir: bilgi yok. */
const bosMu = (deger: unknown) =>
  deger === undefined ||
  deger === null ||
  deger === '' ||
  deger === false ||
  (Array.isArray(deger) && deger.length === 0);

const esitMi = (a: unknown, b: unknown) =>
  (bosMu(a) && bosMu(b)) || JSON.stringify(a) === JSON.stringify(b);

/**
 * @param taban Formun dayandığı kayıt. Kullanıcının neyi değiştirdiği buna göre bulunur.
 * @param formdaki Formda şu an yazan değerler. Boşaltılan alan burada yoktur.
 * @param yeni Kaydın sunucudaki yeni bilgileri.
 */
export function birlestir(
  sema: JsonSema,
  taban: FormVerisi,
  formdaki: FormVerisi,
  yeni: FormVerisi,
): Birlesme {
  const sonuc: Birlesme = { degerler: {}, cakisan: [], yenilenen: [] };
  const adlar = new Set([
    ...Object.keys(sema.properties ?? {}),
    ...Object.keys(formdaki),
    ...Object.keys(yeni),
  ]);
  for (const ad of adlar) {
    const alan = sema.properties?.[ad];
    const varsayilan = alan?.const ?? alan?.default;
    const eski = taban[ad] ?? varsayilan;
    const gelen = yeni[ad] ?? varsayilan;
    const yazilan = formdaki[ad];
    if (esitMi(yazilan, eski)) {
      if (gelen !== undefined) sonuc.degerler[ad] = gelen;
      if (!esitMi(gelen, eski)) sonuc.yenilenen.push(ad);
      continue;
    }
    // Boşaltılan alan boş kalır. Yoksa form şemadaki ilk değeri yeniden yazardı.
    if (yazilan !== undefined) sonuc.degerler[ad] = yazilan;
    else if (varsayilan !== undefined) sonuc.degerler[ad] = null;
    if (!esitMi(gelen, eski) && !esitMi(gelen, yazilan)) sonuc.cakisan.push(ad);
  }
  return sonuc;
}

export const alanAdi = (sema: JsonSema, ad: string) => sema.properties?.[ad]?.title ?? ad;

/** Alanın değerini cümle içinde okunacak biçimde yazar. */
export function alanDegeri(t: TFunction, sema: JsonSema, ad: string, deger: unknown): string {
  const alan = sema.properties?.[ad];
  if (typeof deger === 'boolean') return deger ? t('form:evet') : t('form:hayir');
  if (bosMu(deger)) return '';
  if (Array.isArray(deger)) return deger.map(String).join(', ');
  if (typeof deger !== 'string' && typeof deger !== 'number') return '';
  if (alan?.enum) return secenekEtiketi(alan, deger);
  if (typeof deger === 'number') return sayi(deger);
  return alan?.format === 'date' ? tarih(deger) : deger;
}
