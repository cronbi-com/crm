import { useTranslation } from 'react-i18next';
import { yuzde } from '@/uygulama/bicim';
import stiller from '../ortak/crm.module.css';
import { paraMetni } from '../ortak/model';
import type { TeklifOnizleme } from '../sorgular';

/**
 * Teklifin kalemleri ve toplamları. Bütün tutarları sunucu hesaplar. Bu parça yalnız yazar.
 * Kalem tablosu gerçek iki boyutlu tablodur. Dar ekranda kendi kutusunda yatay kayar.
 */
export function TeklifHesabi({ hesap }: { hesap: TeklifOnizleme }) {
  const { t } = useTranslation();
  const yaz = (deger: number) => paraMetni(deger, hesap.para_birimi);
  // İskonto tutarını sunucu hesaplar. Tutar sıfırsa iskonto sütunu ve satırı gösterilmez.
  const iskontoVar = hesap.iskonto_tutari > 0;
  return (
    <div className={stiller.bolum}>
      <div
        className={stiller.tabloKutusu}
        role="region"
        aria-label={t('crm:teklif.bolge')}
        tabIndex={0}
      >
        <table className={stiller.ozetTablo}>
          <caption className={stiller.gorselGizli}>{t('crm:teklif.kalemlerBasligi')}</caption>
          <thead>
            <tr>
              <th scope="col" className={stiller.satirBasligi}>
                {t('crm:teklif.urun')}
              </th>
              <th scope="col" className={stiller.sayiHucresi}>
                {t('crm:teklif.miktar')}
              </th>
              <th scope="col" className={stiller.sayiHucresi}>
                {t('crm:teklif.birimFiyat')}
              </th>
              {iskontoVar ? (
                <th scope="col" className={stiller.sayiHucresi}>
                  {t('crm:teklif.iskonto')}
                </th>
              ) : null}
              <th scope="col" className={stiller.sayiHucresi}>
                {t('crm:teklif.kdv')}
              </th>
              <th scope="col" className={stiller.sayiHucresi}>
                {t('crm:teklif.kalemToplami')}
              </th>
            </tr>
          </thead>
          <tbody>
            {hesap.kalemler.map((kalem, sira) => (
              <tr key={`${kalem.urun_kodu}-${sira}`} data-urun={kalem.urun_kodu}>
                <th scope="row" className={stiller.satirBasligi}>
                  {kalem.urun_adi}
                  {/* Ürünün özellikleri sunucudan gelir. Liste boşsa hiçbir şey çizilmez. */}
                  {kalem.ozellikler.length > 0 ? (
                    <ul
                      className={stiller.ozellikListesi}
                      aria-label={t('crm:teklif.ozellikler', { urun: kalem.urun_adi })}
                    >
                      {kalem.ozellikler.map((ozellik) => (
                        <li key={ozellik}>{ozellik}</li>
                      ))}
                    </ul>
                  ) : null}
                </th>
                <td className={stiller.sayiHucresi}>{kalem.miktar}</td>
                <td className={stiller.sayiHucresi}>{yaz(kalem.birim_fiyat)}</td>
                {iskontoVar ? (
                  <td className={stiller.sayiHucresi}>{yuzde(kalem.iskonto_orani)}</td>
                ) : null}
                <td className={stiller.sayiHucresi}>{yuzde(kalem.kdv_orani)}</td>
                <td className={`${stiller.sayiHucresi} ${stiller.toplamHucresi}`}>
                  {yaz(kalem.toplam)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Toplamlar tablonun "Toplam" sütununun altında, sağa hizalı durur. */}
      <dl className={stiller.toplamlar}>
        <div className={stiller.toplamSatiri}>
          <dt>{t('crm:teklif.araToplam')}</dt>
          <dd>{yaz(hesap.ara_toplam)}</dd>
        </div>
        {iskontoVar ? (
          <div className={stiller.toplamSatiri}>
            <dt>{t('crm:teklif.iskonto')}</dt>
            <dd>{yaz(hesap.iskonto_tutari)}</dd>
          </div>
        ) : null}
        <div className={stiller.toplamSatiri}>
          <dt>{t('crm:teklif.kdv')}</dt>
          <dd>{yaz(hesap.kdv_tutari)}</dd>
        </div>
        <div className={`${stiller.toplamSatiri} ${stiller.genelToplam}`}>
          <dt>{t('crm:teklif.genelToplam')}</dt>
          <dd data-toplam="genel">{yaz(hesap.genel_toplam)}</dd>
        </div>
      </dl>
    </div>
  );
}
