/**
 * Metni panoya yazan işlev. Metin söz olarak verilir, çünkü bağlantıyı önce sunucu oluşturabilir.
 * Testler sahte pano verir.
 */
export type PanoyaYaz = (metin: Promise<string>) => Promise<void>;

/**
 * Tarayıcının panosu. Safari panoya yalnız dokunma anında yazdırır.
 * Bu yüzden yazma hemen başlar ve metin söz olarak verilir. Sunucunun cevabı sonra gelir.
 */
export function tarayiciPanosu(metin: Promise<string>): Promise<void> {
  const pano = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (!pano) return Promise.reject(new Error('Pano kullanılamıyor.'));
  if (typeof ClipboardItem !== 'undefined' && typeof pano.write === 'function') {
    const icerik = metin.then((m) => new Blob([m], { type: 'text/plain' }));
    return pano.write([new ClipboardItem({ 'text/plain': icerik })]);
  }
  return metin.then((m) => pano.writeText(m));
}
