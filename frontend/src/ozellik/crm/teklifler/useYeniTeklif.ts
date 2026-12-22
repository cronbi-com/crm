/**
 * Yeni teklif sayfasının ViewModel kancası.
 *
 * Fırsatı sunucudan okur. Kullanıcı ürün seçtikçe sunucudan hesap ister.
 * Bu kanca tutar hesaplamaz. İskontoyu, KDV'yi ve toplamı sunucu hesaplar.
 */
import { useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { gecerliKodMu, hataMesaji, paraMetni, sayfaDurumu } from '../ortak/model';
import {
  useFirsatSorgusu,
  useTeklifEkle,
  useTeklifOnizlemeSorgusu,
  type FormVerisi,
} from '../sorgular';

/**
 * Formun canlı değerinden hesaplanabilir kısmı ayırır.
 * Ürünü ve miktarı yazılmış kalemler sunucuya gider. Yarım kalem gitmez.
 */
export function hesaplanacakAlanlar(alanlar: FormVerisi | null): FormVerisi | null {
  if (!alanlar || typeof alanlar.para_birimi !== 'string' || !Array.isArray(alanlar.kalemler)) {
    return null;
  }
  const kalemler = (alanlar.kalemler as unknown[]).filter((kalem): kalem is FormVerisi => {
    if (typeof kalem !== 'object' || kalem === null) return false;
    const k = kalem as FormVerisi;
    return (
      typeof k.urun_kodu === 'string' &&
      typeof k.miktar === 'number' &&
      Number.isInteger(k.miktar) &&
      k.miktar >= 1
    );
  });
  return kalemler.length > 0 ? { para_birimi: alanlar.para_birimi, kalemler } : null;
}

export function useYeniTeklif(firsatKodu: string) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const gecerli = gecerliKodMu(firsatKodu);
  const firsatSorgusu = useFirsatSorgusu(gecerli ? firsatKodu : '');
  const firsat = firsatSorgusu.data?.firsat ?? null;
  const ekleme = useTeklifEkle(firsatKodu);
  const [canli, setCanli] = useState<FormVerisi | null>(null);
  const hesaplanacak = useMemo(() => hesaplanacakAlanlar(canli), [canli]);
  const onizleme = useTeklifOnizlemeSorgusu(gecerli ? firsatKodu : '', hesaplanacak);

  // Kalem kalmayınca ya da sunucu hesabı reddedince eski hesap ekranda kalmaz.
  const hesap = hesaplanacak !== null && !onizleme.isError ? (onizleme.data ?? null) : null;
  const hesapHatasi =
    hesaplanacak !== null && onizleme.isError
      ? (hataMesaji(onizleme.error) ?? t('crm:durum.islemHatasi'))
      : null;

  return {
    durum: sayfaDurumu(gecerli, firsatSorgusu),
    hataMesaji: hataMesaji(firsatSorgusu.error),
    tekrarDene: () => void firsatSorgusu.refetch(),
    firsatAdi: firsat?.ad ?? '',
    /** Kapalı fırsata teklif hazırlanmaz. Kuralı sunucu da uygular. */
    firsatKapali: firsat !== null && !firsat.acik,
    hesap,
    hesapHatasi,
    /** Ekran okuyucunun duyacağı tek cümle. Hesap yoksa `null`. */
    toplamCumlesi: hesap
      ? t('crm:teklif.toplam', { tutar: paraMetni(hesap.genel_toplam, hesap.para_birimi) })
      : null,
    degis: setCanli,
    kaydet: async (alanlar: FormVerisi) => {
      const yeni = await ekleme.mutateAsync(alanlar);
      await gezin({ to: `/crm/teklifler/${yeni.kod}` });
    },
  };
}

export type YeniTeklifModeli = ReturnType<typeof useYeniTeklif>;
