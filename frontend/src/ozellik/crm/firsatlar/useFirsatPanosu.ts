/**
 * Fırsat panosunun ViewModel kancası.
 *
 * Aşamaların sayısı ve toplamı sunucudan gelir. Burada toplam hesaplanmaz.
 * Fırsatları aşamasına göre ayırmak yalnız gösterim işidir.
 */
import { useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { asamaEtiketi, hataMesaji } from '../ortak/model';
import { useListeDenetimi } from '../ortak/liste/useListeDenetimi';
import { useListeAramasi } from '../ortak/useListeAramasi';
import {
  useFirsatPanosuSorgusu,
  type AsamaKodu,
  type Firsat,
  type FirsatPanosu,
  type IsZamani,
} from '../sorgular';
import { firsatAdresi } from './firsatAdresi';
import { gorunumOku } from './gorunumler/model';

export interface FirsatKarti {
  kod: string;
  /** Kaydın sürümü. Panoda taşıma bu sürümle yapılır. */
  surum: string;
  asamaKodu: AsamaKodu;
  ad: string;
  kurumAdi: string;
  tutar: number;
  asamaAdi: string;
  asamaEtiketi: EtiketDurumu;
  /** Beklenen kapanış günü. Bilinmiyorsa `null`. */
  kapanis: string | null;
  is: string | null;
  isZamani: IsZamani | null;
  isGunu: string | null;
  adres: string;
  /** Karttaki arama düğmesinin numarası: ilgili kişinin telefonu. Kuralı sunucu uygular. */
  aramaTelefonu: string | null;
  /** Sunucudan gelen kayıt. Tablo sütunlarını buradan okur. */
  kayit: Firsat;
}

export interface AsamaSutunu {
  kod: AsamaKodu;
  ad: string;
  acik: boolean;
  etiket: EtiketDurumu;
  firsatSayisi: number;
  /** Sunucunun verdiği toplam. Satış toplamını göremeyen kullanıcıda `null` gelir. */
  toplamTutar: number | null;
  sayiCumlesi: string;
  kartlar: FirsatKarti[];
}

type Arama = Record<string, unknown>;

/** `arama` listenin süzgecidir. "Sıradaki fırsat" aynı listede, `sutun` varsa aynı sütunda ilerler. */
export function firsatKarti(
  firsat: Firsat,
  acik: boolean,
  arama: Arama = {},
  sutun: AsamaKodu | null = null,
): FirsatKarti {
  return {
    kod: firsat.kod,
    surum: firsat.surum,
    asamaKodu: firsat.asama,
    ad: firsat.ad,
    kurumAdi: firsat.kurum_adi,
    tutar: firsat.tutar,
    asamaAdi: firsat.asama_adi,
    asamaEtiketi: asamaEtiketi({ kod: firsat.asama, acik }),
    kapanis: firsat.beklenen_kapanis,
    is: firsat.siradaki_is,
    isZamani: firsat.siradaki_is_zamani,
    isGunu: firsat.siradaki_is_tarihi,
    adres: firsatAdresi(firsat.kod, arama, sutun),
    aramaTelefonu: firsat.arama_telefonu,
    kayit: firsat,
  };
}

function sutunlar(t: TFunction, pano: FirsatPanosu, arama: Arama): AsamaSutunu[] {
  const panoda = gorunumOku(arama.gorunum) === 'pano';
  return [...pano.asamalar]
    .sort((x, y) => x.sira - y.sira)
    .map((asama) => ({
      kod: asama.kod,
      ad: asama.ad,
      acik: asama.acik,
      etiket: asamaEtiketi(asama),
      firsatSayisi: asama.firsat_sayisi,
      toplamTutar: asama.toplam_tutar,
      sayiCumlesi:
        asama.firsat_sayisi > 0
          ? t('crm:firsatlar.pano.sayi', { sayi: sayi(asama.firsat_sayisi) })
          : t('crm:firsatlar.pano.bos'),
      kartlar: pano.firsatlar
        .filter((firsat) => firsat.asama === asama.kod)
        .map((firsat) => firsatKarti(firsat, asama.acik, arama, panoda ? asama.kod : null)),
    }));
}

export function useFirsatPanosu() {
  const { t } = useTranslation();
  const arama: Arama = useSearch({ strict: false });
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const { ara, sorgu: aramaSorgusu, aramaYap, temizle } = useListeAramasi('/crm/firsatlar');
  const denetim = useListeDenetimi('firsat', '/crm/firsatlar', aramaSorgusu);
  const sorgu = useFirsatPanosuSorgusu(oturum !== null, { ...denetim.sorgu, ...aramaSorgusu });
  const pano = sorgu.data;
  const sirali = denetim.siralar.length > 0;

  const asamalar = useMemo(() => (pano ? sutunlar(t, pano, arama) : []), [arama, pano, t]);

  const hata = sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;
  const yukleniyor = oturumYukleniyor || (oturum !== null && sorgu.isPending);
  const ozet = pano?.ozet;

  const cumleler: string[] = [];
  if (ozet) {
    if (ozet.acik_sayisi === 0) cumleler.push(t('crm:firsatlar.ozet.acikYok'));
    else if (personel) {
      cumleler.push(t('crm:firsatlar.ozet.projeAcik', { sayi: sayi(ozet.acik_sayisi) }));
    } else cumleler.push(t('crm:firsatlar.ozet.acik', { sayi: sayi(ozet.acik_sayisi) }));
    if (ozet.kazanilan_sayisi > 0) {
      cumleler.push(
        personel
          ? t('crm:firsatlar.ozet.projeKazanilan', { sayi: sayi(ozet.kazanilan_sayisi) })
          : t('crm:firsatlar.ozet.kazanilan', { sayi: sayi(ozet.kazanilan_sayisi) }),
      );
    }
  }

  return {
    yukleniyor,
    denetim,
    yenileniyor: sorgu.isPlaceholderData,
    toplam: pano && !sorgu.isPlaceholderData ? pano.firsatlar.length : null,
    filtreHatasi: denetim.filtreHatasiMi(hata),
    filtredeYok:
      !sorgu.isPlaceholderData && pano?.firsatlar.length === 0 && denetim.kosul !== null && !ara,
    ara,
    aramaYap,
    temizle,
    aramaSonucu:
      pano && !sorgu.isPlaceholderData && ara
        ? t('crm:firsatlar.liste.aramaSonucu', { ara, sayi: sayi(pano.firsatlar.length) })
        : null,
    aramadaYok: !sorgu.isPlaceholderData && pano?.firsatlar.length === 0 && Boolean(ara),
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    personel,
    ozetBasligi: personel ? t('crm:firsatlar.ozet.projeBaslik') : t('crm:firsatlar.ozet.baslik'),
    ozet: {
      cumleler,
      /** Açık fırsatların sunucudan gelen toplamı. Açık fırsat yoksa `null`. */
      acikTutar: ozet && ozet.acik_sayisi > 0 ? ozet.acik_tutar : null,
      kazanilanTutar: ozet && ozet.kazanilan_sayisi > 0 ? ozet.kazanilan_tutar : null,
    },
    bos:
      !yukleniyor &&
      sorgu.isSuccess &&
      !sorgu.isPlaceholderData &&
      (pano?.firsatlar.length ?? 0) === 0 &&
      denetim.kosul === null &&
      !ara,
    asamalar,
    /**
     * Bütün fırsatlar. Tablo ve liste görünümü bunu kullanır.
     * Kullanıcı sıralama seçtiyse sunucunun sırası geçerlidir. Seçmediyse aşama sırası geçerlidir.
     */
    kartlar: useMemo(
      () =>
        sirali && pano
          ? pano.firsatlar.map((firsat) => firsatKarti(firsat, firsat.acik, arama))
          : asamalar.flatMap((asama) => asama.kartlar),
      [arama, asamalar, pano, sirali],
    ),
  };
}

export type FirsatPanosuModeli = ReturnType<typeof useFirsatPanosu>;
