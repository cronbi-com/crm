import {
  ApartmentOutlined,
  AppstoreOutlined,
  CreditCardOutlined,
  CarryOutOutlined,
  DashboardOutlined,
  PlusOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { Link, useLocation } from '@tanstack/react-router';
import { Drawer } from 'antd';
import { ASISTAN_ACIK } from '@/baglanti/kip';
import { useHizliKayitIzni } from '@/baglanti/saha';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { CikisDugmesi } from '@/ozellik/giris/CikisDugmesi';
import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { yerlesim } from '@/tasarim/tokenlar';
import { KabukBasligiSaglayici } from '@/uygulama/hooks/useKabukBasligi';
import { BILDIRIM_KIMLIGI, type GezinmeOgesi, type MenuSayaci } from './gezinme';
import { etkinMenuYolu, MENU_IKONLARI } from './menuIkonlari';
import { MenuSayaciRozeti } from './MenuSayaciRozeti';
import stiller from './TelefonKabugu.module.css';
import { AltMenuAyari } from './AltMenuAyari';
import { AiKatmani } from './AiKatmani';
import { AramaGirisi } from './AramaGirisi';
import { HesapBaglantisi } from './HesapBaglantisi';
import { useKabukModeli } from './useKabukModeli';
import { IntentSurfaceSlot, RunStripSlot } from './Yuvalar';

const IKONLAR: Record<string, ReactNode> = {
  dashboard: <DashboardOutlined aria-hidden />,
  bugun: <CarryOutOutlined aria-hidden />,
  'hakedis-aylar': <WalletOutlined aria-hidden />,
  ag: <ApartmentOutlined aria-hidden />,
  odemeler: <CreditCardOutlined aria-hidden />,
};

/** Alt sekmelerin iki boyu. Hangisinin geçerli olduğuna stil dosyası ekranın yüksekliğine göre karar verir. */
const olcuDegiskenleri = {
  '--kabuk-alt-sekme-normal': `${yerlesim.altSekmeYuksekligi}px`,
  '--kabuk-alt-sekme-kisa': `${yerlesim.altSekmeKisaYuksekligi}px`,
} as CSSProperties;

/** Alt çubuğun gerçek boyunu kabuğa yazar. Yüzen düğmeler ve sayfanın sonu çubuğun arkasında kalmaz. */
function sekmeleriOlc(liste: HTMLUListElement | null) {
  const kok = liste?.closest<HTMLElement>('[data-telefon-kabugu]');
  if (!liste || !kok || typeof ResizeObserver === 'undefined') return;
  const gozcu = new ResizeObserver(() =>
    kok.style.setProperty('--sekme-olcusu', `${liste.offsetHeight}px`),
  );
  gozcu.observe(liste);
  return () => gozcu.disconnect();
}

function BaglantiListesi({
  ogeler,
  kapat,
  etkinYol,
  sayaclar,
}: {
  ogeler: GezinmeOgesi[];
  kapat: () => void;
  /** Açık sayfanın menüdeki yolu. Yalnız bu öğe seçili görünür. */
  etkinYol: string | null;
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
              activeOptions={{ exact: oge.yol !== etkinYol }}
              onClick={kapat}
              aria-label={sayac?.erisilebilirAd}
            >
              <span className={stiller.cekmeceIkonu}>{MENU_IKONLARI[oge.kimlik]}</span>
              <span className={stiller.cekmeceEtiketi}>{oge.etiket}</span>
              <MenuSayaciRozeti sayac={sayac} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Telefon kabuğu. Üstte tek satır vardır: ekran adı, kayıt araması, bildirimler ve asistan girişi.
 * Altta dört sekme vardır.
 *
 * İlk kabul ekranı 320 × 480 pikseldir. Bu ekranda her piksel sayfanın içeriğine ayrılır:
 * - Ekran adı yalnız bu satırda yazar. Sayfanın `h1` başlığı aynı adı ikinci kez çizmez.
 * - Asistan her ekranda bu satırdadır ve tek dokunuşla açılır.
 * - Okunmamış bildirim sayısı yalnız üst satırdaki zilde görünür.
 * - Rol dar ekranda "Daha fazla" sayfasında yazar. Satır genişse rol satırda da yazar.
 */
export function TelefonKabugu({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { gezinme, sayaclar, bildirimler, ekranAdi, rolAdi } = useKabukModeli();
  const [cekmeceAcik, cekmeceyiAc] = useState(false);
  const [ayarAcik, ayariAc] = useState(false);
  /** Ayardan listeye dönülünce odak ayarı açan düğmeye gelir. */
  const ayardanDonuldu = useRef(false);
  const kapat = () => cekmeceyiAc(false);
  // Sahadaki kişi müşteriyi her ekrandan tek dokunuşla kaydeder. Yazma izni olmayan düğmeyi görmez.
  const hizliKayit = useHizliKayitIzni(gezinme.satis.length > 0);
  const { altMenu } = gezinme;
  const okunmamis = sayaclar[BILDIRIM_KIMLIGI];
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
  const yol = useLocation({ select: (konum) => konum.pathname });
  const etkinYol = etkinMenuYolu(
    yol,
    gezinme.dahaFazla.map((o) => o.yol),
  );

  const yasam = useKapanincaKaldir(cekmeceAcik, (acildi) => {
    // Çekmece her açılışta sayfa listesiyle başlar.
    if (acildi) return;
    ayardanDonuldu.current = false;
    ayariAc(false);
  });

  return (
    <div className={stiller.kok} style={olcuDegiskenleri} data-telefon-kabugu>
      <header className={stiller.ustCubuk} data-kabuk-cubugu="ust">
        <p className={stiller.ekranAdi}>{ekranAdi}</p>
        {rolAdi ? <p className={stiller.rol}>{rolAdi}</p> : null}
        <AramaGirisi ogeler={gezinme.satis} kisa />
        {/* Okunmamış bildirim her ekranda görünür. Adın içindeki sayıyı ekran okuyucu okur. */}
        {bildirimler ? (
          <Link
            to={bildirimler.yol}
            className={stiller.bildirimler}
            aria-label={okunmamis?.erisilebilirAd ?? bildirimler.etiket}
            title={bildirimler.etiket}
          >
            {MENU_IKONLARI[bildirimler.kimlik]}
            <MenuSayaciRozeti sayac={okunmamis} kosede />
          </Link>
        ) : null}
        {/* Asistan girişi yapışık başlıktadır. Her ekranda görünür ve tek dokunuşla açılır. */}
        {ASISTAN_ACIK ? <IntentSurfaceSlot className={stiller.basliktakiAsistan} /> : null}
      </header>

      <main id="ana-icerik" tabIndex={-1} className={stiller.icerik}>
        <KabukBasligiSaglayici baslik={ekranAdi}>{children}</KabukBasligiSaglayici>
        {/* Süren işler içerikten sonra gelir. Ana düğme ilk görünümde kalır. */}
        {ASISTAN_ACIK ? <RunStripSlot className={stiller.surenIsler} /> : null}
      </main>

      <nav
        aria-label={t('ortak:kabuk.altSekmeler')}
        className={stiller.altSekmeler}
        data-kabuk-cubugu="alt"
      >
        <ul
          ref={sekmeleriOlc}
          className={stiller.sekmeListesi}
          data-eklemeli={hizliKayit || undefined}
        >
          {gezinme.telefonSekmeleri.map((sekme, sira) => (
            <Fragment key={sekme.kimlik}>
              {hizliKayit && sira === 2 ? (
                <li className={stiller.eklemeOgesi}>
                  <Link
                    to="/crm/hizli-kayit"
                    className={stiller.ekleme}
                    aria-label={t('saha:giris.ekle')}
                    title={t('saha:giris.ekle')}
                  >
                    <span className={stiller.eklemeSimgesi}>
                      <PlusOutlined aria-hidden />
                    </span>
                  </Link>
                </li>
              ) : null}
              <li className={stiller.sekmeOgesi}>
                {sekme.yol === null ? (
                  <button
                    type="button"
                    className={stiller.sekme}
                    aria-haspopup="dialog"
                    aria-expanded={cekmeceAcik}
                    aria-label={
                      okunmamis
                        ? t('ortak:kabuk.okunmamisSekme', {
                            etiket: sekme.etiket,
                            sayi: okunmamis.sayi,
                          })
                        : undefined
                    }
                    onClick={() => cekmeceyiAc(true)}
                  >
                    <span className={stiller.ikon}>
                      <AppstoreOutlined aria-hidden />
                      {/* Sayı üst satırdaki zilde yazar. Zil yoksa bu sekmede yazar. */}
                      {bildirimler ? null : <MenuSayaciRozeti sayac={okunmamis} kosede />}
                    </span>
                    <span>{sekme.etiket}</span>
                  </button>
                ) : (
                  <Link
                    to={sekme.yol}
                    className={stiller.sekme}
                    activeOptions={{ exact: sekme.yol === '/' }}
                    aria-label={sayaclar[sekme.kimlik]?.erisilebilirAd}
                  >
                    <span className={stiller.ikon}>
                      {IKONLAR[sekme.kimlik] ?? MENU_IKONLARI[sekme.kimlik]}
                      <MenuSayaciRozeti sayac={sayaclar[sekme.kimlik]} kosede />
                    </span>
                    <span>{sekme.etiket}</span>
                  </Link>
                )}
              </li>
            </Fragment>
          ))}
        </ul>
      </nav>

      <Drawer
        open={cekmeceAcik}
        onClose={kapat}
        placement="bottom"
        size="auto"
        title={ayarAcik ? t('ortak:altMenu.baslik') : t('ortak:kabuk.dahaFazlaBaslik')}
        styles={altSayfaStilleri('icerik')}
        {...yasam}
      >
        {ayarAcik && altMenu ? (
          <AltMenuAyari
            altMenu={altMenu}
            geri={() => {
              ayardanDonuldu.current = true;
              ayariAc(false);
            }}
          />
        ) : (
          <nav aria-label={t('ortak:kabuk.dahaFazlaBaslik')} className={stiller.cekmece}>
            {/* Hesap ve çıkış yan yanadır. İkisi de kaydırmadan görünür. */}
            <div className={stiller.hesap}>
              <HesapBaglantisi tikla={kapat} />
              <CikisDugmesi block />
            </div>
            {rolAdi ? (
              <p className={stiller.cekmeceRolu}>
                <span className={stiller.cekmeceRolEtiketi}>{t('ortak:kabuk.rol')}:</span> {rolAdi}
              </p>
            ) : null}
            {ortakOgeler.length > 0 ? (
              <section aria-labelledby="cekmece-ana" className={stiller.cekmeceGrubu}>
                <h2 id="cekmece-ana" className={stiller.grupBasligi}>
                  {t('ortak:kabuk.anaGrup')}
                </h2>
                <BaglantiListesi
                  ogeler={ortakOgeler}
                  kapat={kapat}
                  etkinYol={etkinYol}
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
                  etkinYol={etkinYol}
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
                  etkinYol={etkinYol}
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
                  etkinYol={etkinYol}
                  sayaclar={sayaclar}
                />
              </section>
            ) : null}
            {altMenu ? (
              <div
                className={stiller.menuAyari}
                ref={(kap) => {
                  if (!kap || !ayardanDonuldu.current) return;
                  ayardanDonuldu.current = false;
                  kap.querySelector('button')?.focus();
                }}
              >
                <IkincilDugme block onClick={() => ayariAc(true)}>
                  {t('ortak:altMenu.acin')}
                </IkincilDugme>
              </div>
            ) : null}
          </nav>
        )}
      </Drawer>
      {/* AI katmanı: bütün katalog parçaları AI eylemlerini buradan kalıtır. */}
      {ASISTAN_ACIK ? <AiKatmani /> : null}
    </div>
  );
}
