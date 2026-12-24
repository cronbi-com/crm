import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import stiller from './Gecis.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export interface GecisOzellikleri {
  /** İçeriğin kimliği. Kimlik değişince eski içerik hemen gider ve yeni içerik girer. */
  anahtar: string;
  children: ReactNode;
  /**
   * Sabit kabın sınıfı. Yüzeyi (zemin, gölge, dolgu) bu kaba verin.
   * Böylece içerik değişirken yüzey yerinde kalır ve yalnız içerik girer.
   */
  className?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/** Öğede oynayan bir giriş animasyonu var mı? Az hareket tercihinde ve test ortamında yoktur. */
function animasyonVarMi(oge: Element): boolean {
  const stil = getComputedStyle(oge);
  return Boolean(stil.animationName) && stil.animationName !== 'none';
}

/** İçeriğin kendisi yükleniyor mu? Katalogdaki yükleniyor parçası `aria-busy="true"` taşır. */
function icerikYukleniyor(kap: Element): boolean {
  // Yalnız içeriğin en üstteki öğesine bakılır. Derindeki meşgul parça içeriğin hazır olduğunu değiştirmez.
  return kap.querySelector(':scope > * > [aria-busy="true"]') !== null;
}

/**
 * Yerinde değişim parçası. Aynı yerde duran bir kayıt başka bir kayıtla değişince kullanılır.
 * Akışta beliren ve kaybolan parça için `Acilir` kullanılır.
 *
 * Kurallar (`docs/tasarim/HAREKET.md`):
 * - Ekranda aynı anda yalnız bir içerik durur. Eski içerik hemen gider, üst üste binme olmaz.
 * - Yeni içerik hemen çizilir. Anlam, odak ve adres hareketi beklemez.
 * - Hareket yalnız yeni içeriğin kısa girişidir: içerik belirginleşir. Boyut hareket etmez.
 * - İlk çizimde hareket yoktur. Az hareket tercihinde de hareket yoktur.
 * - Parça zamanlayıcı kurmaz. Hızlı art arda değişimde son içerik hemen kazanır.
 * - Giriş bitince hareket işareti kalkar. Gizlenip yeniden görünen içerik girişi tekrar oynamaz.
 * - Yeni içerik henüz yükleniyorsa kap eski yüksekliğini tutar. Böylece sayfa kısalıp uzamaz,
 *   kaydırma yeri ve tıklanan öğe yerinde kalır. İçerik gelince kap yeni boyunu hemen alır.
 * - Odak sessizce kaybolmaz. Odak çoğu zaman dışarıdaki listededir ve orada kalır.
 *   Odak değişen içeriğin içindeyse yeni içeriğin başlığına geçer. Başlık yoksa içeriğin kabına geçer.
 */
export function Gecis({ anahtar, children, className, ai }: GecisOzellikleri) {
  /** Son çizilen kimlik ve girişi süren kimlik. Kimlik değişince giriş açılır. */
  const [izlenen, izleneniAyarla] = useState(anahtar);
  const [giren, gireniAyarla] = useState<string | null>(null);
  if (izlenen !== anahtar) {
    izleneniAyarla(anahtar);
    gireniAyarla(anahtar);
  }

  const kap = useRef<HTMLDivElement>(null);
  /** Kabın ekranda son görülen yüksekliği. */
  const sonYukseklik = useRef(0);
  const oncekiAnahtar = useRef(anahtar);
  /** Odak içeriğin içinde mi? İçerik değişince odak kaybolmasın diye izlenir. */
  const odakIceride = useRef(false);

  useEffect(() => {
    const oge = kap.current;
    if (!oge || typeof ResizeObserver === 'undefined') return undefined;
    // Yer tutulurken de ölçülür. Kap o sırada uzarsa saklanan yükseklik eskimez.
    const izleyici = new ResizeObserver(() => {
      sonYukseklik.current = oge.offsetHeight;
    });
    izleyici.observe(oge);
    return () => izleyici.disconnect();
  }, []);

  // Bu iş boyamadan önce yapılır. Böylece kısalmış kap ve kaybolmuş odak hiçbir karede görünmez.
  useLayoutEffect(() => {
    const oge = kap.current;
    if (!oge || oncekiAnahtar.current === anahtar) return undefined;
    oncekiAnahtar.current = anahtar;

    // Odak eski içerikle birlikte gittiyse yeni içeriğe taşınır.
    if (odakIceride.current && !oge.contains(document.activeElement)) {
      const icerik = oge.firstElementChild as HTMLElement | null;
      const hedef =
        icerik?.querySelector<HTMLElement>('h1, h2, h3, h4, h5, h6, [role="heading"]') ?? icerik;
      if (hedef) {
        if (!hedef.hasAttribute('tabindex')) hedef.setAttribute('tabindex', '-1');
        hedef.focus({ preventScroll: true });
      }
    }

    if (!icerikYukleniyor(oge) || sonYukseklik.current <= 0) return undefined;
    oge.style.minBlockSize = `${sonYukseklik.current}px`;
    const izleyici = new MutationObserver(() => {
      if (!icerikYukleniyor(oge)) birak();
    });
    function birak() {
      izleyici.disconnect();
      if (oge) oge.style.minBlockSize = '';
    }
    izleyici.observe(oge, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-busy'],
    });
    return birak;
  }, [anahtar]);

  // Animasyon yoksa bitiş olayı da gelmez. İşaret hemen kalkar.
  useLayoutEffect(() => {
    const icerik = kap.current?.firstElementChild;
    if (giren !== null && icerik && !animasyonVarMi(icerik)) gireniAyarla(null);
  }, [giren]);

  return (
    <div
      ref={kap}
      className={[stiller.kap, className].filter(Boolean).join(' ')}
      onFocus={() => {
        odakIceride.current = true;
      }}
      onBlur={(olay) => {
        // Odak kabın dışındaki bir öğeye geçtiyse içeride değildir. İçerik kalkınca bu olay gelmez.
        if (olay.relatedTarget && !olay.currentTarget.contains(olay.relatedTarget)) {
          odakIceride.current = false;
        }
      }}
      {...aiOznitelikleri('gecis', ai, tanim.ai.eylemler)}
    >
      <div
        key={anahtar}
        className={stiller.icerik}
        data-gecis={giren === anahtar ? 'belir' : undefined}
        onAnimationEnd={(olay) => {
          if (olay.target === olay.currentTarget) gireniAyarla(null);
        }}
      >
        {children}
      </div>
    </div>
  );
}
