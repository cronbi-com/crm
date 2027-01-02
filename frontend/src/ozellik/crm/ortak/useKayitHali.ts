/**
 * Bir yüzeydeki bütün yazmaların tek kayıt hâli: sürüyor, oldu, olmadı, yapılmadı ya da bilinmiyor.
 *
 * Sonuç cümlesi ve hata da buradadır. Yüzey ikisini tek yerde yazar (`KayitDurumu`), kişi hangi adımda olursa
 * olsun okur. Ayrılma sorusu da bu hâle bakar. Ekrandaki yazının ya da seçimin kalkması başarı sayılmaz.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { cevapGelmediMi, yazmaHatasi } from './model';

/** `bilinmiyor`: Cevap gelmedi. Kayıt yapılmış olabilir. */
type KayitSonu = 'oldu' | 'olmadi' | 'yapilmadi' | 'bilinmiyor';
export type KayitHali = 'suruyor' | KayitSonu | null;

/** Yazma isteği hiç gitmedi. Örneğin önce başka bir soru cevaplanacaktır. Cümlesi nedeni söyler. */
export class YapilmadiHatasi extends Error {}

interface Izlenen<T> {
  /** Kayıt sürerken yazan cümle. Düğme zaten bekliyorsa verilmez. */
  suruyor?: string;
  /** Kayıt olunca yazan cümle. */
  oldu?: (cevap: T) => string;
  /** Ret cümlesinin başında hangi işin olmadığını söyler. */
  olmadi?: string;
  /** Hatayı isteği gönderen form ya da yazı listesi kendisi yazar. */
  hatayiFormYazar?: boolean;
  /** Kişinin adımlarda yazdığı ya da seçtiği şeyin kaydı. Yeni yazı yalnız bunun sonucunu siler. */
  yazi?: boolean;
}

interface Biten {
  son: KayitSonu;
  sonuc: string | null;
  hata: string | null;
  yazi: boolean;
}
interface Kayit {
  suren: number;
  suruyor: string | null;
  /** Biten işler. Birlikte süren kayıtların cümleleri yan yana yazar. */
  bitenler: readonly Biten[];
}
const BOS: Kayit = { suren: 0, suruyor: null, bitenler: [] };
/** Kayıtlardan biri olmadıysa ortak sonuç "oldu" olmaz. */
const AGIRLIK: readonly KayitSonu[] = ['oldu', 'yapilmadi', 'olmadi', 'bilinmiyor'];

const cumle = (parcalar: readonly (string | null | undefined)[]) =>
  parcalar.filter(Boolean).join(' ') || null;

export function useKayitHali() {
  const { t } = useTranslation();
  const [kayit, setKayit] = useState<Kayit>(BOS);

  /**
   * Kaydı izler ve sonucunu geri verir. Yeni iş eski sonuçları siler.
   * Yeni yazı ise başka işin okunacak hatasını silmez.
   */
  const izle = useCallback(
    <T>(
      istek: Promise<T>,
      { suruyor, oldu, olmadi, hatayiFormYazar, yazi = false }: Izlenen<T> = {},
    ): Promise<T> => {
      setKayit((eski) => {
        const kalan = yazi ? eski.bitenler.filter((b) => !b.yazi && b.hata !== null) : [];
        return {
          suren: eski.suren + 1,
          suruyor: suruyor ?? eski.suruyor,
          bitenler: eski.suren > 0 ? eski.bitenler : kalan,
        };
      });
      const bitti = (son: KayitSonu, sonuc: string | null, hata: string | null) =>
        setKayit((eski) => ({
          suren: eski.suren - 1,
          suruyor: eski.suren === 1 ? null : eski.suruyor,
          bitenler: [...eski.bitenler, { son, sonuc, hata, yazi }],
        }));
      return istek.then(
        (cevap) => {
          bitti('oldu', oldu?.(cevap) ?? null, null);
          return cevap;
        },
        (h: unknown) => {
          const yapilmadi = h instanceof YapilmadiHatasi;
          const bilinmiyor = !yapilmadi && cevapGelmediMi(h);
          let neden = yapilmadi ? h.message : yazmaHatasi(t, h);
          let son: KayitSonu = 'olmadi';
          if (yapilmadi) son = 'yapilmadi';
          else if (bilinmiyor) son = 'bilinmiyor';
          else neden = cumle([olmadi, neden]) ?? neden;
          bitti(son, null, hatayiFormYazar ? null : neden);
          // Hatayı form yazıyorsa o da aynı cümleyi yazar.
          throw bilinmiyor ? new ApiHatasi('cevap-gelmedi', neden, 0) : h;
        },
      );
    },
    [t],
  );

  /** Kişi yeni bir şey yazdı ya da seçti. Yalnız eski yazının sonucu silinir. */
  const birak = useCallback(
    () =>
      setKayit((eski) =>
        eski.suren > 0 ? eski : { ...eski, bitenler: eski.bitenler.filter((b) => !b.yazi) },
      ),
    [],
  );

  /** Ekranın başka yerinde biten işin cümlesi. Boş değer eski sonucu siler, hata okunana kadar durur. */
  const yaz = useCallback(
    (sonuc: string | null) =>
      setKayit((eski) => ({
        ...eski,
        bitenler:
          sonuc === null
            ? eski.bitenler.map((b) => ({ ...b, sonuc: null }))
            : [{ son: 'oldu', sonuc, hata: null, yazi: false }],
      })),
    [],
  );

  const sonlar = kayit.bitenler.map((b) => AGIRLIK.indexOf(b.son));
  const hal: KayitHali = kayit.suren > 0 ? 'suruyor' : (AGIRLIK[Math.max(...sonlar)] ?? null);
  return {
    hal,
    sonuc: kayit.suruyor ?? cumle(kayit.bitenler.map((b) => b.sonuc)),
    hata: cumle(kayit.bitenler.map((b) => b.hata)),
    izle,
    birak,
    yaz,
  };
}

export type KayitModeli = ReturnType<typeof useKayitHali>;
