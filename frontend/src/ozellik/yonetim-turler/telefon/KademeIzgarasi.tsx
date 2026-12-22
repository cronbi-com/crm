import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { tutar, yuzde } from '@/uygulama/bicim';
import type { KademeTablosu } from '../sorgular';
import stiller from './telefon.module.css';

/**
 * Kota seviyeleri: seviye, aylık ciro eşiği ve oran.
 * Dar ekranda tablo kendi kutusunda yatay kayar. Kutu klavyeyle de kaydırılır.
 */
export function KademeIzgarasi({ tablo }: { tablo: KademeTablosu }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const aciklamaKimligi = useId();
  return (
    <div className={stiller.ickume}>
      <h4 id={baslikKimligi} className={stiller.altBaslik}>
        {tablo.baslik}
      </h4>
      <p className={stiller.ikincilMetin}>{tablo.aciklama}</p>
      <p id={aciklamaKimligi} className={stiller.metin}>
        {t('yonetim-turler:kademe.aciklama')}
      </p>
      <div
        className={stiller.izgaraKutusu}
        role="region"
        aria-labelledby={baslikKimligi}
        aria-describedby={aciklamaKimligi}
        tabIndex={0}
      >
        <table className={stiller.izgara} aria-labelledby={baslikKimligi}>
          <thead>
            <tr>
              <th scope="col">{t('yonetim-turler:kademe.seviye')}</th>
              <th scope="col">{t('yonetim-turler:kademe.esik')}</th>
              <th scope="col">{t('yonetim-turler:kademe.oran')}</th>
            </tr>
          </thead>
          <tbody>
            {tablo.satirlar.map((s) => (
              <tr key={s.seviye}>
                <th scope="row">{t('yonetim-turler:kademe.seviyeAdi', { seviye: s.seviye })}</th>
                <td>
                  {s.esik === 0
                    ? t('yonetim-turler:kademe.esikYok')
                    : t('yonetim-turler:kademe.esikUstu', { tutar: tutar(s.esik) })}
                </td>
                <td>{yuzde(s.oran)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
