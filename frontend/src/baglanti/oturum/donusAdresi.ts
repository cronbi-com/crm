/**
 * Dönüş adresi.
 *
 * Oturum kapanınca kullanıcı giriş sayfasına gider. Giriş bitince kaldığı sayfaya döner.
 * Uyarlayıcı, oturumun kapandığını gördüğü sayfayı burada saklar.
 * Giriş sayfası adresi bir kez okur ve siler.
 *
 * Yalnız aynı sitedeki yollar kabul edilir. Böylece giriş sayfası kullanıcıyı
 * başka bir siteye göndermez.
 */

/** Giriş sayfasının yolu. Keycloak dönüş adresi de bu yoldur. */
export const GIRIS_YOLU = '/giris';

export const DONUS_ADRESI_ANAHTARI = 'sp-donus-adresi';

function depo(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Değer aynı sitede güvenli bir yolsa yolu, değilse `null` döndürür. */
export function guvenliDonusAdresi(deger: unknown): string | null {
  if (typeof deger !== 'string') return null;
  if (!deger.startsWith('/') || deger.startsWith('//') || deger.startsWith('/\\')) return null;
  if (Array.from(deger).some((harf) => harf.charCodeAt(0) < 32)) return null;
  let cozulen: URL;
  try {
    cozulen = new URL(deger, 'https://ayni-site.invalid');
  } catch {
    return null;
  }
  if (cozulen.origin !== 'https://ayni-site.invalid') return null;
  if (cozulen.pathname === GIRIS_YOLU) return null;
  return deger;
}

/** Oturum kapanınca açık olan sayfayı saklar. Güvenli olmayan adres saklanmaz. */
export function donusAdresiniKaydet(adres: string): void {
  const guvenli = guvenliDonusAdresi(adres);
  if (!guvenli) return;
  try {
    depo()?.setItem(DONUS_ADRESI_ANAHTARI, guvenli);
  } catch {
    // Depo kapalıysa dönüş adresi saklanmaz. Giriş sonrası ana sayfa açılır.
  }
}

/** Saklanan adresi silmeden okur. */
export function donusAdresiniOku(): string | null {
  try {
    return guvenliDonusAdresi(depo()?.getItem(DONUS_ADRESI_ANAHTARI) ?? null);
  } catch {
    return null;
  }
}

/** Saklanan adresi bir kez okur ve siler. */
export function donusAdresiniAl(): string | null {
  const d = depo();
  if (!d) return null;
  try {
    const deger = d.getItem(DONUS_ADRESI_ANAHTARI);
    d.removeItem(DONUS_ADRESI_ANAHTARI);
    return guvenliDonusAdresi(deger);
  } catch {
    return null;
  }
}

export const OTURUM_GORULDU_ANAHTARI = 'sp-oturum-goruldu';

/** Bu sekmede açık bir oturum görüldü. Sonra 401 gelirse oturum kapanmış demektir. */
export function oturumGorulduIsaretle(): void {
  try {
    depo()?.setItem(OTURUM_GORULDU_ANAHTARI, '1');
  } catch {
    // Depo kapalıysa işaret konmaz.
  }
}

/** Bu sekmede daha önce açık oturum görüldü mü? İlk ziyarette yanlış olur. */
export function oturumGorulduMu(): boolean {
  try {
    return depo()?.getItem(OTURUM_GORULDU_ANAHTARI) === '1';
  } catch {
    return false;
  }
}
