/**
 * Listenin arama kutusu. Metin adreste durur. Aramayı sunucu yapar.
 * Kutu ad, telefon, e-posta ve kayıt kodu arar. Kuralı sunucu bilir: `sayfalama.satir_uyar`.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { aramaMetni } from './model';
import { listeyiKoru } from './useGorunum';

export function useListeAramasi(
  adres: string,
  /** Arama değişirken adreste kalan öteki sorgular. Örneğin görevlerin `durum` seçimi. */
  korunan: Record<string, string> = {},
) {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const ara = aramaMetni(arama.ara);

  /** Görünüm ve sıralama adreste kalır. Temizleme filtreyi de siler. */
  function yaz(yeni: string | undefined, filtreyiSil = false) {
    const metin = aramaMetni(yeni);
    void gezin({
      to: adres,
      search: {
        ...korunan,
        ...(metin ? { ara: metin } : {}),
        ...listeyiKoru(filtreyiSil ? { ...arama, filtre: undefined } : arama),
      },
    });
  }

  return {
    ara,
    /** Liste isteğine ve filtre penceresinin sayılarına eklenir. */
    sorgu: ara ? { ara } : {},
    aramaYap: (metin: string) => yaz(metin),
    temizle: () => yaz(undefined, true),
  };
}
