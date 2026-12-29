import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { sayi, tarih } from '@/uygulama/bicim';
import ortak from '../ortak/crm.module.css';
import { adayDuzenleme } from '../ortak/silme/turler';
import {
  KartAraDugmesi,
  KartDegistirDugmesi,
  type KartDegisimi,
} from '../ortak/kart/KartEylemleri';
import { SatirIslemleri } from '../ortak/silme/SatirIslemleri';
import { SatirKartDugmesi } from '../ortak/kartvizit/KartDugmesi';
import { ADIM_ETIKETI } from '../ortak/model';
import stiller from './adayTelefonKarti.module.css';
import type { AdayKarti } from './useAdayListesi';

export interface AdayTelefonKartiOzellikleri {
  kart: AdayKarti;
  /** Başlık seviyesi. Kart bir `h3` başlığının altındaysa 4 verilir. */
  seviye?: 3 | 4 | undefined;
  suruklenir?: boolean | undefined;
  /** Durumu karttan değiştiren düğme. */
  degistir?: KartDegisimi | undefined;
  /** Kartın başındaki seçim kutusu. */
  secim?: ReactNode;
  /** Kartın sonundaki ek cümle. Örneğin satış temsilcisinin adı. */
  ek?: ReactNode;
}

/**
 * Adayın telefondaki kısa kartı. Yalnız sıradaki aramaya yarayan bilgi yazar:
 * ad ve durum, kurum, sıradaki iş, işin günü ya da gecikmesi. Düğmeler altta yan yanadır.
 * Öteki bilgiler adayın kendi sayfasındadır. Düğmelerin dışında kalan her yer o sayfayı açar.
 */
export function AdayTelefonKarti({
  kart,
  seviye = 3,
  suruklenir = false,
  degistir,
  secim,
  ek,
}: AdayTelefonKartiOzellikleri) {
  const { t } = useTranslation();
  const Baslik = seviye === 4 ? 'h4' : 'h3';
  const gecikti = kart.isZamani === 'gecikti';

  function gunCumlesi(): string {
    if (kart.isZamani === null || kart.isGunu === null) return t('crm:is.yok');
    if (kart.isZamani === 'bugun') return t('crm:is.bugun');
    if (kart.isZamani === 'sonra') return t('crm:is.sonra', { tarih: tarih(kart.isGunu) });
    return kart.gecikmeGunu === null
      ? t('crm:is.gecikti', { tarih: tarih(kart.isGunu) })
      : t('crm:is.gecikmeGunu', { gun: sayi(kart.gecikmeGunu) });
  }

  return (
    <li
      className={`${ortak.kart} ${stiller.kart}`}
      data-kod={kart.kod}
      data-kart="kisa"
      draggable={suruklenir || undefined}
    >
      {secim}
      <div className={stiller.govde}>
        <div className={stiller.satir}>
          <Baslik className={`${ortak.kartAdi} ${stiller.ad}`}>
            <Link to={kart.adres} className={ortak.kartBaglantisi}>
              {kart.ad}
            </Link>
          </Baslik>
          <div className={stiller.durum}>
            <DurumEtiketi durum={ADIM_ETIKETI[kart.adim]} metin={kart.durumMetni} />
          </div>
        </div>
        {kart.kurumAdi ? <p className={ortak.ikincilCumle}>{kart.kurumAdi}</p> : null}
        <div className={stiller.is}>
          {kart.is !== null ? <p className={ortak.cumle}>{kart.is}</p> : null}
          <p className={gecikti ? stiller.gecikti : ortak.ikincilCumle}>{gunCumlesi()}</p>
          {ek}
        </div>
        <div className={stiller.eylemler}>
          <EylemSatiri>
            <KartAraDugmesi ad={kart.ad} telefon={kart.aramaTelefonu} />
            {degistir ? <KartDegistirDugmesi ad={kart.ad} degistir={degistir} /> : null}
            {kart.kayit.kartvizitler?.length ? (
              <SatirKartDugmesi kod={kart.kod} ad={kart.ad} kartlar={kart.kayit.kartvizitler} />
            ) : null}
          </EylemSatiri>
          <SatirIslemleri
            kayit={{ tur: 'adaylar', kod: kart.kod, ad: kart.ad, surum: kart.kayit.surum }}
            duzenle={adayDuzenleme(t, kart.kayit)}
          />
        </div>
      </div>
    </li>
  );
}
