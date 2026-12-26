/**
 * Tarayıcının anlık bildirim yetenekleri. Ekran bu dosyadaki kapıdan geçer, testler kapıyı taklit eder.
 *
 * Servis çalışanı `anlik-servis.js` dosyasıdır. Kapsamı boş bir klasördür: hiçbir sayfayı denetlemez.
 * Bu yüzden `navigator.serviceWorker.ready` kullanılmaz. O söz bu kapsamda hiç çözülmez.
 */

export interface CihazBilgisi {
  adres: string;
  acik_anahtar: string;
  gizli: string;
  cihaz_adi: string;
}

/**
 * - `var`: bildirim açılabilir.
 * - `ana-ekran`: iPhone ve iPad. Site önce ana ekrana eklenmelidir.
 * - `yok`: tarayıcı anlık bildirimi bilmiyor.
 */
export type BildirimDestegi = 'var' | 'ana-ekran' | 'yok';

/** Kullanıcı izin vermedi. Tarayıcı bir daha sormaz, izin ayarlardan açılır. */
export class IzinVerilmedi extends Error {}

export interface AnlikTarayici {
  destek(): BildirimDestegi;
  /** İzin daha önce reddedildi mi? */
  engelli(): boolean;
  /** Bu tarayıcının kayıtlı cihaz kodu. Bildirim bu tarayıcıda kapalıysa `null`. */
  kod(): Promise<string | null>;
  /** İzin ister ve cihazın bilgisini verir. Yalnız düğmeye basınca çağrılır. */
  ac(anahtar: string, kok: string): Promise<CihazBilgisi>;
  /** İzin ve kayıt zaten varsa cihazın bilgisini verir. Kullanıcıya hiçbir şey sormaz. */
  yenile(anahtar: string, kok: string): Promise<CihazBilgisi | null>;
  kapat(): Promise<void>;
}

const TABAN = import.meta.env.BASE_URL;
/** Panele gömülü derlemenin tabanı "./" olur. Dosya o zaman modülün kendi klasöründedir. */
const KLASOR = new URL(
  TABAN,
  TABAN.startsWith('.') ? import.meta.url : globalThis.location?.origin || import.meta.url,
);
const KAPSAM = new URL('anlik-bildirim/', KLASOR).href;

function dosyaAdresi(kok: string): string {
  const adres = new URL('anlik-servis.js', KLASOR);
  adres.searchParams.set('kok', kok);
  return adres.href;
}

export function bayta(metin: string): Uint8Array<ArrayBuffer> {
  const duz = atob(metin.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(duz, (harf) => harf.charCodeAt(0));
}

function metne(deger: ArrayBuffer | null): string {
  const duz = String.fromCharCode(...new Uint8Array(deger ?? new ArrayBuffer(0)));
  return btoa(duz).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Backend cihazı adresin SHA-256 özetiyle tanır. Adresin kendisi hiçbir yanıtta dönmez. */
export async function cihazKodu(adres: string): Promise<string> {
  const ozet = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(adres));
  return Array.from(new Uint8Array(ozet), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Listede yazan ad. Yalnız kullanıcının cihazını tanıması içindir, davranışı belirlemez. */
export function cihazAdi(kimlik: string): string {
  const cihaz = /iPhone/.test(kimlik)
    ? 'iPhone'
    : /iPad/.test(kimlik)
      ? 'iPad'
      : /Android/.test(kimlik)
        ? 'Android'
        : /Windows/.test(kimlik)
          ? 'Windows bilgisayar'
          : /Mac OS/.test(kimlik)
            ? 'Mac'
            : /Linux/.test(kimlik)
              ? 'Linux bilgisayar'
              : 'Cihaz';
  const tarayici = /Edg/.test(kimlik)
    ? 'Edge'
    : /SamsungBrowser/.test(kimlik)
      ? 'Samsung Internet'
      : /Firefox|FxiOS/.test(kimlik)
        ? 'Firefox'
        : /Chrome|CriOS/.test(kimlik)
          ? 'Chrome'
          : /Safari/.test(kimlik)
            ? 'Safari'
            : null;
  return tarayici ? `${cihaz}, ${tarayici}` : cihaz;
}

function bilgi(abonelik: PushSubscription): CihazBilgisi {
  return {
    adres: abonelik.endpoint,
    acik_anahtar: metne(abonelik.getKey('p256dh')),
    gizli: metne(abonelik.getKey('auth')),
    cihaz_adi: cihazAdi(navigator.userAgent),
  };
}

function calisincayaKadar(kayit: ServiceWorkerRegistration): Promise<void> {
  const calisan = kayit.installing ?? kayit.waiting;
  if (kayit.active || !calisan) return Promise.resolve();
  return new Promise((coz, reddet) => {
    calisan.addEventListener('statechange', () => {
      if (calisan.state === 'activated') coz();
      else if (calisan.state === 'redundant') reddet(new Error('Servis çalışanı kurulamadı.'));
    });
  });
}

const destekli = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function abonelikBul(): Promise<PushSubscription | null> {
  if (!destekli()) return null;
  const kayit = await navigator.serviceWorker.getRegistration(KAPSAM);
  // Kapsamı daha geniş başka bir servis çalışanı dönebilir. Onun aboneliği bizim değildir.
  return kayit?.scope === KAPSAM ? kayit.pushManager.getSubscription() : null;
}

async function abone(anahtar: string, kok: string): Promise<CihazBilgisi> {
  const kayit = await navigator.serviceWorker.register(dosyaAdresi(kok), { scope: KAPSAM });
  await calisincayaKadar(kayit);
  const eski = await kayit.pushManager.getSubscription();
  if (eski) {
    // Backend'in anahtarı değiştiyse eski abonelik çalışmaz.
    if (metne(eski.options.applicationServerKey) === anahtar) return bilgi(eski);
    await eski.unsubscribe();
  }
  return bilgi(
    await kayit.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: bayta(anahtar),
    }),
  );
}

export const gercekTarayici: AnlikTarayici = {
  destek() {
    if (destekli()) return 'var';
    // Bu özellik yalnız iPhone ve iPad'de vardır. `false` değeri sitenin tarayıcı sekmesinde açıldığını söyler.
    const sekmede = (navigator as { standalone?: boolean }).standalone === false;
    return sekmede && 'serviceWorker' in navigator ? 'ana-ekran' : 'yok';
  },
  engelli: () => destekli() && Notification.permission === 'denied',
  async kod() {
    const abonelik = await abonelikBul();
    return abonelik && Notification.permission === 'granted' ? cihazKodu(abonelik.endpoint) : null;
  },
  async ac(anahtar, kok) {
    // İzin sorusu ilk iştir. Safari, düğmeye basıştan sonra beklenirse soruyu açmaz.
    if ((await Notification.requestPermission()) !== 'granted') throw new IzinVerilmedi();
    return abone(anahtar, kok);
  },
  async yenile(anahtar, kok) {
    if (!destekli() || Notification.permission !== 'granted') return null;
    return (await abonelikBul()) ? abone(anahtar, kok) : null;
  },
  async kapat() {
    await (await abonelikBul())?.unsubscribe();
  },
};
