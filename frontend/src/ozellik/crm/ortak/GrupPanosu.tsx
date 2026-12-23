import type { ReactNode } from 'react';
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
  const kodaGore = new Map(kartlar.map((kart) => [kart.kod, kart]));
  return (
    <SorguDurumu sorgu={sorgu}>
      {(veri) => (
        <Pano
          etiket={etiket}
          sutunlar={veri.gruplar.map((grup) => ({
            kod: grup.kod,
            ad: grup.ad,
            cumleler: <p className={stiller.cumle}>{sayiCumlesi(grup.sayi)}</p>,
            kartlar: grup.kayit_kodlari.flatMap((kod) => kodaGore.get(kod) ?? []),
          }))}
          kartCiz={kartCiz}
          tasima={tasima}
        />
      )}
    </SorguDurumu>
  );
}
