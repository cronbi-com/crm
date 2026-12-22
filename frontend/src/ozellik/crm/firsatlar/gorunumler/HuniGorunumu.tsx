import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import stiller from '../../ortak/crm.module.css';
import { useHuniSorgusu, type Huni } from '../../sorgular';
import { TUTAR } from '../FirsatPanosu';
import { huniCumleleri } from './model';
import { SorguDurumu } from './SorguDurumu';

function Icerik({ huni, personel }: { huni: Huni; personel: boolean }) {
  const { t } = useTranslation();
  const model = useMemo(() => huniCumleleri(t, huni, personel), [t, huni, personel]);

  /** Genişlik fırsat sayısıyla orantılıdır. Grafik sayı yazmaz. Sayılar yandaki cümlelerdedir. */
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
          max: Math.max(...model.adimlar.map((adim) => adim.sayi), 1),
          minSize: '0%',
          maxSize: '100%',
          gap: 4,
          label: { show: false },
          labelLine: { show: false },
          emphasis: { disabled: true },
          data: model.adimlar.map((adim) => ({ name: adim.ad, value: adim.sayi })),
        },
      ],
    }),
    [model.adimlar],
  );

  if (model.bos) return <BosDurum baslik={t('crm:gorunum.huni.grafikBos')} />;

  return (
    <div className={stiller.huni}>
      <Grafik ozet={model.grafikOzeti} secenek={secenek} yukseklik={220} aiDugmesi={false} />
      <div className={stiller.bolum}>
        <ol className={stiller.huniAdimlari} aria-label={t('crm:gorunum.huni.adimlar')}>
          {model.adimlar.map((adim) => (
            <li key={adim.kod} className={stiller.huniAdimi} data-adim={adim.kod}>
              <h3 className={stiller.kartAdi}>{adim.ad}</h3>
              <p className={stiller.cumle}>{adim.ulasanCumlesi}</p>
              <p className={stiller.ikincilCumle}>
                <TutarCumlesi
                  deger={adim.tutar}
                  kalip={t('crm:gorunum.huni.tutar', { tutar: TUTAR })}
                />
              </p>
              {adim.gecisCumlesi ? <p className={stiller.cumle}>{adim.gecisCumlesi}</p> : null}
            </li>
          ))}
        </ol>
        {model.ozet.map((cumle) => (
          <p key={cumle} className={stiller.cumle}>
            {cumle}
          </p>
        ))}
        <BilgiKutusu>{t('crm:gorunum.huni.bilgi')}</BilgiKutusu>
      </div>
    </div>
  );
}

/** Huni görünümü. Oranları ve sayıları sunucu verir. Grafiğin yanında her adım cümleyle yazar. */
export default function HuniGorunumu({ personel }: { personel: boolean }) {
  const sorgu = useHuniSorgusu();
  return (
    <SorguDurumu sorgu={sorgu}>{(huni) => <Icerik huni={huni} personel={personel} />}</SorguDurumu>
  );
}
