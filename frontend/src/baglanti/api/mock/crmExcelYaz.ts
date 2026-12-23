/**
 * Dışa aktarılan tabloyu Excel dosyasına (.xlsx) çevirir. Dosya tek sayfalıdır.
 *
 * Hücre kuralı CSV dosyasıyla aynıdır. CSV'nin düz sayı yazdığı değer sayı hücresi olur.
 * Öteki bütün değerler metin hücresi olur ve CSV hücresiyle aynı metni taşır. Tarih de metindir.
 * Boş değer boş hücredir. Yazma kitaplığı yalnız Excel dosyası istenince indirilir.
 * Kitaplığın tek iş parçacıklı girişi kullanılır. Bu giriş arka plan işçisi (worker) açmaz.
 */
export type ExcelHucresi = string | number | null;

export async function excelYaz(
  sayfa: string,
  satirlar: readonly (readonly ExcelHucresi[])[],
): Promise<ArrayBuffer> {
  const { default: yaz } = await import('write-excel-file/universal-single-thread');
  const dosya = await yaz(
    satirlar.map((satir) =>
      satir.map((hucre) => {
        if (hucre === null || hucre === '') return null;
        return typeof hucre === 'number'
          ? { value: hucre, type: Number }
          : { value: hucre, type: String };
      }),
    ),
    { sheet: sayfa },
  );
  return dosya.toArrayBuffer();
}
