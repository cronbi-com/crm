/**
 * Yetkiler sorgusunun TanStack Query anahtarı.
 *
 * İzinler role göre değişir. Bu yüzden rol de anahtardadır.
 * Rol değişince eski izinler kullanılmaz.
 */
export function yetkiAnahtari(ekran: string, rol: string | null) {
  return ['yetkiler', ekran, rol] as const;
}
