import { useCallback, useEffect, useState } from 'react';

/**
 * Fotoğrafı `data:` adresine çevirir. İstoç panelinin güvenlik kuralı `blob:` adresli resme izin vermez:
 * `img-src 'self' data: https:`. Kural gevşetilmez. Sohbetteki karşılığı `public/sohbet-modul/ortak.js` içindedir.
 *
 * Sunucu dosyayı indirme türüyle verir. `tur` verilirse adrese o tür yazılır.
 */
export function veriAdresi(foto: Blob, tur?: string): Promise<string> {
  return new Promise((coz, reddet) => {
    const okuyucu = new FileReader();
    okuyucu.onload = () => coz(String(okuyucu.result));
    okuyucu.onerror = () => reddet(okuyucu.error ?? new Error('Fotoğraf okunamadı.'));
    okuyucu.readAsDataURL(tur ? foto.slice(0, foto.size, tur) : foto);
  });
}

export interface FotografAdresi {
  /** Hazırlanırken `undefined`, fotoğraf açılamazsa `null` olur. */
  adres: string | null | undefined;
  /** Resim öğesi hata verince çağrılır. Kırık resim ekranda kalmaz. */
  cizilemedi: () => void;
}

/**
 * Kart fotoğrafının ekranda görünen adresi. Fotoğraf değişince eski adres hemen bırakılır.
 * Geç okunan eski fotoğraf yazılmaz. Adres yalnız bileşen ekranda durduğu sürece bellekte kalır.
 */
export function useFotografAdresi(foto: Blob | null | undefined): FotografAdresi {
  const [okunan, setOkunan] = useState<{ foto: Blob; adres: string | null } | null>(null);
  useEffect(() => {
    if (!foto) return undefined;
    let gecerli = true;
    void veriAdresi(foto, 'image/jpeg')
      .catch(() => null)
      .then((adres) => {
        if (gecerli) setOkunan({ foto, adres });
      });
    return () => {
      gecerli = false;
    };
  }, [foto]);
  const cizilemedi = useCallback(() => {
    if (foto) setOkunan({ foto, adres: null });
  }, [foto]);
  if (!foto) return { adres: foto, cizilemedi };
  return { adres: okunan?.foto === foto ? okunan.adres : undefined, cizilemedi };
}
