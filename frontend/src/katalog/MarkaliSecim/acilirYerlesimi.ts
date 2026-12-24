import { useCallback, useEffect, useState } from 'react';
import { dokunma } from '@/tasarim/tokenlar';

/**
 * Açılan seçim listesinin yeri ve boyu.
 *
 * Küçük ekranda liste kendi kutusunu örtmemeli ve ekrandan taşmamalı. antd listenin boyunu sabit
 * tutar (256 piksel) ve yer yoksa listeyi kutunun üstüne bindirir. 320 × 480 pikselde yapışık
 * çubukların arasında bu kadar yer yoktur.
 *
 * Burada boş yer ölçülür:
 * 1. Önce yapışık çubukların arasındaki bant denenir. Liste çubukları örtmez.
 * 2. Bantta dört seçeneklik yer yoksa ekranın tamamı kullanılır. Liste o zaman bir çubuğun üstüne
 *    açılabilir ama ekrandan taşmaz ve kutuyu yine örtmez. Kullanıcı böylece daha çok seçenek görür.
 * 3. Liste, yerin çok olduğu yöne açılır ve boyu o yere sığar. Fazla seçenek listenin içinde kayar.
 * 4. Liste kayıyorsa son görünen seçenek yarım çizilir. Böylece listenin devam ettiği görünür.
 *
 * Ölçü gerçek listeden gelir, varsayımdan gelmez:
 * - Liste açılmadan önce boy tahmin edilir: seçenek sayısı × dokunma alanı. Dokunma alanı
 *   ekrandaki CSS değişkeninden okunur. Parmakla kullanılan ekranda 48, farede 44 pikseldir.
 * - Liste açılınca gerçek içerik yüksekliği ve gerçek satır boyu okunur ve boy düzeltilir.
 * - Seçenekler sonradan gelirse, süzülürse, pencere boyu değişirse ya da sayfa kayarsa liste
 *   açıkken yeniden ölçülür.
 */
export type AcilirYonu = 'bottomLeft' | 'topLeft';

export interface AcilirYerlesimi {
  placement: AcilirYonu;
  /** Seçeneklerin kaydığı alanın yüksekliği, CSS piksel. antd `listHeight` değeridir. */
  listHeight: number;
}

/** antd listesinin varsayılan en büyük yüksekliği. Geniş ekranda değişmez. */
export const EN_BUYUK_LISTE = 256;
/** Kutunun kenarı ile liste arasındaki boşluk ve listenin kendi dolgusu, CSS piksel. */
const KUTU_ARALIGI = 4;
const LISTE_DOLGUSU = 8;
/** Liste ile ekranın ya da çubuğun kenarı arasında kalan pay. */
const KENAR_PAYI = 4;
const CERCEVE = KUTU_ARALIGI + LISTE_DOLGUSU + KENAR_PAYI;
/** Bantta en az bu kadar seçenek sığmalı. Sığmazsa ekranın tamamı kullanılır. */
const EN_AZ_SECENEK = 4;

export interface YerlesimGirdisi {
  /** Seçim kutusunun ekrandaki üst ve alt kenarı. */
  kutu: { ust: number; alt: number };
  /** Yapışık çubukların arasındaki boş bant. */
  bant: { ust: number; alt: number };
  /** Ekranın görünen yüksekliği. Klavye açıksa klavyenin üstünde kalan alan. */
  ekranYuksekligi: number;
  /**
   * Seçeneklerin toplam yüksekliği. Bilinmiyorsa `null` olur: seçenekler henüz gelmemiştir.
   * Liste o zaman yerin izin verdiği boyu alır. Tek satıra kilitlenmez.
   */
  icerikYuksekligi: number | null;
  /** Bir seçeneğin gerçek yüksekliği. Yarım satır bu boya göre hesaplanır. */
  satirYuksekligi: number;
}

function sigdir(yer: number, istenen: number, satir: number): number {
  const kullanilir = yer - CERCEVE;
  if (kullanilir >= istenen) return istenen;
  // Liste kayacak. Son görünen seçenek yarım kalsın diye boy "tam sayı + yarım" satıra yuvarlanır.
  const sigan = Math.floor(kullanilir / satir - 0.5) + 0.5;
  return Math.max(satir, Math.min(istenen, sigan * satir));
}

/** Boş yere göre listenin yönünü ve boyunu hesaplar. Yan etkisi yoktur. */
export function acilirYerlesimiHesapla(girdi: YerlesimGirdisi): AcilirYerlesimi {
  const { kutu, bant, ekranYuksekligi, icerikYuksekligi } = girdi;
  const satir = Math.max(1, girdi.satirYuksekligi);
  const istenen =
    icerikYuksekligi === null ? EN_BUYUK_LISTE : Math.min(EN_BUYUK_LISTE, icerikYuksekligi);
  const enAz = Math.min(EN_AZ_SECENEK * satir, istenen) + CERCEVE;
  let ust = kutu.ust - bant.ust;
  let alt = bant.alt - kutu.alt;
  if (Math.max(ust, alt) < enAz) {
    ust = kutu.ust;
    alt = ekranYuksekligi - kutu.alt;
  }
  // Aşağıda yer varsa liste aşağı açılır. Yoksa yerin çok olduğu yöne açılır.
  const asagi = alt >= istenen + CERCEVE || alt >= ust;
  return {
    placement: asagi ? 'bottomLeft' : 'topLeft',
    listHeight: sigdir(asagi ? alt : ust, istenen, satir),
  };
}

interface SecenekBenzeri {
  options?: readonly unknown[];
}

/**
 * Listede kaç satır çizileceğini sayar. Grup başlığı da bir satırdır.
 * Seçenek verilmediyse ya da liste boşsa `null` döner: sayı bilinmez.
 * Boş liste sonradan dolabilir. Bu yüzden sıfır ya da bir satır varsayılmaz.
 */
export function secenekSayisiniSay(secenekler: readonly unknown[] | undefined): number | null {
  if (!secenekler || secenekler.length === 0) return null;
  let sayi = 0;
  for (const secenek of secenekler) {
    sayi += 1;
    const alt = (secenek as SecenekBenzeri | null)?.options;
    if (Array.isArray(alt)) sayi += alt.length;
  }
  return sayi;
}

/**
 * Kabuğun yapışık çubukları `data-kabuk-cubugu="ust"` ya da `"alt"` taşır.
 * Bant bu çubukların arasında kalan yerdir. Çubuk yoksa bant ekranın tamamıdır.
 * Kutu bir çekmecenin ya da pencerenin içindeyse çubuklar perdenin arkasındadır ve sayılmaz.
 */
function bantiOlc(kutu: Element, ekranYuksekligi: number): { ust: number; alt: number } {
  let ust = 0;
  let alt = ekranYuksekligi;
  if (kutu.closest('.ant-drawer, .ant-modal')) return { ust, alt };
  for (const cubuk of Array.from(document.querySelectorAll('[data-kabuk-cubugu]'))) {
    const konum = getComputedStyle(cubuk).position;
    if (konum !== 'sticky' && konum !== 'fixed') continue;
    const k = cubuk.getBoundingClientRect();
    if (k.height === 0) continue;
    if (cubuk.getAttribute('data-kabuk-cubugu') === 'alt') {
      alt = Math.min(alt, k.top);
    } else if (k.top <= 1) {
      // Yapışık çubuk yalnız ekranın üstüne yapışmışken yer tutar.
      ust = Math.max(ust, k.bottom);
    }
  }
  return { ust, alt };
}

/** Görünen alanın yüksekliği. Ekran klavyesi açıksa klavyenin üstünde kalan alan. */
function gorunenYukseklik(): number {
  return window.visualViewport?.height ?? window.innerHeight;
}

/** Seçim kutusunun dış kutusu. `id` antd'nin giriş alanındadır. */
function kutuyuBul(kutuKimligi: string): Element | null {
  const giris = document.getElementById(kutuKimligi);
  return giris?.closest('.ant-select') ?? giris;
}

/** Açık listenin kayan kabı. Seçenekler bunun içindedir. */
function listeyiBul(kutuKimligi: string): { kap: HTMLElement; liste: HTMLElement } | null {
  const liste = document
    .getElementById(`${kutuKimligi}_list`)
    ?.closest<HTMLElement>('.ant-select-dropdown');
  const kap = liste?.querySelector<HTMLElement>('[class*="-list-holder"]:not([class*="-inner"])');
  return liste && kap ? { kap, liste } : null;
}

/** Ekrandaki dokunma alanı: seçeneğin en az yüksekliği. Kaba işaretçide 48, incede 44 pikseldir. */
function dokunmaAlani(kutu: Element): number {
  const deger = parseFloat(getComputedStyle(kutu).getPropertyValue('--sp-dokunma-alani'));
  return Number.isFinite(deger) && deger > 0 ? deger : dokunma.alanInce;
}

const VARSAYILAN: AcilirYerlesimi = { placement: 'bottomLeft', listHeight: EN_BUYUK_LISTE };

/**
 * Seçim kutusunun açılır listesini boş yere sığdırır.
 * `olc` liste açılmadan hemen önce çağrılır. Dönen değerler antd Select'e verilir.
 * Liste açıkken kanca gerçek listeyi izler ve ölçüyü günceller.
 */
export function useAcilirYerlesimi(
  kutuKimligi: string | undefined,
  acik: boolean,
  secenekSayisi: number | null,
): { yerlesim: AcilirYerlesimi; olc: () => void } {
  const [yerlesim, yerlesimAyarla] = useState<AcilirYerlesimi>(VARSAYILAN);

  const olc = useCallback(() => {
    if (typeof document === 'undefined' || !kutuKimligi) return;
    const kutu = kutuyuBul(kutuKimligi);
    if (!kutu) return;
    const k = kutu.getBoundingClientRect();
    // Ölçülemeyen kutu (örneğin test ortamı) varsayılan yerleşimde kalır.
    if (k.height === 0) return;
    const acikListe = listeyiBul(kutuKimligi);
    const ilkSecenek = acikListe?.kap.querySelector<HTMLElement>('.ant-select-item-option');
    // Açık listede satır boyu ve içerik yüksekliği gerçek öğelerden okunur.
    const satirYuksekligi = ilkSecenek?.offsetHeight || dokunmaAlani(kutu);
    const gercekIcerik = ilkSecenek ? (acikListe?.kap.scrollHeight ?? 0) : 0;
    const icerikYuksekligi =
      gercekIcerik > 0
        ? gercekIcerik
        : secenekSayisi === null
          ? null
          : secenekSayisi * satirYuksekligi;
    const ekranYuksekligi = gorunenYukseklik();
    const yeni = acilirYerlesimiHesapla({
      kutu: { ust: k.top, alt: k.bottom },
      bant: bantiOlc(kutu, ekranYuksekligi),
      ekranYuksekligi,
      icerikYuksekligi,
      satirYuksekligi,
    });
    yerlesimAyarla((onceki) =>
      onceki.placement === yeni.placement && onceki.listHeight === yeni.listHeight ? onceki : yeni,
    );
  }, [kutuKimligi, secenekSayisi]);

  /*
   * Liste açıkken gerçek ölçü izlenir. Liste antd tarafından sonraki bir karede çizilir,
   * bu yüzden kap bulunana kadar kare kare beklenir. Kap bulununca boyu izlenir:
   * seçenekler sonradan gelirse ya da süzülürse içerik değişir ve liste yeniden ölçülür.
   * Pencere boyu, klavye ve sayfanın kayması kutunun yerini değiştirir. Onlar da izlenir.
   */
  useEffect(() => {
    if (!acik || !kutuKimligi || typeof window === 'undefined') return undefined;
    let kare = 0;
    let deneme = 0;
    let gozlemci: ResizeObserver | null = null;
    const listeyiIzle = () => {
      const bulunan = listeyiBul(kutuKimligi);
      const ic = bulunan?.kap.firstElementChild;
      if (!bulunan || !ic) {
        // Liste henüz çizilmedi. En çok yarım saniye beklenir.
        deneme += 1;
        if (deneme < 30) kare = window.requestAnimationFrame(listeyiIzle);
        return;
      }
      olc();
      if (typeof ResizeObserver !== 'undefined') {
        gozlemci = new ResizeObserver(() => olc());
        gozlemci.observe(ic);
      }
    };
    kare = window.requestAnimationFrame(listeyiIzle);
    const kaydi = (olay: Event) => {
      // Listenin kendi içindeki kaydırma kutunun yerini değiştirmez.
      const hedef = olay.target;
      if (hedef instanceof Element && hedef.closest('.ant-select-dropdown')) return;
      olc();
    };
    window.addEventListener('resize', olc);
    window.addEventListener('scroll', kaydi, { capture: true, passive: true });
    window.visualViewport?.addEventListener('resize', olc);
    return () => {
      window.cancelAnimationFrame(kare);
      gozlemci?.disconnect();
      window.removeEventListener('resize', olc);
      window.removeEventListener('scroll', kaydi, { capture: true });
      window.visualViewport?.removeEventListener('resize', olc);
    };
  }, [acik, kutuKimligi, olc]);

  return { yerlesim, olc };
}
