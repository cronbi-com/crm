import { useEffect, useRef, type ReactNode } from 'react';
import stiller from './adimli/AdimParcalari.module.css';
import { IslemDurumu } from './GorevListesi';
import { satiriGoster } from './Sayfali';

const PARCA = 'kayit-durumu';

/** Pencerenin içeriği kendi içinde kayar. Sayfanın sabit çubukları orada hesaba katılmaz. */
function goster(parca: HTMLElement): void {
  if (parca.closest('[role="dialog"]')) parca.scrollIntoView?.({ block: 'nearest' });
  else satiriGoster(parca);
}

/** Açık bir pencere kapanınca hatayı görünür alana getirir. Pencere açıkken çubukların yeri ölçülemez. */
export function kayitHatasiniGoster(): void {
  // Pencere odağı kendi geri verir. Kaydırma ondan sonradır.
  requestAnimationFrame(() => {
    const uyari = [...document.querySelectorAll(`[data-parca="${PARCA}"] [role="alert"]`)].at(-1);
    const parca = uyari?.closest<HTMLElement>(`[data-parca="${PARCA}"]`);
    if (parca) goster(parca);
  });
}

/**
 * Kaydın sonucu, hatası ve sıradaki işi. Kaydı olan her yüzey bunu tek yerde çizer.
 * Kişi adım değiştirse de görür. Hata görünür alana gelir.
 */
export function KayitDurumu({
  kimlik,
  sonuc,
  hata,
  eylem,
}: {
  /** Başlık bu parçayı gösteriyorsa verilir. */
  kimlik?: string;
  sonuc: string | null;
  hata: string | null;
  /** Hatadan sonra yapılacak işin düğmesi. */
  eylem?: ReactNode;
}) {
  const kap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!kap.current) return;
    // Pencerede cümle listenin altındadır. Kısa ekranda süren işin cümlesi de görünür alana gelir.
    if (hata || (sonuc && kap.current.closest('[role="dialog"]'))) goster(kap.current);
  }, [hata, sonuc]);
  return (
    <div ref={kap} id={kimlik} className={stiller.kayitDurumu} data-parca={PARCA}>
      <IslemDurumu sonuc={sonuc} hata={hata} />
      {eylem}
    </div>
  );
}
