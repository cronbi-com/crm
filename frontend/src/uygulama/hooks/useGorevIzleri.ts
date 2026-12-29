import { useState } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import { useGorevDegistir, useGorevEkle, type Gorev, type GorevDegisikligi } from './useGorevYazma';

/** İşlem yapılacak görev. "Bugün" satırı da görev listesi de bu alanları taşır. */
export type GorevHedefi = Pick<Gorev, 'kod' | 'surum' | 'kayit_turu' | 'kayit_kodu'>;

/** Kullanıcının bu ekranda işlem yaptığı görevin son hâli. */
export interface GorevIzi {
  /** Kutunun değeri. İstek sürerken kullanıcının seçtiği değer hemen görünür. */
  tamam: boolean;
  bekliyor: boolean;
  /** Sunucunun son yanıtı. İlk istek sürerken `null`. */
  gorev: Gorev | null;
  /** Görevin günü bu ekranda değiştiyse doğrudur. */
  gunDegisti: boolean;
  /** Kayıtta açık görev kalmadıysa doğrudur. Ekran yeni takip görevi önerir. */
  siradaki: boolean;
  /** Önerilen takip görevi eklendiyse doğrudur. */
  takipEklendi: boolean;
}

const BOS_IZ: GorevIzi = {
  tamam: false,
  bekliyor: false,
  gorev: null,
  gunDegisti: false,
  siradaki: false,
  takipEklendi: false,
};

/**
 * Görevleri yerinde bitirme, geri alma, erteleme ve düzenleme.
 * Her görevin son hâli burada durur. Liste yenilense de satır yerinde kalır ve sonucu gösterir.
 * İstek hata verirse satır eski hâline döner. Sürüm eskiyse iz silinir ve sunucunun yeni satırı görünür.
 */
export function useGorevIzleri() {
  const degistirme = useGorevDegistir();
  const ekleme = useGorevEkle();
  const [izler, setIzler] = useState<Readonly<Record<string, GorevIzi>>>({});

  function yaz(kod: string, iz: GorevIzi | undefined) {
    setIzler((onceki) => {
      if (iz) return { ...onceki, [kod]: iz };
      return Object.fromEntries(Object.entries(onceki).filter(([x]) => x !== kod));
    });
  }

  /** İsteği gönderir ve yanıtı döner. Aynı görevin isteği sürüyorsa `null` döner. */
  async function degistir(
    hedef: GorevHedefi,
    degisiklik: GorevDegisikligi,
    simdikiTamam: boolean,
    /** Formun açıldığı andaki sürüm. Verilmezse satırın son sürümü gider. */
    formSurumu?: string,
  ): Promise<Gorev | null> {
    const eski = izler[hedef.kod];
    if (eski?.bekliyor) return null;
    const tamam = degisiklik.durum ? degisiklik.durum === 'tamamlandi' : simdikiTamam;
    yaz(hedef.kod, { ...BOS_IZ, ...eski, tamam, bekliyor: true });
    try {
      const gorev = await degistirme.mutateAsync({
        kod: hedef.kod,
        surum: formSurumu ?? eski?.gorev?.surum ?? hedef.surum,
        degisiklik,
      });
      yaz(hedef.kod, {
        tamam: gorev.durum === 'tamamlandi',
        bekliyor: false,
        gorev,
        gunDegisti: !degisiklik.durum,
        siradaki: gorev.siradaki_onerilir ?? false,
        takipEklendi: false,
      });
      return gorev;
    } catch (hata) {
      yaz(hedef.kod, hata instanceof ApiHatasi && hata.durum === 409 ? undefined : eski);
      throw hata;
    }
  }

  /** Biten görevin kaydına yeni takip görevi ekler. */
  async function takipEkle(hedef: GorevHedefi, alanlar: Record<string, unknown>): Promise<Gorev> {
    const yeni = await ekleme.mutateAsync({
      kayit_turu: hedef.kayit_turu,
      kayit_kodu: hedef.kayit_kodu,
      alanlar,
    });
    const iz = izler[hedef.kod];
    if (iz) yaz(hedef.kod, { ...iz, siradaki: false, takipEklendi: true });
    return yeni;
  }

  return {
    izler,
    degistir,
    takipEkle,
    /** İzi siler. Satır yeniden sunucunun listesinden gelir. */
    birak: (kod: string) => yaz(kod, undefined),
  };
}
