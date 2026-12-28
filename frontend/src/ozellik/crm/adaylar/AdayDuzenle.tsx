import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import type { Aday, FormVerisi } from '../sorgular';
import { BenzerKayitlar } from './BenzerKayitlar';
import type { AdayModeli } from './useAday';
import { useBenzerOnayi } from './useBenzerOnayi';

/**
 * "Adayı düzenleyin" düğmesi ve çekmecesi. Bilgiler şu an değiştirilemiyorsa nedeni yazar.
 * Kararı sunucu verir. Örneğin fırsata dönüşen aday düzenlenmez.
 * Telefon ya da e-posta değiştiyse benzer kayıt aranır. Benzer kayıt varsa çekmece açık kalır.
 */
export function AdayDuzenle({ model, aday }: { model: AdayModeli; aday: Aday }) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const onay = useBenzerOnayi(aday.kod);
  if (!model.izin.yazabilir || !model.duzenleme) return null;
  if (!model.duzenleme.acik) return <p className={stiller.ikincilCumle}>{model.duzenleme.cumle}</p>;

  function kapat() {
    setAcik(false);
    onay.temizle();
  }

  async function kaydet(alanlar: FormVerisi, onayli: boolean) {
    await model.duzenle(alanlar, onayli);
    setSonuc(t('crm:aday.duzenlendi'));
    setAcik(false);
  }

  return (
    <>
      <EylemSatiri>
        <IkincilDugme
          onClick={() => {
            setSonuc(null);
            setAcik(true);
          }}
        >
          {t('crm:aday.duzenle')}
        </IkincilDugme>
      </EylemSatiri>
      <IslemDurumu sonuc={sonuc} hata={null} />
      <FormCekmecesi
        acik={acik}
        kapat={kapat}
        baslik={t('crm:aday.duzenle')}
        form="aday-duzenle"
        baslangic={model.duzenlemeDegerleri}
        gonderEtiketi={t('crm:islem.duzenleKaydet')}
        onDegis={onay.formDegisti}
        mesgul={onay.bekliyor}
        gonder={(alanlar) => onay.denetleyipKaydet(alanlar, kaydet)}
      >
        <BenzerKayitlar
          onay={onay}
          aciklama={t('crm:aday.benzerAciklama')}
          eylem={t('crm:aday.yineDeKaydet')}
        />
      </FormCekmecesi>
    </>
  );
}
