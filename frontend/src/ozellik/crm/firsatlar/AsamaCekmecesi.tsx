import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { KartCekmecesi, KartSecenekleri } from '../ortak/kart/KartCekmecesi';
import type { KartCekmecesiModeli } from '../ortak/kart/useKartCekmecesi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import type { AsamaKodu } from '../sorgular';
import { useFirsat } from './useFirsat';

function Icerik({ kod, ad, cekmece }: { kod: string; ad: string; cekmece: KartCekmecesiModeli }) {
  const { t } = useTranslation();
  const model = useFirsat(kod, { teklifCizilir: false });
  const [kayip, setKayip] = useState(false);
  return (
    <>
      <KartCekmecesi
        acik={cekmece.acik && !kayip}
        kapat={cekmece.kapat}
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
            sonuc={model.asamaSonucu}
            hata={model.asamaHatasi}
          />
        </KayitSayfasiGovdesi>
      </KartCekmecesi>
      <FormCekmecesi
        acik={cekmece.acik && kayip}
        kapat={() => setKayip(false)}
        baslik={t('crm:islem.kayipBasligi')}
        aciklama={t('crm:firsat.kayipAciklama')}
        form="kayip"
        gonderEtiketi={t('crm:islem.kayipKaydet')}
        gonder={model.kaybet}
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
