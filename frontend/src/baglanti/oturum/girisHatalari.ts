/**
 * Giriş sırasında çıkan hata kodları.
 *
 * Uyarlayıcı Frappe ya da Keycloak yanıtını bu kodlara çevirir.
 * Giriş ekranı her kod için ne yapılacağını söyleyen bir metin gösterir.
 */
export const GIRIS_HATA_KODLARI = {
  /** E-posta ya da parola yanlış. */
  girisHatali: 'giris-hatali',
  /** Çok sayıda yanlış deneme yapıldı. Sunucu bir süre bekletiyor. */
  cokDeneme: 'cok-deneme',
  /** Giriş kabul edildi ama oturum çerezi gelmedi. */
  oturumAcilamadi: 'oturum-acilamadi',
  /** Keycloak dönüşü doğrulanamadı ya da kullanıcı girişi iptal etti. */
  kimlikDogrulanamadi: 'kimlik-dogrulanamadi',
  /** Kimlik doğru ama hesap Sales Partner'da kayıtlı değil. */
  hesapYok: 'hesap-yok',
} as const;

export type GirisHataKodu = (typeof GIRIS_HATA_KODLARI)[keyof typeof GIRIS_HATA_KODLARI];
