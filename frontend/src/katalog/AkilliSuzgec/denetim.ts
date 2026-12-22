/**
 * Akıllı süzgecin saf yardımcıları. React kullanmaz, birim testiyle denetlenir.
 *
 * Sunucu cümleyi adres süzgecine çevirir. Ön yüz sunucuya körü körüne güvenmez.
 * Dönen anahtarlar ekranın izin verdiği anahtarlarla yeniden denetlenir.
 * Ekranın kendi doğrulayıcısı değeri kabul etmezse değer atılır.
 */

/** Anlaşılan tek bir değer. Ekranda kaldırılabilir bir etiket olur. */
export interface AkilliSuzgecParcasi {
  anahtar: string;
  deger: string;
  /** Kısa etiket yazısı. Örneğin "Durum: Pasif". */
  etiket: string;
}

/** Sunucunun çözüm sonucu. Sözleşme C4 ile aynı biçimdedir. */
export interface AkilliSuzgecSonucu {
  arama: Record<string, string>;
  parcalar: AkilliSuzgecParcasi[];
  aciklama: string;
  anlasilmayan: string[];
  /** `ornek-kural`, `kural` ya da `model`. Örnek kuralsa ekranda "Örnek" yazar. */
  uretim: string;
}

/** Ekranın adres doğrulayıcısı. Bilmediği ya da yanlış değeri atar. */
export type AramaDogrulayici = (arama: Record<string, unknown>) => Record<string, unknown>;

export interface DenetlenmisSonuc {
  /** Adrese yazılacak, denetimden geçen değerler. */
  arama: Record<string, string>;
  /** Denetimden geçen değerlerin etiketleri. */
  parcalar: AkilliSuzgecParcasi[];
  /** Sunucunun döndürdüğü ama ekranın kabul etmediği değerlerin etiketleri. */
  atilanlar: string[];
}

function metinMi(deger: unknown): string | undefined {
  if (typeof deger === 'string') return deger;
  if (typeof deger === 'number' && Number.isFinite(deger)) return String(deger);
  return undefined;
}

/**
 * Sunucunun döndürdüğü süzgeci ekranın kurallarıyla denetler.
 * Örnek: izinli anahtarlar `tur` ve `durum` ise `ay=2026-10` atılır.
 */
export function sonucuDenetle(
  sonuc: Pick<AkilliSuzgecSonucu, 'arama' | 'parcalar'>,
  izinliAnahtarlar: readonly string[],
  dogrula?: AramaDogrulayici,
): DenetlenmisSonuc {
  const aday: Record<string, string> = {};
  for (const [anahtar, deger] of Object.entries(sonuc.arama)) {
    if (izinliAnahtarlar.includes(anahtar) && typeof deger === 'string' && deger.length > 0) {
      aday[anahtar] = deger;
    }
  }
  const dogrulanan = dogrula ? dogrula(aday) : aday;
  const arama: Record<string, string> = {};
  for (const [anahtar, deger] of Object.entries(aday)) {
    if (metinMi(dogrulanan[anahtar]) === deger) arama[anahtar] = deger;
  }

  const etiketi = (anahtar: string, deger: string) =>
    sonuc.parcalar.find((p) => p.anahtar === anahtar && p.deger === deger)?.etiket ??
    `${anahtar}: ${deger}`;

  return {
    arama,
    parcalar: Object.entries(arama).map(([anahtar, deger]) => ({
      anahtar,
      deger,
      etiket: etiketi(anahtar, deger),
    })),
    atilanlar: Object.entries(sonuc.arama)
      .filter(([anahtar]) => arama[anahtar] === undefined)
      .map(([anahtar, deger]) => etiketi(anahtar, deger)),
  };
}

/** Adresteki süzgeç değerlerini metin olarak okur. Yalnız izinli anahtarlar alınır. */
export function mevcutSuzgec(
  mevcut: Record<string, unknown>,
  izinliAnahtarlar: readonly string[],
): Record<string, string> {
  const sonuc: Record<string, string> = {};
  for (const anahtar of izinliAnahtarlar) {
    const deger = metinMi(mevcut[anahtar]);
    if (deger !== undefined && deger.length > 0) sonuc[anahtar] = deger;
  }
  return sonuc;
}

/** Adreste hâlâ duran parçalar. Geri düğmesi süzgeci geri alınca parça kaybolur. */
export function adrestekiParcalar(
  parcalar: readonly AkilliSuzgecParcasi[],
  mevcut: Record<string, string>,
): AkilliSuzgecParcasi[] {
  return parcalar.filter((p) => mevcut[p.anahtar] === p.deger);
}

/** Yazılan metne uyan önerileri döner. Metin boşsa bütün öneriler döner. */
export function uyanOneriler(oneriler: readonly string[], metin: string): string[] {
  const aranan = metin.trim().toLocaleLowerCase('tr');
  if (!aranan) return [...oneriler];
  return oneriler.filter((o) => o.toLocaleLowerCase('tr').includes(aranan));
}
