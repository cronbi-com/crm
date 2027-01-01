/**
 * Liste sayfalarının filtresi, sıralaması ve sütunları. Altı CRM listesi bu kancayı kullanır.
 *
 * Filtre ve sıralama adreste durur. Böylece adres paylaşılır ve geri tuşu önceki listeyi getirir.
 * Sütun seçimi kişinin tarayıcısında durur. Her listenin seçimi ayrıdır.
 * Alanları, seçenekleri ve koşulların sonucunu sunucu verir.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import type { ListeAdi, ListeAlani, ListeKosulu } from '@/baglanti/api/crmListeIslemleri';
import {
  useListeAlanlariSorgusu,
  type ListeOzetiSorgusu,
  type ListeSuzgeciSorgusu,
} from '../../sorgular';
import { filtreOku, gorunenSutunlar, kuralSayisi, siralaOku, siralaYaz, type Sira } from './kosul';
import {
  ayariOku,
  ayniAyarMi,
  useKayitliGorunumlerSorgusu,
  type KayitliGorunum,
} from './kayitliGorunum';
import { sutunSeciminiOku, sutunSeciminiYaz } from './sutunSecimi';

export type ListePencereAdi =
  'filtre' | 'bolge' | 'sirala' | 'sutunlar' | 'gorunum-kaydet' | 'gorunum-duzenle';

const BOS_ALANLAR: readonly ListeAlani[] = [];
const BOS_GORUNUMLER: readonly KayitliGorunum[] = [];

export function useListeDenetimi(
  liste: ListeAdi,
  adres: string,
  /** Listenin filtre dışındaki seçimleri: arama ve durum. Pencerenin sayıları bunlara da uyar. */
  baglam: Omit<ListeOzetiSorgusu, 'kosul' | 'alanlar'> = {},
) {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const alanSorgusu = useListeAlanlariSorgusu(liste);
  const [kendiSutunlarim, setKendiSutunlarim] = useState(() => sutunSeciminiOku(liste));
  /** Kayıtlı görünüm açıkken değişen sütunlar. Kullanıcı görünümü kaydedene kadar geçicidir. */
  const [gecici, setGecici] = useState<{ kod: string; secim: readonly string[] | null } | null>(
    null,
  );
  const kayitliSorgu = useKayitliGorunumlerSorgusu(liste);
  const kayitli = kayitliSorgu.data?.gorunumler ?? BOS_GORUNUMLER;
  const acikGorunum = kayitli.find((g) => g.kod === arama.kayitli) ?? null;
  const gorunumunSutunlari =
    gecici && gecici.kod === acikGorunum?.kod ? gecici.secim : acikGorunum?.ayar.sutunlar;
  const sutunSecimi = acikGorunum ? (gorunumunSutunlari ?? null) : kendiSutunlarim;
  const [pencere, setPencere] = useState<ListePencereAdi | null>(null);
  const alanlar = alanSorgusu.data?.alanlar ?? BOS_ALANLAR;
  const kosul = filtreOku(arama.filtre);
  const siralar = siralaOku(arama.sirala);
  const sorgu: ListeSuzgeciSorgusu = {
    ...(kosul ? { kosul: JSON.stringify(kosul) } : {}),
    ...(siralar.length > 0 ? { sirala: siralaYaz(siralar) } : {}),
  };

  /** Öteki sorgular adreste kalır: arama, durum ve görünüm. Boş değer adresten silinir. */
  function yaz(yeni: { filtre?: ListeKosulu | null; sirala?: string | null }) {
    const birlesik: Record<string, unknown> = { ...arama, ...yeni };
    const search = Object.fromEntries(
      Object.entries(birlesik).filter(([, deger]) => deger !== null && deger !== ''),
    );
    void gezin({ to: adres, search });
  }

  /** Listenin şimdiki hâli. Görünüm kaydedilirken bu ayar saklanır. */
  const ayar = ayariOku(arama, sorgu, sutunSecimi);

  return {
    liste,
    /** Adıyla saklanan görünümler. Seçili olanın kodu adrestedir. */
    kayitli: {
      gorunumler: kayitli,
      paylasabilir: kayitliSorgu.data?.paylasabilir ?? false,
      acik: acikGorunum,
      ayar,
      /** Açık görünüm açıldıktan sonra liste değişti mi? */
      degisti: acikGorunum !== null && !ayniAyarMi(ayar, acikGorunum.ayar),
      /** `null` listeyi ilk hâliyle açar. */
      ac: (g: Pick<KayitliGorunum, 'kod' | 'ayar'> | null) => {
        setGecici(null);
        const { kosul: saklananKosul, ...kalan } = { ...g?.ayar };
        // Sütunlar adrese yazılmaz. Açık görünümden okunur.
        delete kalan.sutunlar;
        void gezin({
          to: adres,
          search: {
            ...kalan,
            ...(saklananKosul ? { filtre: JSON.parse(saklananKosul) as unknown } : {}),
            ...(g ? { kayitli: g.kod } : {}),
          },
        });
      },
    },
    baglam,
    alanlar,
    alanSorgusu,
    kosul,
    kuralSayisi: kuralSayisi(kosul),
    kosulYaz: (yeni: ListeKosulu | null) => yaz({ filtre: yeni }),
    siralar,
    siralaYaz: (yeni: readonly Sira[]) => yaz({ sirala: siralaYaz(yeni) }),
    /** Filtreyi ve sıralamayı birlikte kaldırır. */
    sifirla: () => yaz({ filtre: null, sirala: null }),
    /** Hata filtreden mi geldi? Sunucu geçersiz filtreye 400 ile cevap verir. */
    filtreHatasiMi: (hata: unknown) =>
      (kosul !== null || siralar.length > 0) && hata instanceof ApiHatasi && hata.durum === 400,
    /** Liste isteğine eklenen sorgu değerleri. */
    sorgu,
    sutunlar: useMemo(() => gorunenSutunlar(alanlar, sutunSecimi), [alanlar, sutunSecimi]),
    sutunSecildi: sutunSecimi !== null,
    /** `null` ilk sütunlara döner. */
    sutunlariYaz: (yeni: readonly string[] | null) => {
      if (acikGorunum) {
        setGecici({ kod: acikGorunum.kod, secim: yeni });
        return;
      }
      sutunSeciminiYaz(liste, yeni);
      setKendiSutunlarim(yeni);
    },
    pencere,
    pencereAc: setPencere,
    pencereKapat: () => setPencere(null),
  };
}

export type ListeDenetimi = ReturnType<typeof useListeDenetimi>;
