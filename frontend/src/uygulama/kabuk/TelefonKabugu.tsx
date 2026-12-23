import {
  ApartmentOutlined,
  AppstoreOutlined,
  CreditCardOutlined,
  HomeOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Drawer } from 'antd';
import { ASISTAN_ACIK } from '@/baglanti/kip';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { CikisDugmesi } from '@/ozellik/giris/CikisDugmesi';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { yerlesim } from '@/tasarim/tokenlar';
import type { GezinmeOgesi, MenuSayaci } from './gezinme';
import { MENU_IKONLARI, tamEslesmeMi } from './menuIkonlari';
import stiller from './TelefonKabugu.module.css';
import { AiKatmani } from './AiKatmani';
import { useKabukModeli } from './useKabukModeli';
import { IntentSurfaceSlot, RunStripSlot } from './Yuvalar';

const IKONLAR: Record<string, ReactNode> = {
  bugun: <HomeOutlined aria-hidden />,
  'hakedis-aylar': <WalletOutlined aria-hidden />,
  ag: <ApartmentOutlined aria-hidden />,
  odemeler: <CreditCardOutlined aria-hidden />,
};

const olcuDegiskenleri = {
  '--kabuk-alt-sekme': `${yerlesim.altSekmeYuksekligi}px`,
} as CSSProperties;

function BaglantiListesi({
  ogeler,
  kapat,
  tumYollar,
  sayaclar,
}: {
  ogeler: GezinmeOgesi[];
  kapat: () => void;
  tumYollar: string[];
  sayaclar: Readonly<Record<string, MenuSayaci>>;
}) {
  return (
    <ul className={stiller.cekmeceListesi}>
      {ogeler.map((oge) => {
        const sayac = sayaclar[oge.kimlik];
        return (
          <li key={oge.kimlik}>
            {/* Sayaç varsa bağlantının adı sayıyı da söyler. Görünen sayı ikinci kez okunmaz. */}
            <Link
              to={oge.yol}
              className={stiller.cekmeceBaglantisi}
              activeOptions={{ exact: tamEslesmeMi(oge.yol, tumYollar) }}
              onClick={kapat}
              aria-label={sayac?.erisilebilirAd}
            >
              <span className={stiller.cekmeceIkonu}>{MENU_IKONLARI[oge.kimlik]}</span>
              <span className={stiller.cekmeceEtiketi}>{oge.etiket}</span>
              {/* Sayı CSS ile çizilir. Böylece bağlantının görünen yazısı adının içinde kalır. */}
              {sayac ? (
                <span
                  className={stiller.menuSayaci}
                  data-menu-sayaci={sayac.metin}
                  aria-hidden="true"
                />
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Telefon kabuğu: üstte ekran adı ve rol, altta dört sekme. */
export function TelefonKabugu({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { gezinme, sayaclar, ekranAdi, rolAdi } = useKabukModeli();
  const [cekmeceAcik, cekmeceyiAc] = useState(false);
  const kapat = () => cekmeceyiAc(false);
  const yonetimKimlikleri = new Set(gezinme.yonetim.map((o) => o.kimlik));
  const genelKimlikleri = new Set(gezinme.genel.map((o) => o.kimlik));
  const satisKimlikleri = new Set(gezinme.satis.map((o) => o.kimlik));
  const ortakOgeler = gezinme.dahaFazla.filter(
    (o) =>
      !yonetimKimlikleri.has(o.kimlik) &&
      !genelKimlikleri.has(o.kimlik) &&
      !satisKimlikleri.has(o.kimlik),
  );
  const genelOgeler = gezinme.dahaFazla.filter((o) => genelKimlikleri.has(o.kimlik));
  const tumYollar = gezinme.dahaFazla.map((o) => o.yol);

  return (
    <div className={stiller.kok} style={olcuDegiskenleri}>
      <header className={stiller.ustCubuk}>
        <div className={stiller.ustSatir}>
          <p className={stiller.ekranAdi}>{ekranAdi}</p>
          {rolAdi ? <p className={stiller.rol}>{rolAdi}</p> : null}
        </div>
        {/* Asistan çubuğu yapışık başlıktadır. Her ekranda görünür. */}
        {ASISTAN_ACIK ? <IntentSurfaceSlot className={stiller.basliktakiAsistan} /> : null}
      </header>

      <main id="ana-icerik" tabIndex={-1} className={stiller.icerik}>
        {children}
        {/* Süren işler içerikten sonra gelir. Ana düğme ilk görünümde kalır. */}
        {ASISTAN_ACIK ? <RunStripSlot className={stiller.surenIsler} /> : null}
      </main>

      <nav aria-label={t('ortak:kabuk.altSekmeler')} className={stiller.altSekmeler}>
        <ul className={stiller.sekmeListesi}>
          {gezinme.telefonSekmeleri.map((sekme) => (
            <li key={sekme.kimlik} className={stiller.sekmeOgesi}>
              {sekme.yol === null ? (
                <button
                  type="button"
                  className={stiller.sekme}
                  aria-haspopup="dialog"
                  aria-expanded={cekmeceAcik}
                  onClick={() => cekmeceyiAc(true)}
                >
                  <AppstoreOutlined aria-hidden className={stiller.ikon} />
                  <span>{sekme.etiket}</span>
                </button>
              ) : (
                <Link
                  to={sekme.yol}
                  className={stiller.sekme}
                  activeOptions={{ exact: sekme.yol === '/' }}
                >
                  <span className={stiller.ikon}>
                    {IKONLAR[sekme.kimlik] ?? MENU_IKONLARI[sekme.kimlik]}
                  </span>
                  <span>{sekme.etiket}</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>

      <Drawer
        open={cekmeceAcik}
        onClose={kapat}
        placement="bottom"
        size="auto"
        title={t('ortak:kabuk.dahaFazlaBaslik')}
        styles={altSayfaStilleri('icerik')}
        classNames={{ close: stiller.cekmeceKapat }}
        destroyOnHidden
      >
        <nav aria-label={t('ortak:kabuk.dahaFazlaBaslik')} className={stiller.cekmece}>
          {ortakOgeler.length > 0 ? (
            <section aria-labelledby="cekmece-ana" className={stiller.cekmeceGrubu}>
              <h2 id="cekmece-ana" className={stiller.grupBasligi}>
                {t('ortak:kabuk.anaGrup')}
              </h2>
              <BaglantiListesi
                ogeler={ortakOgeler}
                kapat={kapat}
                tumYollar={tumYollar}
                sayaclar={sayaclar}
              />
            </section>
          ) : null}
          {gezinme.satisGruplari.map((grup) => (
            <section
              key={grup.kimlik}
              aria-labelledby={`cekmece-${grup.kimlik}`}
              className={stiller.cekmeceGrubu}
            >
              <h2 id={`cekmece-${grup.kimlik}`} className={stiller.grupBasligi}>
                {grup.baslik}
              </h2>
              <BaglantiListesi
                ogeler={grup.ogeler}
                kapat={kapat}
                tumYollar={tumYollar}
                sayaclar={sayaclar}
              />
            </section>
          ))}
          {gezinme.yonetim.length > 0 ? (
            <section aria-labelledby="cekmece-yonetim" className={stiller.cekmeceGrubu}>
              <h2 id="cekmece-yonetim" className={stiller.grupBasligi}>
                {t('ortak:kabuk.yonetimGrubu')}
              </h2>
              <BaglantiListesi
                ogeler={gezinme.yonetim}
                kapat={kapat}
                tumYollar={tumYollar}
                sayaclar={sayaclar}
              />
            </section>
          ) : null}
          {genelOgeler.length > 0 ? (
            <section aria-labelledby="cekmece-genel" className={stiller.cekmeceGrubu}>
              <h2 id="cekmece-genel" className={stiller.grupBasligi}>
                {t('ortak:kabuk.genelGrup')}
              </h2>
              <BaglantiListesi
                ogeler={genelOgeler}
                kapat={kapat}
                tumYollar={tumYollar}
                sayaclar={sayaclar}
              />
            </section>
          ) : null}
          <div className={stiller.cikis}>
            <CikisDugmesi block />
          </div>
        </nav>
      </Drawer>
      {/* AI katmanı: bütün katalog parçaları AI eylemlerini buradan kalıtır. */}
      {ASISTAN_ACIK ? <AiKatmani /> : null}
    </div>
  );
}
