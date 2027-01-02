/**
 * CRM ekranlarının ortak görünüm parçaları. Parçalar yalnız çizer. Veri ve eylem dışarıdan gelir.
 */
import { ArrowLeftOutlined, RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { createContext, use, useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import type { Eylem } from '@/katalog/EylemSatiri';
import { EnvelopeSimpleIcon, PhoneIcon } from '@/tasarim/simge';
import type { IsZamani } from '../sorgular';
import { SabitAnaEylem } from './altCubuk/AltEylemCubugu';
import stiller from './crm.module.css';
import kartStilleri from './kart/kart.module.css';
import { isZamaniCumlesi } from './model';

/** Bölüm, başlığını zaten yazan bir yüzeyin içinde mi? Kaynak satırı böyledir. */
export const BaslikYazildi = createContext(false);

/** Başlıklı bölüm. Başlık bölümün erişilebilir adıdır. Yüzey başlığı yazdıysa ikinci başlık çizilmez. */
export function Bolum({
  baslik,
  gizliBaslik = false,
  children,
}: {
  baslik: string;
  /** Sayfanın tek bölümünde başlık görünmez. Ekran okuyucu yine okur ve başlık sırası bozulmaz. */
  gizliBaslik?: boolean;
  children: ReactNode;
}) {
  const kimlik = useId();
  if (use(BaslikYazildi)) return <div className={stiller.bolum}>{children}</div>;
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <h2 id={kimlik} className={gizliBaslik ? stiller.gizli : stiller.bolumBasligi}>
        {baslik}
      </h2>
      {children}
    </section>
  );
}

/** Listeye dönen bağlantı. Adres her zaman listedir. Böylece paylaşılan adreste de çalışır. */
export function GeriBaglantisi({ adres, metin }: { adres: string; metin: string }) {
  return (
    <Link to={adres} className={stiller.geri}>
      <ArrowLeftOutlined aria-hidden="true" />
      {metin}
    </Link>
  );
}

export interface KayitKartiOzellikleri {
  /** Kartın açtığı adres. */
  adres: string;
  /** Kaydın adı. Bağlantı metnidir. */
  baslik: string;
  /** Testlerin ve stilin kaydı bulduğu kod. */
  kod: string;
  /** Başlık seviyesi. Varsayılan 3. Kart bir `h3` başlığının altındaysa 4 verilir. */
  seviye?: 3 | 4;
  /** Kart fareyle sürüklenebilir. Sürükleme olayını kartın listesi dinler. */
  suruklenir?: boolean;
  /** Kartın başındaki seçim kutusu. Kartın bağlantısının üstünde durur. */
  secim?: ReactNode;
  /** Kartın altındaki eylemler: `KartEylemleri`. Bağlantının kardeşidir, içinde durmaz. */
  eylemler?: ReactNode;
  children: ReactNode;
}

/**
 * Bir kaydın kartı. Kaydın adı bağlantıdır. Bağlantının görünmez alanı bütün kartı kaplar.
 * Eylemler o alanın üstünde, kendi satırında durur. Kartın başka yerine dokunmak kaydı açar.
 */
export function KayitKarti({
  adres,
  baslik,
  kod,
  seviye = 3,
  suruklenir = false,
  secim,
  eylemler,
  children,
}: KayitKartiOzellikleri) {
  const Baslik = seviye === 4 ? 'h4' : 'h3';
  return (
    <li
      className={eylemler ? `${stiller.kart} ${kartStilleri.eylemli}` : stiller.kart}
      data-kod={kod}
      draggable={suruklenir || undefined}
    >
      {secim}
      <div className={stiller.kartGovdesi}>
        <Baslik className={stiller.kartAdi}>
          <Link to={adres} className={stiller.kartBaglantisi}>
            {baslik}
          </Link>
        </Baslik>
        {children}
      </div>
      <RightOutlined aria-hidden="true" className={stiller.kartOku} />
      {eylemler}
    </li>
  );
}

export interface Bilgi {
  etiket: string;
  deger: ReactNode;
}

/** Etiket ve değer listesi. Değer hücresi kısadır. Açıklama cümlesi başka yerde durur. */
export function Bilgiler({ bilgiler }: { bilgiler: readonly Bilgi[] }) {
  return (
    <dl className={stiller.bilgiler}>
      {bilgiler.map((bilgi) => (
        <div key={bilgi.etiket} className={stiller.bilgi}>
          <dt>{bilgi.etiket}</dt>
          <dd>{bilgi.deger}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface IsBilgisiOzellikleri {
  is: string | null;
  zaman: IsZamani | null;
  gun: string | null;
}

/** Sıradaki iş: işin cümlesi ve günü anlatan cümle. Geciken işin cümlesi kalındır. */
export function IsBilgisi({ is, zaman, gun }: IsBilgisiOzellikleri) {
  const { t } = useTranslation();
  const gunCumlesi = isZamaniCumlesi(t, zaman, gun);
  if (is === null || zaman === null) {
    return <p className={stiller.ikincilCumle}>{gunCumlesi}</p>;
  }
  return (
    <div className={stiller.cumleler}>
      <p className={stiller.cumle}>{is}</p>
      <p className={zaman === 'gecikti' ? stiller.gorevGecikti : stiller.ikincilCumle}>
        {gunCumlesi}
      </p>
    </div>
  );
}

/** Sayfanın ana arama düğmesi. Kısa ad görünür, tam adı ekran okuyucu okur. */
export function AraDugmesi({
  adres,
  etiket,
  tiklandi,
}: {
  adres: string;
  etiket: string;
  /** Arama başlarken çalışır. Bağlantıyı engellemez. */
  tiklandi?: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  return (
    <SabitAnaEylem>
      <AnaDugme
        href={adres}
        aria-label={etiket}
        icon={<PhoneIcon aria-hidden size="1.25em" />}
        {...(tiklandi ? { onClick: tiklandi } : {})}
      >
        {t('crm:kayit.telefonlaArayin')}
      </AnaDugme>
    </SabitAnaEylem>
  );
}

export interface IletisimGirdisi {
  /** `tel:` bağlantısı. Telefon yoksa ya da müşteri aranmak istemiyorsa `null`. */
  telefon: string | null;
  /** `mailto:` bağlantısı ya da CRM'in e-posta sayfasını açan işlev. */
  eposta: string | (() => void) | null;
  araMetni: string;
  epostaMetni: string;
}

/**
 * Kaydın iletişim eylemleri. Telefon varsa ana düğme aramadır, e-posta karodur.
 * Telefon yoksa ana düğme e-postadır.
 */
export function useIletisim({ telefon, eposta, araMetni, epostaMetni }: IletisimGirdisi): {
  ana: ReactNode;
  eylemler: Eylem[];
} {
  const { t } = useTranslation();
  const hedef = typeof eposta === 'function' ? { onClick: eposta } : { href: eposta ?? '' };
  if (telefon !== null) {
    return {
      ana: <AraDugmesi adres={telefon} etiket={araMetni} />,
      eylemler: eposta
        ? [
            {
              kimlik: 'eposta',
              etiket: epostaMetni,
              kisaEtiket: t('crm:kayit.eposta'),
              simge: <EnvelopeSimpleIcon aria-hidden size="1.25em" />,
              ...(typeof eposta === 'function' ? { tiklandi: eposta } : { adres: eposta }),
            },
          ]
        : [],
    };
  }
  if (eposta === null) return { ana: null, eylemler: [] };
  return {
    ana: (
      <SabitAnaEylem>
        <AnaDugme {...hedef} icon={<EnvelopeSimpleIcon aria-hidden size="1.25em" />}>
          {epostaMetni}
        </AnaDugme>
      </SabitAnaEylem>
    ),
    eylemler: [],
  };
}
