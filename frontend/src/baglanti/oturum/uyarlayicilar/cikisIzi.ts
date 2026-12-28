/**
 * Başlamış ama bittiği görülmemiş çıkışın izi.
 *
 * Tarayıcı çıkış sırasında sunucunun adresine gider. İnternet o anda koparsa kişi giriş sayfasına kendisi döner.
 * İz durdukça ekran "çıkış tamamlanmadı" der. İzde bilet, ad ve e-posta yoktur.
 * Hesap işaretini sunucu verir. İşaret yalnız "aynı hesap mı?" sorusuna cevap verir.
 */
export interface CikisIzi {
  /** Çıkmak isteyen kişinin hesabı. */
  kendi?: string;
  /** Sunucunun son bildirdiği açık hesap. */
  acik?: string;
  /** Sayfa yenilense de ekranda kalan durum. Yoksa çıkış yarımdır. */
  durum?: 'baska-hesap' | 'acik-hesap' | 'izinsiz-hesap' | 'sunucuda-acik';
}
const DURUMLAR = new Set<unknown>(['baska-hesap', 'acik-hesap', 'izinsiz-hesap', 'sunucuda-acik']);
const IZ = 'sp-cikis-suruyor';
/** Kişi bu sekmede hangi hesaptan çıkmayı onayladı? Değer hesabın işaretidir. */
const ONAY = 'sp-cikis-onayi';

function dene<T>(is: () => T, yedek: T): T {
  try {
    return is();
  } catch {
    // Tarayıcı deposu kapalıysa iz tutulmaz.
    return yedek;
  }
}

export const cikisIzi = {
  koy: (iz: CikisIzi = {}) =>
    dene(
      () => window.localStorage.setItem(IZ, Object.keys(iz).length > 0 ? JSON.stringify(iz) : '1'),
      undefined,
    ),
  /** İz yoksa ya da okunamazsa boş döner. */
  oku: (): CikisIzi =>
    dene(() => {
      const ham = JSON.parse(window.localStorage.getItem(IZ) ?? '{}') as Record<string, unknown>;
      const iz: CikisIzi = {};
      if (typeof ham.kendi === 'string') iz.kendi = ham.kendi;
      if (typeof ham.acik === 'string') iz.acik = ham.acik;
      if (DURUMLAR.has(ham.durum)) iz.durum = ham.durum as CikisIzi['durum'];
      return iz;
    }, {}),
  varMi: () => dene(() => window.localStorage.getItem(IZ) !== null, false),
  /** İz ve onay birlikte silinir. Eski onay sonraki çıkışta başka bir hesabı kapatmasın. */
  sil: () => {
    dene(() => window.localStorage.removeItem(IZ), undefined);
    dene(() => window.sessionStorage.removeItem(ONAY), undefined);
  },
  onayla: (hesap: string) => dene(() => window.sessionStorage.setItem(ONAY, hesap), undefined),
  /** Onayı bir kez okur ve siler. */
  onayiAl: () =>
    dene(() => {
      const hesap = window.sessionStorage.getItem(ONAY);
      window.sessionStorage.removeItem(ONAY);
      return hesap;
    }, null),
};
