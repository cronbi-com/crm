import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface AcilirOzellikleri {
  /** Parça görünür mü? Değişince parça hareketle gelir ya da gider. */
  acik: boolean;
  /** Açıkken gösterilen içerik. Kapalıyken verilmesi gerekmez. */
  children?: ReactNode;
  className?: string;
}

/**
 * Öğede süresi olan bir geçiş var mı? Az hareket tercihinde ve test ortamında yoktur.
 * Geçiş yoksa bitiş olayı da gelmez. Çağıran o zaman hemen bitirir.
 */
export function gecisVarMi(oge: Element): boolean {
  return getComputedStyle(oge)
    .transitionDuration.split(',')
    .some((sure) => parseFloat(sure) > 0);
}

/**
 * Akışta beliren ve kaybolan parça. Örnek: düğmeye basınca açılan küçük form.
 *
 * Hareket ortak "açılan bölüm" kalıbından gelir (`data-gecis="acilir"`, `tasarim/hareket.css`):
 * - Açılırken yer hemen açılır, içerik sonra görünür olur.
 * - Kapanırken içerik önce silikleşir, yer sonra kapanır.
 * İki yönün de süresi pozitiftir. Hareket bir CSS geçişidir.
 * Kullanıcı hareket bitmeden vazgeçerse tarayıcı geçişi kaldığı yerden geri çevirir.
 *
 * Anlam hareketi beklemez: parça kapanınca içerik hemen odaklanamaz ve ekran okuyucudan gizlenir.
 * İçerik ağaçtan çıkış geçişinin gerçek bitiş olayıyla kalkar. Zamanlayıcı kullanılmaz.
 */
export function Acilir({ acik, children, className }: AcilirOzellikleri) {
  const kap = useRef<HTMLDivElement>(null);
  /** Son gösterilen içerik. Parça kapanırken bu içerik silikleşir. */
  const [son, sonAyarla] = useState<ReactNode>(acik ? children : null);
  if (acik && son !== children) sonAyarla(children);

  useLayoutEffect(() => {
    const oge = kap.current;
    if (acik || !oge) return undefined;
    const kaldir = () => sonAyarla(null);
    // Geçiş yoksa bitiş olayı da gelmez. İçerik hemen kalkar.
    if (!gecisVarMi(oge)) {
      kaldir();
      return undefined;
    }
    const bitti = (olay: TransitionEvent) => {
      if (olay.target === oge && olay.propertyName === 'opacity') kaldir();
    };
    oge.addEventListener('transitionend', bitti);
    oge.addEventListener('transitioncancel', bitti);
    return () => {
      oge.removeEventListener('transitionend', bitti);
      oge.removeEventListener('transitioncancel', bitti);
    };
  }, [acik]);

  return (
    <div
      ref={kap}
      className={className}
      data-gecis="acilir"
      data-acik={acik || undefined}
      inert={!acik}
    >
      {acik ? children : son}
    </div>
  );
}
