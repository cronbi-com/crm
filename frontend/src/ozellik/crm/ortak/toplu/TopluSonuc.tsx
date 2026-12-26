import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { sayi } from '@/uygulama/bicim';
import { hataMesaji } from '../model';
import { suruyorMu, useTopluIslemIzle, useTopluKapat, type TopluIslem } from './sorgular';
import stiller from './toplu.module.css';

const ADRESLER: Record<TopluIslem['kayit_turu'], string> = {
  aday: '/crm/adaylar',
  firsat: '/crm/firsatlar',
  talep: '/crm/destek',
};

/**
 * Toplu işlemin ilerlemesi ve sonucu. Kaç kayıt değişti, kaçı değişmedi ve neden değişmedi yazar.
 * Kullanıcı kapatana kadar durur. Sayfadan ayrılıp dönen kullanıcı da sonucu görür.
 */
export function TopluSonuc({ is: ilk }: { is: TopluIslem }) {
  const { t } = useTranslation();
  const is = useTopluIslemIzle(ilk);
  const kapat = useTopluKapat();
  const [acik, setAcik] = useState(false);
  const listeKimligi = useId();
  const suruyor = suruyorMu(is);
  const ilerleme = { toplam: sayi(is.toplam), islenen: sayi(is.islenen) };
  const yapilan = { sayi: sayi(is.yapilan), hedef: is.hedef };
  const adres = ADRESLER[is.kayit_turu];
  const talep = is.kayit_turu === 'talep';

  return (
    <section className={stiller.sonuc} aria-label={t('crm:topluIslem.sonuc.bolge')}>
      <div className={stiller.cumleler} role="status">
        {suruyor ? (
          <>
            <p>{t('crm:topluIslem.sonuc.suruyor', ilerleme)}</p>
            <p>{t('crm:topluIslem.arkaPlan')}</p>
          </>
        ) : null}
        {is.durum === 'yarim' ? (
          <>
            <p>{t('crm:topluIslem.sonuc.yarim', ilerleme)}</p>
            <p>{t('crm:topluIslem.sonuc.yarimSonra')}</p>
          </>
        ) : null}
        {!suruyor && is.yapilan > 0 ? (
          <p className={stiller.sayi}>
            {is.islem === 'devret'
              ? talep
                ? t('crm:topluIslem.sonuc.sorumlu', yapilan)
                : t('crm:topluIslem.sonuc.devret', yapilan)
              : is.islem === 'durum'
                ? t('crm:topluIslem.sonuc.durum', yapilan)
                : t('crm:topluIslem.sonuc.asama', yapilan)}
          </p>
        ) : null}
        {!suruyor && is.degismeyen > 0 ? (
          <p>{t('crm:topluIslem.sonuc.degismedi', { sayi: sayi(is.degismeyen) })}</p>
        ) : null}
      </div>
      {!suruyor && is.nedenler.length > 0 ? (
        <ul className={stiller.nedenler}>
          {is.nedenler.map(({ neden, sayi: adet }) => (
            <li key={neden}>{t('crm:topluIslem.sonuc.neden', { sayi: sayi(adet), neden })}</li>
          ))}
        </ul>
      ) : null}
      {!suruyor ? (
        <div className={stiller.eylemler}>
          {is.degismeyenler.length > 0 ? (
            <button
              type="button"
              className={stiller.metinDugme}
              aria-expanded={acik}
              aria-controls={listeKimligi}
              onClick={() => setAcik(!acik)}
            >
              {acik ? t('crm:topluIslem.sonuc.gizle') : t('crm:topluIslem.sonuc.goster')}
            </button>
          ) : null}
          <IkincilDugme loading={kapat.isPending} onClick={() => kapat.mutate(is.kod)}>
            {t('crm:topluIslem.sonuc.kapat')}
          </IkincilDugme>
        </div>
      ) : null}
      {acik ? (
        <div id={listeKimligi} className={stiller.cumleler}>
          {is.degismeyen > is.degismeyenler.length ? (
            <p>{t('crm:topluIslem.sonuc.ilk', { sayi: sayi(is.degismeyenler.length) })}</p>
          ) : null}
          <ul className={stiller.kayitlar}>
            {is.degismeyenler.map(({ kod, ad, neden }) => (
              <li key={kod}>
                {ad === null ? (
                  <span>{kod}</span>
                ) : (
                  <Link to={`${adres}/${kod}`} className={stiller.baglanti}>
                    {ad}
                  </Link>
                )}
                <span>{neden}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {kapat.error ? (
        <p className={stiller.hata} role="alert">
          {hataMesaji(kapat.error) ?? t('crm:durum.islemHatasi')}
        </p>
      ) : null}
    </section>
  );
}
