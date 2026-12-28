import { Link } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { useSahaBaglantisi } from '@/baglanti/saha';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { ArrowLeftIcon, XIcon } from '@/tasarim/simge';
import { etkinAlaniGoster, useGorunenKutu } from './useGorunenKutu';
import stiller from './saha.module.css';

/** Adımın kaydırılan içeriği. Başlık ekranın tek sorusudur. */
export function Govde({ baslik, children }: { baslik: string; children: ReactNode }) {
  const govde = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const oge = govde.current;
    if (!oge) return;
    // Yazmaya başlayınca alttaki ana düğme gelir ve bu alan kısalır. Yazılan alan örtülmez.
    const gozcu = new ResizeObserver(() => etkinAlaniGoster(oge));
    gozcu.observe(oge);
    return () => gozcu.disconnect();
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
  return <div className={stiller.altAlan}>{children}</div>;
}

export function Baglanti({ adres, children }: { adres: string; children: ReactNode }) {
  return (
    <Link to={adres} className={stiller.baglanti}>
      {children}
    </Link>
  );
}

/** Bağlantı kesilince ne olduğunu söyler. Bağlantı varken hiçbir şey çizmez. */
export function BaglantiDurumu({ bekleyen, not = false }: { bekleyen: boolean; not?: boolean }) {
  const { t } = useTranslation();
  const baglanti = useSahaBaglantisi();
  const goster = bekleyen && baglanti !== 'var';
  return (
    <div role="status">
      {goster ? (
        <p className={stiller.bekleyen} data-parca="baglanti-durumu">
          <strong>
            {baglanti === 'oturum-yok'
              ? t('saha:baglanti.oturumYok')
              : baglanti === 'sunucu-yok'
                ? t('saha:baglanti.sunucuYok')
                : t(not ? 'saha:baglanti.notYok' : 'saha:baglanti.yok')}
          </strong>{' '}
          {t(baglanti === 'oturum-yok' ? 'saha:baglanti.girisYapin' : 'saha:baglanti.aciklama')}
        </p>
      ) : null}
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
  const telefonda = useYerlesim() === 'telefon';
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
