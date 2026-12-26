import { useState } from 'react';

/** Kişinin kapattığı menü grupları. Yalnız grup adları saklanır. Kayıt bilgisi saklanmaz. */
const ANAHTAR = 'sp-menu-kapali-gruplar';

function oku(): readonly string[] {
  try {
    const ham: unknown = JSON.parse(window.localStorage.getItem(ANAHTAR) ?? '[]');
    return Array.isArray(ham) ? ham.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Tarayıcı saklamaya izin vermezse seçim yalnız bu sayfada geçerli olur. */
function yaz(gruplar: readonly string[]): void {
  try {
    window.localStorage.setItem(ANAHTAR, JSON.stringify(gruplar));
  } catch {
    // Saklama kapalıdır. Gruplar ekranda yine açılıp kapanır.
  }
}

export interface MenuGruplari {
  acikMi: (grup: string) => boolean;
  degistir: (grup: string) => void;
}

/**
 * Sol menünün açık ve kapalı grupları. Seçim tarayıcıda hatırlanır.
 * Açık sayfanın grubu her zaman açık gelir. Kişi bu grubu yine de kapatabilir.
 * Başka bir gruptaki sayfa açılınca o grup açılır.
 */
export function useMenuGruplari(etkinGrup: string | null): MenuGruplari {
  const [kapalilar, setKapalilar] = useState(oku);
  /** Açık sayfanın grubunu kişi bu gruptayken kapattı mı? Grup değişince unutulur. */
  const [etkinKapali, setEtkinKapali] = useState(false);
  const [sonEtkin, setSonEtkin] = useState(etkinGrup);
  if (sonEtkin !== etkinGrup) {
    setSonEtkin(etkinGrup);
    setEtkinKapali(false);
  }

  const acikMi = (grup: string) => (grup === etkinGrup ? !etkinKapali : !kapalilar.includes(grup));

  function degistir(grup: string) {
    const kapanacak = acikMi(grup);
    if (grup === etkinGrup) setEtkinKapali(kapanacak);
    const digerleri = kapalilar.filter((g) => g !== grup);
    const yeni = kapanacak ? [...digerleri, grup] : digerleri;
    setKapalilar(yeni);
    yaz(yeni);
  }

  return { acikMi, degistir };
}
