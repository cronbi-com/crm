import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { FarkBolumu, KapanisSutunu } from './masaustu/KapanisSutunu';
import { TakvimPaneli } from './masaustu/TakvimPaneli';
import { useAyKapanisi } from './useAyKapanisi';
import stiller from './masaustu/masaustu.module.css';

/**
 * Ay kapanışı ekranının masaüstü görünümü.
 * Solda kapanış adımları durur. Sağda ayın tam takvimi durur.
 * Farklar iki sütunun altında tam genişlikte durur.
 * Bu dosya yalnız masaüstü kabuğunda yüklenir.
 */
export default function YonetimAyKapanisiMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { ay = '' } = useParams({ strict: false });
  const vm = useAyKapanisi(ay);

  useEffect(() => {
    if (vm.yetkiYok) void navigate({ to: '/yetki-yok', replace: true });
  }, [vm.yetkiYok, navigate]);

  const { kapanis } = vm;
  let kapanisIcerigi: React.ReactNode;
  if (kapanis) {
    kapanisIcerigi = <KapanisSutunu vm={vm} kapanis={kapanis} />;
  } else if (vm.kayitYok) {
    kapanisIcerigi = (
      <BosDurum
        baslik={t('yonetim-ay-kapanisi:kayitYok.baslik')}
        aciklama={t('yonetim-ay-kapanisi:kayitYok.aciklama')}
      />
    );
  } else if (vm.hata) {
    kapanisIcerigi = <HataDurumu tekrarDene={vm.tekrarDene} />;
  } else {
    kapanisIcerigi = <YukleniyorDurumu metin={t('yonetim-ay-kapanisi:yukleniyor')} />;
  }

  return (
    <div className={stiller.kok}>
      <SayfaBasligi
        baslik={t(`yonetim-ay-kapanisi:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-ay-kapanisi:rotalar.${adresKimligi}.soru`)}
      />
      <div className={stiller.duzen}>
        <div className={stiller.solSutun}>{kapanisIcerigi}</div>
        <div className={stiller.sagSutun}>
          {!vm.yetkiYok && ay !== '' ? <TakvimPaneli ay={ay} /> : null}
        </div>
      </div>
      {kapanis ? <FarkBolumu vm={vm} kapanis={kapanis} /> : null}
    </div>
  );
}
