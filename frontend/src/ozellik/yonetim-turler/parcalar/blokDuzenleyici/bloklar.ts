/**
 * Taslaktaki blok listesini değiştiren saf işlevler.
 *
 * Her değişiklik bütün listeyi sunucuya gönderir. Sunucu blokların anlatımını yeniden yazar.
 * Bu işlevler hesap yapmaz. Yalnız listenin sırasını ve ayarlarını değiştirir.
 */
import { asilTur, siraliAlanlar, type FormVerisi, type JsonSema } from '@/katalog/semaForm';
import type { KuralBloguTuru, TaslakIstegi } from '../../sorgular';
import {
  jsonLogicDuzenleyiciMi,
  jsonLogictenModel,
  modelHatalari,
  type KosulDegiskeni,
} from '../kosulKurucu';

/** Sunucuya giden tek blok. */
export interface TaslakBlogu {
  tur: KuralBloguTuru | string;
  ayarlar: FormVerisi;
}

export type TasimaYonu = 'yukari' | 'asagi';

export function bloguTasi<T>(bloklar: readonly T[], sira: number, yon: TasimaYonu): readonly T[] {
  const hedef = yon === 'yukari' ? sira - 1 : sira + 1;
  if (sira < 0 || sira >= bloklar.length || hedef < 0 || hedef >= bloklar.length) {
    return bloklar;
  }
  const yeni = [...bloklar];
  [yeni[sira], yeni[hedef]] = [yeni[hedef] as T, yeni[sira] as T];
  return yeni;
}

export function bloguCikar<T>(bloklar: readonly T[], sira: number): T[] {
  return bloklar.filter((_blok, yer) => yer !== sira);
}

export function bloguEkle<T extends TaslakBlogu>(
  bloklar: readonly T[],
  tur: string,
  ayarlar: FormVerisi,
): TaslakBlogu[] {
  return [...bloklar, { tur, ayarlar }];
}

export function ayariDegistir<T extends TaslakBlogu>(
  bloklar: readonly T[],
  sira: number,
  ayarlar: FormVerisi,
): TaslakBlogu[] {
  return bloklar.map((blok, yer) => (yer === sira ? { tur: blok.tur, ayarlar } : blok));
}

/** PUT gövdesini kurar. Sunucunun eklediği ad, anlatım ve şema gönderilmez. */
export function taslakGovdesi(
  yururlukTarihi: string | null,
  bloklar: readonly TaslakBlogu[],
): TaslakIstegi {
  return {
    yururluk_tarihi: yururlukTarihi,
    bloklar: bloklar.map((blok) => ({
      tur: blok.tur as KuralBloguTuru,
      ayarlar: blok.ayarlar,
    })),
  };
}

/** Şemadaki `default` değerlerinden yeni bloğun ilk ayarlarını kurar. */
export function varsayilanAyarlar(sema: JsonSema): FormVerisi {
  const sonuc: FormVerisi = {};
  for (const [ad, alt] of siraliAlanlar(sema)) {
    if (alt.default !== undefined) {
      sonuc[ad] = alt.default;
    } else if (asilTur(alt) === 'object') {
      const ic = varsayilanAyarlar(alt);
      if (Object.keys(ic).length > 0) {
        sonuc[ad] = ic;
      }
    }
  }
  return sonuc;
}

/** Alan JSONLogic düzenleyicisiyle çizilecekse doğrudur. */
export function jsonLogicMi(sema: JsonSema): boolean {
  return jsonLogicDuzenleyiciMi(sema);
}

/** JSONLogic düzenleyicili ilk alanın adını verir. Yoksa `null` döner. */
export function jsonLogicAlani(sema: JsonSema): string | null {
  const bulunan = siraliAlanlar(sema).find(([, alt]) => jsonLogicMi(alt));
  return bulunan ? bulunan[0] : null;
}

/** Şemanın kopyasını verir. Verilen alan kopyada yoktur. */
export function alansizSema(sema: JsonSema, alan: string): JsonSema {
  const ozellikler = Object.fromEntries(
    Object.entries(sema.properties ?? {}).filter(([ad]) => ad !== alan),
  );
  return {
    ...sema,
    properties: ozellikler,
    required: sema.required?.filter((ad) => ad !== alan),
  };
}

function bosMu(deger: unknown): boolean {
  if (deger === undefined || deger === null) return true;
  return typeof deger === 'object' && !Array.isArray(deger) && Object.keys(deger).length === 0;
}

/**
 * Koşulun ilk eksiğini düz cümleyle verir. Eksik yoksa `null` döner.
 * Kurucunun okuyamadığı dolu koşulu engellemez. Onu sunucu denetler.
 */
export function kosulHatasi(kosul: unknown, degiskenler: KosulDegiskeni[]): string | null {
  const model = jsonLogictenModel(kosul);
  if (!model && !bosMu(kosul)) return null;
  return modelHatalari(model ?? { baglac: 'and', satirlar: [] }, degiskenler)[0] ?? null;
}

/** Sıradan bağımsız blok anahtarları: "kota#0", aynı türün ikincisi "kosullu-kural#1". */
export function blokAnahtarlari(turler: readonly string[]): string[] {
  const sayac = new Map<string, number>();
  return turler.map((tur) => {
    const kacinci = sayac.get(tur) ?? 0;
    sayac.set(tur, kacinci + 1);
    return `${tur}#${kacinci}`;
  });
}
