/**
 * Aday listesinin ViewModel kancası.
 *
 * Süzgeç ve arama adreste durur. Böylece adaydan geri dönünce liste aynı süzgeçle açılır.
 * Durum süzgecini sunucu uygular. Ad ve kurum araması yalnız gösterim işidir.
 * Sayıları ve sırayı sunucu verir. Burada tarih karşılaştırması yapılmaz.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import {
  adayDurumAdi,
  adayDurumuCoz,
  alanlardaVarMi,
  aramaMetni,
  hataMesaji,
} from '../ortak/model';
import { gorunumuKoru } from '../ortak/useGorunum';
import { useAdaylarSorgusu, type Aday, type AdayDurumu, type IsZamani } from '../sorgular';

const LISTE_ADRESI = '/crm/adaylar';

export type AdaySecimi = AdayDurumu | 'hepsi';

export interface AdaySuzgeci {
  durum?: AdayDurumu;
  ara?: string;
}

export interface AdayKarti {
  kod: string;
  ad: string;
  kurumAdi: string;
  durum: AdayDurumu;
  durumMetni: string;
  /** Sıradaki işin cümlesi. İş yoksa `null`. */
  is: string | null;
  isZamani: IsZamani | null;
  isGunu: string | null;
  adres: string;
  /** Kaydın sürümü. Panoda durum değişirken sunucuya geri gönderilir. */
  surum: string;
}

/** Adres sorgusunu okur. Tanınmayan değerler yok sayılır. */
export function adaySuzgeciOku(arama: Record<string, unknown>): AdaySuzgeci {
  const durum = adayDurumuCoz(arama.durum);
  const ara = aramaMetni(arama.ara);
  return { ...(durum ? { durum } : {}), ...(ara ? { ara } : {}) };
}

function kart(t: TFunction, aday: Aday): AdayKarti {
  return {
    kod: aday.kod,
    ad: aday.ad,
    kurumAdi: aday.kurum_adi,
    durum: aday.durum,
    durumMetni: adayDurumAdi(t, aday.durum),
    is: aday.siradaki_is,
    isZamani: aday.siradaki_is_zamani,
    isGunu: aday.siradaki_is_tarihi,
    adres: `${LISTE_ADRESI}/${aday.kod}`,
    surum: aday.surum,
  };
}

/** Özet cümleleri. Sayılar sunucudan gelir. */
export function adayOzeti(
  t: TFunction,
  ozet: { toplam: number; bugun_is: number; gecikmis_is: number },
  personel: boolean,
): string[] {
  const toplam = personel
    ? t('crm:adaylar.ozet.projeToplam', { sayi: sayi(ozet.toplam) })
    : t('crm:adaylar.ozet.toplam', { sayi: sayi(ozet.toplam) });
  let bugun = t('crm:adaylar.ozet.bugunYok');
  if (ozet.bugun_is > 0) {
    bugun = personel
      ? t('crm:adaylar.ozet.projeBugun', { sayi: sayi(ozet.bugun_is) })
      : t('crm:adaylar.ozet.bugun', { sayi: sayi(ozet.bugun_is) });
  }
  const gecikmis =
    ozet.gecikmis_is > 0
      ? t('crm:adaylar.ozet.gecikmis', { sayi: sayi(ozet.gecikmis_is) })
      : t('crm:adaylar.ozet.gecikmisYok');
  return [toplam, bugun, gecikmis];
}

export function useAdayListesi() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const suzgec = adaySuzgeciOku(arama);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;

  const sorgu = useAdaylarSorgusu(suzgec.durum ?? null, oturum !== null);
  const butun = useMemo(() => sorgu.data?.adaylar ?? [], [sorgu.data]);
  const kartlar = useMemo(
    () =>
      butun
        .filter((aday) => alanlardaVarMi(suzgec.ara, aday.ad, aday.kurum_adi))
        .map((aday) => kart(t, aday)),
    [butun, suzgec.ara, t],
  );

  /** Süzgeç değişince geçmişe adım eklenir. Geri tuşu önceki listeyi getirir. */
  function yaz(yeni: AdaySuzgeci) {
    // Seçili görünüm adreste kalır. Yalnız süzgeç değişir.
    void gezin({
      to: LISTE_ADRESI,
      search: { ...adaySuzgeciOku({ ...yeni }), ...gorunumuKoru(arama) },
    });
  }

  const hata = sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;
  const yukleniyor = oturumYukleniyor || (oturum !== null && sorgu.isPending);
  const yuklendi = !yukleniyor && sorgu.isSuccess;
  const ozet = sorgu.data?.ozet;

  return {
    yukleniyor,
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hataMesaji(hata),
    tekrarDene: () => void sorgu.refetch(),
    personel,
    suzgec,
    ozetBasligi: personel ? t('crm:adaylar.ozet.projeBaslik') : t('crm:adaylar.ozet.baslik'),
    ozet: yuklendi && ozet && ozet.toplam > 0 ? adayOzeti(t, ozet, personel) : [],
    /** Hiç aday yok mu? Süzgeç seçiliyken bu, o durumda aday olmadığını söyler. */
    bos: yuklendi && butun.length === 0,
    aramaSonucu:
      yuklendi && suzgec.ara
        ? t('crm:adaylar.liste.aramaSonucu', { ara: suzgec.ara, sayi: sayi(kartlar.length) })
        : null,
    aramadaYok: yuklendi && butun.length > 0 && kartlar.length === 0,
    kartlar,
    secimDegeri: (suzgec.durum ?? 'hepsi') as AdaySecimi,
    durumSec: (deger: string) => yaz({ ara: suzgec.ara, durum: adayDurumuCoz(deger) ?? undefined }),
    aramaYap: (ara: string) => yaz({ durum: suzgec.durum, ara }),
    temizle: () => yaz({}),
  };
}

export type AdayListesiModeli = ReturnType<typeof useAdayListesi>;
