/**
 * "Görevlerim" sayfasının ViewModel kancası.
 *
 * Seçim (açık ya da tamamlanan) adreste durur. Sayıları ve "gecikti" bilgisini sunucu verir.
 * Görevleri gruba ayırmak yalnız gösterim işidir. Tarih karşılaştırması yapılmaz.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { yerindeTut } from '@/uygulama/hooks/yerindeTut';
import { hataMesaji } from '../ortak/model';
import { useGorevIslemi, type GorevIslemi } from '../ortak/useGorevIslemi';
import { useListeDenetimi } from '../ortak/liste/useListeDenetimi';
import { listeyiKoru } from '../ortak/useGorunum';
import { useListeAramasi } from '../ortak/useListeAramasi';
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

/** İşlem yapılan görevin listedeki yeri. */
interface TutulanYer {
  gorev: Gorev;
  grup: GorevGrubu['kimlik'];
  sira: number;
}

/** İşlem yapılan görevleri yerinde tutar. Günü değişen ya da biten görev başka gruba atlamaz. */
function yerlerindeTut(
  t: TFunction,
  gelen: readonly Gorev[],
  secim: GorevDurumu,
  tutulanlar: readonly TutulanYer[],
): GorevGrubu[] {
  const tutulanKodlar = new Set(tutulanlar.map((x) => x.gorev.kod));
  const sonuc = gruplar(
    t,
    gelen.filter((g) => !tutulanKodlar.has(g.kod)),
    secim,
  );
  const adlar: Record<GorevGrubu['kimlik'], string> = {
    gecikti: t('crm:gorevler.grup.gecikti'),
    bugun: t('crm:gorevler.grup.bugun'),
    sonra: t('crm:gorevler.grup.sonra'),
    tamamlandi: t('crm:gorevler.grup.tamamlandi'),
  };
  return (Object.keys(adlar) as GorevGrubu['kimlik'][]).flatMap((kimlik) => {
    const grup = sonuc.find((g) => g.kimlik === kimlik);
    const buradakiler = tutulanlar.filter((x) => x.grup === kimlik);
    const liste = yerindeTut(
      grup?.gorevler ?? [],
      buradakiler.map((x) => ({ satir: x.gorev, sira: x.sira })),
      (g) => g.kod,
    );
    return liste.length > 0 ? [{ kimlik, baslik: adlar[kimlik], gorevler: liste }] : [];
  });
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
  const secimSorgusu: { durum?: string } = secim === 'tamamlandi' ? { durum: secim } : {};
  const aramasi = useListeAramasi(ADRES, secimSorgusu);
  const { ara } = aramasi;
  const denetim = useListeDenetimi('gorev', ADRES, { durum: secim, ...aramasi.sorgu });
  const suzgec = { ...denetim.sorgu, ...aramasi.sorgu };
  const sorgu = useGorevlerSorgusu(secim, oturum !== null, suzgec);
  const gorevler = useMemo(() => sorgu.data?.gorevler ?? [], [sorgu.data]);
  // Seçim, filtre ya da sıralama değişince liste baştan kurulur. Eski yerler unutulur.
  const listeAnahtari = JSON.stringify([secim, suzgec]);
  const [yerler, setYerler] = useState<{ liste: string; satirlar: readonly TutulanYer[] }>({
    liste: listeAnahtari,
    satirlar: [],
  });
  if (yerler.liste !== listeAnahtari) setYerler({ liste: listeAnahtari, satirlar: [] });
  const satirIslemi = useGorevIslemi();
  const [eklenen, setEklenen] = useState<string | null>(null);
  const grupListesi = yerlerindeTut(
    t,
    gorevler,
    secim,
    yerler.satirlar
      .filter((x) => satirIslemi.izliMi(x.gorev.kod))
      .map((x) => ({
        ...x,
        gorev:
          gorevler.find((g) => g.kod === x.gorev.kod) ??
          satirIslemi.sonHali(x.gorev.kod) ??
          x.gorev,
      })),
  );

  /** Görevin yerini işlemden önce saklar. */
  function tut(gorev: Gorev) {
    setEklenen(null);
    if (satirIslemi.izliMi(gorev.kod)) return;
    const grup = grupListesi.find((x) => x.gorevler.some((g) => g.kod === gorev.kod));
    if (!grup) return;
    const yer: TutulanYer = {
      gorev,
      grup: grup.kimlik,
      sira: grup.gorevler.findIndex((g) => g.kod === gorev.kod),
    };
    setYerler((onceki) => ({
      liste: listeAnahtari,
      satirlar: [...onceki.satirlar.filter((x) => x.gorev.kod !== gorev.kod), yer],
    }));
  }
  const islem: GorevIslemi = {
    ...satirIslemi,
    degistir: (gorev) => {
      tut(gorev);
      satirIslemi.degistir(gorev);
    },
    ertele: (gorev, gun) => {
      tut(gorev);
      satirIslemi.ertele(gorev, gun);
    },
    duzenle: (gorev, alanlar, surum) => {
      tut(gorev);
      return satirIslemi.duzenle(gorev, alanlar, surum);
    },
    sonuc: eklenen ? t('crm:gorevler.eklendi', { ad: eklenen }) : satirIslemi.sonuc,
  };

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
    filtredeYok: listeHazir && grupListesi.length === 0 && denetim.kosul !== null && !ara,
    ara,
    /** Panonun kendi isteği de aynı filtreyle ve aramayla gider. */
    suzgec,
    aramaYap: aramasi.aramaYap,
    temizle: aramasi.temizle,
    aramaSonucu:
      listeHazir && ara
        ? t('crm:gorevler.liste.aramaSonucu', { ara, sayi: sayi(gorevler.length) })
        : null,
    aramadaYok: listeHazir && grupListesi.length === 0 && Boolean(ara),
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    personel,
    secim,
    secimDegistir: (deger: string) =>
      void gezin({
        to: ADRES,
        // Seçim değişirken arama, görünüm, filtre ve sıralama adreste kalır.
        search: {
          ...aramasi.sorgu,
          ...listeyiKoru(arama),
          ...(deger === 'tamamlandi' ? { durum: 'tamamlandi' } : {}),
        },
      }),
    ozetBasligi: personel ? t('crm:gorevler.ozet.projeBaslik') : t('crm:gorevler.ozet.baslik'),
    ozet: yuklendi && ozet ? gorevOzeti(t, ozet, personel) : [],
    bos: listeHazir && grupListesi.length === 0 && denetim.kosul === null && !ara,
    /** Görevler, sunucunun sırasıyla. */
    gorevler,
    /** Görevler grup grup. İşlem yapılan görev, kullanıcı sayfadan çıkana kadar yerinde durur. */
    gruplar: grupListesi,
    islem,
    /** Yeni görev eklenince kaydın adıyla çağrılır. */
    eklendi: setEklenen,
  };
}

export type GorevlerModeli = ReturnType<typeof useGorevler>;
