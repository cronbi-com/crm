import { useMemo } from 'react';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import type { HuniliListe } from '../sorgular';
import stiller from './crm.module.css';
import { useListeHunisi, type ListeHunisiModeli } from './useListeHunisi';

export interface ListeHunisiMetinleri {
  /** Adım listesinin erişilebilir adı. Örnek: "Kişi hunisinin adımları". */
  adimlar: string;
  /** Huninin nasıl saydığını söyleyen bilgi cümlesi. */
  bilgi: string;
}

type Huni = NonNullable<ListeHunisiModeli['huni']>;

function Icerik({ huni, metinler }: { huni: Huni; metinler: ListeHunisiMetinleri }) {
  /** Genişlik kayıt sayısıyla orantılıdır. Grafik sayı yazmaz. Sayılar yandaki cümlelerdedir. */
  const secenek: GrafikSecenegi = useMemo(
    () => ({
      tooltip: { show: false },
      legend: { show: false },
      xAxis: { show: false },
      yAxis: { show: false },
      series: [
        {
          type: 'funnel',
          sort: 'none',
          left: 0,
          right: 0,
          top: 8,
          bottom: 8,
          min: 0,
          max: Math.max(...huni.adimlar.map((adim) => adim.sayi), 1),
          minSize: '0%',
          maxSize: '100%',
          gap: 4,
          label: { show: false },
          labelLine: { show: false },
          emphasis: { disabled: true },
          data: huni.adimlar.map((adim) => ({ name: adim.ad, value: adim.sayi })),
        },
      ],
    }),
    [huni.adimlar],
  );
  // Kayıt yoksa nedenini sunucunun cümlesi söyler.
  if (huni.bos) return <BosDurum baslik={huni.cumle} />;
  return (
    <div className={stiller.huni}>
      <Grafik ozet={huni.grafikOzeti} secenek={secenek} yukseklik={220} aiDugmesi={false} />
      <div className={stiller.bolum}>
        {/* Huniyi özetleyen cümleyi sunucu yazar. */}
        <p className={stiller.cumle}>{huni.cumle}</p>
        <ol className={stiller.huniAdimlari} aria-label={metinler.adimlar}>
          {huni.adimlar.map((adim) => (
            <li key={adim.kod} className={stiller.huniAdimi} data-adim={adim.kod}>
              <h3 className={stiller.kartAdi}>{adim.ad}</h3>
              <p className={stiller.cumle}>{adim.cumle}</p>
              {adim.payCumlesi ? <p className={stiller.ikincilCumle}>{adim.payCumlesi}</p> : null}
            </li>
          ))}
        </ol>
        <BilgiKutusu>{metinler.bilgi}</BilgiKutusu>
      </div>
    </div>
  );
}

/**
 * Liste hunisi. Kişi, kurum ve görev listesi aynı parçayı kullanır.
 * Kişi ve kurum hunisi ilişkinin fırsattan satışa nasıl ilerlediğini gösterir.
 * Görev hunisi açılan görevlerin kaçının gününde tamamlandığını gösterir.
 * Sayıları, oranları ve cümleleri sunucu verir. Bu parça yalnız çizer.
 */
export function ListeHunisi({
  liste,
  metinler,
}: {
  liste: HuniliListe;
  metinler: ListeHunisiMetinleri;
}) {
  const model = useListeHunisi(liste);
  return (
    <SorguDurumu sorgu={model.sorgu}>
      {(huni) => <Icerik huni={huni} metinler={metinler} />}
    </SorguDurumu>
  );
}
