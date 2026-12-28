import type { TFunction } from 'i18next';
import { OturumHatasi, OTURUM_HATA_KODLARI } from '@/baglanti/oturum';
import { guvenliDonusAdresi } from '@/baglanti/oturum/donusAdresi';
import { GIRIS_HATA_KODLARI } from '@/baglanti/oturum/girisHatalari';

/**
 * Giriş ekranının saf kuralları. React kullanmaz. Birim testleri bu dosyayı sınar.
 */

/** Girişten sonra açılan sayfa: menünün ilk öğesi olan Dashboard. */
export const ACILIS_YOLU = '/dashboard';

/**
 * Girişten sonra açılacak adresi seçer.
 * Sıra şöyledir: adresteki `?donus=`, oturum kapanınca saklanan adres, açılış sayfası.
 * Dönüş adresi kök adresse kullanıcı belli bir sayfa istememiştir. O zaman açılış sayfası açılır.
 * Başka siteye giden adres kabul edilmez.
 */
export function hedefAdresiSec(aramaDonusu: unknown, kaydedilen: string | null): string {
  const secilen = guvenliDonusAdresi(aramaDonusu) ?? guvenliDonusAdresi(kaydedilen);
  return !secilen || secilen === '/' ? ACILIS_YOLU : secilen;
}

/** Yarım kalan çıkış neden tamamlanamadı? Kişi aynı ekranda kalır ve yeniden dener. */
export function tamamlamaHataMetni(hata: unknown, t: TFunction): string | null {
  if (!hata) return null;
  return hata instanceof OturumHatasi && hata.kod === OTURUM_HATA_KODLARI.baglantiYok
    ? t('giris:tamamlama.baglantiYok')
    : t('giris:tamamlama.sunucuHatasi');
}

/** Çıkışın neden olmadığını anlatır. Yanıt gelmediyse hesabın açık olduğu kesin değildir. */
export function cikisHataMetni(hata: unknown, t: TFunction): string | null {
  if (!hata) return null;
  switch (hata instanceof OturumHatasi ? hata.kod : null) {
    case OTURUM_HATA_KODLARI.baglantiYok:
      return t('giris:acikOturum.cikisHatasi');
    case OTURUM_HATA_KODLARI.sonucBelirsiz:
      return t('giris:acikOturum.cikisBelirsiz');
    default:
      return t('giris:acikOturum.cikisSunucuHatasi');
  }
}

/**
 * Hatayı kullanıcının ne yapacağını söyleyen Türkçe metne çevirir.
 * Sunucunun ham iletisi gösterilmez. Hata yoksa `null` döner.
 */
export function hataMetni(hata: unknown, t: TFunction): string | null {
  if (!hata) return null;
  const kod = hata instanceof OturumHatasi ? hata.kod : null;
  switch (kod) {
    case GIRIS_HATA_KODLARI.girisHatali:
      return t('giris:hata.girisHatali');
    case GIRIS_HATA_KODLARI.cokDeneme:
      return t('giris:hata.cokDeneme');
    case GIRIS_HATA_KODLARI.oturumAcilamadi:
      return t('giris:hata.oturumAcilamadi');
    case GIRIS_HATA_KODLARI.kimlikDogrulanamadi:
      return t('giris:hata.kimlikDogrulanamadi');
    case GIRIS_HATA_KODLARI.hesapYok:
      return t('giris:hata.hesapYok');
    case OTURUM_HATA_KODLARI.baglantiYok:
      return t('giris:hata.baglantiYok');
    case OTURUM_HATA_KODLARI.sunucuHatasi:
    case OTURUM_HATA_KODLARI.gecersizYanit:
      return t('giris:hata.sunucuHatasi');
    case OTURUM_HATA_KODLARI.hazirDegil:
      return t('giris:hata.hazirDegil');
    default:
      return t('giris:hata.bilinmeyen');
  }
}
