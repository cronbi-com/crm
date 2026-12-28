/**
 * "Bildirimler" sayfasının ViewModel kancası.
 *
 * Bildirimi sunucu üretir: görev hatırlatması, aday atama, teklif sonucu ve dosya ekleme.
 * Cümleyi ve okunmamış sayısını sunucu verir. Bu kanca bildirimi kaydın adresine bağlar.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { tarih } from '@/uygulama/bicim';
import { kayitAdresi } from '../ortak/GorevListesi';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useBildirimGuncelle,
  useBildirimleriOku,
  useBildirimlerSorgusu,
  type Bildirim,
} from '../sorgular';

const TUR_ETIKETI: Record<Bildirim['tur'], EtiketDurumu> = {
  hatirlatma: 'bekliyor',
  atama: 'acik',
  teklif: 'onayli',
  dosya: 'taslak',
  talep: 'uyari',
  'musteri-yaniti': 'bekliyor',
  'eposta-hatasi': 'uyari',
};

function adres(bildirim: Bildirim): string {
  if (bildirim.kayit_turu === 'teklif') return `/crm/teklifler/${bildirim.kayit_kodu}`;
  if (bildirim.kayit_turu === 'talep') return `/crm/destek/${bildirim.kayit_kodu}`;
  return kayitAdresi(bildirim.kayit_turu, bildirim.kayit_kodu);
}

export function useBildirimler() {
  const { t } = useTranslation();
  const sorgu = useBildirimlerSorgusu();
  const guncelleme = useBildirimGuncelle();
  const topluOkuma = useBildirimleriOku();
  const [bekleyen, setBekleyen] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const veri = sorgu.data;

  /** Türün ekranda yazan adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function turAdi(tur: Bildirim['tur']): string {
    switch (tur) {
      case 'hatirlatma':
        return t('crm:bildirim.tur.hatirlatma');
      case 'atama':
        return t('crm:bildirim.tur.atama');
      case 'teklif':
        return t('crm:bildirim.tur.teklif');
      case 'dosya':
        return t('crm:bildirim.tur.dosya');
      case 'talep':
        return t('crm:bildirim.tur.talep');
      case 'musteri-yaniti':
        return t('crm:bildirim.tur.musteriYaniti');
      case 'eposta-hatasi':
        return t('crm:bildirim.tur.epostaHatasi');
    }
  }

  const satir = (bildirim: Bildirim) => ({
    kod: bildirim.kod,
    cumle: bildirim.cumle,
    turAdi: turAdi(bildirim.tur),
    etiket: TUR_ETIKETI[bildirim.tur],
    gun: tarih(bildirim.tarih),
    adres: adres(bildirim),
    kayitAdi: bildirim.kayit_adi,
  });

  function basla() {
    setSonuc(null);
    setHata(null);
  }
  const basarisiz = (h: unknown) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Okunmamış bildirim sayısını söyleyen sunucu cümlesi. */
    cumle: veri?.cumle ?? '',
    okunmamis: (veri?.okunmamis ?? []).map(satir),
    okunmus: (veri?.okunmus ?? []).map(satir),
    /** Kullanıcının hiç bildirimi yok. */
    bos: veri !== undefined && veri.okunmamis.length === 0 && veri.okunmus.length === 0,
    okunduYap: (kod: string) => {
      if (bekleyen !== null) return;
      basla();
      setBekleyen(kod);
      guncelleme.mutate(
        { kod, okundu: true },
        {
          onSuccess: () => setSonuc(t('crm:bildirim.okundu')),
          onError: basarisiz,
          onSettled: () => setBekleyen(null),
        },
      );
    },
    bekleyen,
    tumunuOku: () => {
      if (topluOkuma.isPending) return;
      basla();
      topluOkuma.mutate(undefined, {
        onSuccess: () => setSonuc(t('crm:bildirim.tumuOkundu')),
        onError: basarisiz,
      });
    },
    topluBekliyor: topluOkuma.isPending,
    sonuc,
    hata,
  };
}

export type BildirimlerModeli = ReturnType<typeof useBildirimler>;
