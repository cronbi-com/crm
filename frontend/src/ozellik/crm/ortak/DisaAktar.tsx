import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { listeCsvGetir, type DisaAktarilanListe } from '../sorgular';
import { IslemDurumu } from './GorevListesi';
import { dosyaIndir, hataMesaji } from './model';

const DOSYA_ADLARI: Record<DisaAktarilanListe, string> = {
  aday: 'adaylar.csv',
  firsat: 'firsatlar.csv',
  kisi: 'kisiler.csv',
  kurum: 'kurumlar.csv',
};

/** Dışa aktarma işinin durumu. Dosyayı sunucu hazırlar. Bu kanca yalnız indirir. */
export function useDisaAktar(tur: DisaAktarilanListe) {
  const { t } = useTranslation();
  const [bekliyor, setBekliyor] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  async function indir() {
    if (bekliyor) return;
    setBekliyor(true);
    setSonuc(null);
    setHata(null);
    try {
      dosyaIndir(await listeCsvGetir(tur), DOSYA_ADLARI[tur]);
      setSonuc(t('crm:aktarim.indirildi'));
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    } finally {
      setBekliyor(false);
    }
  }

  return { indir, bekliyor, sonuc, hata };
}

/**
 * "Listeyi dışa aktarın" düğmesi. Kullanıcı görebildiği kayıtları Excel ile açılan dosya olarak alır.
 * Düğme ikincil düğmedir. Sonuç cümlesi düğmenin altında yazar.
 */
export function DisaAktar({ tur }: { tur: DisaAktarilanListe }) {
  const { t } = useTranslation();
  const model = useDisaAktar(tur);
  return (
    <>
      <IkincilDugme loading={model.bekliyor} onClick={() => void model.indir()}>
        {t('crm:aktarim.disaAktar')}
      </IkincilDugme>
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
    </>
  );
}
