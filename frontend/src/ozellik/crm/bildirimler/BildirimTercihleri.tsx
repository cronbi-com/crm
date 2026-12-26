import { Checkbox } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import ortak from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import stiller from './BildirimTercihleri.module.css';
import { useBildirimTercihleri } from './useBildirimTercihleri';

/**
 * Kullanıcının bildirim yolları. Her türde iki kutu yan yanadır: e-posta ve anlık bildirim.
 * İki kutu da boş başlar. Sayfanın ana düğmesi başkadır, bu yüzden kayıt düğmesi ikincildir.
 */
export function BildirimTercihleri() {
  const { t } = useTranslation();
  const model = useBildirimTercihleri();
  const kok = useId();

  let govde;
  if (model.durum === 'yukleniyor') {
    govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  } else if (model.durum !== 'hazir') {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else {
    govde = (
      <>
        <div className={ortak.cumleler}>
          <p className={ortak.cumle}>{t('crm:bildirim.tercih.aciklama')}</p>
          <p className={ortak.ikincilCumle}>{model.epostaCumlesi}</p>
        </div>
        <ul className={stiller.liste} aria-label={t('crm:bildirim.tercih.liste')}>
          {model.turler.map((x) => (
            <li key={x.tur}>
              <div className={stiller.satir} role="group" aria-labelledby={`${kok}-${x.tur}`}>
                <div className={ortak.cumleler}>
                  <span id={`${kok}-${x.tur}`} className={stiller.ad}>
                    {x.ad}
                  </span>
                  <span className={ortak.ikincilCumle}>{x.ne}</span>
                </div>
                <div className={stiller.yollar}>
                  <Checkbox
                    className={stiller.kutu}
                    checked={x.eposta}
                    onChange={(olay) => model.sec(x.tur, 'eposta', olay.target.checked)}
                  >
                    {t('crm:bildirim.tercih.eposta')}
                  </Checkbox>
                  <Checkbox
                    className={stiller.kutu}
                    checked={x.anlik}
                    onChange={(olay) => model.sec(x.tur, 'anlik', olay.target.checked)}
                  >
                    {t('crm:bildirim.tercih.anlik')}
                  </Checkbox>
                </div>
              </div>
            </li>
          ))}
        </ul>
        {/* Ekran okuyucu cümleyi kutu işaretlenince okur. Bu yüzden kutusu hep yerindedir. */}
        <p role="status" className={ortak.cumle}>
          {model.cihazGerekli ? t('crm:bildirim.tercih.cihazGerekli') : ''}
        </p>
        <EylemSatiri>
          <IkincilDugme disabled={!model.degisti} loading={model.bekliyor} onClick={model.kaydet}>
            {t('crm:bildirim.tercih.kaydet')}
          </IkincilDugme>
        </EylemSatiri>
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </>
    );
  }
  return <Bolum baslik={t('crm:bildirim.tercih.baslik')}>{govde}</Bolum>;
}
