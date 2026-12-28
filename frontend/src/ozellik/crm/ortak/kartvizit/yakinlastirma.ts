import { DOKUNUS_OLCEGI, EN_AZ_OLCEK, sinirla, yeniKaydirma } from './kart';

type Nokta = Pick<Touch, 'clientX' | 'clientY'>;

const uzaklik = (a: Nokta, b: Nokta) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

export interface Yakinlastirma {
  olcekle: (olcek: number, odak?: Nokta) => void;
  /** Çift dokunuş büyütür. İkinci çift dokunuş fotoğrafı yeniden sığdırır. */
  degistir: (odak: Nokta) => void;
  birak: () => void;
}

/**
 * Fotoğrafı kaydırılan bir alanın içinde büyütür. Büyüyen fotoğraf parmakla, fareyle ve oklarla kayar.
 * İki parmak, çift dokunuş, dokunmatik yüzey ve düğmeler aynı ölçeği değiştirir.
 */
export function yakinlastirmaKur(
  sahne: HTMLElement,
  bildir: (olcek: number) => void,
): Yakinlastirma {
  let son = EN_AZ_OLCEK;
  let onceki = 0;

  function olcekle(istenen: number, odak?: Nokta) {
    const yeni = sinirla(istenen);
    const oran = yeni / son;
    if (oran === 1) return;
    const kutu = sahne.getBoundingClientRect();
    const x = odak ? odak.clientX - kutu.left : kutu.width / 2;
    const y = odak ? odak.clientY - kutu.top : kutu.height / 2;
    const { scrollLeft, scrollTop } = sahne;
    son = yeni;
    // Boy hemen yazılır. Kaydırma yeri yeni boya göre hesaplanır.
    sahne.style.setProperty('--kart-olcek', String(yeni));
    sahne.scrollLeft = yeniKaydirma(scrollLeft, x, oran);
    sahne.scrollTop = yeniKaydirma(scrollTop, y, oran);
    bildir(yeni);
  }

  const basla = (olay: TouchEvent) => {
    const [a, b] = olay.touches;
    onceki = a && b ? uzaklik(a, b) : 0;
  };
  const oynat = (olay: TouchEvent) => {
    const [a, b] = olay.touches;
    if (!a || !b || onceki === 0) return;
    olay.preventDefault();
    const simdi = uzaklik(a, b);
    olcekle((son * simdi) / onceki, {
      clientX: (a.clientX + b.clientX) / 2,
      clientY: (a.clientY + b.clientY) / 2,
    });
    onceki = simdi;
  };
  const teker = (olay: WheelEvent) => {
    if (!olay.ctrlKey) return;
    olay.preventDefault();
    olcekle(son * Math.exp(-olay.deltaY / 100), olay);
  };

  // Tarayıcı iki parmakla sayfayı büyütmesin. Bunun için dinleyici `passive: false` ister.
  sahne.addEventListener('touchstart', basla, { passive: true });
  sahne.addEventListener('touchmove', oynat, { passive: false });
  sahne.addEventListener('touchend', basla, { passive: true });
  sahne.addEventListener('wheel', teker, { passive: false });
  return {
    olcekle,
    degistir: (odak) => olcekle(son > EN_AZ_OLCEK ? EN_AZ_OLCEK : DOKUNUS_OLCEGI, odak),
    birak() {
      sahne.removeEventListener('touchstart', basla);
      sahne.removeEventListener('touchmove', oynat);
      sahne.removeEventListener('touchend', basla);
      sahne.removeEventListener('wheel', teker);
    },
  };
}
