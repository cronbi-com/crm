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
}

/**
 * Sunucunun gruplarıyla çizilen pano. Adaylar duruma, kişiler kuruma, kurumlar şehre göre dizilir.
 * Hangi kaydın hangi sütunda durduğunu ve sütunun sayısını sunucu söyler.
 * Listedeki arama kartları süzer. Sütunun sayısı bütün görünen kayıtları sayar.
 */
export function GrupPanosu<K extends { kod: string }>({
  liste,
  etiket,
  kartlar,
  kartCiz,
  sayiCumlesi,
  tasima,
}: GrupPanosuOzellikleri<K>) {
  const sorgu = useGruplarSorgusu(liste);
  // Kart koduyla bir kez dizinlenir. Böylece büyük listede her sütun bütün kartları yeniden taramaz.
  const kartHaritasi = useMemo(() => new Map(kartlar.map((kart) => [kart.kod, kart])), [kartlar]);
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
            kartlar: grup.kayit_kodlari.flatMap((kod) => {
              const kart = kartHaritasi.get(kod);
              return kart ? [kart] : [];
            }),
          }))}
          kartCiz={kartCiz}
          tasima={tasima}
        />
      )}
    </SorguDurumu>
  );
}
