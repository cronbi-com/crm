import type { Rol } from '@/baglanti/oturum';
import { adresGorunurMu } from '@/ozellik/giris/rolGezinmesi';

/**
 * "Ayarlar" sayfasının bölümleri. Menüde ayarların tek kapısı bu sayfadır.
 * Yeni ayar ekranı yalnız bu listeye eklenir. Menüye ayrı öğe eklenmez.
 * "Hesap bağlantıları" burada yoktur: o ekran kişinin kendi hesabıdır, her rol görür.
 */
export type AyarGrubuKimligi = 'genel' | 'iletisim' | 'kullanicilar';

export interface AyarGrubu {
  kimlik: AyarGrubuKimligi;
  /** Adres tablosundaki kimlikler. */
  ogeler: readonly string[];
}

const YAPAY_ZEKA = 'crm-yapay-zeka';

export const AYAR_GRUPLARI: readonly AyarGrubu[] = [
  {
    kimlik: 'genel',
    ogeler: [
      'crm-teklif-kosullari',
      'crm-urunler',
      'crm-ozel-alanlar',
      'crm-otomatik-kurallar',
      'crm-yardim-kisileri',
      'crm-silinenler',
      YAPAY_ZEKA,
    ],
  },
  { kimlik: 'iletisim', ogeler: ['crm-eposta-ayarlari', 'crm-destek-hazir-yanitlar'] },
  { kimlik: 'kullanicilar', ogeler: ['crm-kullanicilar', 'crm-denetim-kaydi', 'crm-abonelik'] },
];

/** Adres "Ayarlar" sayfasından açılan bir ayar ekranı mı? */
export function ayarSayfasiMi(kimlik: string): boolean {
  return AYAR_GRUPLARI.some((grup) => grup.ogeler.includes(kimlik));
}

/**
 * Kullanıcının açabildiği ayarlar. Boş bölüm listede yer almaz.
 * "Yapay zekâ" rolden gelmez: sunucu kullanıcıyı sistem yöneticisi saydıysa görünür.
 */
export function gorunenAyarGruplari(rol: Rol, yapayZekaAyari: boolean): AyarGrubu[] {
  return AYAR_GRUPLARI.map((grup) => ({
    ...grup,
    ogeler: grup.ogeler.filter((kimlik) =>
      kimlik === YAPAY_ZEKA ? yapayZekaAyari : adresGorunurMu(rol, kimlik),
    ),
  })).filter((grup) => grup.ogeler.length > 0);
}
