import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Link, useSearch } from '@tanstack/react-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { tarih } from '@/uygulama/bicim';
import { haftaGunuAdi } from '../firsatlar/gorunumler/model';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import {
  useIsCizelgesiSorgusu,
  type IsCizelgesi as Cizelge,
  type IsCizelgesiListesi,
} from '../sorgular';
import stiller from './crm.module.css';
import { kayitAdresi } from './GorevListesi';
import { DahaFazla } from './Sayfali';
import { SAYFA_BOYUTU, useAdresAnahtari, useSayfalama } from './useSayfalama';

const HAFTA_BICIMI = /^\d{4}-\d{2}-\d{2}$/;

export interface IsCizelgesiMetinleri {
  /** Kaydırılan bölgenin erişilebilir adı. */
  bolge: string;
  /** Tablonun ekran okuyucuya okunan adı. */
  tablo: string;
  /** İlk sütunun başlığı. Örnek: "Görev". */
  satir: string;
  /** Satır cümlelerinin listesinin adı. */
  liste: string;
  /** Çizelgenin neyi gösterdiğini söyleyen bilgi cümlesi. */
  bilgi: string;
}

function Icerik({
  cizelge,
  adres,
  metinler,
}: {
  cizelge: Cizelge;
  adres: string;
  metinler: IsCizelgesiMetinleri;
}) {
  const { t } = useTranslation();
  const kap = useRef<HTMLDivElement>(null);
  // Tablo ve cümle listesi aynı satırları gösterir. İkisi tek pencereyle birlikte açılır.
  const sayfalama = useSayfalama({
    satirlar: cizelge.satirlar,
    kodu: (satir) => satir.anahtar,
    boyut: SAYFA_BOYUTU.cizelge,
    tur: cizelge.liste,
    anahtar: useAdresAnahtari(),
  });
  return (
    <div ref={kap} className={stiller.bolum}>
      <div className={stiller.gezinti}>
        <h3 className={stiller.bolumBasligi}>
          {t('crm:gorunum.zaman.baslik', { gun: tarih(cizelge.hafta_baslangici) })}
        </h3>
        <EylemSatiri>
          <Link
            to={adres}
            search={(onceki: Record<string, unknown>) => ({
              ...onceki,
              gorunum: 'zaman',
              hafta: cizelge.onceki_hafta,
            })}
            className={stiller.kayitBaglantisi}
          >
            <LeftOutlined aria-hidden="true" />
            {t('crm:gorunum.zaman.onceki')}
          </Link>
          <Link
            to={adres}
            search={(onceki: Record<string, unknown>) => ({
              ...onceki,
              gorunum: 'zaman',
              hafta: cizelge.sonraki_hafta,
            })}
            className={stiller.kayitBaglantisi}
          >
            {t('crm:gorunum.zaman.sonraki')}
            <RightOutlined aria-hidden="true" />
          </Link>
        </EylemSatiri>
      </div>
      {/* Haftayı özetleyen cümleyi sunucu yazar. */}
      <p className={stiller.cumle}>{cizelge.cumle}</p>
      {cizelge.satirlar.length === 0 ? null : (
        <>
          {/* Gerçek iki boyutlu tablo. Dar ekranda kendi kutusunda yatay kayar. Sayfa taşmaz. */}
          <div
            className={stiller.tabloKutusu}
            role="region"
            aria-label={metinler.bolge}
            tabIndex={0}
          >
            <table className={stiller.ozetTablo}>
              <caption className={stiller.gorselGizli}>{metinler.tablo}</caption>
              <thead>
                <tr>
                  <th scope="col" className={stiller.satirBasligi}>
                    {metinler.satir}
                  </th>
                  {cizelge.gunler.map((gun) => (
                    <th
                      key={gun.tarih}
                      scope="col"
                      className={stiller.sayiHucresi}
                      data-bugun={gun.bugun ? 'evet' : undefined}
                    >
                      <span className={stiller.gunAdi}>{haftaGunuAdi(t, gun.hafta_gunu)}</span>
                      <span className={stiller.gunNo}>{Number(gun.tarih.slice(8, 10))}</span>
                      {gun.bugun ? (
                        <span className={stiller.takvimBugun}>{t('crm:gorunum.takvim.bugun')}</span>
                      ) : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sayfalama.gorunen.map((satir) => (
                  <tr key={satir.anahtar} data-kayit={satir.anahtar}>
                    <th scope="row" className={stiller.satirBasligi}>
                      <Link
                        to={kayitAdresi(satir.kayit_turu, satir.kayit_kodu)}
                        className={stiller.kayitBaglantisi}
                      >
                        {satir.ad}
                      </Link>
                    </th>
                    {/* Hücrenin metnini ve anlamını sunucu verir. Anlam yalnız renkle anlatılmaz. */}
                    {satir.hucreler.map((hucre) => (
                      <td
                        key={hucre.tarih}
                        className={stiller.cizelgeHucresi}
                        data-isaret={hucre.isaret}
                      >
                        {hucre.metin}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Aynı bilgi cümleyle de yazar. Telefonda tabloyu kaydırmadan okunur. */}
          <ul className={stiller.huniAdimlari} aria-label={metinler.liste}>
            {sayfalama.gorunen.map((satir) => (
              <li key={satir.anahtar} className={stiller.huniAdimi} data-kayit={satir.anahtar}>
                <h4 className={stiller.kartAdi}>{satir.ad}</h4>
                <p className={stiller.cumle}>{satir.cumle}</p>
              </li>
            ))}
          </ul>
          <DahaFazla sayfalama={sayfalama} kapsayici={kap} />
        </>
      )}
      <BilgiKutusu>{metinler.bilgi}</BilgiKutusu>
    </div>
  );
}

/**
 * Haftalık iş çizelgesi. Hafta adreste durur ve Pazartesi başlar.
 * Görev listesi görevin gününü, destek listesi talebin süresini, kurum listesi günlük iş sayısını,
 * kişi listesi günlük görüşme sayısını gösterir. Hangi satırın hangi günde ne gösterdiğini sunucu
 * hesaplar. Bu parça yalnız çizer.
 */
export function IsCizelgesi({
  liste,
  adres,
  metinler,
}: {
  liste: IsCizelgesiListesi;
  /** Çizelgeyi gösteren listenin adresi. Hafta bu adresin sorgusuna yazılır. */
  adres: string;
  metinler: IsCizelgesiMetinleri;
}) {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const hafta =
    typeof arama.hafta === 'string' && HAFTA_BICIMI.test(arama.hafta) ? arama.hafta : undefined;
  const sorgu = useIsCizelgesiSorgusu(liste, hafta);
  return (
    <SorguDurumu sorgu={sorgu}>
      {(cizelge) => <Icerik cizelge={cizelge} adres={adres} metinler={metinler} />}
    </SorguDurumu>
  );
}
