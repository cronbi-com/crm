/** Kullanıcının az önce işlem yaptığı satır. Yenilenen listede olmasa da yerinde durur. */
export interface TutulanSatir<T> {
  satir: T;
  /** Satırın işlem anındaki sırası. */
  sira: number;
}

/**
 * İşlem yapılan satırları yenilenen listede eski yerinde tutar.
 * Böylece biten görevin satırı kaybolmaz, liste kaymaz ve klavye odağı aynı satırda kalır.
 */
export function yerindeTut<T>(
  liste: readonly T[],
  tutulanlar: readonly TutulanSatir<T>[],
  kimlik: (satir: T) => string,
): T[] {
  const tutulanKodlar = new Set(tutulanlar.map((x) => kimlik(x.satir)));
  const sonuc = liste.filter((satir) => !tutulanKodlar.has(kimlik(satir)));
  for (const { satir, sira } of [...tutulanlar].sort((x, y) => x.sira - y.sira)) {
    sonuc.splice(Math.min(sira, sonuc.length), 0, satir);
  }
  return sonuc;
}
