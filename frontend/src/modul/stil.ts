/** Modülün kök öğesine eklenen sınıf. Modülün genel stilleri yalnız bu sınıfın içinde geçerlidir. */
export const KOK_SINIFI = 'sp-crm-modulu';

/** Açılır pencerelerin (menü, çekmece, pencere) eklendiği katmanın sınıfı. */
export const KATMAN_SINIFI = 'sp-crm-modulu-katman';

const STIL_OZNITELIGI = 'data-sp-crm-modulu';

export interface StilBaglantisi {
  /** Stil dosyası yüklenince çözülür. Dosya yüklenemezse reddedilir. */
  hazir: Promise<void>;
  kaldir(): void;
}

/**
 * Modülün stil dosyasını belgeye ekler. Modül kaldırılınca stil dosyası da kalkar.
 * Adres verilmezse (geliştirme ve test) stil eklenmez.
 */
export function stiliYukle(belge: Document, adres: string | undefined): StilBaglantisi {
  if (!adres) return { hazir: Promise.resolve(), kaldir: () => undefined };
  const baglanti = belge.createElement('link');
  baglanti.rel = 'stylesheet';
  baglanti.href = adres;
  baglanti.setAttribute(STIL_OZNITELIGI, '');
  let birak: () => void = () => undefined;
  const hazir = new Promise<void>((coz, reddet) => {
    birak = coz;
    baglanti.addEventListener('load', () => coz(), { once: true });
    baglanti.addEventListener(
      'error',
      () => reddet(new Error('Satış takibi modülünün stil dosyası yüklenemedi.')),
      { once: true },
    );
  });
  belge.head.append(baglanti);
  return {
    hazir,
    // Dosya yüklenmeden kaldırılırsa bekleyen kurulum askıda kalmaz.
    kaldir: () => {
      baglanti.remove();
      birak();
    },
  };
}
