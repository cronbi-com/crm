import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Link, useSearch } from '@tanstack/react-router';
import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import stiller from '../../ortak/crm.module.css';
import { DahaFazla } from '../../ortak/Sayfali';
import { SAYFA_BOYUTU, useAdresAnahtari, useSayfalama } from '../../ortak/useSayfalama';
import { useZamanCizelgesiSorgusu, type ZamanCizelgesi } from '../../sorgular';
import { zamanTablosu } from './model';
import { SorguDurumu } from './SorguDurumu';

const HAFTA_BICIMI = /^\d{4}-\d{2}-\d{2}$/;

function Icerik({ cizelge, adres }: { cizelge: ZamanCizelgesi; adres: string }) {
  const { t } = useTranslation();
  const tablo = useMemo(() => zamanTablosu(t, cizelge), [t, cizelge]);
  const kap = useRef<HTMLDivElement>(null);
  // Satırlar sayfa sayfa açılır. Alt satırdaki toplamlar bütün haftayı kapsar. Toplamı sunucu verir.
  const sayfalama = useSayfalama({
    satirlar: tablo.satirlar,
    kodu: (satir) => satir.anahtar,
    boyut: SAYFA_BOYUTU.cizelge,
    tur: 'kayit',
    anahtar: useAdresAnahtari(),
  });
  return (
    <div ref={kap} className={stiller.bolum}>
      <div className={stiller.gezinti}>
        <h3 className={stiller.bolumBasligi}>{tablo.baslik}</h3>
        <EylemSatiri>
          <Link
            to={adres}
            search={{ gorunum: 'zaman', hafta: tablo.onceki }}
            className={stiller.kayitBaglantisi}
          >
            <LeftOutlined aria-hidden="true" />
            {t('crm:gorunum.zaman.onceki')}
          </Link>
          <Link
            to={adres}
            search={{ gorunum: 'zaman', hafta: tablo.sonraki }}
            className={stiller.kayitBaglantisi}
          >
            {t('crm:gorunum.zaman.sonraki')}
            <RightOutlined aria-hidden="true" />
          </Link>
        </EylemSatiri>
      </div>
      <p className={stiller.cumle}>{tablo.ozet}</p>
      {tablo.bos ? null : (
        <>
          {/* Gerçek iki boyutlu tablo. Dar ekranda kendi kutusunda yatay kayar. Sayfa taşmaz. */}
          <div
            className={stiller.tabloKutusu}
            role="region"
            aria-label={t('crm:gorunum.zaman.bolge')}
            tabIndex={0}
          >
            <table className={stiller.ozetTablo}>
              <caption className={stiller.gorselGizli}>{t('crm:gorunum.zaman.tablo')}</caption>
              <thead>
                <tr>
                  <th scope="col" className={stiller.satirBasligi}>
                    {t('crm:gorunum.zaman.kayit')}
                  </th>
                  {tablo.gunler.map((gun) => (
                    <th
                      key={gun.tarih}
                      scope="col"
                      className={stiller.sayiHucresi}
                      data-bugun={gun.bugun ? 'evet' : undefined}
                    >
                      <span className={stiller.gunAdi}>{gun.ad}</span>
                      <span className={stiller.gunNo}>{gun.gun}</span>
                      {gun.bugun ? (
                        <span className={stiller.takvimBugun}>{t('crm:gorunum.takvim.bugun')}</span>
                      ) : null}
                    </th>
                  ))}
                  <th scope="col" className={stiller.sayiHucresi}>
                    {t('crm:gorunum.zaman.toplam')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {sayfalama.gorunen.map((satir) => (
                  <tr key={satir.anahtar} data-kayit={satir.anahtar}>
                    <th scope="row" className={stiller.satirBasligi}>
                      <Link to={satir.adres} className={stiller.kayitBaglantisi}>
                        {satir.ad}
                      </Link>
                    </th>
                    {satir.hucreler.map((hucre, sira) => (
                      <td key={tablo.gunler[sira]?.tarih ?? sira} className={stiller.sayiHucresi}>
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
                    {t('crm:gorunum.zaman.gunToplami')}
                  </th>
                  {tablo.gunler.map((gun) => (
                    <td
                      key={gun.tarih}
                      className={`${stiller.sayiHucresi} ${stiller.toplamHucresi}`}
                    >
                      {gun.toplam}
                    </td>
                  ))}
                  <td className={`${stiller.sayiHucresi} ${stiller.toplamHucresi}`}>
                    {tablo.genelToplam}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <DahaFazla sayfalama={sayfalama} kapsayici={kap} />
          <p className={stiller.ikincilCumle}>{t('crm:gorunum.zaman.kisaltma')}</p>
        </>
      )}
      <BilgiKutusu>{t('crm:gorunum.zaman.bilgi')}</BilgiKutusu>
    </div>
  );
}

/**
 * Zaman çizelgesi görünümü. Hafta adreste durur ve Pazartesi başlar.
 * Toplamları sunucu hesaplar.
 *
 * BORC(mvp): Süre bu ekrandan girilemez. Çizelge yalnız okunur.
 * Etki: Kullanıcı harcadığı süreyi buradan kaydedemez. Sorumlu: CRM özelliğini sürdüren geliştirici.
 * Kapanma koşulu: Sözleşmeye süre ekleme ucu eklenir ve hücre düzenlenebilir olur.
 */
export default function ZamanGorunumu({
  adres = '/crm/firsatlar',
  kayitTuru,
}: {
  /** Çizelgeyi gösteren listenin adresi. Hafta bu adresin sorgusuna yazılır. */
  adres?: string;
  /** Verilirse yalnız bu türdeki kayıtlara harcanan süre gösterilir. Süzmeyi sunucu yapar. */
  kayitTuru?: 'aday' | 'firsat';
}) {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const hafta =
    typeof arama.hafta === 'string' && HAFTA_BICIMI.test(arama.hafta) ? arama.hafta : undefined;
  const sorgu = useZamanCizelgesiSorgusu(hafta, kayitTuru);
  return (
    <SorguDurumu sorgu={sorgu}>
      {(cizelge) => <Icerik cizelge={cizelge} adres={adres} />}
    </SorguDurumu>
  );
}
