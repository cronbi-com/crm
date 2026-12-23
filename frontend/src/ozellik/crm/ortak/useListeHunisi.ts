/**
 * Liste hunisinin ViewModel kancası. Kişi, kurum ve görev listesi aynı kancayı kullanır.
 * Adımın sayısını, ilk adıma oranını ve cümlesini sunucu verir. Kanca yalnız ekrana hazırlar.
 */
import { useTranslation } from 'react-i18next';
import { sayi, yuzde } from '@/uygulama/bicim';
import { useListeHunisiSorgusu, type HuniliListe } from '../sorgular';

export interface ListeHuniAdimi {
  kod: string;
  ad: string;
  /** Adıma ulaşan kayıt sayısı. Grafiğin genişliği bu sayıyla orantılıdır. */
  sayi: number;
  /** Adımı anlatan cümle. Sunucu yazar. */
  cumle: string;
  /** Adımın ilk adıma oranını söyleyen cümle. İlk adımda ve kayıt yokken boştur. */
  payCumlesi: string | null;
}

export function useListeHunisi(liste: HuniliListe) {
  const { t } = useTranslation();
  const sorgu = useListeHunisiSorgusu(liste);
  const veri = sorgu.data;
  const ilk = veri?.adimlar[0]?.ulasan_sayisi ?? 0;
  const son = veri?.adimlar.at(-1)?.ulasan_sayisi ?? 0;
  const huni = veri
    ? {
        /** İlk adımda kayıt yoksa huni boştur. Ekran boş durumu gösterir. */
        bos: ilk === 0,
        /** Huniyi özetleyen cümle. Sunucu yazar. */
        cumle: veri.cumle,
        /** Grafiğin ekran okuyucuya okunan özeti. */
        grafikOzeti: t('crm:gorunum.listeHunisi.grafikOzeti', {
          ilkSayi: sayi(ilk),
          sonSayi: sayi(son),
        }),
        adimlar: veri.adimlar.map((adim, sira): ListeHuniAdimi => ({
          kod: adim.kod,
          ad: adim.ad,
          sayi: adim.ulasan_sayisi,
          cumle: adim.cumle,
          payCumlesi:
            sira > 0 && adim.ilk_adima_orani !== null
              ? t('crm:gorunum.listeHunisi.pay', { oran: yuzde(adim.ilk_adima_orani) })
              : null,
        })),
      }
    : null;
  return {
    /** Yükleniyor, yetkisiz ve hata durumlarını ekran bu alanlardan okur. */
    sorgu: {
      data: huni ?? undefined,
      isPending: sorgu.isPending,
      error: sorgu.error,
      refetch: () => sorgu.refetch(),
    },
    huni,
  };
}

export type ListeHunisiModeli = ReturnType<typeof useListeHunisi>;
