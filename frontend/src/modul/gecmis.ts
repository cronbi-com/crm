import { createHistory, type HistoryLocation, type RouterHistory } from '@tanstack/react-router';
import type { EvSahibiGezinmesi } from './secenekler';

type Durum = HistoryLocation['state'];
type Engel = Parameters<RouterHistory['block']>[0];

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

export interface KopruGecmisiSecenegi {
  /**
   * İstenen yolu modülün kökünün altında tutar. Köprüye bu işlevin verdiği yol gider.
   * Bir ekran sunucunun verdiği iç adresi doğrudan geçmişe yazabilir. Örnek: `/hakedis/2026-11`.
   * Ev sahibi bu adresi tanımaz. İşlev adresi ev sahibinin bildiği köke çevirir.
   */
  yoluKapat?: (yol: string) => string;
}

/**
 * Ev sahibinin gezinme köprüsünü kullanan geçmiş.
 *
 * Tarayıcı geçmişinin tek sahibi ev sahibinin yönlendiricisidir.
 * Bu geçmiş `window.history` nesnesine yazmaz ve `popstate` olayını dinlemez.
 * Modül yeni adres isteyince köprüye söyler. Köprü adresi değiştirince modül yeniden okur.
 * Böylece geri düğmesi iki yönlendiricide de aynı sonucu verir.
 */
export function kopruGecmisiOlustur(
  kopru: EvSahibiGezinmesi,
  secenek: KopruGecmisiSecenegi = {},
): RouterHistory {
  /** Modülün her adres için sakladığı yönlendirici durumu. */
  const durumlar = new Map<string, Durum>();
  /** Modül istedi ama ev sahibi henüz yazmadı. */
  let bekleyen: HistoryLocation | null = null;
  /** Ev sahibinin söz verdiği ve henüz bitirmediği istek. */
  let suren: HistoryLocation | null = null;
  let sira = 0;
  /** Yarım kalan iş varken sayfadan çıkışı soran işlevler. */
  let engeller: Engel[] = [];
  let soruluyor = false;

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

  /**
   * Adresi ev sahibi değiştirdi. Örneğin kişi geri düğmesine bastı. Yarım iş varsa önce sorulur.
   * Kişi kalmak isterse eski adres ev sahibinden geri istenir. Ekran hiç değişmez.
   */
  async function sorupEsitle(): Promise<void> {
    if (soruluyor) return;
    const eski = gecmis.location;
    const yeni = duzAdres(kopru.adres());
    if (eski.href === yeni) return;
    soruluyor = true;
    try {
      for (const engel of engeller) {
        const kalir = await engel.blockerFn({
          currentLocation: eski,
          nextLocation: konumCoz(yeni, durumBul(yeni)),
          action: 'GO',
        });
        if (!kalir) continue;
        if (duzAdres(kopru.adres()) !== eski.href) iste(eski.href, eski.state, false);
        return;
      }
    } finally {
      soruluyor = false;
    }
    esitle();
  }

  /** İstenen adresin yolunu kökün altına alır. Arama ve çapa değişmez. */
  function kapaliAdres(adres: string): string {
    if (!secenek.yoluKapat) return adres;
    const ham = konumCoz(adres, { __TSR_index: 0 });
    return `${secenek.yoluKapat(ham.pathname)}${ham.search}${ham.hash}`;
  }

  function iste(adres: string, durum: Durum, degistir: boolean): void {
    const konum = konumCoz(kapaliAdres(adres), durum);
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
    getBlockers: () => engeller,
    setBlockers: (yeni) => {
      engeller = yeni;
    },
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
      esitle();
      return;
    }
    if (engeller.length > 0) void sorupEsitle();
    else esitle();
  });

  return gecmis;
}
