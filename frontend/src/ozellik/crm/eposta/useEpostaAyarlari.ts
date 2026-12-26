/**
 * E-posta ayarları sayfasının ViewModel kancası.
 *
 * Ayarları yalnız işletme sahibi görür. Gizli anahtarın değeri sunucudan gelmez.
 * Kanca yalnız anahtarın kayıtlı olup olmadığını söyler.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useEpostaAyarKaydet,
  useEpostaAyarlariSorgusu,
  useEpostaSina,
  type EpostaSinama,
  type FormVerisi,
} from '../sorgular';

type AdimDurumu = EpostaSinama['adimlar'][number]['durum'];

const ADIM_ETIKETI: Record<AdimDurumu, EtiketDurumu> = {
  gecti: 'onayli',
  kaldi: 'iptal',
  atlandi: 'taslak',
};

export function useEpostaAyarlari() {
  const { t } = useTranslation();
  const sorgu = useEpostaAyarlariSorgusu();
  const kaydetme = useEpostaAyarKaydet();
  const sinama = useEpostaSina();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [formSurumu, setFormSurumu] = useState(0);
  const ayarlar = sorgu.data;

  /** Adım durumunun ekranda yazan adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function adimAdi(durum: AdimDurumu): string {
    switch (durum) {
      case 'gecti':
        return t('crm:eposta.ayar.adim.gecti');
      case 'kaldi':
        return t('crm:eposta.ayar.adim.kaldi');
      case 'atlandi':
        return t('crm:eposta.ayar.adim.atlandi');
    }
  }

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    hazir: ayarlar?.hazir ?? false,
    durumCumlesi: ayarlar?.durum_cumlesi ?? '',
    anahtarCumleleri: ayarlar
      ? [
          ayarlar.api_anahtari_var ? t('crm:eposta.ayar.apiVar') : t('crm:eposta.ayar.apiYok'),
          ayarlar.webhook_anahtari_var
            ? t('crm:eposta.ayar.webhookVar')
            : t('crm:eposta.ayar.webhookYok'),
        ]
      : [],
    /** Formun ilk değeri. Gizli anahtar alanları boş gelir. */
    baslangic: (ayarlar?.alanlar ?? {}) as FormVerisi,
    /** Başarılı kayıtta değişir. Form yeniden kurulur ve yazılan anahtar ekranda kalmaz. */
    formSurumu,
    ucNoktalari: ayarlar?.uc_noktalari ?? [],
    kaydet: async (alanlar: FormVerisi) => {
      if (!ayarlar) return;
      setSonuc(null);
      setHata(null);
      try {
        await kaydetme.mutateAsync({
          bolum: 'eposta-gonderimi',
          alanlar,
          surum: ayarlar.surum,
        });
      } catch (h) {
        setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
        return;
      }
      setFormSurumu((onceki) => onceki + 1);
      setSonuc(t('crm:eposta.ayar.kaydedildi'));
    },
    sonuc,
    /** Kaydedilemezse nedeni. Yazılanlar formda kalır. */
    hata,
    sina: () => sinama.mutate(),
    sinaniyor: sinama.isPending,
    sinamaHatasi: sinama.isError ? (hataMesaji(sinama.error) ?? t('crm:durum.islemHatasi')) : null,
    sinama: sinama.data
      ? {
          basarili: sinama.data.basarili,
          cumle: sinama.data.cumle,
          adimlar: sinama.data.adimlar.map((adim) => ({
            kod: adim.kod,
            ad: adim.ad,
            cumle: adim.cumle,
            etiket: ADIM_ETIKETI[adim.durum],
            durumAdi: adimAdi(adim.durum),
          })),
        }
      : null,
  };
}

export type EpostaAyarModeli = ReturnType<typeof useEpostaAyarlari>;
