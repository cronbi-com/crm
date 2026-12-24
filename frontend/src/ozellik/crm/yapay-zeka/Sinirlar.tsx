import { InputNumber } from 'antd';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import ortak from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import { IslemSatiri } from './parcalar';
import type { YapayZekaModeli } from './useYapayZeka';
import stiller from './YapayZeka.module.css';

const EN_COK = 1_000_000;

/**
 * Günlük sınırlar: bir projenin ve bir kullanıcının bir günde yapabildiği istek sayısı.
 * Sıfır "sınır yok" demektir. Ekran bunu sayıyla değil kelimeyle söyler.
 * Cümleler sunucudaki değeri anlatır. Kutudaki yeni sayı kaydedilince cümle değişir.
 */
export function Sinirlar({ model }: { model: YapayZekaModeli }) {
  const { t } = useTranslation();
  const kok = useId();
  // Kullanıcının yazdığı ama henüz kaydetmediği sayılar. Yazılmayan kutu sunucudaki değeri gösterir.
  const [yazilan, setYazilan] = useState<{ proje?: number | null; kullanici?: number | null }>({});
  const [bosHatasi, setBosHatasi] = useState(false);
  const proje = 'proje' in yazilan ? yazilan.proje : model.sinirlar.proje;
  const kullanici = 'kullanici' in yazilan ? yazilan.kullanici : model.sinirlar.kullanici;
  const kaydediliyor = model.bekleyen?.hedef === 'sinirlar';

  function gonderildi(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    const bos = typeof proje !== 'number' || typeof kullanici !== 'number';
    setBosHatasi(bos);
    if (bos) return;
    void model.sinirlariKaydet({ proje, kullanici }).then((sonuc) => {
      if (sonuc.tamam) setYazilan({});
    });
  }

  const alanlar = [
    {
      ad: 'proje' as const,
      etiket: t('yapay-zeka:sinirlar.proje'),
      deger: proje,
      cumle: model.sinirlar.projeCumlesi,
    },
    {
      ad: 'kullanici' as const,
      etiket: t('yapay-zeka:sinirlar.kullanici'),
      deger: kullanici,
      cumle: model.sinirlar.kullaniciCumlesi,
    },
  ];

  return (
    <Bolum baslik={t('yapay-zeka:sinirlar.baslik')}>
      <div className={ortak.cumleler}>
        <p className={ortak.cumle}>{t('yapay-zeka:sinirlar.aciklama')}</p>
        <p className={ortak.cumle}>{t('yapay-zeka:sinirlar.sifir')}</p>
      </div>
      <form className={stiller.sinirFormu} onSubmit={gonderildi} noValidate>
        <div className={stiller.sinirAlanlari}>
          {alanlar.map((alan) => (
            <div key={alan.ad} className={stiller.alan} data-sinir={alan.ad}>
              <label htmlFor={`${kok}-${alan.ad}`} className={stiller.alanEtiketi}>
                {alan.etiket}
              </label>
              <InputNumber
                id={`${kok}-${alan.ad}`}
                min={0}
                max={EN_COK}
                precision={0}
                inputMode="numeric"
                value={alan.deger}
                aria-describedby={`${kok}-${alan.ad}-cumle`}
                className={stiller.sayiKutusu}
                onChange={(deger) =>
                  setYazilan((onceki) => ({
                    ...onceki,
                    [alan.ad]: typeof deger === 'number' ? deger : null,
                  }))
                }
              />
              <p id={`${kok}-${alan.ad}-cumle`} className={ortak.cumle} data-sinir-cumlesi="">
                {alan.cumle}
              </p>
            </div>
          ))}
        </div>
        {bosHatasi ? (
          <p className={ortak.hataSatiri} role="alert">
            {t('yapay-zeka:sinirlar.bos')}
          </p>
        ) : null}
        <div className={ortak.eylemler}>
          <IkincilDugme
            htmlType="submit"
            loading={kaydediliyor}
            disabled={model.bekleyen !== null && !kaydediliyor}
          >
            {t('yapay-zeka:sinirlar.kaydet')}
          </IkincilDugme>
        </div>
        <IslemSatiri sonuc={model.sonuc} hedef="sinirlar" />
      </form>
    </Bolum>
  );
}
