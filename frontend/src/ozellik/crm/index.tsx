import { lazy, Suspense, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { useTranslation } from 'react-i18next';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ayarSayfasiMi } from '@/uygulama/hooks/ayarGruplari';
import { GeriBaglantisi } from './ortak/parcalar';
import { SilmeYuzeyi } from './ortak/silme/SilmeYuzeyi';
import { useIzinler } from './ortak/useIzinler';
import { SAYFA_YUKLEYICILERI } from './sayfalar';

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
const SAYFALAR: Record<string, Sayfa> = Object.fromEntries(
  Object.entries(SAYFA_YUKLEYICILERI).map(([kimlik, yukle]) => [kimlik, lazy(yukle)]),
);

/**
 * Oturum istemeyen sayfalar. Bu sayfalar izin sormaz, çünkü ziyaretçinin oturumu yoktur.
 * Müşteri teklifin web bağlantısını böyle açar.
 */
const ACIK_SAYFALAR: Record<string, Sayfa> = {
  'crm-teklif-baglantisi': lazy(() => import('./teklifler/AcikTeklifSayfasi')),
  'crm-teklif-secimi': lazy(() => import('./teklifler/AcikTeklifSayfasi')),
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
  const { t } = useTranslation();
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
      {/* Silme onayı ve "Geri alın" bildirimi bütün sayfalarda aynıdır. */}
      <SilmeYuzeyi />
      {/* Ayar ekranları "Ayarlar" sayfasından açılır. Dönüş yolu hepsinde aynı yerdedir. */}
      {ayarSayfasiMi(adresKimligi) ? (
        <GeriBaglantisi adres="/crm/ayarlar" metin={t('crm:ayarlar.geri')} />
      ) : null}
      <Sayfa adresKimligi={adresKimligi} />
    </Suspense>
  );
}
