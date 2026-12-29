import { useTranslation } from 'react-i18next';
import { yuzde } from '@/uygulama/bicim';
import stiller from '../ortak/crm.module.css';
import { paraMetni } from '../ortak/model';
import type { TeklifOnizleme } from '../sorgular';
import { PaketListesi, teklifPaketleri } from './Paketler';
import kalemStilleri from './TeklifKalemleri.module.css';
import { useKalemTablosuSigar } from './useKalemTablosuSigar';

type Kalem = TeklifOnizleme['kalemler'][number];

/** Ürünün özellikleri sunucudan gelir. Liste boşsa hiçbir şey çizilmez. */
function Ozellikler({ kalem }: { kalem: Kalem }) {
  const { t } = useTranslation();
  if (kalem.ozellikler.length === 0) return null;
  return (
    <ul
      className={stiller.ozellikListesi}
      aria-label={t('crm:teklif.ozellikler', { urun: kalem.urun_adi })}
    >
      {kalem.ozellikler.map((ozellik) => (
        <li key={ozellik}>{ozellik}</li>
      ))}
    </ul>
  );
}

/** Telefondaki kalemler. Her ürünün altında ad ve değer çiftleri alt alta yazar. */
function KalemListesi({
  hesap,
  yaz,
  iskontoVar,
}: {
  hesap: TeklifOnizleme;
  yaz: (deger: number) => string;
  iskontoVar: boolean;
}) {
  const { t } = useTranslation();
  return (
    <ul className={kalemStilleri.liste} aria-label={t('crm:teklif.kalemlerBasligi')}>
      {hesap.kalemler.map((kalem, sira) => {
        const satirlar: [string, string][] = [
          [t('crm:teklif.miktar'), String(kalem.miktar)],
          [t('crm:teklif.birimFiyat'), yaz(kalem.birim_fiyat)],
          ...(iskontoVar
            ? [[t('crm:teklif.iskonto'), yuzde(kalem.iskonto_orani)] as [string, string]]
            : []),
          [t('crm:teklif.kdv'), yuzde(kalem.kdv_orani)],
          [t('crm:teklif.kalemToplami'), yaz(kalem.toplam)],
        ];
        return (
          <li
            key={`${kalem.urun_kodu}-${sira}`}
            className={kalemStilleri.kalem}
            data-urun={kalem.urun_kodu}
          >
            <p className={kalemStilleri.ad}>{kalem.urun_adi}</p>
            {kalem.kapsam ? <p className={stiller.cumle}>{kalem.kapsam}</p> : null}
            <Ozellikler kalem={kalem} />
            <dl className={kalemStilleri.degerler}>
              {satirlar.map(([ad, deger]) => (
                <div key={ad} className={kalemStilleri.satir}>
                  <dt>{ad}</dt>
                  <dd>{deger}</dd>
                </div>
              ))}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Teklifin kalemleri ve toplamları. Bütün tutarları sunucu hesaplar. Bu parça yalnız yazar.
 * Kalem tablosu gerçek iki boyutlu tablodur. Telefonda her ürün kendi satırlarında yazar.
 * Böylece birim fiyat, KDV ve toplam yana kaydırmadan görünür.
 */
export function TeklifHesabi({
  hesap,
  secilenPaket = null,
}: {
  hesap: TeklifOnizleme;
  secilenPaket?: number | null;
}) {
  // Seçenekli teklifte toplam yoktur. Her paket kendi fiyatıyla yazar.
  return hesap.sunum === 'secenek' ? (
    <PaketListesi paketler={teklifPaketleri(hesap)} secilen={secilenPaket} />
  ) : (
    <ToplamliHesap hesap={hesap} />
  );
}

function ToplamliHesap({ hesap }: { hesap: TeklifOnizleme }) {
  const { t } = useTranslation();
  const yaz = (deger: number | null) => paraMetni(deger ?? 0, hesap.para_birimi);
  // İskonto tutarını sunucu hesaplar. Tutar sıfırsa iskonto sütunu ve satırı gösterilmez.
  const iskontoVar = (hesap.iskonto_tutari ?? 0) > 0;
  const tabloSigar = useKalemTablosuSigar();
  return (
    <div className={stiller.bolum}>
      {!tabloSigar ? (
        <KalemListesi hesap={hesap} yaz={yaz} iskontoVar={iskontoVar} />
      ) : (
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
                    {kalem.kapsam ? <p className={stiller.cumle}>{kalem.kapsam}</p> : null}
                    <Ozellikler kalem={kalem} />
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
      )}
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
