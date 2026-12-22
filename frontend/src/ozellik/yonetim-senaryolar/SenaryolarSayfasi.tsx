import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { VeriGorunumu, type VeriModeli } from '@/katalog/VeriGorunumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi as sayiYaz } from '@/uygulama/bicim';
import { SenaryoDurumu } from './parcalar/SenaryoDurumu';
import stiller from './Senaryolar.module.css';
import { useSenaryolarSayfasi, type SenaryoListeSatiri } from './useSenaryolarSayfasi';

/** Denenen senaryoların listesi. */
export default function SenaryolarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const g = useSenaryolarSayfasi();

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-senaryolar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-senaryolar:rotalar.${adresKimligi}.soru`)}
      />
      {g.durum === 'yukleniyor' ? <YukleniyorDurumu /> : null}
      {g.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-senaryolar:hata.yasakBaslik')} aciklama={g.mesaj} />
      ) : null}
      {g.durum === 'hata' ? <HataDurumu tekrarDene={g.tekrarDene} /> : null}
      {g.durum === 'bos' ? (
        <BosDurum
          baslik={t('yonetim-senaryolar:liste.bosBaslik')}
          aciklama={t('yonetim-senaryolar:liste.bosAciklama')}
        />
      ) : null}
      {g.durum === 'hazir' ? <Liste sayi={g.sayi} satirlar={g.satirlar} /> : null}
    </div>
  );
}

function Liste({ sayi, satirlar }: { sayi: number; satirlar: SenaryoListeSatiri[] }) {
  const { t } = useTranslation();
  const model: VeriModeli<SenaryoListeSatiri> = {
    satirAnahtari: (s) => s.no,
    satirlar,
    sutunlar: [
      {
        anahtar: 'baslik',
        baslik: t('yonetim-senaryolar:liste.sutunSenaryo'),
        birincil: true,
        deger: (s) => (
          <Link
            to="/yonetim/senaryolar/$no"
            params={{ no: s.no }}
            className={stiller.satirBaglantisi}
          >
            {s.baslik}
          </Link>
        ),
      },
      { anahtar: 'tur', baslik: t('yonetim-senaryolar:liste.sutunTur'), deger: (s) => s.turAdi },
      {
        anahtar: 'durum',
        baslik: t('yonetim-senaryolar:liste.sutunDurum'),
        tur: 'durum',
        deger: (s) => <SenaryoDurumu durum={s.durum} />,
      },
      {
        anahtar: 'sonuc',
        baslik: t('yonetim-senaryolar:liste.sutunSonuc'),
        tur: 'aciklama',
        deger: (s) => s.ozetCumlesi,
      },
    ],
  };
  return (
    <section className={stiller.bolum}>
      <p className={stiller.metin}>{t('yonetim-senaryolar:liste.sayi', { sayi: sayiYaz(sayi) })}</p>
      <VeriGorunumu model={model} baslik={t('yonetim-senaryolar:liste.tabloBasligi')} />
    </section>
  );
}
