import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { OzellikAdi } from '@/uygulama/adresler';
import type { Yerlesim } from '@/uygulama/hooks/useYerlesim';

/**
 * Özellik sayfalarını gerektiğinde ve yerleşime göre yükler.
 *
 * Bir özellik üç giriş dosyası verebilir:
 * - `src/ozellik/<ad>/telefon.tsx`: yalnız telefon kabuğunda yüklenir.
 * - `src/ozellik/<ad>/masaustu.tsx`: yalnız masaüstü kabuğunda yüklenir.
 * - `src/ozellik/<ad>/index.tsx`: yerleşime özel dosya yoksa ikisinde de kullanılır.
 *
 * Her giriş dosyası ayrı parça (chunk) olur. Telefonda masaüstü parçası indirilmez.
 * Masaüstünde telefon parçası indirilmez. İki dosya ortak ViewModel kullanabilir.
 * Telefon kodu masaüstü kodunu içe aktaramaz. Masaüstü kodu da telefon kodunu
 * içe aktaramaz. Lint kuralı bunu denetler.
 *
 * Her giriş dosyası varsayılan dışa aktarımla bir sayfa bileşeni verir.
 * Sayfa `adresKimligi` özelliğini alır.
 */
export interface OzellikSayfasiOzellikleri {
  adresKimligi: string;
}

type OzellikModulu = { default: ComponentType<OzellikSayfasiOzellikleri> };
type OzellikBileseni = LazyExoticComponent<ComponentType<OzellikSayfasiOzellikleri>>;

const ortakYukleyiciler = import.meta.glob<OzellikModulu>('../ozellik/*/index.tsx');
const telefonYukleyicileri = import.meta.glob<OzellikModulu>('../ozellik/*/telefon.tsx');
const masaustuYukleyicileri = import.meta.glob<OzellikModulu>('../ozellik/*/masaustu.tsx');
const onbellek = new Map<string, OzellikBileseni>();

function yukleyiciBul(ozellik: OzellikAdi, yerlesim: Yerlesim): () => Promise<OzellikModulu> {
  const ozel =
    yerlesim === 'telefon'
      ? telefonYukleyicileri[`../ozellik/${ozellik}/telefon.tsx`]
      : masaustuYukleyicileri[`../ozellik/${ozellik}/masaustu.tsx`];
  const yukleyici = ozel ?? ortakYukleyiciler[`../ozellik/${ozellik}/index.tsx`];
  if (!yukleyici) {
    throw new Error(`"${ozellik}" özelliğinin giriş dosyası yok.`);
  }
  return yukleyici;
}

/**
 * Özelliğin tembel yüklenen sayfa bileşenini döner.
 * Aynı özellik ve yerleşim için aynı bileşeni verir.
 */
export function ozellikBileseni(ozellik: OzellikAdi, yerlesim: Yerlesim): OzellikBileseni {
  const anahtar = `${ozellik}:${yerlesim}`;
  let bilesen = onbellek.get(anahtar);
  if (!bilesen) {
    bilesen = lazy(yukleyiciBul(ozellik, yerlesim));
    onbellek.set(anahtar, bilesen);
  }
  return bilesen;
}

/** Sayfa açılmadan önce özelliğin bu yerleşimdeki kodunu indirir. */
export function ozellikOnYukle(ozellik: OzellikAdi, yerlesim: Yerlesim): Promise<unknown> {
  return yukleyiciBul(ozellik, yerlesim)();
}
