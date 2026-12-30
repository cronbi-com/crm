import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { azHareketMi } from '@/tasarim';
import { ArrowLeftIcon, ArrowRightIcon } from '@/tasarim/simge';
import {
  bolgeyiOlc,
  gizliSutunlar,
  sutunlariOlc,
  type GizliSutunlar,
  type SutunYerlesimi,
} from './kaydirmaOlcusu';
import stiller from './YanaKaydirma.module.css';

/** Düğme, görünen alanın bu kadarını kaydırır. Eski sütunlardan biri ekranda kalır. */
const ADIM = 0.8;
/** Bir ok tuşunun kaydırdığı yol, CSS piksel. Tuş basılı kalınca tekrarlanır. */
const OK_ADIMI = 48;

const YOK: GizliSutunlar = { tasiyor: false, solVar: false, sagVar: false, sol: 0, sag: 0 };

const ayniMi = (a: GizliSutunlar, b: GizliSutunlar) =>
  a.tasiyor === b.tasiyor &&
  a.solVar === b.solVar &&
  a.sagVar === b.sagVar &&
  a.sol === b.sol &&
  a.sag === b.sag;

/** Gizli içeriği söyleyen cümle. Tamamen gizli sütun varsa sayısı yazar, yoksa yalnız yönü yazar. */
function konumCumlesi(t: TFunction, { solVar, sagVar, sol, sag }: GizliSutunlar): string {
  if (solVar && sagVar) {
    if (sol > 0 && sag > 0) return t('liste:kaydirma.ikiYanda', { sol, sag });
    if (sol > 0) return t('liste:kaydirma.soldaSagDevam', { sayi: sol });
    if (sag > 0) return t('liste:kaydirma.sagdaSolDevam', { sayi: sag });
    return t('liste:kaydirma.ikiYanaDevam');
  }
  if (sagVar) {
    return sag > 0 ? t('liste:kaydirma.sagda', { sayi: sag }) : t('liste:kaydirma.sagaDevam');
  }
  return sol > 0 ? t('liste:kaydirma.solda', { sayi: sol }) : t('liste:kaydirma.solaDevam');
}

/**
 * Yana kayan bölge. Tablo sığmıyorsa üç işaret çizer:
 * - gizli içerik olan kenarda gölge,
 * - gizli sütunları anlatan cümle,
 * - hep görünen kaydırma çubuğu ve iki düğme.
 * Alt satır ekranın altına yapışır. Böylece uzun listede de görünür.
 * Kendi durumunu burada tutar. Tablo kayarken satırlar yeniden çizilmez.
 */
export function YanaKaydirma({
  baslik,
  yuzey,
  bolge: bolgeOzellikleri,
  children,
}: {
  baslik: string;
  yuzey: 'kart' | 'yok';
  /** Kaydırma bölgesinin öznitelikleri. */
  bolge: HTMLAttributes<HTMLDivElement>;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const kap = useRef<HTMLDivElement>(null);
  const bolge = useRef<HTMLDivElement>(null);
  const serit = useRef<HTMLDivElement>(null);
  const tabloSonu = useRef<HTMLDivElement>(null);
  /** Sütunların yeri. Yalnız yerleşim değişince ölçülür, kaydırırken yalnız okunur. */
  const yerlesim = useRef<SutunYerlesimi>(undefined);
  const [gizli, setGizli] = useState<GizliSutunlar>(YOK);
  /** Ekran okuyucunun duyduğu konum. Yalnız düğmeyle kaydırınca dolar, elle kaydırırken konuşmaz. */
  const [duyuru, setDuyuru] = useState('');

  function olc() {
    const oge = bolge.current;
    if (!oge) return;
    const olcu = bolgeyiOlc(oge, yerlesim.current);
    const yeni = gizliSutunlar(olcu);
    // Bu ölçüler kayarken değişmez. Satırın boyu yazı büyüyünce ve kap daralınca değişir.
    const kapStili = kap.current?.style;
    kapStili?.setProperty('--sabit-bas', `${olcu.bas}px`);
    kapStili?.setProperty('--sabit-son', `${olcu.son}px`);
    kapStili?.setProperty('--serit-boyu', `${serit.current?.offsetHeight ?? 0}px`);
    // Çubuğun yeri her karede değişir. Satır tabloyu içermez, tablonun stili yeniden hesaplanmaz.
    const seritStili = serit.current?.style;
    seritStili?.setProperty('--tutamak-boyu', String(olcu.gorunen / olcu.toplam));
    seritStili?.setProperty(
      '--tutamak-yeri',
      String(yeni.tasiyor ? olcu.kayma / (olcu.toplam - olcu.gorunen) : 0),
    );
    setGizli((eski) => (ayniMi(eski, yeni) ? eski : yeni));
  }

  // Sütunlar ve satırlar her çizimde değişebilir. Ölçü boyamadan önce alınır, ekran sıçramaz.
  useLayoutEffect(() => {
    const oge = bolge.current;
    const yenidenOlc = () => {
      if (oge) yerlesim.current = sutunlariOlc(oge);
      olc();
    };
    yenidenOlc();
    const tablo = oge?.querySelector('table');
    const gozlemci = new ResizeObserver(yenidenOlc);
    if (oge) gozlemci.observe(oge);
    if (tablo) gozlemci.observe(tablo);
    if (serit.current) gozlemci.observe(serit.current);
    return () => gozlemci.disconnect();
  });

  // Tablonun sonu ekranın altındaysa satır yapışıktır. Köşeleri o zaman düzdür, arkası görünmez.
  const { tasiyor, solVar, sagVar } = gizli;
  useLayoutEffect(() => {
    const son = tabloSonu.current;
    if (!tasiyor || !son || typeof IntersectionObserver === 'undefined') return undefined;
    const gozlemci = new IntersectionObserver((kayitlar) => {
      const kayit = kayitlar.at(-1);
      if (!kayit) return;
      const altta = kayit.boundingClientRect.top >= (kayit.rootBounds?.bottom ?? Infinity);
      serit.current?.toggleAttribute('data-yapisik', !kayit.isIntersecting && altta);
    });
    gozlemci.observe(son);
    return () => gozlemci.disconnect();
  }, [tasiyor]);

  function kaydir(yon: 1 | -1) {
    const oge = bolge.current;
    if (!oge) return;
    const olcu = bolgeyiOlc(oge, yerlesim.current);
    const { kayma, gorunen, toplam, bas, son } = olcu;
    const yol = yon * Math.round((gorunen - bas - son) * ADIM);
    oge.scrollBy({ left: yol, behavior: azHareketMi() ? 'auto' : 'smooth' });
    // Varılacak yer bellidir. Bildirim hareketin bitmesini beklemez.
    const varis = Math.min(toplam - gorunen, Math.max(0, kayma + yol));
    setDuyuru(konumCumlesi(t, gizliSutunlar({ ...olcu, kayma: varis })));
  }

  /** Çubuğun yeri: 0 en sol, 1 en sağdır. */
  function oranaGit(oran: number) {
    const oge = bolge.current;
    if (oge) oge.scrollLeft = oran * (oge.scrollWidth - oge.clientWidth);
  }

  /** Oklar bölgeyi kaydırır. WebKit bunu kendiliğinden yapmaz. İçteki denetimlerin okları değişmez. */
  function tus(olay: KeyboardEvent<HTMLDivElement>) {
    if (olay.target !== olay.currentTarget || olay.altKey || olay.ctrlKey || olay.metaKey) return;
    if (olay.key !== 'ArrowLeft' && olay.key !== 'ArrowRight') return;
    olay.preventDefault();
    olay.currentTarget.scrollBy({ left: olay.key === 'ArrowRight' ? OK_ADIMI : -OK_ADIMI });
  }

  return (
    <div ref={kap} className={stiller.kap} data-yuzey={yuzey} data-tasiyor={tasiyor || undefined}>
      <div className={stiller.cerceve}>
        <div
          {...bolgeOzellikleri}
          ref={bolge}
          id={kimlik}
          className={stiller.bolge}
          onScroll={olc}
          onKeyDown={tus}
        >
          {children}
        </div>
        {tasiyor ? (
          <div className={stiller.kenarlar} aria-hidden="true">
            <span data-kenar="sol" data-acik={solVar} />
            <span data-kenar="sag" data-acik={sagVar} />
          </div>
        ) : null}
      </div>
      {tasiyor ? (
        <div
          ref={serit}
          className={stiller.serit}
          role="group"
          aria-label={t('liste:kaydirma.etiket', { baslik })}
          data-parca="kaydirma-seridi"
          // Düğmeden ayrılınca bildirim boşalır. Yoksa ekran okuyucu sonra eski konumu okurdu.
          onBlur={() => setDuyuru('')}
        >
          <span className={stiller.duyuru} role="status" aria-live="polite">
            {duyuru}
          </span>
          <div className={stiller.seritIci}>
            <p className={stiller.cumle}>{konumCumlesi(t, gizli)}</p>
            <KaydirmaYolu oranaGit={oranaGit} />
            {/* Sona gelince düğme kapanır ama odağı kaybetmez. Bu yüzden `disabled` kullanılmaz. */}
            <button
              type="button"
              className={stiller.dugme}
              aria-label={t('liste:kaydirma.sola', { baslik })}
              aria-controls={kimlik}
              aria-disabled={!solVar}
              onClick={() => (solVar ? kaydir(-1) : undefined)}
            >
              <ArrowLeftIcon aria-hidden="true" />
            </button>
            <button
              type="button"
              className={stiller.dugme}
              aria-label={t('liste:kaydirma.saga', { baslik })}
              aria-controls={kimlik}
              aria-disabled={!sagVar}
              onClick={() => (sagVar ? kaydir(1) : undefined)}
            >
              <ArrowRightIcon aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
      {tasiyor ? <div ref={tabloSonu} className={stiller.tabloSonu} /> : null}
    </div>
  );
}

/**
 * Hep görünen kaydırma çubuğu. İşletim sistemi kendi çubuğunu gizleyebilir, bu çubuk gizlenmez.
 * Fare ve parmak içindir. Klavye ve ekran okuyucu bölgeyi ve düğmeleri kullanır.
 */
function KaydirmaYolu({ oranaGit }: { oranaGit: (oran: number) => void }) {
  const yol = useRef<HTMLDivElement>(null);
  const tutamak = useRef<HTMLSpanElement>(null);
  /** Parmağın tutamağın sol ucuna uzaklığı. Sürükleme yoksa `null`. */
  const tutus = useRef<number | null>(null);

  function tasi(x: number) {
    if (!yol.current || !tutamak.current || tutus.current === null) return;
    const kutu = yol.current.getBoundingClientRect();
    const bos = kutu.width - tutamak.current.offsetWidth;
    if (bos <= 0) return;
    oranaGit(Math.min(1, Math.max(0, (x - tutus.current - kutu.left) / bos)));
  }

  function basla(olay: PointerEvent<HTMLDivElement>) {
    if (olay.button !== 0 || !tutamak.current) return;
    const kutu = tutamak.current.getBoundingClientRect();
    const ustunde = olay.clientX >= kutu.left && olay.clientX <= kutu.right;
    // Boş yere basılırsa tutamağın ortası oraya gelir.
    tutus.current = ustunde ? olay.clientX - kutu.left : kutu.width / 2;
    olay.currentTarget.setPointerCapture(olay.pointerId);
    tasi(olay.clientX);
  }

  function birak() {
    tutus.current = null;
  }

  return (
    <div
      ref={yol}
      className={stiller.yol}
      data-parca="kaydirma-yolu"
      aria-hidden="true"
      onPointerDown={basla}
      onPointerMove={(olay) => tasi(olay.clientX)}
      onPointerUp={birak}
      onPointerCancel={birak}
      onLostPointerCapture={birak}
    >
      <span ref={tutamak} className={stiller.tutamak} />
    </div>
  );
}
