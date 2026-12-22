import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { tarih, tutar } from '@/uygulama/bicim';
import { OrtaklarSuzgeci } from './parcalar/OrtaklarSuzgeci';
import type { OrtakListeSatiri } from './sorgular';
import {
  suzgeciOku,
  useOrtaklarSayfasi,
  type OrtaklarSayfasiModeli,
  type OrtaklarSuzgeci as Suzgec,
} from './useOrtaklarSayfasi';
import stiller from './Ortaklar.module.css';

const LISTE_ADRESI = '/yonetim/ortaklar';

/** Süzgeci adres sorgusundan okur ve adrese yazar. Her değişiklik geçmişe eklenir. */
function useAdresSuzgeci(): [Suzgec, (yeni: Suzgec) => void] {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const suzgec = suzgeciOku(arama);
  function degistir(yeni: Suzgec) {
    void gezin({ to: LISTE_ADRESI, search: yeni, replace: false });
  }
  return [suzgec, degistir];
}

function SuzgecCumleleri({ model }: { model: OrtaklarSayfasiModeli }) {
  const { t } = useTranslation();
  const { suzgec } = model;
  return (
    <div className={stiller.bolum} aria-live="polite">
      <p className={stiller.cumle}>{t('yonetim-ortaklar:liste.sayi', { sayi: model.sayi })}</p>
      {model.seciliTurAdi ? (
        <p className={stiller.ikincilCumle}>
          {t('yonetim-ortaklar:liste.turCumlesi', { tur: model.seciliTurAdi })}
        </p>
      ) : null}
      {suzgec.durum === 'etkin' ? (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:liste.etkinCumlesi')}</p>
      ) : null}
      {suzgec.durum === 'pasif' ? (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:liste.pasifCumlesi')}</p>
      ) : null}
      {suzgec.ara ? (
        <p className={stiller.ikincilCumle}>
          {t('yonetim-ortaklar:liste.araCumlesi', { ara: suzgec.ara })}
        </p>
      ) : null}
    </div>
  );
}

function Sonuclar({ model }: { model: OrtaklarSayfasiModeli }) {
  const { t } = useTranslation();

  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'hata') {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }
  if (model.sayi === 0) {
    return (
      <>
        <SuzgecCumleleri model={model} />
        <BosDurum
          baslik={t('yonetim-ortaklar:liste.bosBaslik')}
          aciklama={model.suzgecVar ? t('yonetim-ortaklar:liste.bosAciklama') : undefined}
          eylem={
            model.suzgecVar ? (
              <IkincilDugme onClick={model.suzgecleriTemizle}>
                {t('yonetim-ortaklar:liste.temizle')}
              </IkincilDugme>
            ) : undefined
          }
        />
      </>
    );
  }

  const veri: VeriModeli<OrtakListeSatiri> = {
    satirlar: model.satirlar,
    satirAnahtari: (s) => s.kod,
    sutunlar: [
      {
        anahtar: 'ad',
        baslik: t('yonetim-ortaklar:liste.sutun.ad'),
        birincil: true,
        deger: (s) => (
          <Link to={`${LISTE_ADRESI}/${s.kod}`} className={stiller.baglanti}>
            {s.ad}
          </Link>
        ),
      },
      { anahtar: 'tur', baslik: t('yonetim-ortaklar:liste.sutun.tur'), deger: (s) => s.tur_adi },
      {
        anahtar: 'durum',
        baslik: t('yonetim-ortaklar:liste.sutun.durum'),
        tur: 'durum',
        deger: (s) =>
          s.durum === 'etkin'
            ? t('yonetim-ortaklar:durum.etkin')
            : t('yonetim-ortaklar:durum.pasif'),
      },
      {
        anahtar: 'baslangic',
        baslik: t('yonetim-ortaklar:liste.sutun.baslangic'),
        tur: 'tarih',
        deger: (s) => <time dateTime={s.baslangic_tarihi}>{tarih(s.baslangic_tarihi)}</time>,
      },
      {
        anahtar: 'buAy',
        baslik: t('yonetim-ortaklar:liste.sutun.buAy'),
        tur: 'tutar',
        deger: (s) => tutar(s.bu_ay_hakedis),
      },
      {
        anahtar: 'toplam',
        baslik: t('yonetim-ortaklar:liste.sutun.toplam'),
        tur: 'tutar',
        deger: (s) => tutar(s.toplam_hakedis),
      },
    ],
  };

  return (
    <>
      <SuzgecCumleleri model={model} />
      <VeriGorunumu model={veri} baslik={t('yonetim-ortaklar:liste.tabloBasligi')} />
    </>
  );
}

/** Ortaklar listesi. "Kim ne kadar kazandırıyor?" sorusunu cevaplar. */
export default function OrtaklarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const [suzgec, degistir] = useAdresSuzgeci();
  const model = useOrtaklarSayfasi(suzgec, degistir);

  return (
    <>
      <SayfaBasligi
        baslik={t(`yonetim-ortaklar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-ortaklar:rotalar.${adresKimligi}.soru`)}
      />
      {model.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
      ) : (
        <>
          <OrtaklarSuzgeci key={suzgec.ara ?? ''} model={model} />
          <Sonuclar model={model} />
        </>
      )}
    </>
  );
}
