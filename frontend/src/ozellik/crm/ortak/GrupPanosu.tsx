import { useMemo, type ReactNode } from 'react';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import { useGruplarSorgusu, type GrupluListe } from '../sorgular';
import stiller from './crm.module.css';
import { Pano, type PanoTasima } from './Pano';

export interface GrupPanosuOzellikleri<K extends { kod: string }> {
  /** Gruplanan liste. Grupları ve sayıları sunucu verir. */
  liste: GrupluListe;
  etiket: string;
  kartlar: readonly K[];
  kartCiz: (kart: K, suruklenir: boolean) => ReactNode;
  /** Sütundaki kayıt sayısını söyleyen cümle. Sayı sunucudan gelir. */
  sayiCumlesi: (sayi: number) => string;
  tasima?: PanoTasima;
  /** Listenin koşullu filtresi. Sütunların sayısı da bu filtreye uyar. */
  kosul?: string;
  /** Listenin arama metni. Sütunların sayısı aramaya da uyar. */
  ara?: string;
  /** Kullanıcı sıralama seçtiyse kartlar sütunda listenin sırasıyla durur. */
  sirali?: boolean;
}

/**
 * Sunucunun gruplarıyla çizilen pano. Adaylar duruma, kişiler kuruma, kurumlar şehre göre dizilir.
 * Hangi kaydın hangi sütunda durduğunu ve sütunun sayısını sunucu söyler.
 * Arama ve filtre varsa sütunun sayısı yalnız uyan kayıtları sayar.
 */
export function GrupPanosu<K extends { kod: string }>({
  liste,
  etiket,
  kartlar,
  kartCiz,
  sayiCumlesi,
  tasima,
  kosul,
  ara,
  sirali = false,
}: GrupPanosuOzellikleri<K>) {
  const sorgu = useGruplarSorgusu(liste, kosul, ara);
  // Kart koduyla bir kez dizinlenir. Böylece büyük listede her sütun bütün kartları yeniden taramaz.
  const kartHaritasi = useMemo(
    () => new Map(kartlar.map((kart, yer) => [kart.kod, { kart, yer }])),
    [kartlar],
  );
  return (
    <SorguDurumu sorgu={sorgu}>
      {(veri) => (
        <Pano
          etiket={etiket}
          tur={liste}
          sutunlar={veri.gruplar.map((grup) => ({
            kod: grup.kod,
            ad: grup.ad,
            cumleler: <p className={stiller.cumle}>{sayiCumlesi(grup.sayi)}</p>,
            kartlar: grup.kayit_kodlari
              .flatMap((kod) => kartHaritasi.get(kod) ?? [])
              .sort((x, y) => (sirali ? x.yer - y.yer : 0))
              .map(({ kart }) => kart),
          }))}
          kartCiz={kartCiz}
          tasima={tasima}
        />
      )}
    </SorguDurumu>
  );
}
