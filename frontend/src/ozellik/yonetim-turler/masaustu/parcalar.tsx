import { CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { tutar, yuzde } from '@/uygulama/bicim';
import type { KademeTablosu as KademeVerisi } from '../sorgular';
import stiller from './masaustu.module.css';

/** Matris hücresinin işareti. Onay "uygulanır", çarpı "uygulanmaz" demektir. */
export function BlokIsareti({ ad, uygulanir }: { ad: string; uygulanir: boolean }) {
  const { t } = useTranslation();
  return (
    <span className={stiller.isaret} data-durum={uygulanir ? 'var' : 'yok'}>
      {uygulanir ? <CheckOutlined aria-hidden /> : <CloseOutlined aria-hidden />}
      <span className={stiller.gizli}>
        {ad}
        {uygulanir
          ? t('yonetim-turler:matris.uygulanirEki')
          : t('yonetim-turler:matris.uygulanmazEki')}
      </span>
    </span>
  );
}

/**
 * Kota seviyeleri tablosu: seviye, aylık ciro eşiği ve oran.
 * Değerler sunucudan gelir. Tablo kendi kutusunda yana kayar.
 */
export function KademeTablosu({ tablo }: { tablo: KademeVerisi }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <div className={stiller.ickume}>
      <h4 id={baslikKimligi} className={stiller.altBaslik}>
        {tablo.baslik}
      </h4>
      <p className={stiller.ikincilMetin}>{tablo.aciklama}</p>
      <div
        className={stiller.tabloKutusu}
        data-ic
        role="region"
        aria-labelledby={baslikKimligi}
        tabIndex={0}
      >
        <table
          className={`${stiller.tablo} ${stiller.kademeTablosu}`}
          aria-labelledby={baslikKimligi}
        >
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
