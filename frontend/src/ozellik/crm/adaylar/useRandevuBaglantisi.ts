/**
 * Adayın randevu bağlantısının ViewModel kancası.
 *
 * Çalışan bağlantı ve bekleyen randevu sayfa açılınca okunur.
 * Bağlantıyı sunucu oluşturur. Kanca adresi panoya kopyalar.
 * Pano kapalıysa adres ekranda kalır ve kullanıcı adresi elle kopyalar.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../ortak/model';
import { tarayiciPanosu, type PanoyaYaz } from '../ortak/panoyaYaz';
import {
  useAdayRandevusu,
  useRandevuBaglantisiIptal,
  useRandevuBaglantisiOlustur,
  type RandevuBaglantisi,
} from '../sorgular';

export function useRandevuBaglantisi(
  kod: string,
  { panoyaYaz = tarayiciPanosu }: { panoyaYaz?: PanoyaYaz } = {},
) {
  const { t } = useTranslation();
  const olustur = useRandevuBaglantisiOlustur(kod);
  const iptal = useRandevuBaglantisiIptal(kod);
  const kayitli = useAdayRandevusu(kod);
  // Kayıtlı bilgi henüz okunmadıysa yeni oluşan bağlantı buradan gösterilir.
  const [yeni, setYeni] = useState<RandevuBaglantisi | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const bekliyor = olustur.isPending || iptal.isPending;

  async function kopyala() {
    if (bekliyor) return;
    setSonuc(null);
    setHata(null);
    const istek = olustur.mutateAsync();
    const adres = istek.then((b) => b.adres);
    // Pano hemen reddederse söz sahipsiz kalmasın.
    adres.catch(() => undefined);
    const yazma = panoyaYaz(adres).then(
      () => true,
      () => false,
    );
    try {
      setYeni(await istek);
    } catch (h) {
      setYeni(null);
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
      return;
    }
    if (await yazma) setSonuc(t('crm:randevu.kopyalandi'));
    else setHata(t('crm:randevu.kopyalanamadi'));
  }

  function iptalEt() {
    if (bekliyor) return;
    setSonuc(null);
    setHata(null);
    iptal.mutate(undefined, {
      onSuccess: () => {
        setYeni(null);
        setSonuc(t('crm:randevu.iptalEdildi'));
      },
      onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
    });
  }

  return {
    baglanti: kayitli.data ? kayitli.data.baglanti : yeni,
    /** Bekleyen randevunun cümlesi. Randevu yoksa boştur. */
    randevuCumlesi: kayitli.data?.randevu?.cumle ?? null,
    bekliyor,
    sonuc,
    hata,
    kopyala,
    iptalEt,
  };
}

export type RandevuBaglantisiModeli = ReturnType<typeof useRandevuBaglantisi>;
