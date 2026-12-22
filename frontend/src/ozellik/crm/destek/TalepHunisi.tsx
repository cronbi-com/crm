import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { sayi, yuzde } from '@/uygulama/bicim';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import stiller from '../ortak/crm.module.css';
import { useTalepHunisiSorgusu, type TalepHunisi as Huni } from '../sorgular';

function Icerik({ huni }: { huni: Huni }) {
  const { t } = useTranslation();
  const ilk = huni.adimlar[0]?.ulasan_sayisi ?? 0;
  const son = huni.adimlar.at(-1)?.ulasan_sayisi ?? 0;
  /** Genişlik talep sayısıyla orantılıdır. Grafik sayı yazmaz. Sayılar yandaki cümlelerdedir. */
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
          max: Math.max(...huni.adimlar.map((adim) => adim.ulasan_sayisi), 1),
          minSize: '0%',
          maxSize: '100%',
          gap: 4,
          label: { show: false },
          labelLine: { show: false },
          emphasis: { disabled: true },
          data: huni.adimlar.map((adim) => ({ name: adim.ad, value: adim.ulasan_sayisi })),
        },
      ],
    }),
    [huni.adimlar],
  );
  if (ilk === 0) return <BosDurum baslik={t('crm:destek.huni.bos')} />;
  return (
    <div className={stiller.huni}>
      <Grafik
        ozet={t('crm:destek.huni.grafikOzeti', { ilkSayi: sayi(ilk), sonSayi: sayi(son) })}
        secenek={secenek}
        yukseklik={220}
        aiDugmesi={false}
      />
      <div className={stiller.bolum}>
        {/* Huniyi özetleyen cümleyi sunucu yazar. */}
        <p className={stiller.cumle}>{huni.cumle}</p>
        <ol className={stiller.huniAdimlari} aria-label={t('crm:destek.huni.adimlar')}>
          {huni.adimlar.map((adim) => (
            <li key={adim.kod} className={stiller.huniAdimi} data-adim={adim.kod}>
              <h3 className={stiller.kartAdi}>{adim.ad}</h3>
              <p className={stiller.cumle}>
                {t('crm:destek.huni.ulasan', { sayi: sayi(adim.ulasan_sayisi) })}
              </p>
              {adim.gecis_orani !== null ? (
                <p className={stiller.cumle}>
                  {t('crm:destek.huni.gecis', { oran: yuzde(adim.gecis_orani) })}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
        {huni.cozum_orani !== null ? (
          <p className={stiller.cumle}>
            {t('crm:destek.huni.cozum', { oran: yuzde(huni.cozum_orani) })}
          </p>
        ) : null}
        <BilgiKutusu>{t('crm:destek.huni.bilgi')}</BilgiKutusu>
      </div>
    </div>
  );
}

/**
 * Destek taleplerinin durum hunisi: açılan, yanıtlanan, çözülen ve kapanan talepler.
 * Sayıları ve oranları sunucu verir. Grafiğin yanında her adım cümleyle yazar.
 */
export function TalepHunisi() {
  const sorgu = useTalepHunisiSorgusu();
  return <SorguDurumu sorgu={sorgu}>{(huni) => <Icerik huni={huni} />}</SorguDurumu>;
}
