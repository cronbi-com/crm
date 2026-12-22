import { createHistory, type HistoryLocation, type RouterHistory } from '@tanstack/react-router';
import type { EvSahibiGezinmesi } from './secenekler';

type Durum = HistoryLocation['state'];

/** Adresi yol, arama ve çapa olarak ayırır. Adres biçimini tek tipe getirir. */
function konumCoz(adres: string, durum: Durum): HistoryLocation {
  const hedef = new URL(adres, 'http://modul.yerel');
  return {
    href: `${hedef.pathname}${hedef.search}${hedef.hash}`,
    pathname: hedef.pathname,
    search: hedef.search,
    hash: hedef.hash,
    state: durum,
  };
}

const duzAdres = (adres: string) => konumCoz(adres, { __TSR_index: 0 }).href;

function rastgeleAnahtar(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Ev sahibinin gezinme köprüsünü kullanan geçmiş.
 *
 * Tarayıcı geçmişinin tek sahibi ev sahibinin yönlendiricisidir.
 * Bu geçmiş `window.history` nesnesine yazmaz ve `popstate` olayını dinlemez.
 * Modül yeni adres isteyince köprüye söyler. Köprü adresi değiştirince modül yeniden okur.
 * Böylece geri düğmesi iki yönlendiricide de aynı sonucu verir.
 */
export function kopruGecmisiOlustur(kopru: EvSahibiGezinmesi): RouterHistory {
  /** Modülün her adres için sakladığı yönlendirici durumu. */
  const durumlar = new Map<string, Durum>();
  /** Modül istedi ama ev sahibi henüz yazmadı. */
  let bekleyen: HistoryLocation | null = null;
  /** Ev sahibinin söz verdiği ve henüz bitirmediği istek. */
  let suren: HistoryLocation | null = null;
  let sira = 0;

  function durumBul(adres: string): Durum {
    let durum = durumlar.get(adres);
    if (!durum) {
      const anahtar = rastgeleAnahtar();
      durum = { __TSR_index: sira, key: anahtar, __TSR_key: anahtar };
      durumlar.set(adres, durum);
    }
    return durum;
  }

  function konumuOku(): HistoryLocation {
    if (bekleyen) return bekleyen;
    const adres = duzAdres(kopru.adres());
    return konumCoz(adres, durumBul(adres));
  }

  /** Yönlendiricinin gördüğü adres gerçek adresten farklıysa yönlendirici yeniden okur. */
  function esitle(): void {
    const adres = duzAdres(kopru.adres());
    if (gecmis.location.href === adres) return;
    sira = durumBul(adres).__TSR_index;
    gecmis.notify({ type: 'GO', index: 0 });
  }

  function iste(adres: string, durum: Durum, degistir: boolean): void {
    const konum = konumCoz(adres, durum);
    sira = durum.__TSR_index;
    durumlar.set(konum.href, durum);
    bekleyen = konum;
    const sonuc = kopru.git(konum.href, { degistir });
    if (!sonuc || typeof sonuc.then !== 'function') return;
    /*
     * Ev sahibi gezinmenin bitişini sözle bildiriyor. Söz çözülene kadar istek sürer.
     * Bu sırada gelen bildirimler eski bir isteğe ait olabilir ve isteği düşürmez.
     * Söz bitince istek hâlâ bekliyorsa gezinme olmamıştır. Yönlendirici gerçek adrese döner.
     */
    suren = konum;
    const bitti = () => {
      if (suren === konum) suren = null;
      if (bekleyen !== konum) return;
      bekleyen = null;
      esitle();
    };
    sonuc.then(bitti, bitti);
  }

  const gecmis = createHistory({
    getLocation: konumuOku,
    getLength: () => (typeof window === 'undefined' ? 1 : window.history.length),
    pushState: (adres, durum: Durum) => iste(adres, durum, false),
    replaceState: (adres, durum: Durum) => iste(adres, durum, true),
    go: (adim) => kopru.adimAt(adim),
    back: () => kopru.adimAt(-1),
    forward: () => kopru.adimAt(1),
    createHref: (adres) => adres,
    destroy: () => dinlemeyiBirak(),
    // Adım atınca adres hemen değişmez. Yeni adres köprünün bildirimiyle okunur.
    notifyOnIndexChange: false,
  });

  /*
   * Ev sahibi her gezinmenin sonunda haber verir. Gezinme iptal olsa da haber verir.
   * Modülün istediği adres yazıldıysa yapılacak iş yoktur, yönlendirici o adresi zaten açtı.
   * İstek hâlâ sürüyorsa bildirim eski bir isteğe aittir. İsteğin sözü beklenir.
   * Adres başkaysa (geri düğmesi, yönlendirme, iptal) yönlendirici gerçek adresi yeniden okur.
   */
  const dinlemeyiBirak = kopru.dinle(() => {
    if (bekleyen) {
      if (bekleyen.href === duzAdres(kopru.adres())) {
        bekleyen = null;
        return;
      }
      if (suren === bekleyen) return;
      bekleyen = null;
    }
    esitle();
  });

  return gecmis;
}
