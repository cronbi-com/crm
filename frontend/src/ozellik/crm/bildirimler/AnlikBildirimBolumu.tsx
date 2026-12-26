import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AnlikTarayici } from '@/baglanti/anlikBildirim';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import anlikStilleri from './AnlikBildirim.module.css';
import { useAnlikBildirim, type AnlikBildirimModeli } from './useAnlikBildirim';

/** Bu tarayıcının durumu ve yapılacak iş. */
function BuCihaz({ model }: { model: AnlikBildirimModeli }) {
  const { t } = useTranslation();
  if (!model.hazir) return <p className={stiller.cumle}>{t('crm:anlik.hazirDegil')}</p>;
  if (model.destek === 'ana-ekran') {
    return (
      <>
        <p className={stiller.cumle}>{t('crm:anlik.iphone.baslik')}</p>
        <ol className={anlikStilleri.adimlar}>
          <li>{t('crm:anlik.iphone.adim1')}</li>
          <li>{t('crm:anlik.iphone.adim2')}</li>
          <li>{t('crm:anlik.iphone.adim3')}</li>
          <li>{t('crm:anlik.iphone.adim4')}</li>
        </ol>
      </>
    );
  }
  if (model.destek === 'yok') return <p className={stiller.cumle}>{t('crm:anlik.destekYok')}</p>;
  if (model.engelli) return <p className={stiller.cumle}>{t('crm:anlik.engelli')}</p>;
  if (!model.acik) {
    return (
      <>
        <p className={stiller.cumle}>{t('crm:anlik.kapali')}</p>
        <EylemSatiri>
          <IkincilDugme
            loading={model.suren === 'ac'}
            disabled={model.bekliyor && model.suren !== 'ac'}
            onClick={model.ac}
          >
            {t('crm:anlik.ac')}
          </IkincilDugme>
        </EylemSatiri>
      </>
    );
  }
  return (
    <>
      <p className={stiller.cumle}>{t('crm:anlik.acik')}</p>
      {model.turSecilmedi ? <p className={stiller.cumle}>{t('crm:anlik.turSecilmedi')}</p> : null}
      <EylemSatiri>
        <IkincilDugme
          loading={model.suren === 'dene'}
          disabled={model.bekliyor && model.suren !== 'dene'}
          onClick={model.dene}
        >
          {t('crm:anlik.dene')}
        </IkincilDugme>
        <IkincilDugme disabled={model.bekliyor} onClick={model.kapat}>
          {t('crm:anlik.kapat')}
        </IkincilDugme>
      </EylemSatiri>
    </>
  );
}

function OtekiCihazlar({ model }: { model: AnlikBildirimModeli }) {
  const { t } = useTranslation();
  if (model.otekiler.length === 0) return null;
  return (
    <>
      <h3 className={stiller.kartAdi}>{t('crm:anlik.otekiler')}</h3>
      <ul className={stiller.huniAdimlari} aria-label={t('crm:anlik.otekiler')}>
        {model.otekiler.map((cihaz) => (
          <li key={cihaz.kod} className={anlikStilleri.cihaz}>
            <div className={stiller.cumleler}>
              <p className={stiller.cumle}>{cihaz.ad}</p>
              <p className={stiller.ikincilCumle}>{t('crm:anlik.eklendi', { gun: cihaz.gun })}</p>
            </div>
            <IkincilDugme
              aria-label={t('crm:anlik.kaldirAdi', { ad: cihaz.ad })}
              loading={model.surenKod === cihaz.kod}
              disabled={model.bekliyor && model.surenKod !== cihaz.kod}
              onClick={() => model.kaldir(cihaz.kod)}
            >
              {t('crm:anlik.kaldir')}
            </IkincilDugme>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Anlık bildirim bölümü. Kullanıcı bildirimi bu telefonda ya da bilgisayarda açar, dener ve kapatır.
 * Hangi bildirimlerin geleceğini aynı sayfadaki tercih bölümü belirler.
 */
export function AnlikBildirimBolumu({ tarayici }: { tarayici?: AnlikTarayici }) {
  const { t } = useTranslation();
  const model = useAnlikBildirim(tarayici);
  let govde: ReactNode;
  if (model.durum === 'yukleniyor') {
    govde = <YukleniyorDurumu bicim="satirlar" metin={t('crm:durum.yukleniyor')} />;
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
        <BuCihaz model={model} />
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
        <OtekiCihazlar model={model} />
      </>
    );
  }
  return (
    <Bolum baslik={t('crm:anlik.baslik')}>
      <p className={stiller.cumle}>{t('crm:anlik.ne')}</p>
      {govde}
    </Bolum>
  );
}
