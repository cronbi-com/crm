/**
 * "Özel alanlar" sayfasının ViewModel kancası.
 *
 * İşletme sahibi aday formuna alan ekler, alanı düzenler, kapatır ve açar.
 * Alanın sabit adını, tür adını ve cümlesini sunucu verir. Kuralları sunucu uygular.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useOzelAlanEkle,
  useOzelAlanGuncelle,
  useOzelAlanlarSorgusu,
  type FormVerisi,
} from '../sorgular';

export function useOzelAlanlar() {
  const { t } = useTranslation();
  const sorgu = useOzelAlanlarSorgusu();
  const ekleme = useOzelAlanEkle();
  const guncelleme = useOzelAlanGuncelle();
  const [bekleyen, setBekleyen] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const tanimlar = sorgu.data?.alanlar ?? [];

  /** Çekmecedeki form bu işlevi çağırır. Hata fırlarsa çekmece açık kalır. */
  async function ekle(alanlar: FormVerisi) {
    setSonuc(null);
    setHata(null);
    await ekleme.mutateAsync(alanlar);
    setSonuc(t('crm:ozelAlan.eklendi'));
  }

  async function duzenle(anahtar: string, alanlar: FormVerisi) {
    const tanim = tanimlar.find((a) => a.anahtar === anahtar);
    if (!tanim) return;
    setSonuc(null);
    setHata(null);
    await guncelleme.mutateAsync({ anahtar, istek: { alanlar, surum: tanim.surum } });
    setSonuc(t('crm:ozelAlan.kaydedildi'));
  }

  /** Açık alanı kapatır, kapalı alanı açar. */
  function durumDegistir(anahtar: string) {
    const tanim = tanimlar.find((a) => a.anahtar === anahtar);
    if (!tanim || bekleyen !== null) return;
    setSonuc(null);
    setHata(null);
    setBekleyen(anahtar);
    guncelleme.mutate(
      { anahtar, istek: { etkin: !tanim.etkin, surum: tanim.surum } },
      {
        onSuccess: (yeni) =>
          setSonuc(yeni.etkin ? t('crm:ozelAlan.acildi') : t('crm:ozelAlan.kapatildi')),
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
    alanlar: tanimlar.map((tanim) => ({
      anahtar: tanim.anahtar,
      etiket: tanim.etiket,
      cumle: tanim.cumle,
      seceneklerCumlesi:
        tanim.secenekler.length > 0
          ? t('crm:ozelAlan.secenekler', { liste: tanim.secenekler.join(', ') })
          : null,
      etkin: tanim.etkin,
      durumAdi: tanim.etkin ? t('crm:ozelAlan.acik') : t('crm:ozelAlan.kapali'),
      etiketDurumu: (tanim.etkin ? 'acik' : 'kapandi') as EtiketDurumu,
      /** Düzenleme formunun ilk değeri. Seçenekler satır satır yazılır. */
      baslangic: {
        etiket: tanim.etiket,
        ...(tanim.secenekler.length > 0 ? { secenekler: tanim.secenekler.join('\n') } : {}),
        zorunlu: tanim.zorunlu,
      } as FormVerisi,
    })),
    ekle,
    duzenle,
    durumDegistir,
    bekleyen,
    sonuc,
    hata,
  };
}

export type OzelAlanlarModeli = ReturnType<typeof useOzelAlanlar>;
