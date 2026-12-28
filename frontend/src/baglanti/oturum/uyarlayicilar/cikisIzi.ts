/**
 * Başlamış ama bittiği görülmemiş çıkışın izi.
 *
 * Tarayıcı çıkış sırasında sunucunun adresine gider. İnternet o anda koparsa kişi giriş sayfasına kendisi döner.
 * İz durdukça ekran "çıkış tamamlanmadı" der. İzde kişisel bilgi ve bilet yoktur.
 */
const IZ = 'sp-cikis-suruyor';
/** Kişi bu sekmede "çıkışı tamamlayın" düğmesine bastı. */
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
  koy: () => dene(() => window.localStorage.setItem(IZ, '1'), undefined),
  varMi: () => dene(() => window.localStorage.getItem(IZ) !== null, false),
  /** İz ve onay birlikte silinir. Eski onay sonraki çıkışta başka bir hesabı kapatmasın. */
  sil: () => {
    dene(() => window.localStorage.removeItem(IZ), undefined);
    dene(() => window.sessionStorage.removeItem(ONAY), undefined);
  },
  onayla: () => dene(() => window.sessionStorage.setItem(ONAY, '1'), undefined),
  /** Onayı bir kez okur ve siler. */
  onayiAl: () =>
    dene(() => {
      const var_ = window.sessionStorage.getItem(ONAY) !== null;
      window.sessionStorage.removeItem(ONAY);
      return var_;
    }, false),
};
