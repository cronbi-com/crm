import { Link, useLocation } from '@tanstack/react-router';
import { type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ASISTAN_ACIK, CRM_KIPI } from '@/baglanti/kip';
import { CikisDugmesi } from '@/ozellik/giris/CikisDugmesi';
import { useMarka } from '@/tasarim';
import { markalar, yerlesim } from '@/tasarim/tokenlar';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { useYuva } from '@/uygulama/yuvalar';
import type { GezinmeOgesi, MenuSayaci } from './gezinme';
import { AySecimi } from './AySecimi';
import { etkinMenuYolu, MENU_IKONLARI } from './menuIkonlari';
import { MenuGrubu } from './MenuGrubu';
import { MenuSayaciRozeti } from './MenuSayaciRozeti';
import stiller from './MasaustuKabugu.module.css';
import { AiKatmani } from './AiKatmani';
import { AramaGirisi } from './AramaGirisi';
import { HesapBaglantisi } from './HesapBaglantisi';
import { useAcikOgeyiGoster } from './useAcikOgeyiGoster';
import { useKabukModeli } from './useKabukModeli';
import { useMenuGruplari } from './useMenuGruplari';
import { InspectorSlot, IntentSurfaceSlot, KararKuyruguSlot, RunStripSlot } from './Yuvalar';

const olcuDegiskenleri = {
  '--kabuk-sol-menu': `${yerlesim.solMenuGenisligi}px`,
  '--kabuk-denetci': `${yerlesim.denetciGenisligi}px`,
} as CSSProperties;

function MenuListesi({
  ogeler,
  etkinYol,
  sayaclar,
}: {
  ogeler: GezinmeOgesi[];
  /** Açık sayfanın menüdeki yolu. Yalnız bu öğe seçili görünür. */
  etkinYol: string | null;
  sayaclar: Readonly<Record<string, MenuSayaci>>;
}) {
  return (
    <ul className={stiller.menuListesi}>
      {ogeler.map((oge) => {
        const sayac = sayaclar[oge.kimlik];
        return (
          <li key={oge.kimlik}>
            {/* Sayaç varsa bağlantının adı sayıyı da söyler. Görünen sayı ikinci kez okunmaz. */}
            <Link
              to={oge.yol}
              className={stiller.menuBaglantisi}
              activeOptions={{ exact: oge.yol !== etkinYol }}
              aria-label={sayac?.erisilebilirAd}
            >
              <span className={stiller.menuIkonu}>{MENU_IKONLARI[oge.kimlik]}</span>
              <span className={stiller.menuEtiketi}>{oge.etiket}</span>
              <MenuSayaciRozeti sayac={sayac} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Masaüstü kabuğu: solda sabit menü, üstte çalışma alanı ve kapsam çubuğu,
 * ortada çalışma alanı, sağda gerektiğinde ayrıntı paneli.
 */
export function MasaustuKabugu({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const marka = markalar[useMarka()];
  const { gezinme, sayaclar, rolAdi, projeAdi } = useKabukModeli();
  const denetciVar = useYuva('denetci') !== null;
  const gruplar = [
    { kimlik: 'ana', baslik: t('ortak:kabuk.anaGrup'), ogeler: gezinme.masaustuAna },
    ...gezinme.satisGruplari,
    { kimlik: 'yonetim', baslik: t('ortak:kabuk.yonetimGrubu'), ogeler: gezinme.yonetim },
    { kimlik: 'genel', baslik: t('ortak:kabuk.genelGrup'), ogeler: gezinme.genel },
  ].filter((grup) => grup.ogeler.length > 0);
  const tumYollar = gruplar.flatMap((grup) => grup.ogeler.map((o) => o.yol));
  const yol = useLocation({ select: (konum) => konum.pathname });
  const etkinYol = etkinMenuYolu(yol, tumYollar);
  const { kimlik: acikKimlik } = useAktifAdres();
  // Ay kapanışı gibi parametreli sayfada yol menüdekinden farklı olabilir. O zaman kimliğe bakılır.
  const etkinGrup = gruplar.find((grup) =>
    grup.ogeler.some((o) => o.yol === etkinYol || o.kimlik === acikKimlik),
  );
  const { acikMi, degistir } = useMenuGruplari(etkinGrup?.kimlik ?? null);
  const menu = useAcikOgeyiGoster(tumYollar.length);
  const ortam = import.meta.env.DEV
    ? t('ortak:kabuk.ortamGelistirme')
    : t('ortak:kabuk.ortamYayin');

  return (
    <div className={stiller.kok} data-denetci={denetciVar ? 'var' : 'yok'} style={olcuDegiskenleri}>
      <nav ref={menu} aria-label={t('ortak:kabuk.anaMenu')} className={stiller.solMenu}>
        <p className={stiller.uygulamaAdi}>{t('ortak:uygulama.ad')}</p>
        {gruplar.map((grup) => (
          <MenuGrubu
            key={grup.kimlik}
            kimlik={grup.kimlik}
            baslik={grup.baslik}
            acik={acikMi(grup.kimlik)}
            degistir={() => degistir(grup.kimlik)}
            sayac={grup.ogeler.map((o) => sayaclar[o.kimlik]).find(Boolean)}
          >
            <MenuListesi ogeler={grup.ogeler} etkinYol={etkinYol} sayaclar={sayaclar} />
          </MenuGrubu>
        ))}
        <div className={stiller.cikis} data-menu-alti>
          <HesapBaglantisi />
          <CikisDugmesi block />
        </div>
      </nav>

      <header className={stiller.ustCubuk} data-kabuk-cubugu="ust">
        <dl className={stiller.kimlik}>
          <div className={stiller.kimlikOgesi}>
            <dt>{t('ortak:kabuk.calismaAlani')}</dt>
            <dd>
              {/* Oturum varsa projenin adı yazar. Marka adı yalnız oturum yokken yazar. */}
              {projeAdi ?? marka.ad} | {ortam}
            </dd>
          </div>
          {rolAdi ? (
            <div className={stiller.kimlikOgesi}>
              <dt>{t('ortak:kabuk.rol')}</dt>
              <dd>{rolAdi}</dd>
            </div>
          ) : null}
        </dl>
        <AramaGirisi ogeler={gezinme.satis} />
        {/* Asistan çubuğu başlıkta durur. Başlık yapışıktır, bu yüzden çubuk her sayfada görünür. */}
        {CRM_KIPI ? null : (
          <>
            {ASISTAN_ACIK ? <IntentSurfaceSlot className={stiller.basliktakiAsistan} /> : null}
            <KararKuyruguSlot className={stiller.karar} />
            <AySecimi />
          </>
        )}
      </header>

      <div className={stiller.orta}>
        <main id="ana-icerik" tabIndex={-1} className={stiller.icerik}>
          {children}
        </main>
        {/*
          Süren işler sayfa içeriğinden sonra gelir. Böylece sayfa başlığı ilk görünür.
          Şerit yalnız yönetim sayfalarında çizilir. Hangi sayfalar olduğunu adres tablosu söyler.
        */}
        {ASISTAN_ACIK ? <RunStripSlot className={stiller.surenIsler} /> : null}
      </div>

      {denetciVar ? (
        <aside aria-label={t('ortak:kabuk.ayrintiPaneli')} className={stiller.denetci}>
          <InspectorSlot />
        </aside>
      ) : null}
      {/* AI katmanı: bütün katalog parçaları AI eylemlerini buradan kalıtır. */}
      {ASISTAN_ACIK ? <AiKatmani /> : null}
    </div>
  );
}
