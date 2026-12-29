/**
 * "Özel alanlar" sayfasının ViewModel kancası.
 *
 * İşletme sahibi aday, fırsat, kurum ya da kişi formuna alan ekler, alanı düzenler, kapatır ve açar.
 * Alanları kayıt türüne göre sunucu gruplar. Bu kanca gruplamaz ve saymaz.
 * Alanın sabit adını, tür adını ve cümlesini sunucu verir. Kuralları sunucu uygular.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import type { TFunction } from 'i18next';
import {
  useOzelAlanEkle,
  useOzelAlanGuncelle,
  useOzelAlanlarSorgusu,
  type FormVerisi,
  type OzelAlanTanimi,
} from '../sorgular';

/** Kayıt türünün cümle içindeki adı. Örnek: "Alan artık kurum formunda görünür." */
function formAdi(t: TFunction, hedef: OzelAlanTanimi['hedef']): string {
  switch (hedef) {
    case 'aday':
      return t('crm:ozelAlan.form.aday');
    case 'firsat':
      return t('crm:ozelAlan.form.firsat');
    case 'kurum':
      return t('crm:ozelAlan.form.kurum');
    case 'kisi':
      return t('crm:ozelAlan.form.kisi');
  }
}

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
    const yeni = await ekleme.mutateAsync(alanlar);
    setSonuc(t('crm:ozelAlan.eklendi', { form: formAdi(t, yeni.hedef) }));
  }

  async function duzenle(anahtar: string, alanlar: FormVerisi, surum: string) {
    setSonuc(null);
    setHata(null);
    await guncelleme.mutateAsync({ anahtar, istek: { alanlar, surum } });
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
        onSuccess: (yeni) => {
          const form = formAdi(t, yeni.hedef);
          setSonuc(
            yeni.etkin ? t('crm:ozelAlan.acildi', { form }) : t('crm:ozelAlan.kapatildi', { form }),
          );
        },
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
        onSettled: () => setBekleyen(null),
      },
    );
  }

  const alanKarti = (tanim: OzelAlanTanimi) => ({
    anahtar: tanim.anahtar,
    surum: tanim.surum,
    /** Alan silinemiyorsa nedeni. Eski sunucu göndermez, o zaman neden silme penceresinde yazar. */
    silmeEngeli: tanim.silme_engeli ?? null,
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
  });

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    cumle: sorgu.data?.cumle ?? '',
    alanlar: tanimlar.map(alanKarti),
    /** Kayıt türüne göre gruplar. Sunucu gruplar ve grubun cümlesini yazar. */
    gruplar: (sorgu.data?.gruplar ?? []).map((grup) => ({
      hedef: grup.hedef,
      baslik: t('crm:ozelAlan.grupBasligi', { ad: grup.hedef_adi }),
      listeAdi: t('crm:ozelAlan.grupListesi', { ad: grup.hedef_adi }),
      cumle: grup.cumle,
      alanlar: grup.alanlar.map(alanKarti),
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
