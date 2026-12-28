/**
 * Aday listesinin ViewModel kancası.
 *
 * Süzgeç ve arama adreste durur. Böylece adaydan geri dönünce liste aynı süzgeçle açılır.
 * Durum süzgecini ve aramayı sunucu uygular. Adaylar sunucudan parça parça gelir.
 * Sayıları ve sırayı sunucu verir. Burada tarih karşılaştırması yapılmaz.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { adayAdresi } from './adayAdresi';
import { adayAdimiCoz, adayDurumMetni, aramaMetni, hataMesaji } from '../ortak/model';
import { useListeDenetimi } from '../ortak/liste/useListeDenetimi';
import { listeyiKoru } from '../ortak/useGorunum';
import type { UzakListe } from '../ortak/useSayfalama';
import { useAdaylarSorgusu, type Aday, type AdayAdimi, type IsZamani } from '../sorgular';

const LISTE_ADRESI = '/crm/adaylar';

export type AdaySecimi = AdayAdimi | 'hepsi';

export interface AdaySuzgeci {
  adim?: AdayAdimi;
  ara?: string;
}

export interface AdayKarti {
  kod: string;
  ad: string;
  kurumAdi: string;
  adim: AdayAdimi;
  durumMetni: string;
  /** Sıradaki işin cümlesi. İş yoksa `null`. */
  is: string | null;
  isZamani: IsZamani | null;
  isGunu: string | null;
  /** İş kaç gün gecikti? Sayıyı sunucu verir. Gecikme yoksa `null`. */
  gecikmeGunu: number | null;
  adres: string;
  /** Karttaki arama düğmesinin numarası. Kuralı sunucu uygular. */
  aramaTelefonu: string | null;
  /** Kaydın sürümü. Panoda durum değişirken sunucuya geri gönderilir. */
  surum: string;
  /** Sunucudan gelen kayıt. Tablo sütunlarını buradan okur. */
  kayit: Aday;
}

/** Adres sorgusunu okur. Tanınmayan değerler yok sayılır. */
export function adaySuzgeciOku(arama: Record<string, unknown>): AdaySuzgeci {
  const adim = adayAdimiCoz(arama.adim);
  const ara = aramaMetni(arama.ara);
  return { ...(adim ? { adim } : {}), ...(ara ? { ara } : {}) };
}

function kart(
  t: TFunction,
  aday: Aday,
  arama: Record<string, unknown>,
  sutun: AdayAdimi | null,
): AdayKarti {
  return {
    kod: aday.kod,
    ad: aday.ad,
    kurumAdi: aday.kurum_adi,
    adim: aday.adim,
    durumMetni: adayDurumMetni(t, aday),
    is: aday.siradaki_is,
    isZamani: aday.siradaki_is_zamani,
    isGunu: aday.siradaki_is_tarihi,
    gecikmeGunu: aday.siradaki_is_gecikme_gunu ?? null,
    // Listenin süzgeci adreste taşınır. "Sıradaki aday" aynı listede ilerler.
    adres: adayAdresi(aday.kod, arama, sutun),
    aramaTelefonu: aday.arama_telefonu,
    surum: aday.surum,
    kayit: aday,
  };
}

/** Özet cümleleri. Sayılar sunucudan gelir. */
export function adayOzeti(
  t: TFunction,
  ozet: { toplam: number; bugun_is: number; gecikmis_is: number },
  personel: boolean,
): string[] {
  const toplam = personel
    ? t('crm:adaylar.ozet.projeToplam', { sayi: sayi(ozet.toplam) })
    : t('crm:adaylar.ozet.toplam', { sayi: sayi(ozet.toplam) });
  let bugun = t('crm:adaylar.ozet.bugunYok');
  if (ozet.bugun_is > 0) {
    bugun = personel
      ? t('crm:adaylar.ozet.projeBugun', { sayi: sayi(ozet.bugun_is) })
      : t('crm:adaylar.ozet.bugun', { sayi: sayi(ozet.bugun_is) });
  }
  const gecikmis =
    ozet.gecikmis_is > 0
      ? t('crm:adaylar.ozet.gecikmis', { sayi: sayi(ozet.gecikmis_is) })
      : t('crm:adaylar.ozet.gecikmisYok');
  return [toplam, bugun, gecikmis];
}

/**
 * Yolun bir adımındaki aday kartları. Gelen parçalar tek listede birleşir.
 * İki istek arasında liste değişirse aynı aday iki parçada gelebilir. Aday bir kez gösterilir.
 */
export function useAdayKartlari(
  adim: AdayAdimi | null,
  ara: string | undefined,
  secenek?: Parameters<typeof useAdaylarSorgusu>[2],
) {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const sorgu = useAdaylarSorgusu(adim, ara, secenek);
  const { data, hasNextPage, isFetching, isFetchingNextPage, fetchNextPage, refetch } = sorgu;
  const kartlar = useMemo(() => {
    const adaylar = (data?.pages ?? []).flatMap((parca) => parca.adaylar);
    return [...new Map(adaylar.map((aday) => [aday.kod, aday])).values()].map((aday) =>
      kart(t, aday, arama, adim),
    );
  }, [data, t, arama, adim]);
  const uzak: UzakListe = {
    // Bütün parçalar geldiyse sayı eldeki kartlardır. Böylece düğme boş yere kalmaz.
    toplam: hasNextPage ? (data?.pages.at(-1)?.sayfalama?.toplam ?? 0) : kartlar.length,
    getir: () => {
      if (!hasNextPage || isFetchingNextPage) return;
      // Liste o anda yenileniyorsa yenileme önce biter. Yarım kalırsa taşınan kart iki sütunda görünür.
      const hazir = isFetching ? refetch({ cancelRefetch: false }) : Promise.resolve();
      void hazir.then(() => fetchNextPage({ cancelRefetch: false }));
    },
    hata: sorgu.isFetchNextPageError,
  };
  return { kartlar, uzak, sorgu };
}

export function useAdayListesi() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const suzgec = adaySuzgeciOku(arama);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;

  const denetim = useListeDenetimi('aday', LISTE_ADRESI, suzgec);
  const { kartlar, uzak, sorgu } = useAdayKartlari(suzgec.adim ?? null, suzgec.ara, {
    suzgec: denetim.sorgu,
    etkin: oturum !== null,
    oncekiniTut: true,
  });

  /** Süzgeç değişince geçmişe adım eklenir. Geri tuşu önceki listeyi getirir. */
  function yaz(yeni: AdaySuzgeci, filtreyiSil = false) {
    // Görünüm ve sıralama adreste kalır. Temizleme koşullu filtreyi de siler.
    void gezin({
      to: LISTE_ADRESI,
      search: {
        ...adaySuzgeciOku({ ...yeni }),
        ...listeyiKoru(filtreyiSil ? { ...arama, filtre: undefined } : arama),
      },
    });
  }

  // Yalnız sonraki parça gelemediyse eldeki liste ekranda kalır. Hatayı listenin altı söyler.
  const parcaGelmedi = sorgu.isFetchNextPageError;
  const hata = parcaGelmedi ? null : sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;
  const yukleniyor = oturumYukleniyor || (oturum !== null && sorgu.isPending);
  // Süzgeç ya da arama değişti ve yeni liste daha gelmedi. Süzgeç satırı ekranda kalır.
  const yenileniyor = sorgu.isPlaceholderData;
  const yuklendi = !yukleniyor && (sorgu.isSuccess || parcaGelmedi);
  const listeHazir = yuklendi && !yenileniyor;
  const ozet = sorgu.data?.pages[0]?.ozet;

  return {
    yukleniyor,
    yenileniyor,
    denetim,
    toplam: listeHazir ? uzak.toplam : null,
    filtreHatasi: denetim.filtreHatasiMi(hata),
    filtredeYok: listeHazir && kartlar.length === 0 && denetim.kosul !== null,
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    personel,
    suzgec,
    ozetBasligi: personel ? t('crm:adaylar.ozet.projeBaslik') : t('crm:adaylar.ozet.baslik'),
    ozet: yuklendi && ozet && ozet.toplam > 0 ? adayOzeti(t, ozet, personel) : [],
    /** Hiç aday yok mu? Süzgeç seçiliyken bu, o durumda aday olmadığını söyler. */
    bos: listeHazir && kartlar.length === 0 && !suzgec.ara && !denetim.kosul,
    aramaSonucu:
      listeHazir && suzgec.ara
        ? t('crm:adaylar.liste.aramaSonucu', { ara: suzgec.ara, sayi: sayi(uzak.toplam) })
        : null,
    aramadaYok: listeHazir && kartlar.length === 0 && Boolean(suzgec.ara),
    kartlar,
    uzak,
    secimDegeri: (suzgec.adim ?? 'hepsi') as AdaySecimi,
    durumSec: (deger: string) => yaz({ ara: suzgec.ara, adim: adayAdimiCoz(deger) ?? undefined }),
    aramaYap: (ara: string) => yaz({ adim: suzgec.adim, ara }),
    temizle: () => yaz({}, true),
  };
}

export type AdayListesiModeli = ReturnType<typeof useAdayListesi>;
