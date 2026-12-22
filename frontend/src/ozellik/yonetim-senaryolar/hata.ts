import { ApiHatasi } from '@/baglanti/api';

/** Ekranın bir hatayı nasıl göstereceği. */
export type HataTuru = 'yasak' | 'bulunamadi' | 'diger';

/** Sorgu hatasını ekran durumuna çevirir. 403 yasak, 404 bulunamadı olur. */
export function hataTuru(hata: unknown): HataTuru {
  if (hata instanceof ApiHatasi) {
    if (hata.durum === 403) return 'yasak';
    if (hata.durum === 404) return 'bulunamadi';
  }
  return 'diger';
}

/** Sunucunun mesajı varsa onu döner. */
export function hataMesaji(hata: unknown): string | undefined {
  return hata instanceof ApiHatasi ? hata.mesaj : undefined;
}
