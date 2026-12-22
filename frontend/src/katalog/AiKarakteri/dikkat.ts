import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import { hareket as hareketTokenlari } from '@/tasarim/tokenlar';

/**
 * AI karakterinin dikkat hareketleri.
 * - yakin: yüz büyür, bekler, küçülür.
 * - dalga: sarı halkalar dışa yayılıp kaybolur.
 * - kalp: daire iki kez kalp gibi atar.
 * - titre: daire kısa süre sağa sola titrer.
 */
export type DikkatHareketi = 'yakin' | 'dalga' | 'kalp' | 'titre';

/**
 * Karakterin hareket biçimi.
 * - "kendiliginden": büyük karakter. Sayfa açıldıktan sonraki 5 saniyede en çok üç kez
 *   kendiliğinden hareket eder. Sonra dinlenir. Üzerine gelince ya da klavye odağı gelince yeniden bir kez hareket eder.
 * - "etkilesimle": küçük karakter. Hiç kendiliğinden hareket etmez.
 *   Yalnız düğmenin üzerine gelince ya da düğme klavyeyle odaktayken canlanır.
 */
export type DikkatBicimi = 'kendiliginden' | 'etkilesimle';

const HAREKETLER: readonly DikkatHareketi[] = ['yakin', 'dalga', 'kalp', 'titre'];

/**
 * Bir sayfa görüntülemesinde kendiliğinden oynayan en çok dikkat hareketi sayısı.
 * Sayfa görüntülemesi belgenin bir kez yüklenmesidir. Uygulama içi ekran geçişi sayacı sıfırlamaz.
 */
export const KENDILIGINDEN_HAREKET_SINIRI = 3;

/**
 * Kendiliğinden hareketin süresi, milisaniye. Süre sayfa yüklenmeye başlayınca başlar.
 * Bütün kendiliğinden hareketler bu süre içinde başlar ve biter. Sonra karakterler dinlenir.
 * Böylece hareket 5 saniyeyi geçmez (WCAG 2.2.2 Duraklatma, durdurma, gizleme).
 * Sığmayan hareket oynamaz. Örneğin sayfa geç açılırsa üç hareketin yalnız biri oynar.
 */
export const KENDILIGINDEN_SURE_SINIRI = 5000;

/** İlk hareketten önceki bekleme, milisaniye. Her seferinde bu aralıkta rastgele seçilir. */
const ILK_ARA = { en_az: 300, en_cok: 700 } as const;
/** İki dikkat hareketi arasındaki bekleme, milisaniye. Her seferinde bu aralıkta rastgele seçilir. */
const ARA = { en_az: 250, en_cok: 600 } as const;
/** Yakın durma süresi, milisaniye. Her seferinde bu aralıkta rastgele seçilir. */
const YAKIN = { en_az: 500, en_cok: 1000 } as const;
/**
 * Hareketlerin süresi, milisaniye. CSS'teki animasyon süreleri de aynı tokendan türer.
 * Dalga iki halkadır. İkinci halka bir adım geç başlar. Bu yüzden süresi bir adım uzundur.
 */
const ADIM = hareketTokenlari.sure.uzunAcilis;
const SURE: Record<Exclude<DikkatHareketi, 'yakin'>, number> = {
  dalga: ADIM * 4,
  kalp: ADIM * 3,
  titre: ADIM * 1.5,
};
/** Yakınlaşmadan sonra yüz eski boyuta bu sürede döner. CSS'teki kapanış süresiyle aynıdır. */
const YAKIN_DONUS = hareketTokenlari.sure.ortaKapanis;

function rastgele(aralik: { en_az: number; en_cok: number }): number {
  return aralik.en_az + Math.random() * (aralik.en_cok - aralik.en_az);
}

interface SecilenHareket {
  hareket: DikkatHareketi;
  /** Hareketin oynama süresi. Bu süre bitince `data-hareket` kalkar. */
  sure: number;
  /** Ekrandaki toplam süre. Yakınlaşmada geri dönüş de buna eklenir. */
  toplam: number;
}

/**
 * Rastgele bir dikkat hareketi seçer. `kalan` verilirse yalnız bu süreye sığan hareket seçilir.
 * Hiçbir hareket sığmıyorsa `null` döner.
 */
function rastgeleHareket(kalan = Number.POSITIVE_INFINITY): SecilenHareket | null {
  const adaylar = HAREKETLER.filter((h) =>
    h === 'yakin' ? YAKIN.en_az + YAKIN_DONUS <= kalan : SURE[h] <= kalan,
  );
  const hareket = adaylar[Math.floor(Math.random() * adaylar.length)];
  if (!hareket) return null;
  if (hareket !== 'yakin') return { hareket, sure: SURE[hareket], toplam: SURE[hareket] };
  const sure = Math.min(rastgele(YAKIN), kalan - YAKIN_DONUS);
  return { hareket, sure, toplam: sure + YAKIN_DONUS };
}

/** Kendiliğinden hareket için kalan süre, milisaniye. Sayfa yüklenmeye başlayınca sayılır. */
function kalanSure(): number {
  const simdi = typeof performance !== 'undefined' ? performance.now() : 0;
  return KENDILIGINDEN_SURE_SINIRI - simdi;
}

function azHareketMi(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface Uye {
  oge: () => Element | null;
  oynat: (hareket: DikkatHareketi, sure: number) => void;
}

/*
 * Kendiliğinden hareket eden karakterler tek bir zamanlayıcıyı paylaşır.
 * Her seferinde görünen karakterlerden yalnız biri hareket eder.
 * Sayfada toplam hareket sayısı sınırlıdır. Sınır dolunca zamanlayıcı durur ve karakterler dinlenir.
 */
const uyeler = new Set<Uye>();
let zamanlayici: ReturnType<typeof setTimeout> | null = null;
let kalanHareket = KENDILIGINDEN_HAREKET_SINIRI;

/*
 * Dinlenme durumu. Son kendiliğinden hareket bitince doğru olur.
 * Dinlenen büyük karakterin sürekli küçük hareketleri de durur.
 */
let dinleniyor = false;
const dinleyiciler = new Set<() => void>();
/** Süre dolunca karakterleri dinlendiren zamanlayıcı. İlk abone gelince kurulur. */
let sinirZamanlayici: ReturnType<typeof setTimeout> | null = null;

function dinlenmeyeAbone(dinleyici: () => void): () => void {
  dinleyiciler.add(dinleyici);
  if (!dinleniyor && !sinirZamanlayici) {
    sinirZamanlayici = setTimeout(dinlen, Math.max(0, kalanSure()));
  }
  return () => dinleyiciler.delete(dinleyici);
}

/** Süre dolduysa karakter dinlenir. Sonradan açılan ekrandaki karakter de baştan dinlenir. */
function dinlenmeDurumu(): boolean {
  return dinleniyor || kalanSure() <= 0;
}

function dinlen(): void {
  if (zamanlayici) {
    clearTimeout(zamanlayici);
    zamanlayici = null;
  }
  if (dinleniyor) return;
  dinleniyor = true;
  kalanHareket = 0;
  for (const dinleyici of dinleyiciler) dinleyici();
}

function gorunurMu(oge: Element): boolean {
  if (!oge.isConnected) return false;
  const kutu = oge.getBoundingClientRect();
  if (kutu.width === 0 || kutu.height === 0) return false;
  return (
    kutu.bottom > 0 &&
    kutu.right > 0 &&
    kutu.top < window.innerHeight &&
    kutu.left < window.innerWidth
  );
}

function planla(bekleme: number): void {
  if (zamanlayici) clearTimeout(zamanlayici);
  zamanlayici = setTimeout(sec, bekleme);
}

function sec(): void {
  zamanlayici = null;
  if (uyeler.size === 0 || kalanHareket <= 0 || dinleniyor) return;
  const secilen = rastgeleHareket(kalanSure());
  if (!secilen) {
    // Kalan süreye hiçbir hareket sığmıyor. Karakterler hemen dinlenir.
    dinlen();
    return;
  }
  const adaylar = [...uyeler].filter((uye) => {
    const oge = uye.oge();
    return oge ? gorunurMu(oge) : false;
  });
  const uye = adaylar[Math.floor(Math.random() * adaylar.length)];
  if (!uye) {
    // Görünen karakter yoksa hak harcanmaz. Süre dolmadıysa biraz sonra yeniden bakılır.
    planla(rastgele(ARA));
    return;
  }
  kalanHareket -= 1;
  uye.oynat(secilen.hareket, secilen.sure);
  const bekleme = secilen.toplam + rastgele(ARA);
  if (kalanHareket > 0 && rastgeleHareket(kalanSure() - bekleme)) {
    planla(bekleme);
    return;
  }
  // Son hareket bitince karakterler dinlenir. Zamanlayıcı bir daha kurulmaz.
  zamanlayici = setTimeout(dinlen, secilen.toplam);
}

function uyeOl(uye: Uye): () => void {
  uyeler.add(uye);
  if (!zamanlayici && kalanHareket > 0 && !dinlenmeDurumu()) planla(rastgele(ILK_ARA));
  return () => {
    uyeler.delete(uye);
    if (uyeler.size === 0 && zamanlayici && kalanHareket > 0) {
      clearTimeout(zamanlayici);
      zamanlayici = null;
    }
  };
}

/**
 * Karakterin üzerine gelinen ya da odak alan öğesi: karakteri taşıyan düğme ya da bağlantı.
 * Yalnız sekmeyle gelinen öğeler sayılır. `tabindex="-1"` taşıyan kaplar sayılmaz.
 * Örneğin çekmece ve ana içerik alanı böyle kaplardır. Kap yoksa karakterin kendisidir.
 */
function etkilesimOgesi(oge: Element): Element {
  return oge.closest('button, a[href], [tabindex]:not([tabindex="-1"])') ?? oge;
}

export interface DikkatDurumu {
  /** Şu an oynayan dikkat hareketi. Hareket yoksa `null`. */
  hareket: DikkatHareketi | null;
  /** Doğruysa karakter dinleniyor. Sürekli küçük hareketler de durur. */
  dinlenik: boolean;
}

/**
 * Karakterin dikkat hareketini ve dinlenme durumunu döner.
 *
 * Büyük karakter ("kendiliginden") yalnız sayfa açıldıktan sonraki 5 saniyede kendiliğinden hareket eder.
 * Bu sürede en çok üç hareket oynar. Sonra dinlenir.
 * Üzerine gelince ya da klavye odağı gelince bir kez yeniden hareket eder.
 * Küçük karakter ("etkilesimle") hiç kendiliğinden hareket etmez.
 * Az hareket tercihinde ya da `etkin` yanlışsa hiç hareket oynatılmaz.
 */
export function useDikkatHareketi(
  ref: RefObject<Element | null>,
  etkin: boolean,
  bicim: DikkatBicimi = 'kendiliginden',
): DikkatDurumu {
  const [hareket, hareketAyarla] = useState<DikkatHareketi | null>(null);
  const sayfaDinleniyor = useSyncExternalStore(dinlenmeyeAbone, dinlenmeDurumu, dinlenmeDurumu);
  const kendiliginden = etkin && bicim === 'kendiliginden';
  /*
   * Az hareket tercihinde karakter baştan dinlenir.
   * Kullanıcı tercihi sonradan değiştirse de sürekli küçük hareketler kendiliğinden başlamaz.
   */
  const azHareket = azHareketMi();

  useEffect(() => {
    if (!kendiliginden || azHareketMi()) return undefined;
    const oge = ref.current;
    if (!oge) return undefined;
    let bitis: ReturnType<typeof setTimeout> | undefined;
    let oynuyor = false;
    const oynat = (yeni: DikkatHareketi, sure: number) => {
      oynuyor = true;
      hareketAyarla(yeni);
      clearTimeout(bitis);
      bitis = setTimeout(() => {
        oynuyor = false;
        hareketAyarla(null);
      }, sure);
    };
    const ayril = uyeOl({ oge: () => ref.current, oynat });

    /*
     * Kullanıcı üzerine gelince ya da klavyeyle odaklanınca karakter bir kez hareket eder.
     * Bu hareket sayfa sınırından düşmez. Kullanıcı başlattığı için kendiliğinden sayılmaz.
     * Parmakla dokunma bu hareketi başlatmaz. Dokunma zaten düğmeye basmaktır.
     * Bir hareket sürerken yenisi başlamaz. Böylece imleç gidip gelse de karakter sakin kalır.
     */
    const tetik = etkilesimOgesi(oge);
    const bir = () => {
      const secilen = rastgeleHareket();
      if (oynuyor || azHareketMi() || !secilen) return;
      oynat(secilen.hareket, secilen.sure);
    };
    const uzerineGeldi = (olay: Event) => {
      if ((olay as PointerEvent).pointerType !== 'touch') bir();
    };
    // Yalnız karakteri taşıyan öğenin kendisi odak alınca hareket olur. İçteki başka öğe sayılmaz.
    const odaklandi = (olay: Event) => {
      if (olay.target === tetik && tetik.matches(':focus-visible')) bir();
    };
    tetik.addEventListener('pointerenter', uzerineGeldi);
    tetik.addEventListener('focusin', odaklandi);
    return () => {
      ayril();
      clearTimeout(bitis);
      tetik.removeEventListener('pointerenter', uzerineGeldi);
      tetik.removeEventListener('focusin', odaklandi);
    };
  }, [kendiliginden, ref]);

  return {
    // Dikkat kapanınca yarım kalan hareket de biter. Yüz büyük kalmaz.
    hareket: kendiliginden ? hareket : null,
    // Kendiliğinden hareket etmeyen karakter hep dinlenir. Etkileşimle canlanır.
    dinlenik: !kendiliginden || azHareket || sayfaDinleniyor,
  };
}
