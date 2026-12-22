import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { useGenisEkran, VeriGorunumu, type VeriModeli } from '@/katalog/VeriGorunumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useTurlerSayfasi, type TurSatiri } from './useTurlerSayfasi';
import { useYeniTur } from './useYeniTur';
import { YeniTurCekmecesi } from './YeniTurCekmecesi';
import stiller from './TurlerSayfasi.module.css';

const ACMA_DUGMESI = 'yeni-tur-ac';

/** "Ortak türleri" ekranı. "Hangi türler var?" sorusunu cevaplar. */
export default function TurlerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const vm = useTurlerSayfasi();
  const genis = useGenisEkran();
  const navigate = useNavigate();
  const yeniTur = useYeniTur({
    eklendi: (kod) => {
      vm.cekmeceyiKapat();
      void navigate({ to: '/yonetim/turler/$tur', params: { tur: kod } });
    },
  });

  const model: VeriModeli<TurSatiri> = {
    satirAnahtari: (s) => s.kod,
    sutunlar: [
      {
        anahtar: 'ad',
        baslik: t('yonetim-turler:liste.sutun.ad'),
        birincil: true,
        tur: 'metin',
        enAzGenislik: 11,
        deger: (s) => (
          <Link to="/yonetim/turler/$tur" params={{ tur: s.kod }} className={stiller.turAdi}>
            {s.ad}
          </Link>
        ),
      },
      {
        anahtar: 'aciklama',
        baslik: t('yonetim-turler:liste.sutun.aciklama'),
        tur: 'aciklama',
        deger: (s) => s.aciklama,
      },
      {
        anahtar: 'katkilar',
        baslik: t('yonetim-turler:liste.sutun.katkilar'),
        deger: (s) => s.katkilar,
      },
      {
        anahtar: 'odeme',
        baslik: t('yonetim-turler:liste.sutun.odeme'),
        deger: (s) => s.odemeBicimi,
      },
      {
        anahtar: 'ortaklar',
        baslik: t('yonetim-turler:liste.sutun.ortaklar'),
        enAzGenislik: 12,
        deger: (s) => s.ortakCumlesi,
      },
      {
        anahtar: 'kural',
        baslik: t('yonetim-turler:liste.sutun.kural'),
        tur: 'aciklama',
        deger: (s) => s.kuralCumlesi,
      },
      {
        anahtar: 'gorunurluk',
        baslik: t('yonetim-turler:liste.sutun.gorunurluk'),
        tur: 'aciklama',
        deger: (s) => s.gorunurluk,
      },
    ],
    satirlar: vm.satirlar,
  };

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-turler:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-turler:rotalar.${adresKimligi}.soru`)}
      />

      {vm.durum === 'yukleniyor' ? (
        <YukleniyorDurumu metin={t('yonetim-turler:liste.yukleniyor')} />
      ) : vm.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-turler:liste.yasakBaslik')} aciklama={vm.hataMesaji} />
      ) : vm.durum === 'hata' ? (
        <HataDurumu
          baslik={t('yonetim-turler:liste.hataBaslik')}
          aciklama={vm.hataMesaji}
          tekrarDene={vm.tekrarDene}
        />
      ) : (
        <>
          <div className={stiller.ozet}>
            <p className={stiller.sayiCumlesi}>{vm.sayiCumlesi}</p>
            {vm.duzenleyebilir ? (
              <AnaDugme id={ACMA_DUGMESI} onClick={vm.cekmeceyiAc}>
                {t('yonetim-turler:liste.yeniTurDugmesi')}
              </AnaDugme>
            ) : (
              <BilgiKutusu>{t('yonetim-turler:liste.yalnizSahip')}</BilgiKutusu>
            )}
          </div>

          {vm.satirlar.length === 0 ? (
            <BosDurum
              baslik={t('yonetim-turler:liste.bosBaslik')}
              aciklama={t('yonetim-turler:liste.bosAciklama')}
            />
          ) : (
            <VeriGorunumu model={model} baslik={t('yonetim-turler:liste.tabloBasligi')} />
          )}

          {vm.duzenleyebilir ? (
            <YeniTurCekmecesi
              acik={vm.cekmeceAcik}
              genis={genis}
              model={yeniTur}
              kapat={vm.cekmeceyiKapat}
              kapandi={() => document.getElementById(ACMA_DUGMESI)?.focus()}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
