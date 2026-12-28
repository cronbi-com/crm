import { Link } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { sayi } from '@/uygulama/bicim';
import { odaktaGetir } from '@/tasarim/odak/kaydirmaPayi';
import { kayitAdresi } from '../GorevListesi';
import { hataMesaji } from '../model';
import { sonucCumlesi } from './islemler';
import { suruyorMu, useTopluIslemIzle, useTopluKapat, type TopluIslem } from './sorgular';
import stiller from './toplu.module.css';

/**
 * Toplu işlemin ilerlemesi ve sonucu. Kaç kayıt değişti, kaçı değişmedi ve neden değişmedi yazar.
 * Kullanıcı kapatana kadar durur. Sayfadan ayrılıp dönen kullanıcı da sonucu görür.
 */
export function TopluSonuc({
  is: ilk,
  odaklan = false,
}: {
  is: TopluIslem;
  /** Kullanıcı bu işi az önce başlattı. Pencere kapanınca odak ve ekran sonuca gelir. */
  odaklan?: boolean;
}) {
  const { t } = useTranslation();
  const { son: is, okunamadi, okunuyor, yenidenOku } = useTopluIslemIzle(ilk);
  const kapat = useTopluKapat();
  const [acik, setAcik] = useState(false);
  const listeKimligi = useId();
  const kutu = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!odaklan || !kutu.current) return;
    kutu.current.focus({ preventScroll: true });
    odaktaGetir(kutu.current, window.innerHeight);
  }, [odaklan]);
  const suruyor = suruyorMu(is);
  const ilerleme = { toplam: sayi(is.toplam), islenen: sayi(is.islenen) };
  const { kayit_turu: tur } = is;

  return (
    <section
      ref={kutu}
      tabIndex={-1}
      className={stiller.sonuc}
      aria-label={t('crm:topluIslem.sonuc.bolge')}
    >
      <div className={stiller.cumleler} role="status">
        {suruyor && !okunamadi ? (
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
          <p className={stiller.sayi}>{sonucCumlesi(t, is, sayi(is.yapilan))}</p>
        ) : null}
        {!suruyor && is.degismeyen > 0 ? (
          <p>{t('crm:topluIslem.sonuc.degismedi', { sayi: sayi(is.degismeyen) })}</p>
        ) : null}
      </div>
      {okunamadi ? (
        <>
          <p role="alert">{t('crm:topluIslem.sonuc.okunamadi', ilerleme)}</p>
          <EylemSatiri>
            <IkincilDugme loading={okunuyor} onClick={yenidenOku}>
              {t('crm:topluIslem.yenidenDene')}
            </IkincilDugme>
          </EylemSatiri>
        </>
      ) : null}
      {!suruyor && is.nedenler.length > 0 ? (
        <ul className={stiller.nedenler}>
          {is.nedenler.map(({ neden, sayi: adet }) => (
            <li key={neden}>{t('crm:topluIslem.sonuc.neden', { sayi: sayi(adet), neden })}</li>
          ))}
        </ul>
      ) : null}
      {!suruyor ? (
        <EylemSatiri>
          {is.degismeyenler.length > 0 ? (
            <IkincilDugme
              aria-expanded={acik}
              aria-controls={listeKimligi}
              onClick={() => setAcik(!acik)}
            >
              {acik ? t('crm:topluIslem.sonuc.gizle') : t('crm:topluIslem.sonuc.goster')}
            </IkincilDugme>
          ) : null}
          <IkincilDugme loading={kapat.isPending} onClick={() => kapat.mutate(is.kod)}>
            {t('crm:topluIslem.sonuc.kapat')}
          </IkincilDugme>
        </EylemSatiri>
      ) : null}
      {acik ? (
        <div id={listeKimligi} className={stiller.cumleler}>
          {is.degismeyen > is.degismeyenler.length ? (
            <p>{t('crm:topluIslem.sonuc.ilk', { sayi: sayi(is.degismeyenler.length) })}</p>
          ) : null}
          <ul className={stiller.kayitlar}>
            {is.degismeyenler.map(({ kod, ad, neden }) => (
              <li key={kod}>
                {/* Görevin kendi sayfası yoktur. Adı düz yazıdır. */}
                {ad === null || tur === 'gorev' ? (
                  <span>{ad ?? kod}</span>
                ) : (
                  <Link to={kayitAdresi(tur, kod)} className={stiller.baglanti}>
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
