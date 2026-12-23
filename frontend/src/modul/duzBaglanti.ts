/**
 * Düz bağlantıların (`<a href>`) tıklamasını modülün yönlendiricisine verir.
 *
 * Bazı katalog parçaları sunucunun verdiği adresi düz bağlantı olarak çizer.
 * Örnek: açıklama panelindeki kaynak ya da tablonun ilk sütunu. Adres uygulamanın iç yoludur.
 * Uygulama tek başına çalışırken tarayıcı bu adresi açar. Modül ev sahibinin içindedir.
 * Tarayıcı aynı adresi açarsa kullanıcı ev sahibinin dışına çıkar ve sayfa yeniden yüklenir.
 * Bu dinleyici tıklamayı yakalar ve adresi yönlendiriciye verir. Yönlendirici adresi köke çevirir.
 *
 * Yeni sekmede açma ve adresi kopyalama tıklama olayı üretmez. Bu yüzden kullanıcı bağlantıya
 * dokununca ya da klavyeyle gelince bağlantının adresi de ev sahibinin köküne çevrilir.
 * Tarayıcı, fare bağlantının üstündeyken adresi durum çubuğunda gösterir. Bu yüzden adres
 * fare bağlantının üstüne gelince de çevrilir. Kullanıcı basmadan önce doğru adresi görür.
 *
 * Dinleyici şunlara karışmaz:
 * - Yönlendiricinin kendi bağlantısı. O bağlantı tıklamayı zaten kendisi işler.
 * - Başka siteye giden bağlantı, yeni sekmede açılan bağlantı ve indirme bağlantısı.
 * - Aynı sayfadaki çapa (`#bolum`).
 * - Sunucunun dosya ve API adresi (`/files/...`, `/api/...`). Bu adres sayfa değildir.
 * - Ctrl, Cmd, Shift ya da Alt ile yapılan tıklama ve orta tuş tıklaması.
 * - Modülün dışındaki bağlantı. O bağlantı ev sahibinindir.
 */
export interface DuzBaglantiSecenegi {
  belge: Document;
  /** Bağlantı modülün içinde mi? Kök öğe ve açılır pencere katmanı modülün içidir. */
  icindeMi: (oge: Element) => boolean;
  /** Adrese gider. Adres yol, arama ve çapadan oluşur. */
  git: (adres: string) => void;
  /** Yolu ev sahibinin köküne çevirir. Verilirse bağlantının `href` değeri de düzeltilir. */
  yoluKapat?: (yol: string) => string;
}

type Kapsam = Pick<DuzBaglantiSecenegi, 'belge' | 'icindeMi'>;

/**
 * Sunucunun kendi adresleri. Bu adresler uygulamanın sayfası değildir: dosya, API ve canlı bağlantı.
 * Ev sahibi de aynı adresleri sunucuya aktarır. Tarayıcı bu adresi kendisi açar ya da indirir.
 */
const SUNUCU_ADRESI = /^\/(?:api|files|private|assets|socket\.io)(?:\/|$)/;

/** Olayın hedefindeki modül bağlantısını bulur. */
function modulBaglantisi(olay: Event, { icindeMi }: Kapsam): HTMLAnchorElement | null {
  const hedef = olay.target;
  // Öğe başka bir pencerenin sınıfından olabilir. Bu yüzden sınıfa değil yeteneğe bakılır.
  if (!hedef || typeof (hedef as Element).closest !== 'function') return null;
  const baglanti = (hedef as Element).closest<HTMLAnchorElement>('a[href]');
  return baglanti && icindeMi(baglanti) ? baglanti : null;
}

/** Bağlantının bu sitedeki sayfa adresini verir. Çapa, dış adres ve sunucu adresi için `null` döner. */
function siteIciAdres(baglanti: HTMLAnchorElement, belge: Document): URL | null {
  const ham = baglanti.getAttribute('href') ?? '';
  if (ham === '' || ham.startsWith('#')) return null;
  try {
    const hedefAdres = new URL(ham, belge.baseURI);
    const konum = belge.defaultView?.location;
    if (!konum || hedefAdres.origin !== konum.origin) return null;
    return SUNUCU_ADRESI.test(hedefAdres.pathname) ? null : hedefAdres;
  } catch {
    return null;
  }
}

/** Tıklanan öğeden modülün açacağı adresi bulur. Modül açmayacaksa `null` döner. */
export function duzBaglantiAdresi(olay: MouseEvent, kapsam: Kapsam): string | null {
  if (olay.defaultPrevented || olay.button !== 0) return null;
  if (olay.metaKey || olay.ctrlKey || olay.shiftKey || olay.altKey) return null;
  const baglanti = modulBaglantisi(olay, kapsam);
  if (!baglanti) return null;
  if (baglanti.hasAttribute('download')) return null;
  const pencere = baglanti.getAttribute('target');
  if (pencere && pencere !== '_self') return null;
  const hedefAdres = siteIciAdres(baglanti, kapsam.belge);
  return hedefAdres ? `${hedefAdres.pathname}${hedefAdres.search}${hedefAdres.hash}` : null;
}

/** Dinleyiciyi kurar. Dönen işlev dinleyiciyi kaldırır. */
export function duzBaglantilariYakala(secenek: DuzBaglantiSecenegi): () => void {
  const dinle = (olay: MouseEvent) => {
    const adres = duzBaglantiAdresi(olay, secenek);
    if (adres === null) return;
    olay.preventDefault();
    secenek.git(adres);
  };
  /** Bağlantının adresini ev sahibinin köküne çevirir. Kökün altındaki adres değişmez. */
  const duzelt = (olay: Event) => {
    if (!secenek.yoluKapat) return;
    const baglanti = modulBaglantisi(olay, secenek);
    const hedefAdres = baglanti ? siteIciAdres(baglanti, secenek.belge) : null;
    if (!baglanti || !hedefAdres) return;
    const yol = secenek.yoluKapat(hedefAdres.pathname);
    if (yol !== hedefAdres.pathname) {
      baglanti.setAttribute('href', `${yol}${hedefAdres.search}${hedefAdres.hash}`);
    }
  };
  /*
   * Dinleyici belgededir ve kabarma aşamasında çalışır. React kendi dinleyicisini modülün
   * kök öğesine kurar. Böylece yönlendiricinin bağlantısı tıklamayı önce işler.
   */
  secenek.belge.addEventListener('click', dinle);
  // Dokunma, fare ve kalem `pointerdown` üretir. Klavye bağlantıya `focusin` ile gelir.
  // Fare ve kalem bağlantının üstüne gelince `pointerover` üretir.
  secenek.belge.addEventListener('pointerover', duzelt, true);
  secenek.belge.addEventListener('pointerdown', duzelt, true);
  secenek.belge.addEventListener('focusin', duzelt, true);
  return () => {
    secenek.belge.removeEventListener('click', dinle);
    secenek.belge.removeEventListener('pointerover', duzelt, true);
    secenek.belge.removeEventListener('pointerdown', duzelt, true);
    secenek.belge.removeEventListener('focusin', duzelt, true);
  };
}
