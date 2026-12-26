/**
 * Arka planda süren dosya aktarımının ViewModel kancası.
 *
 * İlerlemeyi, sayıları ve cümleyi sunucu verir. Bu kanca aktarımı başlatır, sürdürür ve izler.
 * Sayfa yeniden açılınca kullanıcı kendi son aktarımını yine görür.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { sayi, tarihGunu } from '@/uygulama/bicim';
import { hataMesaji } from '../ortak/model';
import {
  crmYenile,
  useAktarimBaslat,
  useAktarimBirak,
  useAktarimDevam,
  useAktarimIsiSorgusu,
  useAktarimIsleri,
  type AktarimIsi,
  type IceAktarmaIstegi,
  type IceAktarmaListesi,
} from '../sorgular';

const ETIKET: Record<AktarimIsi['durum'], EtiketDurumu> = {
  bekliyor: 'bekliyor',
  suruyor: 'bekliyor',
  bitti: 'onayli',
  durdu: 'iptal',
  birakildi: 'iptal',
};

export function useAktarimIsi(liste: IceAktarmaListesi) {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const isler = useAktarimIsleri(liste);
  const baslat = useAktarimBaslat();
  const devam = useAktarimDevam();
  const birak = useAktarimBirak();
  const [birakmaSorusu, setBirakmaSorusu] = useState(false);
  const [baslatilan, setBaslatilan] = useState<string | null>(null);
  const son = isler.data?.[0] ?? null;
  const kod =
    baslatilan ?? (son && son.durum !== 'bitti' && son.durum !== 'birakildi' ? son.kod : null);
  const izlenen = useAktarimIsiSorgusu(kod);
  const is = (kod ? izlenen.data : null) ?? son;
  const bitmemis = is !== null && is.durum !== 'bitti' && is.durum !== 'birakildi';
  const bitti = Boolean(kod) && izlenen.data?.durum === 'bitti';

  // Aktarım bitince listeler yeni kayıtları gösterir.
  useEffect(() => {
    if (bitti) void crmYenile(istemci);
  }, [bitti, istemci]);

  /** Durumun ekranda yazan adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function durumAdi(durum: AktarimIsi['durum']): string {
    switch (durum) {
      case 'bekliyor':
        return t('crm:aktarim.is.durum.bekliyor');
      case 'suruyor':
        return t('crm:aktarim.is.durum.suruyor');
      case 'bitti':
        return t('crm:aktarim.is.durum.bitti');
      case 'durdu':
        return t('crm:aktarim.is.durum.durdu');
      case 'birakildi':
        return t('crm:aktarim.is.durum.birakildi');
    }
  }

  function dosyaCumlesi({ dosya_adi: ad, durum }: AktarimIsi): string {
    if (!ad) return t('crm:aktarim.is.dosyaAdsiz');
    return durum === 'bitti'
      ? t('crm:aktarim.is.dosyaBitti', { ad })
      : t('crm:aktarim.is.dosya', { ad });
  }

  return {
    /** Son aktarım okunana kadar doğrudur. */
    yukleniyor: isler.isPending,
    /** Aktarım sırada bekliyor ya da sürüyor. Bu sırada yeni dosya aktarılamaz. */
    suruyor: is?.durum === 'bekliyor' || is?.durum === 'suruyor',
    is: is
      ? {
          kod: is.kod,
          baslik: dosyaCumlesi(is),
          baslangic: t('crm:aktarim.is.baslangic', { gun: tarihGunu(is.baslangic) }),
          etiket: ETIKET[is.durum],
          durumAdi: durumAdi(is.durum),
          cumle: is.cumle,
          yuzde: is.yuzde,
          ilerleme: t('crm:aktarim.is.ilerleme', {
            toplam: sayi(is.toplam),
            islenen: sayi(is.islenen),
          }),
          sayilar: [
            { etiket: t('crm:aktarim.is.eklenen'), deger: sayi(is.eklenen_sayisi) },
            { etiket: t('crm:aktarim.is.mukerrer'), deger: sayi(is.mukerrer_sayisi) },
            { etiket: t('crm:aktarim.is.hatali'), deger: sayi(is.hatali_sayisi) },
          ],
          sorunlar: is.sorunlar.map((satir) => ({
            sira: satir.sira,
            baslik: t('crm:aktarim.satir', { sira: sayi(satir.sira) }),
            ad: satir.ozet,
            cumle: satir.cumle,
          })),
          /** Eklenmeyen satır listeden çoksa bunu söyleyen cümle. */
          fazlaSorun:
            is.mukerrer_sayisi + is.hatali_sayisi > is.sorunlar.length
              ? t('crm:aktarim.is.fazlaSorun', { sayi: sayi(is.sorunlar.length) })
              : null,
          durdu: is.durum === 'durdu',
          bitti: is.durum === 'bitti',
          birakildi: is.durum === 'birakildi',
        }
      : null,
    /** Kullanıcı bu ziyarette yeni bir aktarım başlattıysa doğrudur. */
    yeniBasladi: baslatilan !== null,
    baslat: async (istek: IceAktarmaIstegi) => {
      setBaslatilan((await baslat.mutateAsync(istek)).kod);
    },
    baslatiliyor: baslat.isPending,
    devamEt: () => {
      if (is && !devam.isPending && !birak.isPending) devam.mutate(is.kod);
    },
    devamBekliyor: devam.isPending,
    /** Kullanıcı bırakmadan önce ne olacağını okur ve onaylar. */
    birakmaSorusu: birakmaSorusu && bitmemis,
    birakmayiSor: () => setBirakmaSorusu(true),
    vazgec: () => setBirakmaSorusu(false),
    birak: async () => {
      if (!is || birak.isPending) return;
      try {
        const birakilan = await birak.mutateAsync(is.kod);
        // Sonuç sayfanın başında kalır. Kullanıcı yeni dosyayı altında seçer.
        setBaslatilan(birakilan.kod);
      } catch {
        // Hata cümlesi ekranda yazar.
      }
      setBirakmaSorusu(false);
    },
    birakmaBekliyor: birak.isPending,
    hata:
      devam.isError || birak.isError
        ? (hataMesaji(birak.error ?? devam.error) ?? t('crm:durum.islemHatasi'))
        : null,
  };
}

export type AktarimIsiModeli = ReturnType<typeof useAktarimIsi>;
