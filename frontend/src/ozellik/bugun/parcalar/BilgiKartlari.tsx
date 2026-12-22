import { Link } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri, UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import type {
  AgBolumu,
  BaglantiBolumu,
  KapanisBolumu,
  KapanisDurumu,
  KararBolumu,
  OdemeGunleriBolumu,
} from '../useBugun';
import { yalnizBaglam } from '../ai';
import stiller from './BilgiKarti.module.css';

/**
 * Bugün ekranının küçük bilgi kartları. Telefonda ve masaüstünde aynıdır.
 * Yerleşimi çağıran görünüm belirler. Kartın içinde ikinci bir kutu yoktur.
 */

/** Kartın kendisi. Kart tek kaydı gösteriyorsa AI düğmesi başlık satırının sağında durur. */
function BilgiKarti({
  baslik,
  bolum,
  ai,
  children,
}: {
  baslik: string;
  bolum: string;
  /** Kartın gösterdiği kayıt. Kart bir liste ya da bağlantı kümesiyse verilmez. */
  ai?: AiBaglami;
  children: ReactNode;
}) {
  const baslikKimligi = useId();
  return (
    <section className={stiller.kart} data-bolum={bolum} aria-labelledby={baslikKimligi}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <h2 id={baslikKimligi} className={stiller.baslik}>
          {baslik}
        </h2>
      </AiBaslikSatiri>
      {children}
    </section>
  );
}

function KapanisEtiketi({ durum, ai }: { durum: KapanisDurumu; ai?: AiBaglami }) {
  const { t } = useTranslation();
  switch (durum) {
    case 'acik':
      return <DurumEtiketi durum="acik" ai={ai} />;
    case 'on_kapanis':
      return <DurumEtiketi durum="bekliyor" metin={t('bugun:kapanis.etiketOnKapanis')} ai={ai} />;
    case 'onayli':
    case 'odeme_talebi_acildi':
      return <DurumEtiketi durum="kapandi" ai={ai} />;
  }
}

/** Ay kapanışının durumu. Ay, durum etiketi, düz cümle ve bağlantı. */
export function KapanisKarti({ bolum, ai }: { bolum: KapanisBolumu; ai?: AiBaglami }) {
  return (
    <BilgiKarti baslik={bolum.baslik} bolum="kapanis" ai={ai}>
      <dl className={stiller.bilgiler}>
        <div className={stiller.bilgi}>
          <dt>{bolum.ayEtiketi}</dt>
          <dd>{bolum.ayAdi}</dd>
        </div>
        <div className={stiller.bilgi}>
          <dt>{bolum.durumEtiketi}</dt>
          <dd>
            <KapanisEtiketi durum={bolum.durum} ai={yalnizBaglam(ai)} />
          </dd>
        </div>
      </dl>
      <p className={stiller.metin}>{bolum.cumle}</p>
      {bolum.baglanti ? (
        <Link to={bolum.baglanti.adres} className={stiller.baglanti}>
          {bolum.baglanti.metin}
        </Link>
      ) : null}
    </BilgiKarti>
  );
}

/**
 * Sizi bekleyen ilk kararlar. Liste yüklenemezse düz bir cümle görünür.
 * Her kararın AI düğmesi satırın sonunda durur. Kararı yalnız normal ekranda bir insan verir.
 */
export function KararKarti({ bolum }: { bolum: KararBolumu }) {
  const listeKimligi = useId();
  return (
    <BilgiKarti baslik={bolum.baslik} bolum="kararlar">
      {bolum.hata ? <p className={stiller.metin}>{bolum.hata}</p> : null}
      {bolum.kararlar.length > 0 ? (
        <>
          <p id={listeKimligi} className={stiller.metin}>
            {bolum.giris}
          </p>
          <ul className={stiller.liste} aria-labelledby={listeKimligi}>
            {bolum.kararlar.map((karar) => (
              <li key={karar.no} {...aiOznitelikleri('bugun-karari', karar.ai)}>
                <div className={stiller.kayitSatiri}>
                  <Link
                    to={karar.hedef.yol}
                    search={karar.hedef.arama}
                    className={stiller.baglanti}
                  >
                    {karar.baslik}
                  </Link>
                  <AiDugmesi ai={karar.ai} yer="satir" />
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </BilgiKarti>
  );
}

/** Ortaklara ödeme yapılacak günler. Her gün düz bir cümledir. */
export function OdemeGunleriKarti({ bolum }: { bolum: OdemeGunleriBolumu }) {
  return (
    <BilgiKarti baslik={bolum.baslik} bolum="odeme-gunleri">
      {bolum.cumleler.map((cumle) => (
        <p key={cumle} className={stiller.metin}>
          {cumle}
        </p>
      ))}
    </BilgiKarti>
  );
}

/** Ağ ekranına giden kısa blok. */
export function AgKarti({ bolum }: { bolum: AgBolumu }) {
  return (
    <BilgiKarti baslik={bolum.baslik} bolum="ag">
      <p className={stiller.metin}>{bolum.cumle}</p>
      <Link to={bolum.baglanti.adres} className={stiller.baglanti}>
        {bolum.baglanti.metin}
      </Link>
    </BilgiKarti>
  );
}

/** Rolün açabileceği diğer ekranlar. */
export function BaglantiKarti({ bolum }: { bolum: BaglantiBolumu }) {
  return (
    <BilgiKarti baslik={bolum.baslik} bolum="baglantilar">
      <ul className={stiller.liste}>
        {bolum.ogeler.map((oge) => (
          <li key={oge.adres}>
            <Link to={oge.adres} className={stiller.baglanti}>
              {oge.metin}
            </Link>
          </li>
        ))}
      </ul>
    </BilgiKarti>
  );
}
