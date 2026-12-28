/** E-postanın düz metnindeki bağlantı bu sayfayı açar. Sunucunun alan adı e-postada böylece yazmaz. */
const GECIS_YOLU = '/gecis';
const KISA_YONTEM_YOLU = '/islem/';
const YONTEM_YOLU = '/api/method/frappe.';

/**
 * Geçiş bağlantısının sunucudaki adresi. Yalnız `sunucu` ile aynı kökteki adres döner, yoksa `null` döner.
 * Parola anahtarı `#` işaretinden sonraya geçer. Tarayıcı o bölümü hiçbir sunucuya göndermez.
 */
export function gecisHedefi(yol: string, parca: string, sunucu: string): string | null {
  if (!yol.endsWith(GECIS_YOLU) || sunucu === '') {
    return null;
  }
  let hedefYolu = parca.replace(/^#/, '');
  if (!hedefYolu.startsWith('/')) {
    return null;
  }
  if (hedefYolu.startsWith(KISA_YONTEM_YOLU)) {
    hedefYolu = YONTEM_YOLU + hedefYolu.slice(KISA_YONTEM_YOLU.length);
  }
  if (hedefYolu.startsWith('/update-password?')) {
    // Projenin kodu gizli değildir. Sunucu logoyu bu kodla seçer, bu yüzden kod `?` bölümünde kalır.
    const sorgu = new URLSearchParams(hedefYolu.slice(hedefYolu.indexOf('?') + 1));
    const proje = sorgu.get('proje');
    sorgu.delete('proje');
    hedefYolu = `/update-password${proje === null ? '' : `?proje=${encodeURIComponent(proje)}`}#${sorgu.toString()}`;
  }
  try {
    const hedef = new URL(hedefYolu, sunucu);
    return hedef.origin === new URL(sunucu).origin ? hedef.href : null;
  } catch {
    return null;
  }
}
