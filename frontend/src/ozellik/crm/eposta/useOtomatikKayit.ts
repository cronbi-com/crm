import { useCallback, useEffect, useRef, useState } from 'react';

/** Kullanıcı yazmayı bırakınca bu kadar beklenir, sonra kaydedilir. Her harf ayrı istek olmaz. */
export const KAYIT_BEKLEMESI = 800;

export type KayitDurumu = 'bos' | 'kaydediliyor' | 'kaydedildi' | 'hata';

/**
 * Değişikliği kendiliğinden kaydeden kanca. Aynı anda tek kayıt isteği gider.
 * İstek sürerken gelen değişiklik bekler ve ardından kaydedilir. Böylece son yazılan kalır.
 * Kaydedilemeyen değer kaybolmaz. Sonraki değişiklik ya da `bosalt` onu yeniden dener.
 */
export function useOtomatikKayit<T>(kaydet: (deger: T) => Promise<unknown>) {
  const [durum, setDurum] = useState<KayitDurumu>('bos');
  const [hata, setHata] = useState<unknown>(null);
  const bekleyen = useRef<{ deger: T } | null>(null);
  const suren = useRef<Promise<boolean> | null>(null);
  const zamanlayici = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sonKaydet = useRef(kaydet);
  useEffect(() => {
    sonKaydet.current = kaydet;
  });

  /** Bekleyen değişikliği şimdi kaydeder. Hepsi kaydedildiyse doğru döner. */
  const bosalt = useCallback(async (): Promise<boolean> => {
    clearTimeout(zamanlayici.current);
    if (suren.current) await suren.current;
    // Beklerken başka bir çağrı yeni kaydı başlatmış olabilir. O kayıt da beklenir.
    if (suren.current) return suren.current;
    const is = bekleyen.current;
    if (!is) return true;
    bekleyen.current = null;
    suren.current = (async () => {
      try {
        await sonKaydet.current(is.deger);
        if (!bekleyen.current) setDurum('kaydedildi');
        setHata(null);
        return true;
      } catch (h) {
        bekleyen.current ??= is;
        setHata(h);
        setDurum('hata');
        return false;
      } finally {
        suren.current = null;
      }
    })();
    return suren.current;
  }, []);

  const degisti = useCallback(
    (deger: T) => {
      bekleyen.current = { deger };
      setDurum('kaydediliyor');
      clearTimeout(zamanlayici.current);
      zamanlayici.current = setTimeout(() => void bosalt(), KAYIT_BEKLEMESI);
    },
    [bosalt],
  );

  /** Kaydedilemeyen değişikliği bırakır. Ekran kaydedilmiş son hâle dönerken kullanılır. */
  const vazgec = useCallback(() => {
    clearTimeout(zamanlayici.current);
    bekleyen.current = null;
    setHata(null);
    setDurum('bos');
  }, []);

  useEffect(() => {
    // Kullanıcı sayfadan çıkarsa ya da sekmeyi gizlerse son değişiklik beklemeden kaydedilir.
    const gizlenince = () => {
      if (document.visibilityState === 'hidden') void bosalt();
    };
    document.addEventListener('visibilitychange', gizlenince);
    return () => {
      document.removeEventListener('visibilitychange', gizlenince);
      void bosalt();
    };
  }, [bosalt]);

  return { durum, hata, degisti, bosalt, vazgec };
}
