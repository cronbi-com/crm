import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { sayi } from '@/uygulama/bicim';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import { useSayimSorgusu, type SayilanListe, type SayimTablosu } from '../sorgular';
import stiller from './crm.module.css';

function Tablo({
  tablo,
  metinler,
}: {
  tablo: SayimTablosu;
  metinler: SayimGorunumuOzellikleri['metinler'];
}) {
  const { t } = useTranslation();
  if (tablo.toplam === 0) return <BosDurum baslik={metinler.bos} />;
  const toplamSinifi = `${stiller.sayiHucresi} ${stiller.toplamHucresi}`;
  return (
    <>
      <p className={stiller.cumle}>{metinler.ozet(sayi(tablo.toplam))}</p>
      {/* Gerçek iki boyutlu tablo. Dar ekranda kendi kutusunda yatay kayar. Sayfa taşmaz. */}
      <div className={stiller.tabloKutusu} role="region" aria-label={metinler.bolge} tabIndex={0}>
        <table className={stiller.ozetTablo}>
          <caption className={stiller.tabloBasligi}>{metinler.altBaslik}</caption>
          <thead>
            <tr>
              <th scope="col" className={stiller.satirBasligi}>
                {tablo.satir_basligi}
              </th>
              {tablo.sutunlar.map((sutun) => (
                <th key={sutun.kod} scope="col" className={stiller.sayiHucresi}>
                  {sutun.ad}
                </th>
              ))}
              <th scope="col" className={stiller.sayiHucresi}>
                {t('crm:gorunum.pivot.toplam')}
              </th>
            </tr>
          </thead>
          <tbody>
            {tablo.satirlar.map((satir) => (
              <tr key={satir.kod} data-kod={satir.kod}>
                <th scope="row" className={stiller.satirBasligi}>
                  {satir.ad}
                </th>
                {satir.hucreler.map((hucre) => (
                  <td key={hucre.sutun} className={stiller.sayiHucresi}>
                    {sayi(hucre.sayi)}
                  </td>
                ))}
                <td className={toplamSinifi}>{sayi(satir.toplam)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={stiller.satirBasligi}>
                {t('crm:gorunum.pivot.toplam')}
              </th>
              {tablo.sutun_toplamlari.map((hucre) => (
                <td key={hucre.sutun} className={toplamSinifi}>
                  {sayi(hucre.sayi)}
                </td>
              ))}
              <td className={toplamSinifi}>{sayi(tablo.toplam)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

export interface SayimGorunumuOzellikleri {
  liste: SayilanListe;
  metinler: {
    /** Kaydırılan bölgenin erişilebilir adı. */
    bolge: string;
    /** Tablonun neyi saydığını söyleyen cümle. */
    altBaslik: string;
    /** Toplam kayıt sayısını söyleyen cümle. */
    ozet: (sayi: string) => string;
    bos: string;
  };
}

/**
 * Özet sayım tablosu. Kayıtları iki boyuta göre sayar. Bütün sayıları sunucu hesaplar.
 * Adaylarda satır kaynak, sütun durumdur. Kurumlarda satır sektör, sütun şehirdir.
 * Kişilerde satır kişinin kurumunun şehri, sütun kurumunun sektörüdür.
 */
export function SayimGorunumu({ liste, metinler }: SayimGorunumuOzellikleri) {
  const sorgu = useSayimSorgusu(liste);
  return (
    <SorguDurumu sorgu={sorgu}>
      {(tablo) => <Tablo tablo={tablo} metinler={metinler} />}
    </SorguDurumu>
  );
}
