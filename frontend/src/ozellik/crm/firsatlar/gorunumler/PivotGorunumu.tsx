import { useNavigate, useSearch } from '@tanstack/react-router';
import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { sayi } from '@/uygulama/bicim';
import stiller from '../../ortak/crm.module.css';
import { usePivotSorgusu, type Pivot, type PivotBoyutu } from '../../sorgular';
import { TUTAR } from '../FirsatPanosu';
import { pivotOlcusuOku, pivotTablosu, type PivotOlcusu } from './model';
import { SorguDurumu } from './SorguDurumu';

function Tablo({ pivot, olcu }: { pivot: Pivot; olcu: PivotOlcusu }) {
  const { t } = useTranslation();
  const tablo = useMemo(() => pivotTablosu(t, pivot, olcu), [t, pivot, olcu]);
  const altBaslik =
    olcu === 'tutar' ? t('crm:gorunum.pivot.altBaslikTutar') : t('crm:gorunum.pivot.altBaslikSayi');

  if (pivot.firsat_sayisi === 0) return <BosDurum baslik={t('crm:firsatlar.bos.baslik')} />;

  return (
    <>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>
          {t('crm:gorunum.pivot.ozetSayi', { sayi: sayi(pivot.firsat_sayisi) })}
        </p>
        <p className={stiller.cumle}>
          <TutarCumlesi
            deger={pivot.toplam_tutar}
            kalip={t('crm:gorunum.pivot.ozetTutar', { tutar: TUTAR })}
          />
        </p>
      </div>
      {/* Gerçek iki boyutlu tablo. Dar ekranda kendi kutusunda yatay kayar. Sayfa taşmaz. */}
      <div
        className={stiller.tabloKutusu}
        role="region"
        aria-label={t('crm:gorunum.pivot.bolge')}
        tabIndex={0}
      >
        <table className={stiller.ozetTablo}>
          <caption className={stiller.tabloBasligi}>{altBaslik}</caption>
          <thead>
            <tr>
              <th scope="col" className={stiller.satirBasligi}>
                {tablo.satirBasligi}
              </th>
              {tablo.sutunlar.map((sutun) => (
                <th key={sutun} scope="col" className={stiller.sayiHucresi}>
                  {sutun}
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
                {satir.hucreler.map((hucre, sira) => (
                  <td key={tablo.sutunlar[sira]} className={stiller.sayiHucresi}>
                    {hucre}
                  </td>
                ))}
                <td className={`${stiller.sayiHucresi} ${stiller.toplamHucresi}`}>
                  {satir.toplam}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={stiller.satirBasligi}>
                {t('crm:gorunum.pivot.toplam')}
              </th>
              {tablo.toplamlar.map((hucre, sira) => (
                <td
                  key={tablo.sutunlar[sira]}
                  className={`${stiller.sayiHucresi} ${stiller.toplamHucresi}`}
                >
                  {hucre}
                </td>
              ))}
              <td className={`${stiller.sayiHucresi} ${stiller.toplamHucresi}`}>
                {tablo.genelToplam}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

/**
 * Özet tablo (pivot) görünümü. Satır boyutu ve hücre ölçüsü adreste durur.
 * Bütün toplamları sunucu hesaplar.
 */
export default function PivotGorunumu() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const olcuKimligi = useId();
  const satir: PivotBoyutu = arama.satir === 'ay' ? 'ay' : 'kurum';
  const olcu = pivotOlcusuOku(arama.olcu);
  const sorgu = usePivotSorgusu(satir);

  function yaz(yeniSatir: PivotBoyutu, yeniOlcu: PivotOlcusu) {
    void gezin({
      to: '/crm/firsatlar',
      search: {
        gorunum: 'pivot',
        ...(yeniSatir === 'ay' ? { satir: 'ay' } : {}),
        ...(yeniOlcu === 'sayi' ? { olcu: 'sayi' } : {}),
      },
    });
  }

  return (
    <div className={stiller.bolum}>
      <div className={stiller.denetimler}>
        <MarkaliSecim
          etiket={t('crm:gorunum.pivot.satirEtiketi')}
          value={satir}
          onChange={(deger) => yaz(deger === 'ay' ? 'ay' : 'kurum', olcu)}
          options={[
            { value: 'kurum', label: t('crm:gorunum.pivot.kurum') },
            { value: 'ay', label: t('crm:gorunum.pivot.ay') },
          ]}
        />
        <div className={stiller.arama}>
          <span id={olcuKimligi} className={stiller.etiket}>
            {t('crm:gorunum.pivot.olcuEtiketi')}
          </span>
          <SekmeGrubu<string>
            aria-labelledby={olcuKimligi}
            blok
            value={olcu}
            onChange={(deger) => yaz(satir, pivotOlcusuOku(deger))}
            options={[
              { value: 'tutar', label: t('crm:gorunum.pivot.tutar') },
              { value: 'sayi', label: t('crm:gorunum.pivot.sayi') },
            ]}
          />
        </div>
      </div>
      <SorguDurumu sorgu={sorgu}>{(pivot) => <Tablo pivot={pivot} olcu={olcu} />}</SorguDurumu>
    </div>
  );
}
