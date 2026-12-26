/**
 * "Destek raporu" sayfasının ViewModel kancası.
 * Bütün sayıları, süreleri ve oranı sunucu hesaplar. Burada yalnız cümle kurulur.
 */
import { useTranslation } from 'react-i18next';
import { sayi, yuzde } from '@/uygulama/bicim';
import { sureMetni } from '../firsatlar/gorunumler/model';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { useDestekRaporuSorgusu } from '../sorgular';

/** Sorumlusu olmayan açık taleplerin listesi. Listedeki talep sayısı satırın "Açık" sayısıdır. */
const SORUMLUSU_OLMAYANLAR = `/crm/destek?${new URLSearchParams({
  kapsam: 'atanmamis',
  filtre: JSON.stringify({
    bag: 've',
    kurallar: [{ alan: 'durum', islem: 'hicbiri', deger: ['cozuldu', 'kapali'] }],
  }),
}).toString()}`;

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
            : t('crm:destek.rapor.ilkYanit', {
                sure: sureMetni(t, Math.round(rapor.ilk_yanit_dakika), 'uzun'),
              }),
          rapor.cozum_saat === null
            ? t('crm:destek.rapor.cozumYok')
            : t('crm:destek.rapor.cozum', {
                sure: sureMetni(t, Math.round(rapor.cozum_saat * 60), 'uzun'),
              }),
          ...(rapor.sla_uyum_orani === null
            ? []
            : [t('crm:destek.rapor.uyum', { oran: yuzde(rapor.sla_uyum_orani) })]),
        ]
      : [],
    kategoriler: (rapor?.kategoriler ?? []).map((k) =>
      t('crm:destek.rapor.kategori', { ad: k.ad, sayi: sayi(k.sayi) }),
    ),
    /** Satırların toplamı özetteki sayılara eşittir. Sorumlusu olmayan talepler son satırdadır. */
    sorumlular: (rapor?.sorumlular ?? []).map((s) => ({
      anahtar: s.kod ?? s.ad,
      ad: s.ad,
      adres: s.kod === null && s.acik_sayisi > 0 ? SORUMLUSU_OLMAYANLAR : undefined,
      acik: s.acik_sayisi,
      cozulen: s.cozulen_sayisi,
      gecen: s.sla_gecen_sayisi,
    })),
  };
}

export type DestekRaporuModeli = ReturnType<typeof useDestekRaporu>;
export type DestekSorumluSatiri = DestekRaporuModeli['sorumlular'][number];
