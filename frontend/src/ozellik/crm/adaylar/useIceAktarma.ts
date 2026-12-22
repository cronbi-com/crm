/**
 * "Adayları içe aktarın" sayfasının ViewModel kancası.
 *
 * Kullanıcı bir CSV dosyası seçer. Sunucu dosyayı denetler: yeni, benzeri olan ve hatalı satırı ayırır.
 * Bu kanca dosyayı okur ve sunucuya yollar. Satırı doğrulamaz, benzer kayıt aramaz.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { sayi } from '@/uygulama/bicim';
import { hataMesaji } from '../ortak/model';
import {
  useIceAktar,
  useIceAktarOnizle,
  type FormVerisi,
  type IceAktarmaIstegi,
  type IceAktarmaOnizleme,
} from '../sorgular';

type SatirDurumu = IceAktarmaOnizleme['satirlar'][number]['durum'];

const ETIKET: Record<SatirDurumu, EtiketDurumu> = {
  yeni: 'onayli',
  mukerrer: 'bekliyor',
  hatali: 'iptal',
};

/** Denetim her zaman geçerli bir kaynakla istenir. Kaynak satırın denetimini değiştirmez. */
const DENETIM_KAYNAGI: IceAktarmaIstegi['kaynak'] = 'tavsiye';

export function useIceAktarma() {
  const { t } = useTranslation();
  const onizle = useIceAktarOnizle();
  const aktar = useIceAktar();
  const [dosya, setDosya] = useState<{ ad: string; csv: string } | null>(null);
  const [dosyaHatasi, setDosyaHatasi] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const onizleme = onizle.data ?? null;

  /** Durumun ekranda yazan adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function durumAdi(durum: SatirDurumu): string {
    switch (durum) {
      case 'yeni':
        return t('crm:aktarim.durum.yeni');
      case 'mukerrer':
        return t('crm:aktarim.durum.mukerrer');
      case 'hatali':
        return t('crm:aktarim.durum.hatali');
    }
  }

  async function dosyaSec(secilen: File | null) {
    if (!secilen) return;
    setDosyaHatasi(null);
    setHata(null);
    aktar.reset();
    try {
      const csv = await secilen.text();
      setDosya({ ad: secilen.name, csv });
      onizle.mutate({ csv, kaynak: DENETIM_KAYNAGI });
    } catch {
      setDosya(null);
      setDosyaHatasi(t('crm:aktarim.okunamadi'));
    }
  }

  async function iceAktar(alanlar: FormVerisi) {
    if (!dosya || aktar.isPending || aktar.data) return;
    setHata(null);
    try {
      await aktar.mutateAsync({
        csv: dosya.csv,
        kaynak: alanlar.kaynak as IceAktarmaIstegi['kaynak'],
        // Personel adayları kimin getirdiğini seçer. Ortağın formunda bu alan yoktur.
        ...(typeof alanlar.sahip_kodu === 'string' ? { sahip_kodu: alanlar.sahip_kodu } : {}),
      });
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    }
  }

  return {
    dosyaSec,
    dosyaCumlesi: dosya ? t('crm:aktarim.secilen', { ad: dosya.ad }) : null,
    /** Sunucunun dosyayı reddettiği durumda sunucunun cümlesi. */
    dosyaHatasi:
      dosyaHatasi ??
      (onizle.isError ? (hataMesaji(onizle.error) ?? t('crm:durum.islemHatasi')) : null),
    denetleniyor: onizle.isPending,
    ozet: onizleme
      ? [
          t('crm:aktarim.yeni', { sayi: sayi(onizleme.yeni_sayisi) }),
          ...(onizleme.mukerrer_sayisi > 0
            ? [t('crm:aktarim.mukerrer', { sayi: sayi(onizleme.mukerrer_sayisi) })]
            : []),
          ...(onizleme.hatali_sayisi > 0
            ? [t('crm:aktarim.hatali', { sayi: sayi(onizleme.hatali_sayisi) })]
            : []),
        ]
      : [],
    satirlar: (onizleme?.satirlar ?? []).map((satir) => ({
      sira: satir.sira,
      baslik: t('crm:aktarim.satir', { sira: sayi(satir.sira) }),
      ad: [satir.ad, satir.kurum_adi].filter(Boolean).join(', '),
      cumle: satir.cumle,
      etiket: ETIKET[satir.durum],
      durumAdi: durumAdi(satir.durum),
    })),
    /** Eklenecek aday varsa ve içe aktarma yapılmadıysa doğrudur. */
    aktarilabilir: (onizleme?.yeni_sayisi ?? 0) > 0 && !aktar.data,
    iceAktar,
    bekliyor: aktar.isPending,
    sonuc: aktar.data?.cumle ?? null,
    hata,
  };
}

export type IceAktarmaModeli = ReturnType<typeof useIceAktarma>;
