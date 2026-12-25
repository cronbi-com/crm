/**
 * "Görevlerim" sayfasının ViewModel kancası.
 *
 * Seçim (açık ya da tamamlanan) adreste durur. Sayıları ve "gecikti" bilgisini sunucu verir.
 * Görevleri gruba ayırmak yalnız gösterim işidir. Tarih karşılaştırması yapılmaz.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { hataMesaji } from '../ortak/model';
import { useGorevIslemi } from '../ortak/useGorevIslemi';
import { useListeDenetimi } from '../ortak/liste/useListeDenetimi';
import { listeyiKoru } from '../ortak/useGorunum';
import { useGorevlerSorgusu, type Gorev, type GorevDurumu, type IsZamani } from '../sorgular';

const ADRES = '/crm/gorevler';

export interface GorevGrubu {
  kimlik: IsZamani | 'tamamlandi';
  baslik: string;
  gorevler: Gorev[];
}

function secimOku(deger: unknown): GorevDurumu {
  return deger === 'tamamlandi' ? 'tamamlandi' : 'acik';
}

function gruplar(t: TFunction, gorevler: readonly Gorev[], secim: GorevDurumu): GorevGrubu[] {
  if (secim === 'tamamlandi') {
    return gorevler.length > 0
      ? [
          {
            kimlik: 'tamamlandi',
            baslik: t('crm:gorevler.grup.tamamlandi'),
            gorevler: [...gorevler],
          },
        ]
      : [];
  }
  const hepsi: GorevGrubu[] = [
    { kimlik: 'gecikti', baslik: t('crm:gorevler.grup.gecikti'), gorevler: [] },
    { kimlik: 'bugun', baslik: t('crm:gorevler.grup.bugun'), gorevler: [] },
    { kimlik: 'sonra', baslik: t('crm:gorevler.grup.sonra'), gorevler: [] },
  ];
  for (const gorev of gorevler) {
    hepsi.find((grup) => grup.kimlik === gorev.zaman)?.gorevler.push(gorev);
  }
  return hepsi.filter((grup) => grup.gorevler.length > 0);
}

/** Özet cümleleri. Sayılar sunucudan gelir. */
export function gorevOzeti(
  t: TFunction,
  ozet: { gecikti: number; bugun: number; sonra: number },
  personel: boolean,
): string[] {
  let bugun = t('crm:gorevler.ozet.bugunYok');
  if (ozet.bugun > 0) {
    bugun = personel
      ? t('crm:gorevler.ozet.projeBugun', { sayi: sayi(ozet.bugun) })
      : t('crm:gorevler.ozet.bugun', { sayi: sayi(ozet.bugun) });
  }
  const cumleler = [
    bugun,
    ozet.gecikti > 0
      ? t('crm:gorevler.ozet.gecikti', { sayi: sayi(ozet.gecikti) })
      : t('crm:gorevler.ozet.gecikmeYok'),
  ];
  if (ozet.sonra > 0) cumleler.push(t('crm:gorevler.ozet.sonra', { sayi: sayi(ozet.sonra) }));
  return cumleler;
}

export function useGorevler() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const secim = secimOku(arama.durum);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const denetim = useListeDenetimi('gorev', ADRES, { durum: secim });
  const sorgu = useGorevlerSorgusu(secim, oturum !== null, denetim.sorgu);
  const islem = useGorevIslemi();
  const gorevler = useMemo(() => sorgu.data?.gorevler ?? [], [sorgu.data]);

  const hata = sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;
  const yukleniyor = oturumYukleniyor || (oturum !== null && sorgu.isPending);
  const yuklendi = !yukleniyor && sorgu.isSuccess;
  // Yeni liste yoldayken ekrandaki eski listedir. Eski listenin boş olması bir şey söylemez.
  const listeHazir = yuklendi && !sorgu.isPlaceholderData;
  const ozet = sorgu.data?.ozet;

  return {
    yukleniyor,
    denetim,
    yenileniyor: sorgu.isPlaceholderData,
    toplam: listeHazir ? gorevler.length : null,
    filtreHatasi: denetim.filtreHatasiMi(hata),
    filtredeYok: listeHazir && gorevler.length === 0 && denetim.kosul !== null,
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    personel,
    secim,
    secimDegistir: (deger: string) =>
      void gezin({
        to: ADRES,
        // Seçim değişirken görünüm, filtre ve sıralama adreste kalır.
        search: {
          ...listeyiKoru(arama),
          ...(deger === 'tamamlandi' ? { durum: 'tamamlandi' } : {}),
        },
      }),
    ozetBasligi: personel ? t('crm:gorevler.ozet.projeBaslik') : t('crm:gorevler.ozet.baslik'),
    ozet: yuklendi && ozet ? gorevOzeti(t, ozet, personel) : [],
    bos: listeHazir && gorevler.length === 0 && denetim.kosul === null,
    /** Görevler, sunucunun sırasıyla. */
    gorevler,
    gruplar: useMemo(() => gruplar(t, gorevler, secim), [t, gorevler, secim]),
    islem,
  };
}

export type GorevlerModeli = ReturnType<typeof useGorevler>;
