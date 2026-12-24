import { Link } from '@tanstack/react-router';
import { Select } from 'antd';
import { useId, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ASISTAN_ACIK, CRM_KIPI } from '@/baglanti/kip';
import { CikisDugmesi } from '@/ozellik/giris/CikisDugmesi';
import { useMarka } from '@/tasarim';
import { markalar, yerlesim } from '@/tasarim/tokenlar';
import { ay as ayMetni } from '@/uygulama/bicim';
import { useKapsam } from '@/uygulama/hooks/useKapsam';
import { useYuva } from '@/uygulama/yuvalar';
import type { GezinmeOgesi, MenuSayaci } from './gezinme';
import { MENU_IKONLARI, tamEslesmeMi } from './menuIkonlari';
import stiller from './MasaustuKabugu.module.css';
import { AiKatmani } from './AiKatmani';
import { useAcikOgeyiGoster } from './useAcikOgeyiGoster';
import { useKabukModeli } from './useKabukModeli';
import { InspectorSlot, IntentSurfaceSlot, KararKuyruguSlot, RunStripSlot } from './Yuvalar';

const olcuDegiskenleri = {
  '--kabuk-sol-menu': `${yerlesim.solMenuGenisligi}px`,
  '--kabuk-denetci': `${yerlesim.denetciGenisligi}px`,
} as CSSProperties;

function MenuListesi({
  ogeler,
  tumYollar,
  sayaclar,
}: {
  ogeler: GezinmeOgesi[];
  tumYollar: string[];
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
              activeOptions={{ exact: tamEslesmeMi(oge.yol, tumYollar) }}
              aria-label={sayac?.erisilebilirAd}
            >
              <span className={stiller.menuIkonu}>{MENU_IKONLARI[oge.kimlik]}</span>
              <span className={stiller.menuEtiketi}>{oge.etiket}</span>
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

/**
 * Masaüstü kabuğu: solda sabit menü, üstte çalışma alanı ve kapsam çubuğu,
 * ortada çalışma alanı, sağda gerektiğinde ayrıntı paneli.
 */
export function MasaustuKabugu({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const marka = markalar[useMarka()];
  const { gezinme, sayaclar, rolAdi, projeAdi } = useKabukModeli();
  const { ay, aylar, aySec } = useKapsam();
  const denetciVar = useYuva('denetci') !== null;
  const aySecimKimligi = useId();
  const tumYollar = [
    ...gezinme.masaustuAna,
    ...gezinme.satis,
    ...gezinme.yonetim,
    ...gezinme.genel,
  ].map((o) => o.yol);
  const menu = useAcikOgeyiGoster(tumYollar.length);
  const ortam = import.meta.env.DEV
    ? t('ortak:kabuk.ortamGelistirme')
    : t('ortak:kabuk.ortamYayin');

  return (
    <div className={stiller.kok} data-denetci={denetciVar ? 'var' : 'yok'} style={olcuDegiskenleri}>
      <nav ref={menu} aria-label={t('ortak:kabuk.anaMenu')} className={stiller.solMenu}>
        <p className={stiller.uygulamaAdi}>{t('ortak:uygulama.ad')}</p>
        {gezinme.masaustuAna.length > 0 ? (
          <section aria-labelledby="menu-ana" className={stiller.menuGrubu}>
            <h2 id="menu-ana" className={stiller.grupBasligi}>
              {t('ortak:kabuk.anaGrup')}
            </h2>
            <MenuListesi ogeler={gezinme.masaustuAna} tumYollar={tumYollar} sayaclar={sayaclar} />
          </section>
        ) : null}
        {gezinme.satisGruplari.map((grup) => (
          <section
            key={grup.kimlik}
            aria-labelledby={`menu-${grup.kimlik}`}
            className={stiller.menuGrubu}
          >
            <h2 id={`menu-${grup.kimlik}`} className={stiller.grupBasligi}>
              {grup.baslik}
            </h2>
            <MenuListesi ogeler={grup.ogeler} tumYollar={tumYollar} sayaclar={sayaclar} />
          </section>
        ))}
        {gezinme.yonetim.length > 0 ? (
          <section aria-labelledby="menu-yonetim" className={stiller.menuGrubu}>
            <h2 id="menu-yonetim" className={stiller.grupBasligi}>
              {t('ortak:kabuk.yonetimGrubu')}
            </h2>
            <MenuListesi ogeler={gezinme.yonetim} tumYollar={tumYollar} sayaclar={sayaclar} />
          </section>
        ) : null}
        {gezinme.genel.length > 0 ? (
          <section aria-labelledby="menu-genel" className={stiller.menuGrubu}>
            <h2 id="menu-genel" className={stiller.grupBasligi}>
              {t('ortak:kabuk.genelGrup')}
            </h2>
            <MenuListesi ogeler={gezinme.genel} tumYollar={tumYollar} sayaclar={sayaclar} />
          </section>
        ) : null}
        <div className={stiller.cikis}>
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
          {projeAdi ? (
            <div className={stiller.kimlikOgesi}>
              <dt>{t('ortak:kabuk.proje')}</dt>
              <dd>{projeAdi}</dd>
            </div>
          ) : null}
          {rolAdi ? (
            <div className={stiller.kimlikOgesi}>
              <dt>{t('ortak:kabuk.rol')}</dt>
              <dd>{rolAdi}</dd>
            </div>
          ) : null}
        </dl>
        {/* Asistan çubuğu başlıkta durur. Başlık yapışıktır, bu yüzden çubuk her sayfada görünür. */}
        {CRM_KIPI ? null : (
          <>
            {ASISTAN_ACIK ? <IntentSurfaceSlot className={stiller.basliktakiAsistan} /> : null}
            <div className={stiller.kapsam}>
              <label htmlFor={aySecimKimligi} className={stiller.kapsamEtiketi}>
                {t('ortak:kabuk.ay')}
              </label>
              <Select
                id={aySecimKimligi}
                className={stiller.aySecimi}
                value={ay}
                onChange={aySec}
                options={aylar.map((deger) => ({ value: deger, label: ayMetni(deger) }))}
                popupMatchSelectWidth={false}
              />
            </div>
          </>
        )}
      </header>

      <div className={stiller.orta}>
        {CRM_KIPI ? null : <KararKuyruguSlot className={stiller.yuva} />}
        <main id="ana-icerik" tabIndex={-1} className={stiller.icerik}>
          {children}
        </main>
        {/*
          Süren işler sayfa içeriğinden sonra gelir. Böylece sayfa başlığı ilk görünür.
          Bu bölüm her sayfada aynıdır. Sayfanın kendi içeriğine karışmasın diye ayrı yüzeyde durur.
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
