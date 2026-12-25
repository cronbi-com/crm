/**
 * Dışa aktarmanın ViewModel kancası. Kullanıcı önce dosya türünü seçer, sonra dosyayı indirir.
 * Dosyayı sunucu hazırlar. Bu kanca yalnız seçimi tutar, dosyayı ister ve tarayıcıya indirtir.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  listeDosyasiGetir,
  type DisaAktarilanListe,
  type DisaAktarmaBicimi,
  type EkrandakiListe,
} from '../sorgular';
import { dosyaIndir, hataMesaji } from './model';

/** Dosya adının uzantısız hâli. Uzantıyı seçilen dosya türü verir. */
const DOSYA_ADLARI: Record<DisaAktarilanListe, string> = {
  aday: 'adaylar',
  firsat: 'firsatlar',
  kisi: 'kisiler',
  kurum: 'kurumlar',
};

/** Dosya türleri, ekrandaki sırayla. İlk tür varsayılandır. */
const BICIMLER: readonly DisaAktarmaBicimi[] = ['xlsx', 'csv'];

export function useDisaAktar(tur: DisaAktarilanListe, ekrandaki?: EkrandakiListe) {
  const { t } = useTranslation();
  const [bicim, setBicim] = useState<DisaAktarmaBicimi>('xlsx');
  const [bekliyor, setBekliyor] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  async function indir() {
    if (bekliyor) return;
    setBekliyor(true);
    setSonuc(null);
    setHata(null);
    try {
      dosyaIndir(await listeDosyasiGetir(tur, bicim, ekrandaki), `${DOSYA_ADLARI[tur]}.${bicim}`);
      setSonuc(t('crm:aktarim.indirildi'));
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    } finally {
      setBekliyor(false);
    }
  }

  return {
    /** Dosya türü seçenekleri. İlk seçenek Excel dosyasıdır. */
    secenekler: [
      { value: 'xlsx', label: t('crm:aktarim.dosyaTuru.xlsx') },
      { value: 'csv', label: t('crm:aktarim.dosyaTuru.csv') },
    ],
    bicim,
    /** Seçimi değiştirir. Tanınmayan değer yok sayılır. Eski sonuç cümlesi silinir. */
    bicimSec: (deger: string) => {
      const yeni = BICIMLER.find((b) => b === deger);
      if (!yeni) return;
      setBicim(yeni);
      setSonuc(null);
      setHata(null);
    },
    /** Seçili dosya türünü anlatan cümle. */
    aciklama:
      bicim === 'xlsx'
        ? t('crm:aktarim.dosyaTuru.aciklama.xlsx')
        : t('crm:aktarim.dosyaTuru.aciklama.csv'),
    indir,
    bekliyor,
    sonuc,
    hata,
  };
}

export type DisaAktarModeli = ReturnType<typeof useDisaAktar>;
