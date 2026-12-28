/**
 * Teklif formunun canlı hesabı. Yeni teklif, düzenleme ve kopyalama aynı kancayı kullanır.
 *
 * Kullanıcı ürün seçtikçe sunucudan hesap ister. Bu kanca tutar hesaplamaz.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../ortak/model';
import { useTeklifOnizlemeSorgusu, type FormVerisi } from '../sorgular';
import { tutarCumlesi } from './Paketler';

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
  if (kalemler.length === 0) return null;
  // Sunum fiyatın nasıl hesaplanacağını söyler: tek toplam ya da ayrı paketler.
  const sunum = typeof alanlar.sunum === 'string' ? { sunum: alanlar.sunum } : {};
  return { ...sunum, para_birimi: alanlar.para_birimi, kalemler };
}

/** `ilk` formun ilk değerleridir. Kullanıcı bir şey yazana kadar hesap bu değerlerle istenir. */
export function useTeklifHesabi(firsatKodu: string, ilk: FormVerisi | null = null) {
  const { t } = useTranslation();
  const [canli, setCanli] = useState<FormVerisi | null>(null);
  const hesaplanacak = useMemo(() => hesaplanacakAlanlar(canli ?? ilk), [canli, ilk]);
  const onizleme = useTeklifOnizlemeSorgusu(firsatKodu, firsatKodu === '' ? null : hesaplanacak);

  // Kalem kalmayınca ya da sunucu hesabı reddedince eski hesap ekranda kalmaz.
  const hesap = hesaplanacak !== null && !onizleme.isError ? (onizleme.data ?? null) : null;
  return {
    hesap,
    hesapHatasi:
      hesaplanacak !== null && onizleme.isError
        ? (hataMesaji(onizleme.error) ?? t('crm:durum.islemHatasi'))
        : null,
    /** Ekran okuyucunun duyacağı tek cümle. Hesap yoksa `null`. */
    toplamCumlesi: hesap ? tutarCumlesi(t, hesap) : null,
    degis: setCanli,
    /** Formun canlı değeri. Kullanıcı bir şey yazmadıysa `null`. */
    canli,
  };
}

export type TeklifHesabiModeli = ReturnType<typeof useTeklifHesabi>;
