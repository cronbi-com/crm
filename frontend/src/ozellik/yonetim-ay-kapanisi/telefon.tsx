import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { KapanisBolumu } from './telefon/KapanisBolumu';
import { TakvimBolumu } from './telefon/TakvimBolumu';
import { useAyKapanisi } from './useAyKapanisi';
import stiller from './telefon/telefon.module.css';

/**
 * Ay kapanışı ekranının telefon görünümü.
 * Önce kapanış adımları gelir. Takvim kapanıştan sonra gelir.
 * Bu dosya yalnız telefon kabuğunda yüklenir.
 */
export default function YonetimAyKapanisiTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { ay = '' } = useParams({ strict: false });
  const vm = useAyKapanisi(ay);

  useEffect(() => {
    if (vm.yetkiYok) void navigate({ to: '/yetki-yok', replace: true });
  }, [vm.yetkiYok, navigate]);

  const baslik = (
    <SayfaBasligi
      baslik={t(`yonetim-ay-kapanisi:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`yonetim-ay-kapanisi:rotalar.${adresKimligi}.soru`)}
    />
  );

  const { kapanis } = vm;
  let kapanisIcerigi: React.ReactNode;
  if (kapanis) {
    kapanisIcerigi = <KapanisBolumu vm={vm} kapanis={kapanis} />;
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
      {baslik}
      {kapanisIcerigi}
      {!vm.yetkiYok && ay !== '' ? <TakvimBolumu ay={ay} /> : null}
    </div>
  );
}
