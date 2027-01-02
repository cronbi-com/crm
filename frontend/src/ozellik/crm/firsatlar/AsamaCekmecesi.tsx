import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { AyrilmaSorusu, useSorarakKapat } from '../ortak/AyrilmaSorusu';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { KartCekmecesi, KartSecenekleri } from '../ortak/kart/KartCekmecesi';
import type { KartCekmecesiModeli } from '../ortak/kart/useKartCekmecesi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { useAcilisKaydi } from '../ortak/useAcilisKaydi';
import { listeDurur } from '../ortak/yarimIs';
import type { AsamaKodu } from '../sorgular';
import { useFirsat } from './useFirsat';

function Icerik({ kod, ad, cekmece }: { kod: string; ad: string; cekmece: KartCekmecesiModeli }) {
  const { t } = useTranslation();
  const model = useFirsat(kod, { teklifCizilir: false });
  const [kayip, setKayip] = useState(false);
  const kayipAcik = cekmece.acik && kayip;
  const acilis = useAcilisKaydi(
    kayipAcik,
    model.firsat && { degerler: {}, surum: model.firsat.surum },
  );
  const { hal, sonuc, hata } = model.kayit;
  const { tutarTeklifi } = model;
  const { kapat, kapanis } = useSorarakKapat(cekmece.kapat, hal === 'suruyor');
  return (
    <>
      <AyrilmaSorusu
        kod={kod}
        yarim={false}
        kayit={hal}
        sorulunca={model.tutarSorusundanVazgec}
        kalirMi={listeDurur}
        kapanis={kapanis}
      />
      <KartCekmecesi
        acik={cekmece.acik && !kayip}
        kapat={kapat}
        kod={kod}
        baslik={t('crm:kart.asamaBasligi', { ad })}
      >
        <KayitSayfasiGovdesi
          durum={model.durum}
          hataMesaji={model.hataMesaji}
          tekrarDene={model.tekrarDene}
        >
          <KartSecenekleri
            etiket={t('crm:firsat.asamaEtiketi')}
            secenekler={model.asamaSecenekleri.map((s) => ({ kod: s.value, ad: s.label }))}
            simdiki={model.firsat?.asama ?? null}
            // Kaybedilen fırsatın nedeni sorulur. Neden seçilmeden aşama değişmez.
            sec={(asama) =>
              asama === 'kaybedildi' ? setKayip(true) : model.asamaDegistir(asama as AsamaKodu)
            }
            bekliyor={model.asamaBekliyor}
            sonuc={sonuc}
            hata={hata}
            eylem={
              tutarTeklifi ? (
                <EylemSatiri>
                  <IkincilDugme onClick={() => model.tutarSorusunaGit(tutarTeklifi)}>
                    {t('crm:firsat.kabul.tutariSecin')}
                  </IkincilDugme>
                </EylemSatiri>
              ) : null
            }
          />
        </KayitSayfasiGovdesi>
      </KartCekmecesi>
      <FormCekmecesi
        acik={kayipAcik}
        kapat={() => setKayip(false)}
        baslik={t('crm:islem.kayipBasligi')}
        aciklama={t('crm:firsat.kayipAciklama')}
        form="kayip"
        gonderEtiketi={t('crm:islem.kayipKaydet')}
        acilis={acilis}
        gonder={(alanlar) => model.kaybet(alanlar, acilis.surum)}
      />
    </>
  );
}

/** Fırsatın aşamasını karttan değiştiren pencere. Sürükleme gerekmez, klavyeyle de çalışır. */
export function AsamaCekmecesi({ cekmece }: { cekmece: KartCekmecesiModeli }) {
  const { secili } = cekmece;
  return secili ? (
    <Icerik key={secili.kod} kod={secili.kod} ad={secili.ad} cekmece={cekmece} />
  ) : null;
}
