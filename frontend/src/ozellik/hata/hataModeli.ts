/**
 * Hata ekranlarının saf kuralları. React kullanmaz.
 *
 * Dört ekran vardır:
 * - `yetki-yok` (403): kullanıcının bu sayfaya izni yok.
 * - `bulunamadi` (404): adreste sayfa yok.
 * - `sorun` (500): sunucuda bir sorun oldu.
 * - `cevrimdisi`: cihaz internete bağlı değil.
 */
export type HataTuru = 'yetki-yok' | 'bulunamadi' | 'sorun' | 'cevrimdisi';

/**
 * Adres kimliğinden ve bağlantı durumundan ekranın türünü seçer.
 * Cihaz çevrimdışıysa "sorun" ekranı yerine çevrimdışı ekranı gösterilir.
 * Çünkü sorunun nedeni büyük olasılıkla bağlantıdır.
 */
export function hataTuru(adresKimligi: string, cevrimici: boolean): HataTuru {
  switch (adresKimligi) {
    case 'hata-403':
      return 'yetki-yok';
    case 'hata-500':
      return cevrimici ? 'sorun' : 'cevrimdisi';
    case 'hata-cevrimdisi':
      return 'cevrimdisi';
    default:
      return 'bulunamadi';
  }
}
