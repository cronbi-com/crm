import type { ComponentType } from 'react';

export type SayfaYukleyici = () => Promise<{ default: ComponentType<{ adresKimligi: string }> }>;

/**
 * Adres kimliği -> ekranın kodunu indiren işlev. Her ekran ayrı parçadır (chunk).
 * Aynı işlev ikinci kez çağrılınca dosya yeniden inmez.
 */
export const SAYFA_YUKLEYICILERI: Readonly<Record<string, SayfaYukleyici>> = {
  'crm-adaylar': () => import('./adaylar/AdayListesi'),
  'crm-aday-yeni': () => import('./adaylar/YeniAdaySayfasi'),
  'crm-hizli-kayit': () => import('./saha/HizliKayitSayfasi'),
  'crm-aday': () => import('./adaylar/AdaySayfasi'),
  'crm-firsatlar': () => import('./firsatlar/FirsatlarSayfasi'),
  'crm-firsat-yeni': () => import('./firsatlar/YeniFirsatSayfasi'),
  'crm-firsat': () => import('./firsatlar/FirsatSayfasi'),
  'crm-kisiler': () => import('./kisiler/KisiListesi'),
  'crm-kisi-yeni': () => import('./kisiler/YeniKisiSayfasi'),
  'crm-kisi': () => import('./kisiler/KisiSayfasi'),
  'crm-kurumlar': () => import('./kurumlar/KurumListesi'),
  'crm-kurum-yeni': () => import('./kurumlar/YeniKurumSayfasi'),
  'crm-kurum': () => import('./kurumlar/KurumSayfasi'),
  'crm-mukerrerler': () => import('./mukerrerler/MukerrerlerSayfasi'),
  'crm-teklif-yeni': () => import('./teklifler/YeniTeklifSayfasi'),
  'crm-teklif': () => import('./teklifler/TeklifSayfasi'),
  // Düzenleme ve kopyalama aynı formu kullanır. Hangi işin yapılacağını adres belirler.
  'crm-teklif-duzenle': () => import('./teklifler/TeklifDuzenleSayfasi'),
  'crm-teklif-kopyala': () => import('./teklifler/TeklifDuzenleSayfasi'),
  'crm-eposta-aday': () => import('./eposta/EpostaSayfasi'),
  'crm-eposta-firsat': () => import('./eposta/EpostaSayfasi'),
  'crm-eposta-teklif': () => import('./eposta/EpostaSayfasi'),
  'crm-eposta-ayarlari': () => import('./eposta/EpostaAyarSayfasi'),
  'crm-ayarlar': () => import('./ayarlar/AyarlarSayfasi'),
  'crm-teklif-kosullari': () => import('./ayarlar/TeklifKosullariSayfasi'),
  'crm-otomatik-kurallar': () => import('./ayarlar/OtomatikKurallarSayfasi'),
  'crm-yardim-kisileri': () => import('./ayarlar/YardimKisileriSayfasi'),
  'crm-ozel-alanlar': () => import('./ayarlar/OzelAlanlarSayfasi'),
  'crm-urunler': () => import('./ayarlar/UrunlerSayfasi'),
  'crm-kullanicilar': () => import('./ayarlar/KullanicilarSayfasi'),
  'crm-silinenler': () => import('./ayarlar/SilinenKayitlarSayfasi'),
  'crm-denetim-kaydi': () => import('./ayarlar/DenetimKaydiSayfasi'),
  'crm-abonelik': () => import('./ayarlar/AbonelikSayfasi'),
  'crm-baglantilar': () => import('./ayarlar/BaglantilarSayfasi'),
  'crm-baglanti-ornek-onay': () => import('./ayarlar/OrnekBaglantiOnaySayfasi'),
  'crm-yapay-zeka': () => import('./yapay-zeka/YapayZekaSayfasi'),
  'crm-aday-ice-aktar': () => import('./adaylar/IceAktarSayfasi'),
  // Kişi ve kurum içe aktarma aynı sayfayı kullanır. Kayıt türünü adres belirler.
  'crm-kisi-ice-aktar': () => import('./adaylar/IceAktarSayfasi'),
  'crm-kurum-ice-aktar': () => import('./adaylar/IceAktarSayfasi'),
  'crm-ara': () => import('./arama/AramaSayfasi'),
  'crm-raporlar': () => import('./raporlar/RaporSayfasi'),
  'crm-gorevler': () => import('./gorevler/GorevlerSayfasi'),
  'crm-bildirimler': () => import('./bildirimler/BildirimlerSayfasi'),
  'crm-destek': () => import('./destek/TaleplerSayfasi'),
  'crm-destek-yeni': () => import('./destek/YeniTalepSayfasi'),
  'crm-destek-talep': () => import('./destek/TalepSayfasi'),
  'crm-destek-rapor': () => import('./destek/DestekRaporSayfasi'),
  'crm-destek-hazir-yanitlar': () => import('./destek/HazirYanitlarSayfasi'),
};
