/**
 * Excel dosyasını (.xlsx) satır listesine çevirir.
 *
 * Bu dosya yalnız çeviri yapar. Satırı doğrulamaz, başlığı tanımaz ve kural uygulamaz.
 * Doğrulamayı ve benzer kayıt aramasını sunucu yapar. Yalnız ilk sayfa okunur.
 * Okuma kitaplığı yalnız kullanıcı Excel dosyası seçince indirilir. Ana pakete girmez.
 * Kitaplığın tek iş parçacıklı girişi kullanılır. Bu giriş arka plan işçisi (worker) açmaz.
 */

type Hucre = string | number | boolean | Date | null | undefined;

const ikiHane = (sayi: number) => String(sayi).padStart(2, '0');

/** Hücrenin değerini metne çevirir. Boş hücre boş metindir. Tarih yıl-ay-gün yazılır. */
export function hucreMetni(deger: Hucre): string {
  if (deger === null || deger === undefined) return '';
  if (deger instanceof Date) {
    // Kitaplık tarihi evrensel saatle verir. Bu yüzden gün evrensel saatten okunur.
    return `${deger.getUTCFullYear()}-${ikiHane(deger.getUTCMonth() + 1)}-${ikiHane(deger.getUTCDate())}`;
  }
  return String(deger).trim();
}

/** Dosyanın adı Excel dosyası adı mı? Eski `.xls` dosyası okunamaz. */
export function excelDosyasiMi(ad: string): boolean {
  return /\.xlsx$/i.test(ad);
}

export function eskiExcelDosyasiMi(ad: string): boolean {
  return /\.xls$/i.test(ad);
}

/** İlk sayfanın satırlarını verir. Her hücre metindir. Dosya okunamazsa hata fırlar. */
export async function excelSatirlari(dosya: Blob): Promise<string[][]> {
  const { readSheet } = await import('read-excel-file/universal-single-thread');
  const satirlar = await readSheet(await dosya.arrayBuffer());
  return satirlar.map((satir) => satir.map(hucreMetni));
}
