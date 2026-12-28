import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji } from '../ortak/model';
import { useMukerrerDenetimi, type FormVerisi, type MukerrerKaydi } from '../sorgular';

/** Formu kaydeden iş. `onay` doğruysa kullanıcı benzer kayıtları görmüş ve yine de kaydetmiştir. */
type Kaydet = (alanlar: FormVerisi, onay: boolean) => Promise<unknown>;

/**
 * Kayıttan önce benzer kayıt arar. Benzer kayıt varsa form kaydedilmez ve kayıtlar gösterilir.
 * Kullanıcı kayıtlara bakar. İsterse aynı bilgilerle yine de kaydeder. Yazdıkları kaybolmaz.
 * Form değişirse eski onay kalkar: `formDegisti`. Son bilgiler sonraki kayıtta yeniden denetlenir.
 * `tur` eklenen kaydın türüdür.
 * `adayKodu` verilirse yalnız o adayda değişen telefon ve e-posta aranır.
 */
export function useBenzerOnayi(adayKodu?: string, tur: 'aday' | 'kisi' | 'kurum' = 'aday') {
  const { t } = useTranslation();
  const denetim = useMukerrerDenetimi();
  const [benzerler, setBenzerler] = useState<MukerrerKaydi[]>([]);
  const [bekleyen, setBekleyen] = useState<{ alanlar: FormVerisi; kaydet: Kaydet } | null>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  function temizle() {
    setBenzerler([]);
    setBekleyen(null);
    setHata(null);
  }

  /** Benzer kayıt varsa `false` döner ve kaydetmez. */
  async function denetleyipKaydet(alanlar: FormVerisi, kaydet: Kaydet): Promise<boolean> {
    temizle();
    const eslesmeler = await denetim.mutateAsync({
      kayit_turu: tur,
      alanlar,
      ...(adayKodu ? { aday_kodu: adayKodu } : {}),
    });
    if (eslesmeler.length > 0) {
      setBenzerler(eslesmeler);
      setBekleyen({ alanlar, kaydet });
      return false;
    }
    await kaydet(alanlar, false);
    return true;
  }

  function yineDeKaydet() {
    if (!bekleyen || bekliyor) return;
    setBekliyor(true);
    setHata(null);
    bekleyen
      .kaydet(bekleyen.alanlar, true)
      .then(temizle)
      .catch((h: unknown) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')))
      .finally(() => setBekliyor(false));
  }

  /** Onay yalnız gösterilen bilgiler içindir. Kayıt sürerken form zaten kapalıdır. */
  function formDegisti() {
    if (bekleyen && !bekliyor) temizle();
  }

  return { benzerler, bekliyor, hata, denetleyipKaydet, yineDeKaydet, formDegisti, temizle };
}

export type BenzerOnayi = ReturnType<typeof useBenzerOnayi>;
