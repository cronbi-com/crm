/** Kartvizit fotoğrafını cihazda küçültür. Büyük fotoğraf zayıf bağlantıda gitmez. */

/** Uzun kenar bu kadar piksel olur. Kartvizitin yazısı bu boyda okunur. */
const UZUN_KENAR = 1400;
const NITELIK = 0.72;

async function resmiAc(dosya: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      // Telefon fotoğrafı yan kaydedebilir. Yön bilgisi okunur ve fotoğraf dik durur.
      return await createImageBitmap(dosya, { imageOrientation: 'from-image' });
    } catch {
      // Eski tarayıcı bu biçimi açamayabilir. Aşağıdaki yol denenir.
    }
  }
  const adres = URL.createObjectURL(dosya);
  try {
    const resim = new Image();
    resim.src = adres;
    await resim.decode();
    return resim;
  } finally {
    URL.revokeObjectURL(adres);
  }
}

export function olcekle(en: number, boy: number): { en: number; boy: number } {
  const oran = Math.min(1, UZUN_KENAR / Math.max(en, boy));
  return { en: Math.max(1, Math.round(en * oran)), boy: Math.max(1, Math.round(boy * oran)) };
}

/** Küçültülmüş JPEG'i döner. Dosya resim değilse hata verir. */
export async function fotografiKucult(dosya: File): Promise<Blob> {
  const resim = await resmiAc(dosya);
  const { en, boy } = olcekle(resim.width, resim.height);
  const tuval = document.createElement('canvas');
  tuval.width = en;
  tuval.height = boy;
  const kalem = tuval.getContext('2d');
  if (!kalem) throw new Error('Tarayıcı fotoğrafı çizemedi.');
  kalem.drawImage(resim, 0, 0, en, boy);
  if ('close' in resim) resim.close();
  return new Promise((coz, reddet) => {
    tuval.toBlob(
      (foto) => (foto ? coz(foto) : reddet(new Error('Tarayıcı fotoğrafı yazamadı.'))),
      'image/jpeg',
      NITELIK,
    );
  });
}
