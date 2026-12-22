import { useCallback, useState } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import type { AdimDurumu } from '@/katalog/NumaraliAdimlar';
import { useAyKapanisiSorgusu, useKapanisIslemi, type AyKapanisi } from './model';
import type { KapanisAsamasi, KapanisIslemi } from './parcalar/sozler';

/**
 * Ay kapanışı ekranının görünüm modeli.
 *
 * Sayfa açılınca yalnız okuma yapılır. Hiçbir adım kendiliğinden çalışmaz.
 * Adım yalnız pencere açılıp onaylanınca sunucuya gider.
 * Tutarlar ve izinler sunucudan gelir. Bu kanca hesap yapmaz.
 */

/** Kapanışın dört aşaması. Sıra sunucunun durum makinesiyle aynıdır. */
export const ASAMALAR: readonly KapanisAsamasi[] = [
  'acik',
  'on_kapanis',
  'onayli',
  'odeme_talebi_acildi',
];

export interface AdimGorunumu {
  asama: KapanisAsamasi;
  durum: AdimDurumu;
}

/** Farklar bölümünde ne gösterileceği. */
export type FarkGorunumu = 'oncesi' | 'yok' | 'liste';

export interface EylemGorunumu {
  islem: KapanisIslemi;
  /** Sunucu bu kullanıcının adımı yapıp yapamayacağını söyler. */
  yapabilir: boolean;
}

export interface IslemHatasi {
  /** Sunucunun düz Türkçe mesajı. Sunucu mesaj vermediyse `null` olur. */
  mesaj: string | null;
}

/** Kapanış durumuna göre her adımın durumunu bulur. */
export function adimlariKur(durum: KapanisAsamasi): AdimGorunumu[] {
  const simdiki = ASAMALAR.indexOf(durum);
  return ASAMALAR.map((asama, sira) => ({
    asama,
    durum: sira <= simdiki ? 'yapildi' : sira === simdiki + 1 ? 'siradaki' : 'bekliyor',
  }));
}

function farkGorunumu(kapanis: AyKapanisi): FarkGorunumu {
  if (kapanis.durum === 'acik') return 'oncesi';
  return kapanis.farklar.length === 0 ? 'yok' : 'liste';
}

function hataDurumu(hata: unknown): number | null {
  return hata instanceof ApiHatasi ? hata.durum : null;
}

export function useAyKapanisi(ay: string) {
  const sorgu = useAyKapanisiSorgusu(ay);
  const islem = useKapanisIslemi(ay);
  const [diyalogAcik, setDiyalogAcik] = useState(false);
  /** Pencere açılınca adım sabitlenir. Yanıt gelince pencere metni değişmez. */
  const [diyalogIslemi, setDiyalogIslemi] = useState<KapanisIslemi | null>(null);
  const [sonIslem, setSonIslem] = useState<KapanisIslemi | null>(null);
  const [islemHatasi, setIslemHatasi] = useState<IslemHatasi | null>(null);

  const kapanis = sorgu.data;
  const sorguHataDurumu = sorgu.isError ? hataDurumu(sorgu.error) : null;
  const eylem: EylemGorunumu | null =
    kapanis?.sonraki_islem != null
      ? { islem: kapanis.sonraki_islem, yapabilir: kapanis.islem_yapabilir }
      : null;

  const yapilacak = eylem?.yapabilir ? eylem.islem : null;
  const diyaloguAc = useCallback(() => {
    if (!yapilacak) return;
    setIslemHatasi(null);
    setDiyalogIslemi(yapilacak);
    setDiyalogAcik(true);
  }, [yapilacak]);

  const diyaloguKapat = useCallback(() => {
    if (islem.isPending) return;
    setDiyalogAcik(false);
  }, [islem.isPending]);

  const { mutate, isPending } = islem;
  const onayla = useCallback(() => {
    if (!diyalogIslemi || isPending) return;
    setIslemHatasi(null);
    const gonderilen = diyalogIslemi;
    mutate(gonderilen, {
      onSuccess: () => {
        setSonIslem(gonderilen);
        setDiyalogAcik(false);
      },
      onError: (hata) => {
        setSonIslem(null);
        setIslemHatasi({ mesaj: hata instanceof ApiHatasi ? hata.mesaj : null });
        setDiyalogAcik(false);
      },
    });
  }, [diyalogIslemi, isPending, mutate]);

  return {
    yukleniyor: sorgu.isPending,
    yetkiYok: sorguHataDurumu === 403,
    kayitYok: sorguHataDurumu === 404,
    hata: sorgu.isError && sorguHataDurumu !== 403 && sorguHataDurumu !== 404,
    tekrarDene: () => void sorgu.refetch(),
    kapanis,
    adimlar: kapanis ? adimlariKur(kapanis.durum) : [],
    farkGorunumu: kapanis ? farkGorunumu(kapanis) : ('oncesi' as FarkGorunumu),
    eylem,
    odemeBaglantisi: kapanis?.durum === 'odeme_talebi_acildi',
    diyalogAcik,
    diyalogIslemi,
    diyaloguAc,
    diyaloguKapat,
    onayla,
    bekliyor: isPending,
    sonIslem,
    islemHatasi,
  };
}
