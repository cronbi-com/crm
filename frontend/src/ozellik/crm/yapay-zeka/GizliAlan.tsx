import { forwardRef, useImperativeHandle, useRef } from 'react';
import stiller from './YapayZeka.module.css';

export interface GizliAlanOzellikleri {
  kimlik: string;
  /** Yardım ve hata metinlerinin kimlikleri. Ekran okuyucu alanla birlikte okur. */
  aciklayanlar: string;
  gecersiz: boolean;
  devreDisi: boolean;
}

/** Kutudaki değerin durumu. Değerin kendisi dışarı verilmez. */
export type GizliAlanDurumu = 'bos' | 'gecersiz' | 'tamam';

/** Sunucunun kuralı: değer boşluksuzdur ve 8 ile 500 harf arasındadır. */
const EN_AZ = 8;
const EN_COK = 500;

export interface GizliAlanBaglantisi {
  /** Değeri dışarı vermeden denetler. Baştaki ve sondaki boşluk sayılmaz. */
  durum: () => GizliAlanDurumu;
  /**
   * Yazılan değeri verir ve alanı hemen boşaltır. Değer yalnız çağıranın yerel değişkeninde kalır.
   * Baştaki ve sondaki boşluk atılır. Alan boşsa boş metin döner.
   */
  degeriAlVeSil: () => string;
  /** Alanı boşaltır. Çekmece kapanırken çağrılır. */
  sil: () => void;
  odakla: () => void;
}

/**
 * Anahtarın değerinin yazıldığı alan.
 *
 * Alan parola türündedir: yazılan harfler görünmez. Değeri gösteren bir düğme yoktur.
 * Alan denetimsizdir: değer React durumuna hiç yazılmaz, yalnız tarayıcının giriş kutusunda durur.
 * Form gönderilince kutu boşaltılır. Değer tarayıcı deposuna, adrese ve günlüğe yazılmaz.
 * `autocomplete="new-password"` tarayıcıya şunu söyler: bu kutuya kayıtlı giriş parolasını yazma.
 * Parola yöneticileri için "yok say" işaretleri de vardır.
 */
export const GizliAlan = forwardRef<GizliAlanBaglantisi, GizliAlanOzellikleri>(function GizliAlan(
  { kimlik, aciklayanlar, gecersiz, devreDisi },
  disBaglanti,
) {
  const kutu = useRef<HTMLInputElement>(null);
  useImperativeHandle(
    disBaglanti,
    () => ({
      durum: () => {
        const yazilan = (kutu.current?.value ?? '').trim();
        if (yazilan.length === 0) return 'bos';
        const uygun = !/\s/.test(yazilan) && yazilan.length >= EN_AZ && yazilan.length <= EN_COK;
        return uygun ? 'tamam' : 'gecersiz';
      },
      degeriAlVeSil: () => {
        const oge = kutu.current;
        if (!oge) return '';
        const deger = oge.value.trim();
        oge.value = '';
        return deger;
      },
      sil: () => {
        if (kutu.current) kutu.current.value = '';
      },
      odakla: () => kutu.current?.focus(),
    }),
    [],
  );
  return (
    <input
      ref={kutu}
      id={kimlik}
      type="password"
      // Alanın adı "password" değildir. Tarayıcı bunu giriş parolası sanıp kaydetmeyi önermesin.
      name="yz-deger"
      className={stiller.gizliAlan}
      autoComplete="new-password"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      data-1p-ignore=""
      data-lpignore="true"
      data-form-type="other"
      aria-required="true"
      aria-invalid={gecersiz || undefined}
      aria-describedby={aciklayanlar}
      disabled={devreDisi}
    />
  );
});
