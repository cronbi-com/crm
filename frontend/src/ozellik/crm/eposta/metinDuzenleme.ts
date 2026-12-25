/**
 * Şablonun üstünde metin düzenleme. E-postanın HTML belgesindeki metinleri yazılabilir yapar.
 *
 * Değişebilen metni sunucu `data-metin` özniteliğiyle işaretler. Yalnız bu metinler yazılabilir.
 * Belge betik çalıştırmaz. Bu dosya belgeye dışarıdan, onu gösteren ekrandan dokunur.
 */

export interface MetinDuzenleyici {
  /** Metin değişti. `bitti` doğruysa kullanıcı metinden çıktı. */
  yaz: (anahtar: string, deger: string, bitti: boolean) => void;
  /** Kullanıcı metinlerden birine girdi ya da metinlerin hepsinden çıktı. */
  odak: (icinde: boolean) => void;
  /** Metnin ekran okuyucudaki adı. */
  adVer: (anahtar: string) => string;
  /** Bu metin değiştirilebilir mi? Verilmezse hepsi değiştirilebilir. */
  acikMi?: (anahtar: string) => boolean;
}

/** Yazılabilir metnin altında ince noktalı çizgi durur. İmlecin olduğu metinde çizgi kalın ve düzdür. */
const NOKTALI = 'underline dotted 1px';
const ODAK_CIZGISI = 'inset 0 -3px 0 0 currentColor';

/** Anahtarın son parçası metnin adıdır. Örneğin "kart:tesvik:baslik" anahtarında "baslik". */
export const metinAdi = (anahtar: string) => anahtar.slice(anahtar.lastIndexOf(':') + 1);
/** Giriş ve kapanış birden çok paragraf olabilir. Öteki metinler tek satırdır. */
export const paragrafliMi = (anahtar: string) => ['giris', 'kapanis'].includes(metinAdi(anahtar));

/** Öğenin yazısı. Satır sonu ve tarayıcının açtığı satır kutusu yeni satır sayılır. */
function yaziOku(oge: Element): string {
  let yazi = '';
  oge.childNodes.forEach((dugum) => {
    if (dugum.nodeName === 'BR') yazi += '\n';
    else if (dugum.nodeType === 1) {
      if (dugum.nodeName === 'DIV' || dugum.nodeName === 'P') yazi += '\n';
      yazi += yaziOku(dugum as Element);
    } else yazi += dugum.textContent ?? '';
  });
  return yazi;
}

/** Aynı metnin bütün paragrafları. Her paragraf belgede ayrı satırdır ve aynı anahtarı taşır. */
export function metniOku(belge: Document, anahtar: string): string {
  return [...belge.querySelectorAll('[data-metin]')]
    .filter((oge) => oge.getAttribute('data-metin') === anahtar)
    .map((oge) => yaziOku(oge).trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Belgedeki bağlantılar önizlemede açılmaz. Yoksa çerçeve başka bir siteye gider.
 * Adresi olmayan bağlantıya Tab tuşu uğramaz. Böylece klavye yalnız yazılabilir metinleri gezer.
 */
export function baglantilariKapat(belge: Document): void {
  belge.querySelectorAll('a[href]').forEach((bag) => bag.removeAttribute('href'));
}

function yazmayiAc(oge: HTMLElement): void {
  oge.setAttribute('contenteditable', 'plaintext-only');
  // Eski tarayıcı bu değeri tanımaz. O zaman biçimli yazı da yapışır ama kayda yalnız metin gider.
  if ((oge.contentEditable as string) !== 'plaintext-only') oge.contentEditable = 'true';
}

/** Yazılabilir metinleri geçici olarak kapatır ya da yeniden açar. Yazılmış metin yerinde kalır. */
export function yazmayiKilitle(belge: Document, kilitli: boolean): void {
  belge.querySelectorAll<HTMLElement>('[data-metin][contenteditable]').forEach((oge) => {
    if (kilitli) oge.setAttribute('contenteditable', 'false');
    else yazmayiAc(oge);
    oge.setAttribute('aria-readonly', String(kilitli));
  });
}

function yazilabilirYap(oge: HTMLElement, anahtar: string, d: MetinDuzenleyici): void {
  yazmayiAc(oge);
  oge.tabIndex = 0;
  oge.setAttribute('role', 'textbox');
  oge.setAttribute('aria-label', d.adVer(anahtar));
  if (paragrafliMi(anahtar)) oge.setAttribute('aria-multiline', 'true');
  oge.style.outline = 'none';
  oge.style.cursor = 'text';
  oge.style.textDecoration = NOKTALI;
  oge.style.textUnderlineOffset = '5px';
}

/** İmzanın boş satırında ipucu durur. Kullanıcı satıra girince ipucu kalkar, boş çıkarsa geri gelir. */
function ipucunuYaz(oge: HTMLElement): void {
  const ipucu = oge.getAttribute('data-ipucu');
  if (!ipucu || oge.textContent) return;
  oge.textContent = ipucu;
  oge.setAttribute('data-ipucu-gorunur', '');
  oge.style.fontStyle = 'italic';
}
function ipucunuKaldir(oge: HTMLElement): void {
  if (!oge.hasAttribute('data-ipucu-gorunur')) return;
  oge.textContent = '';
  oge.removeAttribute('data-ipucu-gorunur');
  oge.style.fontStyle = '';
}

const metinOgesi = (hedef: EventTarget | null) =>
  (hedef as Element | null)?.closest?.<HTMLElement>('[data-metin][contenteditable]') ?? null;

/** Belgedeki işaretli metinleri yazılabilir yapar. Belge yüklenince bir kez çağrılır. */
export function duzenlenebilirYap(belge: Document, d: MetinDuzenleyici): void {
  belge.querySelectorAll<HTMLElement>('[data-metin]').forEach((oge) => {
    const anahtar = oge.getAttribute('data-metin') ?? '';
    if (d.acikMi?.(anahtar) ?? true) {
      yazilabilirYap(oge, anahtar, d);
      ipucunuYaz(oge);
    }
  });
  const bildir = (oge: HTMLElement, bitti: boolean) => {
    const anahtar = oge.getAttribute('data-metin') ?? '';
    d.yaz(anahtar, metniOku(belge, anahtar), bitti);
  };
  const kontrastModu = belge.defaultView?.matchMedia?.('(forced-colors: active)').matches ?? false;
  belge.addEventListener('focusin', (olay) => {
    const oge = metinOgesi(olay.target);
    if (!oge) return;
    ipucunuKaldir(oge);
    oge.style.boxShadow = ODAK_CIZGISI;
    // Yüksek kontrast modunda gölge çizilmez. Orada yazının altı çizilir.
    oge.style.textDecoration = kontrastModu ? 'underline solid 3px' : 'none';
    d.odak(true);
  });
  belge.addEventListener('focusout', (olay) => {
    const oge = metinOgesi(olay.target);
    if (!oge) return;
    oge.style.boxShadow = '';
    oge.style.textDecoration = NOKTALI;
    if (oge.hasAttribute('data-degisti')) {
      oge.removeAttribute('data-degisti');
      bildir(oge, true);
    }
    ipucunuYaz(oge);
    if (!metinOgesi(olay.relatedTarget)) d.odak(false);
  });
  belge.addEventListener('input', (olay) => {
    const oge = metinOgesi(olay.target);
    if (!oge) return;
    oge.setAttribute('data-degisti', '');
    bildir(oge, false);
  });
  belge.addEventListener('keydown', (olay) => {
    const oge = metinOgesi(olay.target);
    if (!oge || olay.isComposing) return;
    if (olay.key === 'Escape') oge.blur();
    if (olay.key === 'Enter' && !paragrafliMi(oge.getAttribute('data-metin') ?? '')) {
      olay.preventDefault();
    }
  });
}
