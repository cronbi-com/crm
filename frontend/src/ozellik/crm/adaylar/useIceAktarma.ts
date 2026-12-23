/**
 * İçe aktarma sayfalarının ViewModel kancası: adaylar, kişiler ve kurumlar.
 *
 * Kullanıcı bir CSV ya da Excel dosyası seçer. Sunucu dosyayı denetler: yeni, benzeri olan ve
 * hatalı satırı ayırır. Bu kanca dosyayı okur ve sunucuya yollar. Satırı doğrulamaz, başlığı
 * tanımaz ve benzer kayıt aramaz. Excel dosyası yalnız satır listesine çevrilir.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { sayi } from '@/uygulama/bicim';
import { hataMesaji } from '../ortak/model';
import { eskiExcelDosyasiMi, excelDosyasiMi, excelSatirlari } from './excelOku';
import {
  useIceAktar,
  useIceAktarOnizle,
  type FormVerisi,
  type IceAktarmaIstegi,
  type IceAktarmaListesi,
  type IceAktarmaOnizleme,
} from '../sorgular';

/** Seçilen dosyanın sunucuya giden hâli: CSV metni ya da Excel'den çevrilen satırlar. */
type DosyaIcerigi = { csv: string } | { satirlar: string[][] };

/** Listeye özel metinler. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function listeMetinleri(t: TFunction, liste: IceAktarmaListesi) {
  switch (liste) {
    case 'aday':
      return {
        dosyaAciklama: t('crm:aktarim.dosyaAciklama'),
        yeni: (sayi: string) => t('crm:aktarim.yeni', { sayi }),
        aktar: t('crm:aktarim.aktar'),
        listeyeDon: t('crm:aktarim.listeyeDon'),
        geri: t('crm:geri.adaylar'),
        listeAdresi: '/crm/adaylar',
        form: 'ice-aktar' as const,
      };
    case 'kisi':
      return {
        dosyaAciklama: t('crm:aktarim.kisi.dosyaAciklama'),
        yeni: (sayi: string) => t('crm:aktarim.kisi.yeni', { sayi }),
        aktar: t('crm:aktarim.kisi.aktar'),
        listeyeDon: t('crm:aktarim.kisi.listeyeDon'),
        geri: t('crm:geri.kisiler'),
        listeAdresi: '/crm/kisiler',
        form: 'ice-aktar-kayit' as const,
      };
    case 'kurum':
      return {
        dosyaAciklama: t('crm:aktarim.kurum.dosyaAciklama'),
        yeni: (sayi: string) => t('crm:aktarim.kurum.yeni', { sayi }),
        aktar: t('crm:aktarim.kurum.aktar'),
        listeyeDon: t('crm:aktarim.kurum.listeyeDon'),
        geri: t('crm:geri.kurumlar'),
        listeAdresi: '/crm/kurumlar',
        form: 'ice-aktar-kayit' as const,
      };
  }
}

type SatirDurumu = IceAktarmaOnizleme['satirlar'][number]['durum'];

const ETIKET: Record<SatirDurumu, EtiketDurumu> = {
  yeni: 'onayli',
  mukerrer: 'bekliyor',
  hatali: 'iptal',
};

/** Denetim her zaman geçerli bir kaynakla istenir. Kaynak satırın denetimini değiştirmez. */
const DENETIM_KAYNAGI: IceAktarmaIstegi['kaynak'] = 'tavsiye';

export function useIceAktarma(liste: IceAktarmaListesi = 'aday') {
  const { t } = useTranslation();
  const metinler = listeMetinleri(t, liste);
  const onizle = useIceAktarOnizle();
  const aktar = useIceAktar();
  const [dosya, setDosya] = useState<{ ad: string; icerik: DosyaIcerigi } | null>(null);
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
    onizle.reset();
    // Eski Excel biçimi okunamaz. Kullanıcı nedenini ve çözümü okur.
    if (eskiExcelDosyasiMi(secilen.name)) {
      setDosya(null);
      setDosyaHatasi(t('crm:aktarim.eskiExcel'));
      return;
    }
    try {
      // Excel dosyası yalnız satırlara çevrilir. Satırları sunucu denetler.
      const icerik: DosyaIcerigi = excelDosyasiMi(secilen.name)
        ? { satirlar: await excelSatirlari(secilen) }
        : { csv: await secilen.text() };
      setDosya({ ad: secilen.name, icerik });
      onizle.mutate({
        liste,
        ...icerik,
        ...(liste === 'aday' ? { kaynak: DENETIM_KAYNAGI } : {}),
      });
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
        liste,
        ...dosya.icerik,
        ...(liste === 'aday' ? { kaynak: alanlar.kaynak as IceAktarmaIstegi['kaynak'] } : {}),
        // Personel kayıtları kimin getirdiğini seçer. Ortağın formunda bu alan yoktur.
        ...(typeof alanlar.sahip_kodu === 'string' ? { sahip_kodu: alanlar.sahip_kodu } : {}),
      });
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    }
  }

  return {
    /** Listeye özel metinler ve adresler: açıklama, düğme, geri bağlantısı ve formun adı. */
    metinler,
    dosyaSec,
    dosyaCumlesi: dosya ? t('crm:aktarim.secilen', { ad: dosya.ad }) : null,
    /** Sunucunun dosyayı reddettiği durumda sunucunun cümlesi. */
    dosyaHatasi:
      dosyaHatasi ??
      (onizle.isError ? (hataMesaji(onizle.error) ?? t('crm:durum.islemHatasi')) : null),
    denetleniyor: onizle.isPending,
    ozet: onizleme
      ? [
          metinler.yeni(sayi(onizleme.yeni_sayisi)),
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
      /** Satırın kime ait olduğu. Sunucu yazar. */
      ad: satir.ozet,
      cumle: satir.cumle,
      /** Sunucunun satırdan okuduğu özel alanlar. Etiketi ve değeri sunucu verir. */
      ozelAlanlar: (satir.ozel_alanlar ?? []).map((alan) => ({
        etiket: alan.etiket,
        deger: alan.deger,
      })),
      etiket: ETIKET[satir.durum],
      durumAdi: durumAdi(satir.durum),
    })),
    /** Eklenecek kayıt varsa ve içe aktarma yapılmadıysa doğrudur. */
    aktarilabilir: (onizleme?.yeni_sayisi ?? 0) > 0 && !aktar.data,
    iceAktar,
    bekliyor: aktar.isPending,
    sonuc: aktar.data?.cumle ?? null,
    hata,
  };
}

export type IceAktarmaModeli = ReturnType<typeof useIceAktarma>;
