import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useOturum, type Proje, type Rol } from '@/baglanti/oturum';
import { yalnizSatisMi } from '@/ozellik/giris/rolGezinmesi';
import { sayi } from '@/uygulama/bicim';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { useBildirimSayisi } from '@/uygulama/hooks/useBildirimSayisi';
import { useKapsam } from '@/uygulama/hooks/useKapsam';
import {
  BILDIRIM_KIMLIGI,
  gezinmeModeli,
  rolAdi,
  type GezinmeModeli,
  type MenuSayaci,
} from './gezinme';

export interface KabukModeli {
  gezinme: GezinmeModeli;
  /**
   * Menü öğelerinin sayaçları. Anahtar adres kimliğidir. Sayı sıfırsa öğenin sayacı yoktur.
   * Şimdilik yalnız "Bildirimler" öğesinin sayacı vardır. Sayıyı sunucu verir.
   */
  sayaclar: Readonly<Record<string, MenuSayaci>>;
  ekranAdi: string;
  rol: Rol;
  rolAdi: string;
  proje: Proje | null;
}

/** İki kabuğun ortak görünüm modeli. Oturum yoksa en dar rol olan "Ortak" kullanılır. */
export function useKabukModeli(): KabukModeli {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  const { ay } = useKapsam();
  const { kimlik } = useAktifAdres();
  const { baslik } = useAdresBasligi(kimlik);
  const rol: Rol = oturum?.aktifRol ?? 'ortak';
  const cevir = useMemo(() => (anahtar: string) => t(anahtar), [t]);
  const yalnizSatis = oturum !== null && yalnizSatisMi(rol, oturum.ortakKodu);
  const gezinme = useMemo(
    () => gezinmeModeli(rol, cevir, ay, yalnizSatis),
    [rol, cevir, ay, yalnizSatis],
  );
  const bildirimOgesi = gezinme.satis.find((o) => o.kimlik === BILDIRIM_KIMLIGI);
  // Sayı yalnız oturum varken ve rol "Bildirimler" sayfasını görüyorken istenir.
  const okunmamis = useBildirimSayisi(oturum !== null && bildirimOgesi !== undefined);
  const sayaclar = useMemo((): Readonly<Record<string, MenuSayaci>> => {
    if (!bildirimOgesi || okunmamis === null || okunmamis <= 0) return {};
    return {
      [BILDIRIM_KIMLIGI]: {
        metin: sayi(okunmamis),
        erisilebilirAd: t('ortak:kabuk.okunmamisBildirim', {
          etiket: bildirimOgesi.etiket,
          sayi: sayi(okunmamis),
        }),
      },
    };
  }, [bildirimOgesi, okunmamis, t]);
  return {
    gezinme,
    sayaclar,
    ekranAdi: baslik,
    rol,
    rolAdi: oturum ? rolAdi(oturum.aktifRol, cevir) : '',
    proje: oturum?.proje ?? null,
  };
}
