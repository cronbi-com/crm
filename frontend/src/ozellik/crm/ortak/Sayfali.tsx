import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from './crm.module.css';
import {
  SAYFA_BOYUTU,
  useAdresAnahtari,
  useSayfalama,
  type Sayfalama,
  type SayfalamaTuru,
  type UzakListe,
} from './useSayfalama';

const ODAKLANIR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Kodu verilen satır. Satır kart, tablo satırı, liste satırı, çizelge satırı ya da pano sütunu olabilir. */
function sayfaSatiri(kok: HTMLElement | null, kod: string): HTMLElement | null {
  if (!kok) return null;
  const deger = CSS.escape(kod);
  return kok.querySelector<HTMLElement>(
    `[data-kod="${deger}"], [data-row-key="${deger}"], [data-satir="${deger}"], [data-kayit="${deger}"], [data-asama="${deger}"], [data-grup="${deger}"]`,
  );
}

/**
 * Satırın odak alacak öğesi. Satırın kendisi bağlantıysa odak ona gider.
 * Değilse satırın içindeki ilk bağlantıya ya da denetime gider.
 * Çoklu seçimin kutusu satırın başındadır ama odağı almaz.
 * İçinde denetim olmayan satır `tabindex="-1"` taşıyorsa odağı kendisi alır. Geçmişteki olay böyledir.
 */
export function sayfaOdagi(kok: HTMLElement | null, kod: string): HTMLElement | null {
  const satir = sayfaSatiri(kok, kod);
  if (!satir) return null;
  if (satir.matches(ODAKLANIR)) return satir;
  const ogeler = [...satir.querySelectorAll<HTMLElement>(ODAKLANIR)];
  const ilk = ogeler.find((oge) => !oge.closest('[data-coklu-secim]'));
  return ilk ?? (satir.hasAttribute('tabindex') ? satir : null);
}

/** Öğeyi ya da atalarından birini ekrana sabitleyen öğe. Üst çubuk ve alt gezinme böyledir. */
function sabitAtasi(oge: Element | null): Element | null {
  for (let simdiki = oge; simdiki; simdiki = simdiki.parentElement) {
    const konum = getComputedStyle(simdiki).position;
    if (konum === 'fixed' || konum === 'sticky') return simdiki;
  }
  return null;
}

/**
 * Ekranın üstünü ve altını örten sabit çubukların yüksekliği. Verilen yatay noktada ölçülür.
 * Telefonda üst çubuk ve alt gezinme içeriğin üstünde durur. Tarayıcı odağı kaydırırken bunları bilmez.
 */
export function cubukBosluklari(x: number): { ust: number; alt: number } {
  if (typeof document.elementFromPoint !== 'function') return { ust: 0, alt: 0 };
  const yukseklik = window.innerHeight;
  const ustCubuk = sabitAtasi(document.elementFromPoint(x, 1));
  const altCubuk = sabitAtasi(document.elementFromPoint(x, yukseklik - 2));
  const ust = ustCubuk ? Math.max(0, ustCubuk.getBoundingClientRect().bottom) : 0;
  const alt = altCubuk ? Math.max(0, yukseklik - altCubuk.getBoundingClientRect().top) : 0;
  // Bütün ekranı kaplayan bir katman çubuk değildir.
  return ust + alt >= yukseklik ? { ust: 0, alt: 0 } : { ust, alt };
}

/** Satır ile çubuk arasında kalan pay, piksel. Satır çubuğa yapışık durmaz. */
const CUBUK_PAYI = 8;

/** Öğenin o anki dönüşümündeki dikey kayma, piksel. Dönüşüm yoksa sıfırdır. */
function dikeyKayma(oge: HTMLElement): number {
  const degerler = /^matrix\(([^)]+)\)$/.exec(getComputedStyle(oge).transform)?.[1]?.split(',');
  const kayma = degerler?.length === 6 ? Number(degerler[5]) : 0;
  return Number.isFinite(kayma) ? kayma : 0;
}

/**
 * Satırı sabit çubukların arasındaki boş alana getirir. Satır zaten oradaysa sayfa kaymaz.
 * Satır boş alana sığmıyorsa başı üst çubuğun altına gelir. Kaydırma anidir, hareket yoktur.
 */
export function satiriGoster(satir: HTMLElement): void {
  const kutu = satir.getBoundingClientRect();
  const { ust, alt } = cubukBosluklari(kutu.left + kutu.width / 2);
  // Yeni gelen satır yerine kayarak girebilir. Ölçü, hareket bittiğindeki yere göre alınır.
  const kayma = dikeyKayma(satir);
  const ustSinir = ust + CUBUK_PAYI;
  const altSinir = window.innerHeight - alt - CUBUK_PAYI;
  if (kutu.top - kayma >= ustSinir && kutu.bottom - kayma <= altSinir) return;
  // Pay yalnız bu kaydırma için verilir. Tarayıcı payı çubukların yüksekliği kadar bırakır.
  satir.style.scrollMarginBlockStart = `${ustSinir + kayma}px`;
  satir.style.scrollMarginBlockEnd = `${Math.max(0, alt + CUBUK_PAYI - kayma)}px`;
  satir.scrollIntoView?.({ block: kutu.height > altSinir - ustSinir ? 'start' : 'nearest' });
  satir.style.scrollMarginBlockStart = '';
  satir.style.scrollMarginBlockEnd = '';
}

/**
 * Listenin altındaki sayaç cümlesi ve "Daha fazla gösterin" düğmesi.
 * Cümle sessizce duyurulur. Düğmeden sonra odak yeni gelen ilk satıra taşınır.
 * Satır üst çubuğun ya da alt gezinmenin altında kalmaz.
 * Liste tek sayfaya sığıyorsa hiçbir şey çizilmez.
 */
export function DahaFazla({
  sayfalama,
  kapsayici,
}: {
  sayfalama: Sayfalama<unknown>;
  /** Satırları saran öğe. Odak alacak satır bu öğenin içinde aranır. */
  kapsayici: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const { odakKodu, odakTamam } = sayfalama;
  useEffect(() => {
    if (odakKodu === null) return;
    // Odak kaydırmadan verilir. Sonra satır sabit çubukların arasına getirilir.
    sayfaOdagi(kapsayici.current, odakKodu)?.focus({ preventScroll: true });
    const satir = sayfaSatiri(kapsayici.current, odakKodu);
    if (satir) satiriGoster(satir);
    odakTamam();
    // Odak yalnız düğmeye basılınca taşınır. Öteki çizimlerde bu etki çalışmaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [odakKodu]);
  if (sayfalama.cumle === null) return null;
  return (
    <div className={stiller.dahaFazla}>
      <p id={kimlik} className={stiller.ikincilCumle} aria-live="polite">
        {sayfalama.cumle}
      </p>
      {sayfalama.parcaHatasi ? (
        <p className={stiller.ikincilCumle} role="alert">
          {t('crm:sayfalama.parcaHatasi')}
        </p>
      ) : null}
      {sayfalama.dahaVar ? (
        <IkincilDugme onClick={sayfalama.dahaFazla} aria-describedby={kimlik}>
          {t('crm:sayfalama.dahaFazla')}
        </IkincilDugme>
      ) : null}
    </div>
  );
}

/** Satırın kodu `kod` alanındadır. Başka alandaysa çağıran `kodu` işlevini verir. */
function kodAlani(satir: object): string {
  return 'kod' in satir && typeof satir.kod === 'string' ? satir.kod : '';
}

export interface SayfaliOzellikleri<T extends object> {
  /** Süzülmüş ve sıralanmış bütün satırlar. */
  satirlar: readonly T[];
  /** Satırın kodu. Verilmezse satırın `kod` alanı kullanılır. */
  kodu?: (satir: T) => string;
  boyut: number;
  /** İlk açılıştaki satır sayısı. Verilmezse `boyut` kadardır. */
  ilk?: number;
  tur: SayfalamaTuru;
  /** Kayıtların geri kalanı sunucudaysa verilir. */
  uzak?: UzakListe;
  /** Görünen satırları çizer. */
  children: (gorunen: readonly T[]) => ReactNode;
}

/**
 * Bir listeyi sayfa sayfa çizer. Süzgeç, arama ve görünüm adreste durur.
 * Adres değişince liste ilk sayfaya döner.
 */
export function Sayfali<T extends object>({
  satirlar,
  kodu = kodAlani,
  boyut,
  ilk,
  tur,
  uzak,
  children,
}: SayfaliOzellikleri<T>) {
  const kap = useRef<HTMLDivElement>(null);
  const anahtar = useAdresAnahtari();
  const sayfalama = useSayfalama({ satirlar, kodu, boyut, ilk, tur, anahtar, uzak });
  return (
    <div ref={kap} className={stiller.sayfali}>
      {children(sayfalama.gorunen)}
      <DahaFazla sayfalama={sayfalama} kapsayici={kap} />
    </div>
  );
}

/** Sayfa sayfa açılan kart listesi. Liste görünümü ve telefondaki "Liste ve ayrıntı" bunu kullanır. */
export function KartListesi<T extends { kod: string }>({
  kartlar,
  tur,
  etiket,
  uzak,
  children,
}: {
  kartlar: readonly T[];
  tur: SayfalamaTuru;
  /** Listenin erişilebilir adı. */
  etiket: string;
  uzak?: UzakListe;
  /** Bir kartı `<li>` olarak çizer. */
  children: (kart: T) => ReactNode;
}) {
  return (
    <Sayfali satirlar={kartlar} boyut={SAYFA_BOYUTU.kart} tur={tur} uzak={uzak}>
      {(gorunen) => (
        <ul className={stiller.liste} aria-label={etiket}>
          {gorunen.map(children)}
        </ul>
      )}
    </Sayfali>
  );
}
