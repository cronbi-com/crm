import { Link } from '@tanstack/react-router';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { useSahaBaglantisi } from '@/baglanti/saha';
import { Acilir } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { KabukYerlesimi, useEkranYerlesimi } from '@/uygulama/hooks/useYerlesim';
import { klavyeModuAcikMi } from '@/tasarim/odak';
import { ArrowLeftIcon, XIcon } from '@/tasarim/simge';
import { etkinAlaniGoster, useGorunenKutu } from './useGorunenKutu';
import stiller from './saha.module.css';

/**
 * Bazı tarayıcılar satıra dokununca kutuyu işaretten sonra odaklar. Arada uyarı açılıp liste
 * kısalırsa kutuyu ekrana getirmek için listeyi kaydırır. Odak önce verilirse liste kaymaz.
 */
function oncedenOdakla(olay: MouseEvent) {
  if (!(olay.target instanceof Element) || klavyeModuAcikMi()) return;
  const kutu = olay.target.closest('label')?.control;
  if (kutu?.matches('[type="checkbox"], [type="radio"]')) kutu.focus({ preventScroll: true });
}

/** Adımın kaydırılan içeriği. Başlık ekranın tek sorusudur. */
export function Govde({ baslik, children }: { baslik: string; children: ReactNode }) {
  const govde = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const oge = govde.current;
    if (!oge) return;
    // Yazmaya başlayınca alttaki ana düğme gelir ve bu alan kısalır. Yazılan alan örtülmez.
    const gozcu = new ResizeObserver(() => etkinAlaniGoster(oge));
    gozcu.observe(oge);
    oge.addEventListener('click', oncedenOdakla, true);
    return () => {
      gozcu.disconnect();
      oge.removeEventListener('click', oncedenOdakla, true);
    };
  }, []);
  return (
    <div ref={govde} className={stiller.govde} data-kaydirma>
      <h2 className={stiller.soru} tabIndex={-1} data-adim-basligi>
        {baslik}
      </h2>
      {children}
    </div>
  );
}

/** Ana düğmenin yeri. Telefonda ekranın altında, klavye açıkken klavyenin üstünde durur. */
export function AltAlan({ children }: { children: ReactNode }) {
  return (
    <div className={stiller.altAlan} data-kabuk-cubugu="alt">
      {children}
    </div>
  );
}

export function Baglanti({ adres, children }: { adres: string; children: ReactNode }) {
  return (
    <Link to={adres} className={stiller.baglanti}>
      {children}
    </Link>
  );
}

/** Klavyeyle gelen kişi başlığı görür. Dokunan kişinin listesi yerinden oynamaz. */
function basligaDon(uyari: HTMLElement) {
  uyari
    .closest('[data-sayfa="hizli-kayit"]')
    ?.querySelector<HTMLElement>('[data-adim-basligi]')
    ?.focus({ preventScroll: !klavyeModuAcikMi() });
}

/**
 * Kapatma yalnız o kesintiyi gizler. Bekleyen işlem ve yeni uyarılar korunur.
 * Not adımında `AltAlan` içinde, düğmelerin üstünde durur. Gelince satırlar ve düğmeler kaymaz.
 */
export function BaglantiDurumu({
  bekleyen,
  not = false,
  kapatilabilir = false,
}: {
  bekleyen: boolean;
  not?: boolean;
  kapatilabilir?: boolean;
}) {
  const { t } = useTranslation();
  const baglanti = useSahaBaglantisi();
  const uyari = useRef<HTMLDivElement>(null);
  const sorun = bekleyen && baglanti !== 'var' ? baglanti : null;
  const [kapatilan, setKapatilan] = useState<typeof sorun>(null);
  if (kapatilan && kapatilan !== sorun) setKapatilan(null);
  const acik = sorun !== null && kapatilan !== sorun;

  useLayoutEffect(() => {
    const oge = uyari.current;
    if (!acik && oge?.contains(document.activeElement)) basligaDon(oge);
    const adim = oge?.closest<HTMLElement>('[data-kabuk-cubugu="alt"]')?.parentElement;
    if (!acik || !adim) return undefined;
    // Uyarı düğmelerin üstünde açılınca liste alttan kısalır. Uyarı gidince aynı yer listenin
    // sonunda kalır. Böylece listenin sonuna inen kişinin gördüğü satırlar kaymaz.
    let boy = 0;
    adim.style.removeProperty('--uyari-payi');
    const gozcu = new ResizeObserver(() => {
      boy = oge?.offsetHeight ?? 0;
    });
    if (oge) gozcu.observe(oge);
    return () => {
      gozcu.disconnect();
      adim.style.setProperty('--uyari-payi', `calc(${boy}px + var(--sp-bosluk-b2))`);
    };
  }, [acik]);

  return (
    <div ref={uyari} role="status" className={stiller.baglantiDurumu}>
      <Acilir acik={acik}>
        <div className={stiller.bekleyen} data-parca="baglanti-durumu">
          <p>
            <strong>
              {baglanti === 'oturum-yok'
                ? t('saha:baglanti.oturumYok')
                : baglanti === 'sunucu-yok'
                  ? t('saha:baglanti.sunucuYok')
                  : t(not ? 'saha:baglanti.notYok' : 'saha:baglanti.yok')}
            </strong>{' '}
            {t(baglanti === 'oturum-yok' ? 'saha:baglanti.girisYapin' : 'saha:baglanti.aciklama')}
          </p>
          {kapatilabilir ? (
            <IkincilDugme
              yalnizSimge
              aria-label={t('saha:baglanti.dismiss')}
              title={t('saha:baglanti.dismiss')}
              icon={<XIcon aria-hidden size={24} />}
              onClick={(olay) => {
                basligaDon(olay.currentTarget);
                setKapatilan(sorun);
              }}
            />
          ) : null}
        </div>
      </Acilir>
    </div>
  );
}

/**
 * Hızlı kaydın çerçevesi. Telefonda bütün ekranı kaplar: üstte ilerleme, altta tek ana düğme.
 * Masaüstünde sayfanın ortasında dar bir sütundur.
 */
export function Cerceve({
  baslik,
  ilerleme,
  adim,
  geri,
  kapat,
  children,
}: {
  baslik: string;
  ilerleme: string | null;
  /** Adım değişince odak yeni adımın ilk alanına ya da başlığına gelir. */
  adim: string;
  geri: (() => void) | null;
  kapat: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const kabuk = useContext(KabukYerlesimi)?.yerlesim;
  const telefonda = useEkranYerlesimi() === 'telefon' || kabuk === 'telefon';
  const kutu = useGorunenKutu<HTMLDivElement>();
  const oncekiAdim = useRef<string | null>(null);

  useEffect(() => {
    const oge = kutu.current;
    if (!oge || oncekiAdim.current === adim) return;
    oncekiAdim.current = adim;
    const alan = oge.querySelector<HTMLElement>('[data-ilk-odak]');
    const ilk = alan?.matches('input, textarea') ? alan : alan?.querySelector('input');
    (ilk ?? oge.querySelector<HTMLElement>('[data-adim-basligi]'))?.focus();
    const kaydirma = oge.querySelector('[data-kaydirma]');
    if (kaydirma) kaydirma.scrollTop = 0;
  }, [adim, kutu]);

  return (
    <div
      ref={kutu}
      className={telefonda ? stiller.tamEkran : stiller.sutun}
      data-tam-ekran={telefonda || undefined}
      data-sayfa="hizli-kayit"
    >
      <header className={stiller.ust}>
        {geri ? (
          <IkincilDugme
            yalnizSimge
            aria-label={t('saha:geri')}
            title={t('saha:geri')}
            icon={<ArrowLeftIcon aria-hidden size={24} />}
            onClick={geri}
          />
        ) : null}
        <div className={stiller.ad}>
          <h1 className={stiller.baslik}>{baslik}</h1>
          <p className={stiller.ilerleme} data-alan="ilerleme">
            {ilerleme}
            {ORNEK_VERI_ETKIN && telefonda ? (
              <span className={stiller.ornek}>{t('saha:ilerleme.ornekVeri')}</span>
            ) : null}
          </p>
        </div>
        <IkincilDugme
          yalnizSimge
          aria-label={t('saha:kapat')}
          title={t('saha:kapat')}
          icon={<XIcon aria-hidden size={24} />}
          onClick={kapat}
        />
      </header>
      {children}
    </div>
  );
}
