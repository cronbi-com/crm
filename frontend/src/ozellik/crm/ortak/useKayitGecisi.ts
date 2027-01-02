/**
 * Listede önceki ve sıradaki kayda geçişin ViewModel kancası. Sırayı sunucu bulur.
 * Kaydın türünü, listesini, sorgusunu ve metinlerini çağıran sayfa verir.
 */
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { sorguAnahtari } from '@/baglanti/api';
import { sayi } from '@/uygulama/bicim';
import {
  kayitAdresi,
  komsuSorgusu,
  listeAdresi,
  type KayitListesi,
  type KomsuSorgusu,
} from './kayitListesi';

interface Komsu {
  kod: string;
  ad: string;
}

export interface KayitKomsulari {
  onceki: Komsu | null;
  sonraki: Komsu | null;
  /** Kaydın listedeki sırası. Kayıt listede değilse boştur. */
  sira: number | null;
  toplam: number;
}

export interface KayitGecisiMetinleri {
  etiket: string;
  onceki: string;
  sonraki: string;
  oncekiAdi: (ad: string) => string;
  sonrakiAdi: (ad: string) => string;
  yer: (sira: string, toplam: string) => string;
  listedeDegil: string;
}

interface KayitGecisiAyari<A extends string> {
  liste: KayitListesi<A>;
  metinler: KayitGecisiMetinleri;
  /** Komşu kayıtları sunucudan alır. */
  getir: (kod: string, sorgu: KomsuSorgusu<A>) => Promise<KayitKomsulari>;
}

export function useKayitGecisi<A extends string>(
  { liste, metinler, getir }: KayitGecisiAyari<A>,
  kod: string,
  etkin: boolean,
) {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const sorgu = komsuSorgusu(liste, arama);
  // Sayfa açılınca bir kez okunur. Kayıt süzgeçten çıksa da sıradaki kayıt aynı kalır.
  const { data } = useQuery({
    queryKey: sorguAnahtari.crmKayitKomsulari(liste.tur, kod, sorgu),
    queryFn: () => getir(kod, sorgu),
    enabled: etkin,
    staleTime: Infinity,
    refetchOnMount: 'always',
  });
  const sutun = liste.adimCoz(arama.sutun);

  const baglanti = (komsu: Komsu | null | undefined) =>
    komsu
      ? { kod: komsu.kod, ad: komsu.ad, adres: kayitAdresi(liste, komsu.kod, arama, sutun) }
      : null;
  const sonraki = baglanti(data?.sonraki);

  let yer: string | null = null;
  if (data) {
    yer =
      data.sira === null ? metinler.listedeDegil : metinler.yer(sayi(data.sira), sayi(data.toplam));
  }

  return {
    metinler,
    listeAdresi: listeAdresi(liste, arama),
    onceki: baglanti(data?.onceki),
    sonraki,
    /** Kaydın listedeki yeri. Bilgi gelmeden önce boştur. */
    yer,
    listedeDegil: data?.sira === null,
    sonrakineGec: sonraki ? () => void gezin({ to: sonraki.adres }) : null,
    /** Yazılanlar az önce kaydedildi. Yeni kayıt en üstten okunur. */
    kaydedinceSonrakineGec: sonraki
      ? () => void gezin({ to: sonraki.adres, resetScroll: true })
      : null,
  };
}

export type KayitGecisiModeli = ReturnType<typeof useKayitGecisi>;
