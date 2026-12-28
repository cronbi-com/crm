import { Navigate, Outlet, useRouterState } from '@tanstack/react-router';
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useCihazEsitleme } from '@/baglanti/anlikBildirim';
import { OturumHatasi, useOturum } from '@/baglanti/oturum';
import { GIRIS_HATA_KODLARI } from '@/baglanti/oturum/girisHatalari';
import { useSahaEsitleme } from '@/baglanti/saha';
import {
  hakedisEkraniKapaliMi,
  ortakKaydiGerekirMi,
  yalnizSatisMi,
} from '@/ozellik/giris/rolGezinmesi';
import { adresBul } from '@/uygulama/adresler';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { KapsamSaglayici } from '@/uygulama/hooks/useKapsam';
import { AcikDuzen } from './AcikDuzen';
import { CekinceYenile } from './CekinceYenile';
import { IcerigeGecis } from './IcerigeGecis';
import { Kabuk } from './Kabuk';
import { KabukIskeleti } from './KabukIskeleti';
import { OrnekVeriSeridi } from './OrnekVeriSeridi';
import { SahaSeridi } from './SahaSeridi';

const GIRIS_YOLU = adresBul('giris')?.yol ?? '/giris';
const SATIS_YOLU = adresBul('crm-adaylar')?.yol ?? '/crm/adaylar';
const YETKI_YOK_YOLU = adresBul('hata-403')?.yol ?? '/yetki-yok';
const SORUN_YOLU = adresBul('hata-500')?.yol ?? '/sorun';

/**
 * Oturum koruması. Oturum yoksa giriş sayfasına yönlendirir.
 * Oturum okunamazsa (ağ ya da sunucu hatası) sorun sayfasına gider.
 * Sorun sayfası "Yeniden deneyin" ile aynı adrese döner.
 * Hesabın izni yoksa giriş sayfasına gider. Orada başka hesapla girebilir.
 * Hakediş ortağı kaydı olmayan satışçıda kazanç ekranı yoktur. O adresler aday listesini açar.
 * Hakediş ekranı müşteri desteğine kapalıdır. O adresler izin ekranını açar.
 * Başka rol denetimi yapılmaz. Sunucu her role yalnız kendi verisini verir.
 */
function OturumKorumasi({ children }: { children: ReactNode }) {
  const { oturum, yukleniyor, hata } = useOturum();
  const { kimlik } = useAktifAdres();
  const yol = useRouterState({ select: (s) => s.location.pathname });
  const adres = useRouterState({ select: (s) => s.location.href });
  // Hızlı kayıtta yazılanlar bu cihazda bekleyebilir. Bağlantı gelince buradan gider.
  const sahaHazir = useSahaEsitleme();
  // Yönlendirme sürerken konum yeni sayfayı gösterir. Bu sırada yeniden yönlendirme yapılmaz.
  // Yoksa dönüş adresi kendi içine eklenir ve döngü olur.
  if (yukleniyor || (hata && yol === SORUN_YOLU)) {
    return <KabukIskeleti />;
  }
  // Sunucu çalışıyor ama açık hesabın izni yok. Nedenini ve çıkış yolunu giriş sayfası anlatır.
  if (hata instanceof OturumHatasi && hata.kod === GIRIS_HATA_KODLARI.hesapYok) {
    return <Navigate to={GIRIS_YOLU} replace />;
  }
  if (hata) {
    return <Navigate to={SORUN_YOLU} search={{ donus: adres }} replace />;
  }
  if (!oturum) {
    return <Navigate to={GIRIS_YOLU} replace />;
  }
  // Cihazdaki yarım kayıtlar bu kullanıcının deposundan okunur. Öncekinin yazdığı hiç çizilmez.
  if (!sahaHazir) return <KabukIskeleti />;
  if (
    kimlik !== null &&
    ortakKaydiGerekirMi(kimlik) &&
    yalnizSatisMi(oturum.aktifRol, oturum.ortakKodu)
  ) {
    return <Navigate to={SATIS_YOLU} replace />;
  }
  if (kimlik !== null && hakedisEkraniKapaliMi(oturum.aktifRol, kimlik)) {
    return <Navigate to={YETKI_YOK_YOLU} replace />;
  }
  return <>{children}</>;
}

/** Bu tarayıcının bildirimini oturumdaki kullanıcıya bağlar. Ekranda bir şey çizmez. */
function CihazEsitleyici() {
  useCihazEsitleme();
  return null;
}

/** Belge başlığını "Ekran adı | Satış Ortaklığı" biçiminde yazar. */
function useBelgeBasligi(kimlik: string | null) {
  const { t } = useTranslation();
  const { baslik } = useAdresBasligi(kimlik);
  const uygulamaAdi = t('ortak:uygulama.ad');
  useEffect(() => {
    document.title = baslik === uygulamaAdi ? uygulamaAdi : `${baslik} | ${uygulamaAdi}`;
  }, [baslik, uygulamaAdi]);
}

/** Kök düzen: içeriğe geçiş bağlantısı, örnek veri şeridi ve uygun kabuk. */
export function KokDuzen() {
  const { kimlik, acik } = useAktifAdres();
  useBelgeBasligi(kimlik);
  return (
    <KapsamSaglayici>
      <IcerigeGecis />
      <OrnekVeriSeridi />
      {acik ? (
        <AcikDuzen>
          <Outlet />
        </AcikDuzen>
      ) : (
        <OturumKorumasi>
          <CihazEsitleyici />
          <CekinceYenile />
          <Kabuk>
            <SahaSeridi />
            <Outlet />
          </Kabuk>
        </OturumKorumasi>
      )}
    </KapsamSaglayici>
  );
}
