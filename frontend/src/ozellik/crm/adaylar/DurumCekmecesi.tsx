import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { AltCubukYuvasi, AnaEylemBildirimi } from '../ortak/altCubuk/yuva';
import { AyrilmaSorusu, useSorarakKapat } from '../ortak/AyrilmaSorusu';
import { KartCekmecesi, KartSecenekleri } from '../ortak/kart/KartCekmecesi';
import type { KartCekmecesiModeli } from '../ortak/kart/useKartCekmecesi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import silme from '../ortak/silme/silme.module.css';
import type { KayitModeli } from '../ortak/useKayitHali';
import { listeDurur } from '../ortak/yarimIs';
import type { Aday } from '../sorgular';
import { GorusmeSonucu } from './GorusmeSonucu';
import { useAday, type AdayModeli } from './useAday';
import { useAdayTasima } from './useAdayTasima';
import { useAdimlar } from './useAdimlar';
import { useGorusmeSonucu } from './useGorusmeSonucu';

/** Kaydetme düğmesi pencerenin sabit alt alanına taşınır. Arkadaki sayfanın alt çubuğuna taşınmaz. */
function SonucAlani({
  model,
  aday,
  yuva,
  girisBildir,
}: {
  model: AdayModeli;
  aday: Aday;
  yuva: HTMLElement | null;
  /** Kaydedilecek giriş var mı? Kayıt sürerken de doğrudur, düğme yerinde bekler. */
  girisBildir: (girisVar: boolean) => void;
}) {
  const sonuc = useGorusmeSonucu(aday, model);
  const { girisVar } = sonuc;
  useEffect(() => {
    girisBildir(girisVar);
    return () => girisBildir(false);
  }, [girisVar, girisBildir]);
  return (
    <AnaEylemBildirimi value={null}>
      <AltCubukYuvasi value={yuva}>
        <GorusmeSonucu aday={aday} model={sonuc} />
      </AltCubukYuvasi>
    </AnaEylemBildirimi>
  );
}

/** Yalın Frappe CRM'de durum grupları yoktur. Orada panonun sütunları seçilir. */
function GenelDurum({ aday, izle }: { aday: Aday; izle: KayitModeli['izle'] }) {
  const { t } = useTranslation();
  const tasima = useAdayTasima(izle);
  const adimlar = useAdimlar();
  return (
    <KartSecenekleri
      etiket={t('crm:aday.durumBasligi')}
      secenekler={adimlar}
      simdiki={aday.adim}
      sec={(hedef) => tasima.tasi(aday, aday.adim, hedef)}
      bekliyor={tasima.bekliyor}
      sonuc={tasima.sonuc}
      hata={tasima.hata}
    />
  );
}

function Icerik({ kod, ad, cekmece }: { kod: string; ad: string; cekmece: KartCekmecesiModeli }) {
  const { t } = useTranslation();
  // Kaydın son hâli okunur. Böylece listedeki eski sürüm değişikliği engellemez.
  const model = useAday(kod);
  const [girisVar, setGirisVar] = useState(false);
  const { hal } = model.kayit;
  const suruyor = hal === 'suruyor';
  const [yuva, setYuva] = useState<HTMLElement | null>(null);
  const { kapat, kapanis } = useSorarakKapat(cekmece.kapat, girisVar || suruyor);
  return (
    <>
      <AyrilmaSorusu
        kod={kod}
        // Giriş bilgisi alttan bir çizim sonra gelir. Yeni kaydedilen giriş yarım sayılmaz.
        yarim={girisVar && !suruyor && hal !== 'oldu'}
        kayit={hal}
        yaziGider={girisVar && suruyor}
        kalirMi={listeDurur}
        kapanis={kapanis}
      />
      <KartCekmecesi
        acik={cekmece.acik}
        kapat={kapat}
        kod={kod}
        // Kişi bir şey seçince ana düğme kaydetme olur. Pencere kaysa da düğme görünür kalır.
        altAlan={
          <div className={girisVar ? silme.kararlar : undefined}>
            {girisVar ? (
              <IkincilDugme onClick={kapat}>{t('crm:kart.tamam')}</IkincilDugme>
            ) : (
              <AnaDugme onClick={kapat}>{t('crm:kart.tamam')}</AnaDugme>
            )}
            <div ref={setYuva} hidden={!girisVar} />
          </div>
        }
        baslik={t('crm:kart.durumBasligi', { ad })}
      >
        <KayitSayfasiGovdesi
          durum={model.durum}
          hataMesaji={model.hataMesaji}
          tekrarDene={model.tekrarDene}
        >
          {!model.aday ? null : CRM_KIPI ? (
            <GenelDurum aday={model.aday} izle={model.kayit.izle} />
          ) : (
            <SonucAlani model={model} aday={model.aday} yuva={yuva} girisBildir={setGirisVar} />
          )}
        </KayitSayfasiGovdesi>
      </KartCekmecesi>
    </>
  );
}

/** Adayın durumunu karttan değiştiren pencere. Aday sayfasındaki adımlarla aynı parçaları kullanır. */
export function DurumCekmecesi({ cekmece }: { cekmece: KartCekmecesiModeli }) {
  const { secili } = cekmece;
  return secili ? (
    <Icerik key={secili.kod} kod={secili.kod} ad={secili.ad} cekmece={cekmece} />
  ) : null;
}
