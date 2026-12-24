import { lazy, Suspense, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useIzinler } from './ortak/useIzinler';

type Sayfa = LazyExoticComponent<ComponentType<{ adresKimligi: string }>>;

/**
 * Satış takibi (CRM) özelliğinin girişi. Telefon ve masaüstü kabuğu aynı girişi kullanır.
 * Ekranlar kullanılabilir genişliğe göre uyarlanır. Önce 320 CSS piksel için kurulur.
 * Her ekran ayrı parçadır (chunk) ve yalnız açılınca indirilir.
 * Giriş önce kullanıcının izinlerini sunucudan okur. Ekranlar düğmeleri bu izinlere göre gösterir.
 *
 * BORC(mvp): CRM kayıtlarında AI düğmesi yok. Açıklama ve rapor uçları CRM kayıtlarını tanımıyor.
 * Etki: Kullanıcı bir aday ya da fırsat için "Açıklayın" ve "Rapor oluşturun" eylemini açamaz.
 * Sorumlu: CRM özelliğini sürdüren geliştirici. Kapanma koşulu: `/aciklama` ve `/rapor` uçları
 * `crm-aday`, `crm-firsat`, `crm-kisi` ve `crm-kurum` nesnelerini destekler.
 */
const SAYFALAR: Record<string, Sayfa> = {
  'crm-adaylar': lazy(() => import('./adaylar/AdayListesi')),
  'crm-aday-yeni': lazy(() => import('./adaylar/YeniAdaySayfasi')),
  'crm-aday': lazy(() => import('./adaylar/AdaySayfasi')),
  'crm-firsatlar': lazy(() => import('./firsatlar/FirsatlarSayfasi')),
  'crm-firsat-yeni': lazy(() => import('./firsatlar/YeniFirsatSayfasi')),
  'crm-firsat': lazy(() => import('./firsatlar/FirsatSayfasi')),
  'crm-kisiler': lazy(() => import('./kisiler/KisiListesi')),
  'crm-kisi': lazy(() => import('./kisiler/KisiSayfasi')),
  'crm-kurumlar': lazy(() => import('./kurumlar/KurumListesi')),
  'crm-kurum': lazy(() => import('./kurumlar/KurumSayfasi')),
  'crm-mukerrerler': lazy(() => import('./mukerrerler/MukerrerlerSayfasi')),
  'crm-teklif-yeni': lazy(() => import('./teklifler/YeniTeklifSayfasi')),
  'crm-teklif': lazy(() => import('./teklifler/TeklifSayfasi')),
  'crm-eposta-aday': lazy(() => import('./eposta/EpostaSayfasi')),
  'crm-eposta-firsat': lazy(() => import('./eposta/EpostaSayfasi')),
  'crm-eposta-teklif': lazy(() => import('./eposta/EpostaSayfasi')),
  'crm-eposta-ayarlari': lazy(() => import('./eposta/EpostaAyarSayfasi')),
  'crm-ozel-alanlar': lazy(() => import('./ayarlar/OzelAlanlarSayfasi')),
  'crm-urunler': lazy(() => import('./ayarlar/UrunlerSayfasi')),
  'crm-kullanicilar': lazy(() => import('./ayarlar/KullanicilarSayfasi')),
  'crm-denetim-kaydi': lazy(() => import('./ayarlar/DenetimKaydiSayfasi')),
  'crm-abonelik': lazy(() => import('./ayarlar/AbonelikSayfasi')),
  'crm-baglantilar': lazy(() => import('./ayarlar/BaglantilarSayfasi')),
  'crm-baglanti-ornek-onay': lazy(() => import('./ayarlar/OrnekBaglantiOnaySayfasi')),
  'crm-yapay-zeka': lazy(() => import('./yapay-zeka/YapayZekaSayfasi')),
  'crm-aday-ice-aktar': lazy(() => import('./adaylar/IceAktarSayfasi')),
  // Kişi ve kurum içe aktarma aynı sayfayı kullanır. Kayıt türünü adres belirler.
  'crm-kisi-ice-aktar': lazy(() => import('./adaylar/IceAktarSayfasi')),
  'crm-kurum-ice-aktar': lazy(() => import('./adaylar/IceAktarSayfasi')),
  'crm-ara': lazy(() => import('./arama/AramaSayfasi')),
  'crm-raporlar': lazy(() => import('./raporlar/RaporSayfasi')),
  'crm-gorevler': lazy(() => import('./gorevler/GorevlerSayfasi')),
  'crm-bildirimler': lazy(() => import('./bildirimler/BildirimlerSayfasi')),
  'crm-destek': lazy(() => import('./destek/TaleplerSayfasi')),
  'crm-destek-yeni': lazy(() => import('./destek/YeniTalepSayfasi')),
  'crm-destek-talep': lazy(() => import('./destek/TalepSayfasi')),
  'crm-destek-rapor': lazy(() => import('./destek/DestekRaporSayfasi')),
  'crm-destek-hazir-yanitlar': lazy(() => import('./destek/HazirYanitlarSayfasi')),
};

/**
 * Oturum istemeyen sayfalar. Bu sayfalar izin sormaz, çünkü ziyaretçinin oturumu yoktur.
 * Müşteri teklifin web bağlantısını böyle açar.
 */
const ACIK_SAYFALAR: Record<string, Sayfa> = {
  'crm-teklif-baglantisi': lazy(() => import('./teklifler/AcikTeklifSayfasi')),
};

export default function CrmSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const Acik = ACIK_SAYFALAR[adresKimligi];
  if (Acik) {
    return (
      <Suspense fallback={<YukleniyorDurumu bicim="sayfa" />}>
        <Acik adresKimligi={adresKimligi} />
      </Suspense>
    );
  }
  return <OturumluSayfa adresKimligi={adresKimligi} />;
}

function OturumluSayfa({ adresKimligi }: { adresKimligi: string }) {
  const Sayfa = SAYFALAR[adresKimligi];
  const izin = useIzinler();
  const [acildi, setAcildi] = useState(false);
  if (!Sayfa) throw new Error(`CRM özelliğinde "${adresKimligi}" adresi yok.`);
  // İzinler gelmeden sayfa çizilmez. Böylece yazma düğmeleri sonradan belirmez ve ekran oynamaz.
  // İzinler okunamazsa sayfa yine açılır. O zaman yazma düğmeleri gizlidir ve sayfa nedenini yazar.
  // Sayfa bir kez açılınca kapanmaz. İzinler yeniden okunurken kullanıcının yazdıkları kaybolmaz.
  const cevapGeldi = izin.hazir || izin.okunamadi;
  if (cevapGeldi && !acildi) setAcildi(true);
  if (!cevapGeldi && !acildi) return <YukleniyorDurumu />;
  return (
    <Suspense fallback={<YukleniyorDurumu bicim="sayfa" />}>
      <Sayfa adresKimligi={adresKimligi} />
    </Suspense>
  );
}
