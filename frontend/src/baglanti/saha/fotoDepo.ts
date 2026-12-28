/**
 * Kartvizit fotoğraflarının bu cihazdaki deposu (IndexedDB).
 *
 * - On kişinin yirmi fotoğrafı `localStorage` sınırını aşar. Yazılar orada, fotoğraflar burada durur.
 * - Fotoğraf çekilir çekilmez yazılır. Telefon kamera açıkken sayfayı kapatabilir.
 * - Her fotoğraf sahibinin anahtarını taşır. Çıkışta ve başka biri girince silinir.
 * - Yer yoksa ya da depo kapalıysa fotoğraf sayfa açık kaldıkça bellekte durur. Ekran bunu söyler.
 */
const VERITABANI = 'sp-saha';
const TABLO = 'fotolar';
/** Bu süreden yeni fotoğraf öteki sekmede daha taslağa yazılmamış olabilir. Silinmez. */
const YENI_MS = 60_000;

interface Kayit {
  kimlik: string;
  sahip: string;
  zaman: number;
  tur: string;
  /** Eski Safari sürümleri `Blob` saklayamaz. Baytlar her tarayıcıda saklanır. */
  veri: ArrayBuffer;
}

const bellek = new Map<string, Blob>();
let acilan: Promise<IDBDatabase | null> | null = null;

function ac(): Promise<IDBDatabase | null> {
  if (acilan) return acilan;
  const deneme = new Promise<IDBDatabase | null>((coz) => {
    if (typeof indexedDB === 'undefined') return coz(null);
    try {
      const istek = indexedDB.open(VERITABANI, 1);
      istek.onupgradeneeded = () => istek.result.createObjectStore(TABLO, { keyPath: 'kimlik' });
      istek.onsuccess = () => {
        const vt = istek.result;
        // Telefon uygulamayı arka plana alınca bağlantıyı kapatabilir. Sıradaki iş yeniden açar.
        const birak = () => {
          acilan = null;
        };
        vt.onclose = birak;
        vt.onversionchange = () => {
          vt.close();
          birak();
        };
        coz(vt);
      };
      istek.onerror = () => coz(null);
      istek.onblocked = () => coz(null);
    } catch {
      coz(null);
    }
  }).then((vt) => {
    // Hata geçici olabilir. Sıradaki iş depoyu yeniden açmayı dener.
    if (!vt) acilan = null;
    return vt;
  });
  acilan = deneme;
  return deneme;
}

/** Tabloda tek iş yapar. İş kesinleşince sonucu döner. Yer yoksa ya da depo kapalıysa hata verir. */
async function tabloda<T>(
  kip: IDBTransactionMode,
  is: (tablo: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const vt = await ac();
  if (!vt) throw new Error('Fotoğraf deposu açılmadı.');
  return new Promise((coz, reddet) => {
    const islem = vt.transaction(TABLO, kip);
    const istek = is(islem.objectStore(TABLO));
    const hata = () => reddet(islem.error ?? new Error('Fotoğraf deposu yazmadı.'));
    islem.oncomplete = () => coz(istek.result);
    islem.onabort = hata;
    islem.onerror = hata;
  });
}

/** Fotoğrafı yazar. `false` dönerse fotoğraf yalnız bellektedir, sayfa kapanınca gider. */
export async function fotoYaz(sahip: string, kimlik: string, foto: Blob): Promise<boolean> {
  bellek.set(kimlik, foto);
  try {
    const veri = await foto.arrayBuffer();
    const kayit: Kayit = { kimlik, sahip, zaman: Date.now(), tur: foto.type, veri };
    await tabloda('readwrite', (tablo) => tablo.put(kayit));
    return true;
  } catch {
    return false;
  }
}

/** Fotoğrafı okur. Fotoğraf yoksa `null` döner. Depo o an okunamıyorsa hata verir, fotoğraf duruyor olabilir. */
export async function fotoOku(kimlik: string): Promise<Blob | null> {
  const hazir = bellek.get(kimlik);
  if (hazir) return hazir;
  // Depo bu tarayıcıda hiç yoksa fotoğraf yalnız bellekteydi.
  if (typeof indexedDB === 'undefined') return null;
  const kayit = await tabloda<Kayit | undefined>('readonly', (tablo) => tablo.get(kimlik));
  if (!kayit) return null;
  const foto = new Blob([kayit.veri], { type: kayit.tur });
  bellek.set(kimlik, foto);
  return foto;
}

export async function fotoSil(kimlikler: readonly string[]): Promise<void> {
  for (const kimlik of kimlikler) {
    bellek.delete(kimlik);
    await tabloda('readwrite', (tablo) => tablo.delete(kimlik)).catch(() => undefined);
  }
}

/** Hesap değişince önceki kişinin fotoğrafı bu sekmenin belleğinde kalmaz. */
export const bellegiBosalt = (): void => bellek.clear();

/** Cihazdaki bütün fotoğrafları siler. */
export async function fotolariSil(): Promise<void> {
  bellek.clear();
  await tabloda('readwrite', (tablo) => tablo.clear()).catch(() => undefined);
}

/**
 * Başkasının fotoğraflarını ve hiçbir kayıtta kalmayan eski fotoğrafları siler.
 * `gerekli` bütün sekmelerin taslaklarını sayar. Depo kapandıysa `null` döner ve bir şey silinmez.
 */
export async function fotolariAyikla(
  sahip: string,
  gerekli: () => ReadonlySet<string> | null,
): Promise<void> {
  const hepsi = await tabloda<Kayit[]>('readonly', (tablo) => tablo.getAll()).catch(() => []);
  const eski = Date.now() - YENI_MS;
  const kalacak = gerekli();
  if (!kalacak) return;
  await fotoSil(
    hepsi
      .filter((k) => k.sahip !== sahip || (k.zaman < eski && !kalacak.has(k.kimlik)))
      .map((k) => k.kimlik),
  );
}
