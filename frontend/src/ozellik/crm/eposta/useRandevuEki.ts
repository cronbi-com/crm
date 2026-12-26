/**
 * Adayın randevu bağlantısını e-postaya ekleyen ViewModel kancası.
 *
 * Çalışan bağlantı varsa sunucu onu verir. Yoksa önce yeni bağlantı oluşturur.
 * E-postaya adresi sunucu yazar. Ekran yalnız kullanıcının seçimini taşır.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../ortak/model';
import { useAdayRandevusu, useRandevuBaglantisiOlustur } from '../sorgular';
import type { EpostaGonderimModeli } from './useEpostaGonderimi';

export function useRandevuEki(adayKodu: string, model: EpostaGonderimModeli) {
  const { t } = useTranslation();
  const randevu = useAdayRandevusu(adayKodu);
  const olustur = useRandevuBaglantisiOlustur(adayKodu);
  const [hata, setHata] = useState<string | null>(null);

  async function degistir() {
    if (olustur.isPending) return;
    setHata(null);
    if (model.randevuVar) {
      model.randevuSec(false);
      return;
    }
    try {
      await olustur.mutateAsync();
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
      return;
    }
    model.randevuSec(true);
  }

  return {
    /** Kapanan ya da görüşmesi biten adayın randevusu olmaz. O adayda düğme de yoktur. */
    gorunur: randevu.data?.verilebilir === true,
    var: model.randevuVar,
    bekliyor: olustur.isPending,
    hata,
    degistir,
  };
}
