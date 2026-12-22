/**
 * "Ürünler" sayfasının ViewModel kancası.
 *
 * Ürünleri, cümleleri ve düzenleme formunun ilk değerlerini sunucu verir.
 * Kimin ürün ekleyip değiştirebildiğini de sunucu söyler: `/crm/izinler`.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { useIzinler } from '../ortak/useIzinler';
import { useUrunEkle, useUrunGuncelle, useUrunlerSorgusu, type FormVerisi } from '../sorgular';

export function useUrunler() {
  const { t } = useTranslation();
  const izin = useIzinler();
  const sorgu = useUrunlerSorgusu();
  const ekleme = useUrunEkle();
  const guncelleme = useUrunGuncelle();
  const [bekleyen, setBekleyen] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const urunler = sorgu.data?.urunler ?? [];

  /** Çekmecedeki form bu işlevi çağırır. Hata fırlarsa çekmece açık kalır. */
  async function ekle(alanlar: FormVerisi) {
    setSonuc(null);
    setHata(null);
    await ekleme.mutateAsync(alanlar);
    setSonuc(t('crm:urun.eklendi'));
  }

  async function duzenle(kod: string, alanlar: FormVerisi) {
    const urun = urunler.find((u) => u.kod === kod);
    if (!urun) return;
    setSonuc(null);
    setHata(null);
    await guncelleme.mutateAsync({ kod, istek: { alanlar, surum: urun.surum } });
    setSonuc(t('crm:urun.kaydedildi'));
  }

  /** Açık ürünü kapatır, kapalı ürünü açar. */
  function durumDegistir(kod: string) {
    const urun = urunler.find((u) => u.kod === kod);
    if (!urun || bekleyen !== null || !izin.urunYonetebilir) return;
    setSonuc(null);
    setHata(null);
    setBekleyen(kod);
    guncelleme.mutate(
      { kod, istek: { etkin: !urun.etkin, surum: urun.surum } },
      {
        onSuccess: (yeni) => setSonuc(yeni.etkin ? t('crm:urun.acildi') : t('crm:urun.kapatildi')),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
        onSettled: () => setBekleyen(null),
      },
    );
  }

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    cumle: sorgu.data?.cumle ?? '',
    /** Ürün ekleme ve değiştirme izni. Sunucu verir. */
    yonetebilir: izin.urunYonetebilir,
    /** İzinler geldi ve kullanıcı ürünleri değiştiremiyorsa doğrudur. Ekran nedenini yazar. */
    yalnizOkur: izin.hazir && !izin.urunYonetebilir,
    urunler: urunler.map((urun) => ({
      kod: urun.kod,
      ad: urun.ad,
      cumle: urun.cumle,
      ozellikler: urun.ozellikler,
      etkin: urun.etkin,
      durumAdi: urun.etkin ? t('crm:urun.acik') : t('crm:urun.kapali'),
      etiketDurumu: (urun.etkin ? 'acik' : 'kapandi') as EtiketDurumu,
      /** Düzenleme formunun ilk değerleri. Sunucu hazırlar. */
      baslangic: urun.form_degerleri as FormVerisi,
    })),
    ekle,
    duzenle,
    durumDegistir,
    bekleyen,
    sonuc,
    hata,
  };
}

export type UrunlerModeli = ReturnType<typeof useUrunler>;
