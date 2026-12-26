/**
 * Ayar kaydının tek bölümünü gösteren ekranların ViewModel kancası.
 *
 * "Teklif koşulları" ve "Yardım ekranındaki kişiler" aynı ayar kaydında durur. Her ekran yalnız
 * kendi bölümünü okur ve yazar. Öteki bölümlerin alanlarına dokunmaz.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { jsonSemaMi } from '@/katalog/semaForm';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useEpostaAyarKaydet,
  useEpostaAyarlariSorgusu,
  useFormSemasiSorgusu,
  type AyarBolumu,
  type FormVerisi,
} from '../sorgular';

export function useAyarBolumu(bolum: AyarBolumu) {
  const { t } = useTranslation();
  const sorgu = useEpostaAyarlariSorgusu();
  const semaSorgusu = useFormSemasiSorgusu(bolum);
  const kaydetme = useEpostaAyarKaydet();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [formSurumu, setFormSurumu] = useState(0);
  const ayarlar = sorgu.data;
  const ayarDurumu = sayfaDurumu(true, sorgu);

  return {
    /** Ayar okunamazsa onun durumu, okunursa formun şemasının durumu. */
    durum: ayarDurumu === 'hazir' ? sayfaDurumu(true, semaSorgusu) : ayarDurumu,
    hataMesaji: hataMesaji(sorgu.error ?? semaSorgusu.error),
    tekrarDene: () => {
      void sorgu.refetch();
      void semaSorgusu.refetch();
    },
    sema: jsonSemaMi(semaSorgusu.data) ? semaSorgusu.data : null,
    baslangic: (ayarlar?.alanlar ?? {}) as FormVerisi,
    /** Başarılı kayıtta değişir. Form kaydedilen değerlerle yeniden kurulur. */
    formSurumu,
    kaydet: async (alanlar: FormVerisi) => {
      if (!ayarlar) return;
      setSonuc(null);
      setHata(null);
      try {
        await kaydetme.mutateAsync({ bolum, alanlar, surum: ayarlar.surum });
      } catch (h) {
        setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
        return;
      }
      setFormSurumu((onceki) => onceki + 1);
      setSonuc(t('crm:ayarBolumu.kaydedildi'));
    },
    sonuc,
    /** Kaydedilemezse nedeni. Yazılanlar formda kalır. */
    hata,
  };
}

export type AyarBolumuModeli = ReturnType<typeof useAyarBolumu>;
