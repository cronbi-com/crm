/**
 * Kaydırma payı: klavyeyle odaklanan öğe kabuğun çubuklarının altında kalmaz.
 *
 * Kabuğun yapışık çubukları `data-kabuk-cubugu="ust"` ya da `"alt"` taşır.
 * Tarayıcı odaklanan öğeyi ekrana getirirken bu çubukları bilmez.
 * Öğe yukarıdan gelirse üst çubuğun altında, aşağıdan gelirse alt sekmelerin arkasında kalır.
 * Bu modül çubukları ölçer ve kapladıkları yeri belgenin köküne `scroll-padding` olarak yazar.
 * Payın yazıldığı tek yer burasıdır. Ölçü gerçek çubuktan gelir, sabit sayı yazılmaz.
 *
 * Pay kalıcı değildir. Yalnız odaklanan öğe ekrana getirilirken yazılıdır (`odakModu.ts`).
 * Çubuğun içindeki denetim odak alırken pay hiç yazılmaz.
 * Kalıcı pay çubuğun içindeki denetimi bozar: denetim payın içinde durur, tarayıcı onu dışarı
 * taşımak için sayfayı kaydırır ama çubuk sayfayla gelir. Sayfa her odakta zıplar.
 *
 * Çubuk yoksa köke dokunulmaz. Modül panelin belgesinde çalışırken orada bizim çubuğumuz yoktur.
 */
export const CUBUK = '[data-kabuk-cubugu]';

/** Bu modülün köke yazdığı belgeler. Yalnız kendi yazdığımız pay kaldırılır. */
const yazilanlar = new WeakSet<Document>();

export interface CubukPaylari {
  /** Üstte yapışan çubukların kapladığı yer, piksel. */
  ust: number;
  /** Altta sabit duran çubukların kapladığı yer, piksel. */
  alt: number;
  /** Belgede kabuk çubuğu var mı? */
  cubukVar: boolean;
}

/** Çubukların kapladığı yeri ölçer. Akışta duran (yapışmayan) çubuk yer tutmaz. */
export function cubukPaylari(belge: Document, ekranYuksekligi: number): CubukPaylari {
  const cubuklar = Array.from(belge.querySelectorAll(CUBUK));
  let ust = 0;
  let alt = 0;
  for (const cubuk of cubuklar) {
    const konum = getComputedStyle(cubuk).position;
    if (konum !== 'sticky' && konum !== 'fixed') continue;
    const kutu = cubuk.getBoundingClientRect();
    if (kutu.height === 0) continue;
    if (cubuk.getAttribute('data-kabuk-cubugu') === 'alt') {
      // Alt eylem çubuğu sekmelerin üstüne yapışır. Pay en üstteki çubuğun başına kadardır.
      const altiGorunur = kutu.bottom <= ekranYuksekligi;
      const kaplanan = ekranYuksekligi - kutu.top;
      alt = Math.max(alt, altiGorunur ? kaplanan : Math.min(kutu.height, kaplanan));
    } else {
      ust = Math.max(ust, kutu.height);
    }
  }
  return { ust: Math.round(ust), alt: Math.round(alt), cubukVar: cubuklar.length > 0 };
}

/** Çubukların kapladığı yeri belgenin köküne yazar. Dönüş ölçülen paydır. */
export function kaydirmaPayiniYaz(belge: Document, ekranYuksekligi: number): CubukPaylari {
  const paylar = cubukPaylari(belge, ekranYuksekligi);
  const stil = belge.documentElement.style;
  if (paylar.cubukVar) {
    stil.scrollPaddingTop = `${paylar.ust}px`;
    stil.scrollPaddingBottom = `${paylar.alt}px`;
    yazilanlar.add(belge);
  } else {
    kaydirmaPayiniKaldir(belge);
  }
  return paylar;
}

/** Bu modülün köke yazdığı payı kaldırır. Başkasının yazdığı paya dokunmaz. */
export function kaydirmaPayiniKaldir(belge: Document): void {
  if (!yazilanlar.has(belge)) return;
  const stil = belge.documentElement.style;
  stil.scrollPaddingTop = '';
  stil.scrollPaddingBottom = '';
  yazilanlar.delete(belge);
}

/** Odak çizgisi ve çevresindeki küçük boşluk için bırakılan yer, piksel. */
const CIZGI_PAYI = 12;
/** Uzun bölgenin başı bu kadar yer görünüyorsa bölge yerinden oynatılmaz, piksel. */
const GORUNEN_BAS = 44;

/**
 * Bileşik antd denetimlerinin kabukları. Odak içteki girdidedir, çizgi kabuğun altındadır.
 * `odak.css` aynı listeyi kullanır. İki listenin aynı kaldığını test denetler.
 */
export const CIZGI_KABUKLARI = [
  '.ant-input-affix-wrapper',
  '.ant-input-number',
  '.ant-input-number-affix-wrapper',
  '.ant-picker',
  '.ant-select',
  '.ant-mentions',
  '.ant-checkbox-wrapper',
  '.ant-radio-wrapper',
  '.ant-radio-button-wrapper',
] as const;
const KABUK = CIZGI_KABUKLARI.join(',');

/** Odak çizgisinin altına çizildiği öğe: en dıştaki kabuk ya da öğenin kendisi. */
export function cizgiSahibi(hedef: Element): Element {
  let sahip = hedef;
  for (
    let kabuk = hedef.parentElement?.closest(KABUK);
    kabuk;
    kabuk = kabuk.parentElement?.closest(KABUK)
  ) {
    sahip = kabuk;
  }
  return sahip;
}

/**
 * Klavyeyle odaklanan öğeyi ekrana getirir.
 * Sığan öğe en yakın kenara gelir. Zaten görünen öğe yerinden oynamaz.
 * Çizgi öğenin kabuğundaysa kabuk da ekrana gelir. Yoksa çizgi ekranın dışında kalırdı.
 * Görünen alandan uzun bölge başından getirilir: odak çizgisi bölgenin başındadır.
 * Tarayıcılar uzun öğede farklı davranır. Chromium en yakın kenarı seçer ve
 * bölgenin başı üst çubuğun altında kalır.
 */
export function odaktaGetir(hedef: Element, ekranYuksekligi: number): void {
  if (typeof hedef.scrollIntoView !== 'function') return;
  // Çubuğun içindeki denetim kaydırılmaz. Çubuk yapışıktır, içindeki öğe zaten ekrandadır.
  if (hedef.closest(CUBUK)) return;
  const belge = hedef.ownerDocument;
  const { ust, alt } = cubukPaylari(belge, ekranYuksekligi);
  const kutu = hedef.getBoundingClientRect();
  const gorunen = ekranYuksekligi - ust - alt;
  if (kutu.height + CIZGI_PAYI <= gorunen) {
    hedef.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const sahip = cizgiSahibi(hedef);
    if (sahip !== hedef) sahip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return;
  }
  const basGorunur =
    kutu.top - CIZGI_PAYI >= ust && kutu.top + GORUNEN_BAS <= ekranYuksekligi - alt;
  if (!basGorunur) hedef.scrollIntoView({ block: 'start', inline: 'nearest' });
}
