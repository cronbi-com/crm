import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useMenuTercihi } from '@/baglanti/api/menuTercihi';
import { useYapayZekaYonetimi } from '@/baglanti/api/yapayZeka';
import { projeAdi, useOturum, type Rol } from '@/baglanti/oturum';
import { yalnizSatisMi } from '@/ozellik/giris/rolGezinmesi';
import { sayi } from '@/uygulama/bicim';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { useBildirimSayisi } from '@/uygulama/hooks/useBildirimSayisi';
import { useKapsam } from '@/uygulama/hooks/useKapsam';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import {
  BILDIRIM_KIMLIGI,
  gezinmeModeli,
  rolAdi,
  sayacMetni,
  type GezinmeModeli,
  type GezinmeOgesi,
  type MenuSayaci,
} from './gezinme';

export interface KabukModeli {
  gezinme: GezinmeModeli;
  /**
   * Menü öğelerinin sayaçları. Anahtar adres kimliğidir. Sayı sıfırsa öğenin sayacı yoktur.
   * Şimdilik yalnız "Bildirimler" öğesinin sayacı vardır. Sayıyı sunucu verir.
   */
  sayaclar: Readonly<Record<string, MenuSayaci>>;
  /** Telefonun üst satırındaki "Bildirimler" bağlantısı. Rol bu sayfayı görmüyorsa `null` olur. */
  bildirimler: GezinmeOgesi | null;
  ekranAdi: string;
  rol: Rol;
  rolAdi: string;
  /**
   * Projenin ekranda yazan adı. Adı backend verir. Backend ad göndermediyse projenin kodu yazar.
   * Oturum yoksa boştur.
   */
  projeAdi: string | null;
}

/** İki kabuğun ortak görünüm modeli. Oturum yoksa en dar rol olan "Ortak" kullanılır. */
export function useKabukModeli(): KabukModeli {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  const { ay } = useKapsam();
  const { kimlik } = useAktifAdres();
  const { baslik } = useAdresBasligi(kimlik);
  const telefonda = useYerlesim() === 'telefon';
  const rol: Rol = oturum?.aktifRol ?? 'ortak';
  const cevir = useMemo(() => (anahtar: string) => t(anahtar), [t]);
  // Oturum yanıtında "sistem yöneticisi" alanı yoktur. Cevabı ayar ucu verir: 403 gelirse öğe gizlenir.
  const yapayZekaAyari = useYapayZekaYonetimi(oturum !== null);
  const yalnizSatis = oturum !== null && yalnizSatisMi(rol, oturum.ortakKodu);
  // Alt menü yalnız telefon kabuğundadır. Masaüstünde istek gitmez.
  const tercih = useMenuTercihi(oturum !== null && telefonda);
  const gezinme = useMemo(
    () => gezinmeModeli(rol, cevir, ay, { yapayZekaAyari, yalnizSatis }, tercih),
    [rol, cevir, ay, yapayZekaAyari, yalnizSatis, tercih],
  );
  const bildirimOgesi = gezinme.satis.find((o) => o.kimlik === BILDIRIM_KIMLIGI);
  // Sayı yalnız oturum varken ve rol "Bildirimler" sayfasını görüyorken istenir.
  const okunmamis = useBildirimSayisi(oturum !== null && bildirimOgesi !== undefined);
  const sayaclar = useMemo((): Readonly<Record<string, MenuSayaci>> => {
    if (!bildirimOgesi || okunmamis === null || okunmamis <= 0) return {};
    return {
      [BILDIRIM_KIMLIGI]: {
        metin: sayacMetni(okunmamis, sayi),
        sayi: sayi(okunmamis),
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
    bildirimler: bildirimOgesi ?? null,
    ekranAdi: baslik,
    rol,
    rolAdi: oturum ? rolAdi(oturum.aktifRol, cevir) : '',
    projeAdi: oturum ? projeAdi(oturum) : null,
  };
}
