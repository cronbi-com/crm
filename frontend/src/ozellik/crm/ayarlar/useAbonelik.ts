/**
 * "Abonelik" sayfasının ViewModel kancası.
 *
 * Ödeme elle alınır: işletme sahibi havaleyle yaptığı ödemeyi bildirir. Sahip ya da muhasebe
 * bildirimi onaylar ya da reddeder. Bitiş gününü, durumu ve cümleleri sunucu verir.
 * Burada tarih ya da tutar hesabı yapılmaz.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { sayi, tarih, tutar } from '@/uygulama/bicim';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useAbonelikSorgusu,
  useOdemeBildir,
  useOdemeKarari,
  type Abonelik,
  type AbonelikOdemesi,
  type FormVerisi,
  type OdemeKarari,
} from '../sorgular';

const PLAN_ETIKETI: Record<Abonelik['durum'], EtiketDurumu> = {
  deneme: 'taslak',
  etkin: 'acik',
  'odeme-bekliyor': 'bekliyor',
  askida: 'uyari',
};

const ODEME_ETIKETI: Record<AbonelikOdemesi['durum'], EtiketDurumu> = {
  'onay-bekliyor': 'bekliyor',
  onaylandi: 'onayli',
  reddedildi: 'iptal',
};

export function useAbonelik() {
  const { t } = useTranslation();
  const sorgu = useAbonelikSorgusu();
  const bildirme = useOdemeBildir();
  const kararVerme = useOdemeKarari();
  const [bekleyen, setBekleyen] = useState<{ kod: string; karar: OdemeKarari } | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const veri = sorgu.data;

  /** Çekmecedeki form bu işlevi çağırır. Hata fırlarsa çekmece açık kalır. */
  async function bildir(alanlar: FormVerisi) {
    setSonuc(null);
    setHata(null);
    await bildirme.mutateAsync(alanlar);
    setSonuc(t('crm:abonelik.bildirildi'));
  }

  function kararVer(kod: string, karar: OdemeKarari) {
    const odeme = veri?.odemeler.find((o) => o.kod === kod);
    if (!odeme || bekleyen !== null) return;
    setSonuc(null);
    setHata(null);
    setBekleyen({ kod, karar });
    kararVerme.mutate(
      { kod, istek: { karar, surum: odeme.surum } },
      {
        onSuccess: () =>
          setSonuc(karar === 'onayla' ? t('crm:abonelik.onaylandi') : t('crm:abonelik.reddedildi')),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
        onSettled: () => setBekleyen(null),
      },
    );
  }

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    durumAdi: veri?.durum_adi ?? '',
    etiketDurumu: veri ? PLAN_ETIKETI[veri.durum] : ('taslak' satisfies EtiketDurumu),
    /** Planı, durumu ve ödemeyi anlatan sunucu cümleleri. */
    cumleler: veri?.cumleler ?? [],
    bilgiler: veri
      ? [
          { etiket: t('crm:abonelik.alan.plan'), deger: veri.plan_adi },
          {
            etiket: t('crm:abonelik.alan.sinir'),
            deger: t('crm:abonelik.kullaniciSayisi', { sayi: sayi(veri.kullanici_siniri) }),
          },
          { etiket: t('crm:abonelik.alan.donem'), deger: veri.donem_adi },
          { etiket: t('crm:abonelik.alan.tutar'), deger: tutar(veri.donem_tutari) },
          { etiket: t('crm:abonelik.alan.bitis'), deger: tarih(veri.bitis_tarihi) },
        ]
      : [],
    bildirebilir: veri?.bildirebilir ?? false,
    odemeler: (veri?.odemeler ?? []).map((odeme) => ({
      kod: odeme.kod,
      baslik: t('crm:abonelik.odemeBasligi', { kod: odeme.kod }),
      cumle: odeme.cumle,
      aciklama: odeme.aciklama,
      kararCumlesi: odeme.karar_cumlesi,
      durumAdi: odeme.durum_adi,
      etiketDurumu: ODEME_ETIKETI[odeme.durum],
      kararVerilebilir: odeme.karar_verilebilir,
    })),
    bildir,
    kararVer,
    bekleyen,
    sonuc,
    hata,
  };
}

export type AbonelikModeli = ReturnType<typeof useAbonelik>;
