import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { KararKarti } from '@/katalog/KararKarti';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { KoyuBolum } from '@/tasarim';
import type { KararSecimi } from './model';
import { KararEylemleri } from './parcalar/KararEylemleri';
import { SecimPenceresi, type AcikSecim } from './parcalar/SecimPenceresi';
import { useKararlar, type KararKartVerisi } from './useKararlar';
import stiller from './KararlarSayfasi.module.css';

/** Kararlar ekranı: bekleyen kararlar kartlarla görünür. Sahip kartta seçim yapar. */
export default function YonetimKararlarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const model = useKararlar();
  const [acikSecim, setAcikSecim] = useState<AcikSecim | null>(null);
  const [sonucuOdakla, setSonucuOdakla] = useState(false);
  const sonucRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (model.durum === 'yetkiYok') {
      void navigate({ to: '/yetki-yok', replace: true });
    }
  }, [model.durum, navigate]);

  const secimiAc = (karar: KararKartVerisi, secim: KararSecimi) => {
    setAcikSecim({ no: karar.no, baslik: karar.baslik, secim });
  };

  const onayla = async () => {
    if (!acikSecim) return;
    const basarili = await model.sec(acikSecim.no, acikSecim.secim);
    // Başarılı seçimde düğmeler kaybolur. Odak sonuç cümlesine gider.
    setSonucuOdakla(basarili);
    setAcikSecim(null);
  };

  const kapandi = () => {
    if (sonucuOdakla) {
      sonucRef.current?.focus();
      setSonucuOdakla(false);
    }
  };

  const baslik = (
    <SayfaBasligi
      baslik={t(`yonetim-kararlar:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`yonetim-kararlar:rotalar.${adresKimligi}.soru`)}
    />
  );

  if (model.durum === 'yukleniyor' || model.durum === 'yetkiYok') {
    return (
      <>
        {baslik}
        <YukleniyorDurumu />
      </>
    );
  }
  if (model.durum === 'hata') {
    return (
      <>
        {baslik}
        <HataDurumu tekrarDene={model.tekrarDene} />
      </>
    );
  }

  let sonucMetni = '';
  if (model.sonSecim === 'onayla') sonucMetni = t('yonetim-kararlar:sonuc.onaylandi');
  if (model.sonSecim === 'reddet') sonucMetni = t('yonetim-kararlar:sonuc.reddedildi');

  return (
    <>
      {baslik}
      {model.bekleyenSayisi > 0 ? (
        <p className={stiller.sayi}>
          {t('yonetim-kararlar:liste.bekleyenSayisi', { count: model.bekleyenSayisi })}
        </p>
      ) : (
        <BosDurum
          baslik={t('yonetim-kararlar:liste.bosBaslik')}
          aciklama={t('yonetim-kararlar:liste.bosAciklama')}
        />
      )}
      <div role="status" className={stiller.sonuc}>
        {sonucMetni ? (
          <p ref={sonucRef} tabIndex={-1} className={stiller.sonucCumlesi}>
            {sonucMetni}
          </p>
        ) : null}
      </div>
      {model.secimHatasi !== null ? (
        <UyariKutusu>{model.secimHatasi || t('yonetim-kararlar:sonuc.hata')}</UyariKutusu>
      ) : null}
      {model.kartlar.length > 0 ? (
        <KoyuBolum etiket={t('yonetim-kararlar:liste.bolumEtiketi')}>
          <ul className={stiller.liste}>
            {model.kartlar.map((karar) => (
              <li key={karar.no} className={stiller.oge}>
                <KararKarti
                  baslik={karar.baslik}
                  aciklama={karar.aciklama}
                  neden={karar.neden}
                  baslikKimligi={`karar-${karar.no}`}
                  tutarCumlesi={karar.tutarCumlesi}
                  sonTarih={karar.sonTarih}
                  durum={karar.kartDurumu}
                  ai={karar.ai}
                  eylem={
                    <KararEylemleri
                      karar={karar}
                      secimiAc={secimiAc}
                      baslikKimligi={`karar-${karar.no}`}
                    />
                  }
                />
              </li>
            ))}
          </ul>
        </KoyuBolum>
      ) : null}
      <SecimPenceresi
        acik={acikSecim}
        suruyor={model.secimSuruyor}
        onayla={() => void onayla()}
        vazgec={() => setAcikSecim(null)}
        kapandi={kapandi}
      />
    </>
  );
}
