import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { KartCekmecesi, KartSecenekleri } from '../ortak/kart/KartCekmecesi';
import type { KartCekmecesiModeli } from '../ortak/kart/useKartCekmecesi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import type { Aday } from '../sorgular';
import { GorusmeSonucu } from './GorusmeSonucu';
import { useAday } from './useAday';
import { useAdayTasima } from './useAdayTasima';
import { useAdimlar } from './useAdimlar';

/** Yalın Frappe CRM'de durum grupları yoktur. Orada panonun sütunları seçilir. */
function GenelDurum({ aday }: { aday: Aday }) {
  const { t } = useTranslation();
  const tasima = useAdayTasima();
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
  return (
    <KartCekmecesi
      acik={cekmece.acik}
      kapat={cekmece.kapat}
      kod={kod}
      baslik={t('crm:kart.durumBasligi', { ad })}
    >
      <KayitSayfasiGovdesi
        durum={model.durum}
        hataMesaji={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      >
        {!model.aday ? null : CRM_KIPI ? (
          <GenelDurum aday={model.aday} />
        ) : (
          <GorusmeSonucu
            aday={model.aday}
            personel={model.personel}
            gorevler={model.gorevler}
            notIslemi={model.notIslemi}
            takipOnerileri={model.takipOnerileri}
            siradakineGec={null}
          />
        )}
      </KayitSayfasiGovdesi>
    </KartCekmecesi>
  );
}

/** Adayın durumunu karttan değiştiren pencere. Aday sayfasındaki sonuç alanıyla aynıdır. */
export function DurumCekmecesi({ cekmece }: { cekmece: KartCekmecesiModeli }) {
  const { secili } = cekmece;
  return secili ? (
    <Icerik key={secili.kod} kod={secili.kod} ad={secili.ad} cekmece={cekmece} />
  ) : null;
}
