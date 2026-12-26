import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Link, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { ay as ayAdi, gecerliAyMi, sayi, tarih } from '@/uygulama/bicim';
import stiller from '../../ortak/crm.module.css';
import { kayitAdresi } from '../../ortak/GorevListesi';
import {
  useTakvimSorgusu,
  type KayitTuru,
  type Takvim,
  type TakvimGunu,
  type TakvimKapsami,
} from '../../sorgular';
import { haftaGunuAdi, haftalaraBol } from './model';
import { SorguDurumu } from './SorguDurumu';

const GUNLER = [1, 2, 3, 4, 5, 6, 7] as const;

type OlayTuru = TakvimGunu['olaylar'][number]['tur'];

const OLAY_ETIKETI: Record<OlayTuru, EtiketDurumu> = {
  gorev: 'bekliyor',
  kapanis: 'acik',
  'talep-bitis': 'uyari',
};

/** Olayın türünün ekranda yazan adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function olayAdi(t: TFunction, tur: OlayTuru): string {
  switch (tur) {
    case 'gorev':
      return t('crm:gorunum.takvim.gorev');
    case 'kapanis':
      return t('crm:gorunum.takvim.kapanis');
    case 'talep-bitis':
      return t('crm:gorunum.takvim.talepBitis');
  }
}

function gunKimligi(tarihi: string): string {
  return `crm-gun-${tarihi}`;
}

/** Günün başlığına gider ve odağı oraya taşır. Böylece klavye ve ekran okuyucu da oraya gelir. */
function guneGit(tarihi: string) {
  const baslik = document.getElementById(gunKimligi(tarihi));
  baslik?.scrollIntoView({ block: 'start' });
  baslik?.focus({ preventScroll: true });
}

function Hucre({ gun }: { gun: TakvimGunu | null }) {
  const { t } = useTranslation();
  if (gun === null) return <td className={stiller.takvimHucresi} />;
  const no = Number(gun.tarih.slice(8, 10));
  return (
    <td className={stiller.takvimHucresi} data-bugun={gun.bugun ? 'evet' : undefined}>
      {gun.olaylar.length > 0 ? (
        // Düğmenin adı gizli cümleden gelir. Görünen sayılar ekran okuyucuya ikinci kez okunmaz.
        <button type="button" className={stiller.takvimGunu} onClick={() => guneGit(gun.tarih)}>
          <span className={stiller.takvimNo} aria-hidden="true">
            {no}
          </span>
          <span className={stiller.takvimSayi} aria-hidden="true">
            {sayi(gun.olaylar.length)}
          </span>
          <span className={stiller.gorselGizli}>
            {t('crm:gorunum.takvim.gunIsleri', {
              gun: tarih(gun.tarih),
              sayi: sayi(gun.olaylar.length),
            })}
          </span>
        </button>
      ) : (
        <span className={stiller.takvimGunu}>
          <span className={stiller.takvimNo}>{no}</span>
        </span>
      )}
      {gun.bugun ? (
        <span className={stiller.takvimBugun}>{t('crm:gorunum.takvim.bugun')}</span>
      ) : null}
    </td>
  );
}

function Icerik({ takvim, adres }: { takvim: Takvim; adres: string }) {
  const { t } = useTranslation();
  const haftalar = useMemo(() => haftalaraBol(takvim.gunler), [takvim.gunler]);
  const doluGunler = takvim.gunler.filter((gun) => gun.olaylar.length > 0);
  const baslik = t('crm:gorunum.takvim.baslik', { ay: ayAdi(takvim.ay) });

  return (
    <div className={stiller.bolum}>
      <div className={stiller.gezinti}>
        <h3 className={stiller.bolumBasligi}>{baslik}</h3>
        <EylemSatiri>
          <Link
            to={adres}
            search={{ gorunum: 'takvim', ay: takvim.onceki_ay }}
            className={stiller.kayitBaglantisi}
          >
            <LeftOutlined aria-hidden="true" />
            {t('crm:gorunum.takvim.onceki')}
          </Link>
          <Link
            to={adres}
            search={{ gorunum: 'takvim', ay: takvim.sonraki_ay }}
            className={stiller.kayitBaglantisi}
          >
            {t('crm:gorunum.takvim.sonraki')}
            <RightOutlined aria-hidden="true" />
          </Link>
        </EylemSatiri>
      </div>
      <p className={stiller.cumle}>
        {takvim.olay_sayisi > 0
          ? t('crm:gorunum.takvim.ozet', { sayi: sayi(takvim.olay_sayisi) })
          : t('crm:gorunum.takvim.ozetYok')}
      </p>

      {/* Ay ızgarası yalnız geniş alanda görünür. Dar ekranda günlere göre liste yeter. */}
      <table className={stiller.takvim}>
        <caption className={stiller.gorselGizli}>{t('crm:gorunum.takvim.izgara')}</caption>
        <thead>
          <tr>
            {GUNLER.map((gun) => (
              <th key={gun} scope="col" className={stiller.takvimBasligi}>
                {haftaGunuAdi(t, gun)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {haftalar.map((hafta, sira) => (
            <tr key={hafta.find((gun) => gun !== null)?.tarih ?? sira}>
              {hafta.map((gun, gunSirasi) => (
                <Hucre key={gun?.tarih ?? `bos-${gunSirasi}`} gun={gun} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {doluGunler.length === 0 ? (
        <BosDurum baslik={t('crm:gorunum.takvim.ozetYok')} />
      ) : (
        <section className={stiller.bolum} aria-label={t('crm:gorunum.takvim.ajanda')}>
          {doluGunler.map((gun) => (
            <div key={gun.tarih} className={stiller.ajandaGunu} data-gun={gun.tarih}>
              <h4 id={gunKimligi(gun.tarih)} tabIndex={-1} className={stiller.kartAdi}>
                {tarih(gun.tarih)}
                {gun.bugun ? (
                  <span className={stiller.takvimBugun}>{t('crm:gorunum.takvim.bugun')}</span>
                ) : null}
              </h4>
              <ul className={stiller.gorevler} aria-label={tarih(gun.tarih)}>
                {gun.olaylar.map((olay) => (
                  <li key={olay.kimlik} className={stiller.gorev}>
                    <span className={stiller.gorevBasligi}>{olay.baslik}</span>
                    {/* Kurum ve kişi takviminde olayın kime ait olduğu yazar. Adı sunucu verir. */}
                    {olay.ilgili_adi ? (
                      <span className={stiller.ikincilCumle}>{olay.ilgili_adi}</span>
                    ) : null}
                    <div className={stiller.etiketler}>
                      <DurumEtiketi durum={OLAY_ETIKETI[olay.tur]} metin={olayAdi(t, olay.tur)} />
                      <Link
                        to={kayitAdresi(olay.kayit_turu, olay.kayit_kodu)}
                        className={stiller.kayitBaglantisi}
                      >
                        {olay.kayit_turu === 'talep'
                          ? t('crm:gorunum.takvim.talebiAcin', { ad: olay.kayit_adi })
                          : t('crm:gorunum.takvim.kaydiAcin', { ad: olay.kayit_adi })}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/**
 * Takvim görünümü. Ay adreste durur. Haftanın gününü ve bugünü sunucu verir.
 * Geniş alanda ay ızgarası, her genişlikte günlere göre liste vardır.
 * Fırsat, aday, görev, kurum, kişi ve destek talebi listesi aynı parçayı kullanır.
 */
export default function TakvimGorunumu({
  adres = '/crm/firsatlar',
  kayitTuru,
  kapsam,
  olay,
}: TakvimKapsami & {
  /** Takvimi gösteren listenin adresi. Ay bu adresin sorgusuna yazılır. */
  adres?: string;
  /** Verilirse yalnız bu türdeki kayıtların işleri gösterilir. Süzmeyi sunucu yapar. */
  kayitTuru?: KayitTuru;
}) {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const ay = typeof arama.ay === 'string' && gecerliAyMi(arama.ay) ? arama.ay : undefined;
  const sorgu = useTakvimSorgusu(ay, kayitTuru, { kapsam, olay });
  return (
    <SorguDurumu sorgu={sorgu}>{(takvim) => <Icerik takvim={takvim} adres={adres} />}</SorguDurumu>
  );
}
