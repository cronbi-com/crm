/**
 * "Destek raporu" sayfasının ViewModel kancası.
 * Bütün sayıları, süreleri ve oranı sunucu hesaplar. Burada yalnız cümle kurulur.
 */
import { useTranslation } from 'react-i18next';
import { sayi, yuzde } from '@/uygulama/bicim';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { useDestekRaporuSorgusu } from '../sorgular';

const ondalik = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

export function useDestekRaporu() {
  const { t } = useTranslation();
  const sorgu = useDestekRaporuSorgusu();
  const rapor = sorgu.data;
  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    cumleler: rapor
      ? [
          t('crm:destek.rapor.acik', { sayi: sayi(rapor.acik_sayisi) }),
          t('crm:destek.rapor.cozulen', { sayi: sayi(rapor.cozulen_sayisi) }),
          rapor.ilk_yanit_dakika === null
            ? t('crm:destek.rapor.ilkYanitYok')
            : t('crm:destek.rapor.ilkYanit', { dakika: ondalik.format(rapor.ilk_yanit_dakika) }),
          rapor.cozum_saat === null
            ? t('crm:destek.rapor.cozumYok')
            : t('crm:destek.rapor.cozum', { saat: ondalik.format(rapor.cozum_saat) }),
          ...(rapor.sla_uyum_orani === null
            ? []
            : [t('crm:destek.rapor.uyum', { oran: yuzde(rapor.sla_uyum_orani) })]),
        ]
      : [],
    kategoriler: (rapor?.kategoriler ?? []).map((k) =>
      t('crm:destek.rapor.kategori', { ad: k.ad, sayi: sayi(k.sayi) }),
    ),
    sorumlular: (rapor?.sorumlular ?? []).map((s) => ({
      kod: s.kod,
      ad: s.ad,
      acik: s.acik_sayisi,
      cozulen: s.cozulen_sayisi,
      gecen: s.sla_gecen_sayisi,
    })),
  };
}

export type DestekRaporuModeli = ReturnType<typeof useDestekRaporu>;
export type DestekSorumluSatiri = DestekRaporuModeli['sorumlular'][number];
