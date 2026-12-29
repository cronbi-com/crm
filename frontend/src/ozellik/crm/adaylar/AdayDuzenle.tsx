import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import crm from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { KayitYonetimi } from '../ortak/silme/KayitYonetimi';
import { useDuzenleme } from '../ortak/silme/useDuzenleme';
import { useAcilisKaydi } from '../ortak/useAcilisKaydi';
import { useFirsatSorgusu, type Aday, type FormVerisi } from '../sorgular';
import { BenzerKayitlar } from './BenzerKayitlar';
import type { AdayModeli } from './useAday';
import { useBenzerOnayi } from './useBenzerOnayi';

/** Dönüşen adayın bilgileri artık kişide ve kurumda durur. İki sayfayı da fırsat gösterir. */
function DonusenYollari({ firsatKodu }: { firsatKodu: string }) {
  const { t } = useTranslation();
  const firsat = useFirsatSorgusu(firsatKodu).data?.firsat;
  if (!firsat) return null;
  return (
    <div className={crm.kayitBaglantilari}>
      {firsat.kisi_kodu && firsat.kisi_adi ? (
        <Link to={`/crm/kisiler/${firsat.kisi_kodu}`} className={crm.kayitBaglantisi}>
          {t('crm:aday.kisiyiAcin')}
        </Link>
      ) : null}
      {firsat.kurum_kodu && firsat.kurum_adi ? (
        <Link to={`/crm/kurumlar/${firsat.kurum_kodu}`} className={crm.kayitBaglantisi}>
          {t('crm:aday.kurumuAcin')}
        </Link>
      ) : null}
    </div>
  );
}

/**
 * Adayın "Düzenleyin" ve "Silin" düğmeleri ile düzenleme çekmecesi. Bilgiler şu an değiştirilemiyorsa nedeni yazar.
 * Kararı sunucu verir. Örneğin fırsata dönüşen aday düzenlenmez.
 * Telefon ya da e-posta değiştiyse benzer kayıt aranır. Benzer kayıt varsa çekmece açık kalır.
 */
export function AdayDuzenle({ model, aday }: { model: AdayModeli; aday: Aday }) {
  const { t } = useTranslation();
  const { acik, ac, kapat: formuKapat } = useDuzenleme();
  const duzenlenir = model.izin.yazabilir && model.duzenleme !== null;
  // Açık form, aday o sırada fırsata dönüşse de kapanmaz. Yazılanlar kalır ve nedeni sunucu söyler.
  const [formAcik, setFormAcik] = useState(false);
  const acilir = acik && duzenlenir && (formAcik || model.duzenleme?.acik === true);
  if (acilir !== formAcik) setFormAcik(acilir);
  const acilis = useAcilisKaydi(
    formAcik,
    model.duzenlemeDegerleri ? { degerler: model.duzenlemeDegerleri, surum: aday.surum } : null,
  );
  const [sonuc, setSonuc] = useState<string | null>(null);
  const onay = useBenzerOnayi({
    aday: { kod: aday.kod, surum: acilis.surum, guncelSurum: aday.surum },
    birlesince: formuKapat,
  });

  function kapat() {
    formuKapat();
    onay.temizle();
  }

  async function kaydet(alanlar: FormVerisi, onayli: boolean) {
    try {
      await model.duzenle(alanlar, onayli, acilis.surum);
    } catch (h) {
      // Uyarının düğmesi formun dışındadır. Aday değiştiyse uyarı kalkar ve form nedeni yazar.
      if (onayli && acilis.eskidiMi(h)) return;
      throw h;
    }
    setSonuc(t('crm:aday.duzenlendi'));
    formuKapat();
  }

  return (
    <>
      <KayitYonetimi
        duzenle={
          duzenlenir
            ? {
                etiket: t('crm:aday.duzenle'),
                ac: () => {
                  setSonuc(null);
                  ac();
                },
                engel: model.duzenleme?.acik ? null : model.duzenleme?.cumle,
                yollar: model.donusenFirsat?.kod ? (
                  <DonusenYollari firsatKodu={model.donusenFirsat.kod} />
                ) : null,
              }
            : null
        }
        silinmez={aday.durum === 'donustu'}
        sil={{ tur: 'adaylar', kod: aday.kod, ad: aday.ad, surum: aday.surum }}
      />
      <IslemDurumu sonuc={sonuc} hata={null} />
      <FormCekmecesi
        acik={formAcik}
        kapat={kapat}
        baslik={t('crm:aday.duzenle')}
        aciklama={
          model.izin.sorumluAtayabilir
            ? t('crm:aday.duzenleAciklama')
            : t('crm:aday.duzenleAciklamaOrtak')
        }
        form="aday-duzenle"
        acilis={acilis}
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
