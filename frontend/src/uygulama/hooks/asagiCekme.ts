/**
 * Aşağı çekme hareketi. Ana ekrandan açılan sayfada tarayıcının yenileme düğmesi yoktur.
 *
 * Bu dosya yalnız parmağı izler. Ekranda ne yazacağına ve neyin yenileneceğine çağıran karar verir.
 * Dinleyiciler pasiftir. Sayfanın kaydırması bu dosyayı beklemez.
 */
export type CekmeDurumu = 'yok' | 'cek' | 'birak';

/** Parmak bu kadar gitmeden hareketin yönüne karar verilmez. */
export const KARAR_YOLU = 16;
/** Parmak bu kadar inip kalkınca ekran yenilenir. */
export const YENILEME_YOLU = 128;
/** Bu süreden uzun duran parmak metin seçer ya da menü açar. */
const BASILI_SURESI = 450;

const YAZILAN = 'input, textarea, select, [contenteditable="true"]';
/** Kendi sürükleme hareketi olan yerler ve açık pencereler. */
const DOKUNULMAZ =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="slider"], [draggable="true"], [aria-roledescription]';

/** Dokunulan yerin bütün kaydırma alanları en başta mı? */
export function enBastaMi(oge: Element): boolean {
  if ((document.scrollingElement?.scrollTop ?? 0) > 0) return false;
  for (let o: Element | null = oge; o; o = o.parentElement) if (o.scrollTop > 0) return false;
  return true;
}

function pencereAcikMi(): boolean {
  return document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

function secimVarMi(): boolean {
  const secim = getSelection();
  return secim !== null && !secim.isCollapsed;
}

interface Dokunus {
  oge: Element;
  x: number;
  y: number;
  an: number;
  cekiyor: boolean;
  yol: number;
}

/** Hareketi izler. Dönen işlev dinleyicileri kaldırır. */
export function asagiCekmeyiIzle(islem: {
  durum: (durum: CekmeDurumu) => void;
  yenile: () => void;
}): () => void {
  let dokunus: Dokunus | null = null;

  const birak = () => {
    if (dokunus?.cekiyor) islem.durum('yok');
    dokunus = null;
  };

  const basla = (olay: TouchEvent) => {
    birak();
    const nokta = olay.touches[0];
    const oge = olay.target;
    if (olay.touches.length !== 1 || !nokta || !(oge instanceof Element)) return;
    if (oge.closest(YAZILAN) || oge.closest(DOKUNULMAZ)) return;
    if (pencereAcikMi() || secimVarMi() || !enBastaMi(oge)) return;
    dokunus = {
      oge,
      x: nokta.clientX,
      y: nokta.clientY,
      an: olay.timeStamp,
      cekiyor: false,
      yol: 0,
    };
  };

  const surukle = (olay: TouchEvent) => {
    const nokta = olay.touches[0];
    if (!dokunus || !nokta) return;
    if (olay.defaultPrevented || olay.touches.length !== 1 || !enBastaMi(dokunus.oge)) {
      birak();
      return;
    }
    const dx = nokta.clientX - dokunus.x;
    const dy = nokta.clientY - dokunus.y;
    if (!dokunus.cekiyor) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < KARAR_YOLU) return;
      const bekledi = olay.timeStamp - dokunus.an > BASILI_SURESI;
      if (dy < KARAR_YOLU || Math.abs(dx) > dy || bekledi) {
        birak();
        return;
      }
      dokunus.cekiyor = true;
    }
    dokunus.yol = dy;
    islem.durum(dy >= YENILEME_YOLU ? 'birak' : 'cek');
  };

  const bitir = () => {
    const yeter = dokunus?.cekiyor === true && dokunus.yol >= YENILEME_YOLU;
    birak();
    if (yeter) islem.yenile();
  };

  const pasif = { passive: true };
  document.addEventListener('touchstart', basla, pasif);
  document.addEventListener('touchmove', surukle, pasif);
  document.addEventListener('touchend', bitir, pasif);
  document.addEventListener('touchcancel', birak, pasif);
  return () => {
    document.removeEventListener('touchstart', basla);
    document.removeEventListener('touchmove', surukle);
    document.removeEventListener('touchend', bitir);
    document.removeEventListener('touchcancel', birak);
  };
}
