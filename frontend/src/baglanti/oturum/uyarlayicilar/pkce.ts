/**
 * PKCE yardımcıları (RFC 7636).
 *
 * PKCE, yetki kodunun çalınmasına karşı korumadır. Tarayıcı rastgele bir doğrulayıcı üretir.
 * Keycloak'a doğrulayıcının SHA-256 özetini gönderir. Kodu takas eden taraf doğrulayıcının
 * kendisini gösterir. Kod çalınsa bile doğrulayıcı olmadan işe yaramaz.
 */

function base64Url(baytlar: Uint8Array): string {
  let ikili = '';
  for (const bayt of baytlar) ikili += String.fromCharCode(bayt);
  return btoa(ikili).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Tahmin edilemeyen, adreste güvenle taşınan rastgele metin üretir. */
export function rastgeleMetin(baytSayisi = 32): string {
  const baytlar = new Uint8Array(baytSayisi);
  crypto.getRandomValues(baytlar);
  return base64Url(baytlar);
}

/** Doğrulayıcının S256 özetini üretir. */
export async function kodOzeti(dogrulayici: string): Promise<string> {
  const ozet = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dogrulayici));
  return base64Url(new Uint8Array(ozet));
}
