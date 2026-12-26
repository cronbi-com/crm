/**
 * CRM ekranlarının ortak görünüm parçaları. Parçalar yalnız çizer. Veri ve eylem dışarıdan gelir.
 */
import { ArrowLeftOutlined, MailOutlined, PhoneOutlined, RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { IsZamani } from '../sorgular';
import { SabitAnaEylem } from './altCubuk/AltEylemCubugu';
import stiller from './crm.module.css';
import kartStilleri from './kart/kart.module.css';
import { isZamaniCumlesi, zamanAdi, ZAMAN_ETIKETI } from './model';

/** Başlıklı bölüm. Başlık bölümün erişilebilir adıdır. */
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

/** Sıradaki iş: işin cümlesi, gün etiketi ve günü anlatan cümle. */
export function IsBilgisi({ is, zaman, gun }: IsBilgisiOzellikleri) {
  const { t } = useTranslation();
  const gunCumlesi = isZamaniCumlesi(t, zaman, gun);
  if (is === null || zaman === null) {
    return <p className={stiller.ikincilCumle}>{gunCumlesi}</p>;
  }
  return (
    <div className={stiller.cumleler}>
      <p className={stiller.cumle}>{is}</p>
      <div className={stiller.etiketler}>
        <DurumEtiketi durum={ZAMAN_ETIKETI[zaman]} metin={zamanAdi(t, zaman)} />
      </div>
      <p className={stiller.ikincilCumle}>{gunCumlesi}</p>
    </div>
  );
}

export interface IletisimOzellikleri {
  /** `tel:` bağlantısı. Telefon yoksa ya da biçimi yanlışsa `null`. */
  telefon: string | null;
  /**
   * `mailto:` bağlantısı. E-posta yoksa ya da biçimi yanlışsa `null`.
   * İşlev verilirse düğme CRM'in kendi e-posta sayfasını açar. Gönderilen e-posta kayıtta izlenir.
   */
  eposta: string | (() => void) | null;
  araMetni: string;
  epostaMetni: string;
  telefonYokMetni: string;
}

/**
 * Kayıt sayfasının ana eylemi: telefonla arama. Sayfada tek ana düğme budur.
 * Telefon yoksa bunu bir cümle söyler ve e-posta ana düğme olur.
 * Telefon ekranında ana düğme alt çubuktadır.
 */
export function Iletisim({
  telefon,
  eposta,
  araMetni,
  epostaMetni,
  telefonYokMetni,
}: IletisimOzellikleri) {
  const epostaHedefi = typeof eposta === 'function' ? { onClick: eposta } : { href: eposta ?? '' };
  return (
    <div className={stiller.cumleler}>
      {telefon === null ? <p className={stiller.ikincilCumle}>{telefonYokMetni}</p> : null}
      <div className={stiller.eylemler}>
        {telefon !== null ? (
          <SabitAnaEylem>
            <AnaDugme href={telefon} icon={<PhoneOutlined aria-hidden="true" />}>
              {araMetni}
            </AnaDugme>
          </SabitAnaEylem>
        ) : null}
        {eposta !== null && telefon !== null ? (
          <IkincilDugme {...epostaHedefi} icon={<MailOutlined aria-hidden="true" />}>
            {epostaMetni}
          </IkincilDugme>
        ) : null}
        {eposta !== null && telefon === null ? (
          <SabitAnaEylem>
            <AnaDugme {...epostaHedefi} icon={<MailOutlined aria-hidden="true" />}>
              {epostaMetni}
            </AnaDugme>
          </SabitAnaEylem>
        ) : null}
      </div>
    </div>
  );
}
