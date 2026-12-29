/**
 * "Hazır yanıtlar" sayfasının ViewModel kancası.
 * Hazır yanıtı işletme sahibi ve operasyon yönetir. Yetkiyi sunucu denetler.
 * Silme iki adımdır: önce onay sorulur, sonra silinir.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useHazirYanitKaydet,
  useHazirYanitlarSorgusu,
  useHazirYanitSil,
  type FormVerisi,
  type HazirYanit,
} from '../sorgular';

export function useHazirYanitlar() {
  const { t } = useTranslation();
  const sorgu = useHazirYanitlarSorgusu();
  const kaydetme = useHazirYanitKaydet();
  const silme = useHazirYanitSil();
  const [silinecekKod, setSilinecekKod] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const liste = sorgu.data ?? [];
  const silinecek = liste.find((y) => y.kod === silinecekKod) ?? null;

  function konuCumlesi(kategori: HazirYanit['kategori']): string {
    if (kategori === 'satis-oncesi') {
      return t('crm:destek.hazir.konu', { ad: t('crm:destek.kategori.satisOncesi') });
    }
    if (kategori === 'satis-sonrasi') {
      return t('crm:destek.hazir.konu', { ad: t('crm:destek.kategori.satisSonrasi') });
    }
    return t('crm:destek.hazir.herKonu');
  }

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    yanitlar: liste.map((y) => ({
      kod: y.kod,
      surum: y.surum,
      baslik: y.baslik,
      icerik: y.icerik,
      konuCumlesi: konuCumlesi(y.kategori),
      /** Düzenleme formunun ilk değeri. */
      baslangic: {
        baslik: y.baslik,
        icerik: y.icerik,
        ...(y.kategori ? { kategori: y.kategori } : {}),
      } as FormVerisi,
    })),
    /** Çekmecedeki form bu işlevi çağırır. Kod yoksa ekler. Hata fırlarsa çekmece açık kalır. */
    kaydet: async (kod: string | null, alanlar: FormVerisi, surum: string) => {
      const yanit = kod === null ? null : { kod, surum };
      setSonuc(null);
      setHata(null);
      await kaydetme.mutateAsync({ yanit, alanlar });
      setSonuc(yanit ? t('crm:destek.hazir.kaydedildi') : t('crm:destek.hazir.eklendi'));
    },
    silinecek: silinecek ? { kod: silinecek.kod, baslik: silinecek.baslik } : null,
    silmeyiSor: (kod: string) => {
      setSonuc(null);
      setHata(null);
      setSilinecekKod(kod);
    },
    vazgec: () => setSilinecekKod(null),
    sil: async () => {
      if (!silinecek || silme.isPending) return;
      try {
        await silme.mutateAsync(silinecek.kod);
        setSonuc(t('crm:destek.hazir.silindi', { ad: silinecek.baslik }));
        setSilinecekKod(null);
      } catch (h) {
        setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
      }
    },
    siliniyor: silme.isPending,
    sonuc,
    hata,
  };
}

export type HazirYanitlarModeli = ReturnType<typeof useHazirYanitlar>;
