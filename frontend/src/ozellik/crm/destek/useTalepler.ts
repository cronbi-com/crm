/**
 * "Destek talepleri" sayfasının ViewModel kancası.
 *
 * Süzgeç ve görünüm adreste durur. Süzmeyi, sırayı, özeti ve durum sayılarını sunucu verir.
 * Panoda talep başka duruma taşınır. Geçişe sunucu izin verir ya da vermez.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import { aramaMetni, hataMesaji, sayfaDurumu } from '../ortak/model';
import { useListeDenetimi } from '../ortak/liste/useListeDenetimi';
import { listeyiKoru } from '../ortak/useGorunum';
import { useIzinler } from '../ortak/useIzinler';
import {
  useTalepGuncelle,
  useTaleplerSorgusu,
  type TalepDurumu,
  type TalepOnceligi,
  type TalepSuzgeci,
} from '../sorgular';
import { ONCELIKLER, TALEP_DURUMLARI, talepKarti } from './model';

const ADRES = '/crm/destek';
export const TALEP_GORUNUMLERI = [
  'tablo',
  'pano',
  'bolunmus',
  'takvim',
  'huni',
  'pivot',
  'zaman',
] as const;
export type TalepGorunumu = (typeof TALEP_GORUNUMLERI)[number];
type Kapsam = NonNullable<TalepSuzgeci['kapsam']>;
const KAPSAMLAR: readonly Kapsam[] = ['hepsi', 'benim', 'atanmamis'];

export function useTalepler() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const guncelleme = useTalepGuncelle();
  const izin = useIzinler();
  const [tasimaSonucu, setTasimaSonucu] = useState<string | null>(null);
  const [tasimaHatasi, setTasimaHatasi] = useState<string | null>(null);

  const durum = TALEP_DURUMLARI.find((d) => d === arama.durum);
  const kapsam = KAPSAMLAR.find((k) => k === arama.kapsam && k !== 'hepsi');
  const oncelik = ONCELIKLER.find((o) => o === arama.oncelik);
  const ara = aramaMetni(arama.ara);
  const gorunum: TalepGorunumu = TALEP_GORUNUMLERI.find((g) => g === arama.gorunum) ?? 'tablo';
  const suzgec: TalepSuzgeci = {
    ...(durum ? { durum } : {}),
    ...(kapsam ? { kapsam } : {}),
    ...(oncelik ? { oncelik } : {}),
    ...(ara ? { ara } : {}),
  };
  const denetim = useListeDenetimi('talep', ADRES, suzgec);
  const sorgu = useTaleplerSorgusu({ ...suzgec, ...denetim.sorgu });
  const veri = sorgu.data;
  const kartlar = (veri?.talepler ?? []).map((talep) => talepKarti(t, talep));

  /**
   * Adresi yeni süzgeçle yazar. Boş süzgeç ve varsayılan görünüm adrese yazılmaz.
   * Koşullu filtre ve sıralama kalır. Temizleme filtreyi de siler.
   */
  function git(yeni: TalepSuzgeci, yeniGorunum: TalepGorunumu = gorunum, filtreyiSil = false) {
    void gezin({
      to: ADRES,
      search: {
        ...yeni,
        ...listeyiKoru({
          gorunum: yeniGorunum === 'tablo' ? undefined : yeniGorunum,
          filtre: filtreyiSil ? undefined : arama.filtre,
          sirala: arama.sirala,
        }),
      },
    });
  }

  /** Süzgecin bir alanını değiştirir. Alanların adresteki sırası hep aynıdır. */
  function degisen(yeni: {
    durum?: TalepDurumu | undefined;
    kapsam?: Kapsam | undefined;
    oncelik?: TalepOnceligi | undefined;
    ara?: string | undefined;
  }): TalepSuzgeci {
    const sonDurum = 'durum' in yeni ? yeni.durum : suzgec.durum;
    const sonKapsam = 'kapsam' in yeni ? yeni.kapsam : suzgec.kapsam;
    const sonOncelik = 'oncelik' in yeni ? yeni.oncelik : suzgec.oncelik;
    const sonAra = 'ara' in yeni ? yeni.ara : suzgec.ara;
    return {
      ...(sonDurum ? { durum: sonDurum } : {}),
      ...(sonKapsam ? { kapsam: sonKapsam } : {}),
      ...(sonOncelik ? { oncelik: sonOncelik } : {}),
      ...(sonAra ? { ara: sonAra } : {}),
    };
  }

  const ozet = veri?.ozet;
  return {
    denetim,
    yenileniyor: sorgu.isPlaceholderData,
    toplam: veri && !sorgu.isPlaceholderData ? kartlar.length : null,
    filtreHatasi: denetim.filtreHatasiMi(sorgu.error),
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    ozet: ozet
      ? [
          t('crm:destek.ozet.acik', { sayi: sayi(ozet.acik_sayisi) }),
          t('crm:destek.ozet.benim', { sayi: sayi(ozet.bana_atanan_sayisi) }),
          t('crm:destek.ozet.bekleyen', { sayi: sayi(ozet.yanit_bekleyen_sayisi) }),
          t('crm:destek.ozet.gecen', { sayi: sayi(ozet.sla_gecen_sayisi) }),
        ]
      : [],
    kartlar,
    /** Taleplerin topluca atanabildiği kişiler. Kullanıcının atama yetkisi yoksa liste boştur. */
    sorumlular: veri?.sorumlular ?? [],
    sonucCumlesi: t('crm:destek.sonuc', { sayi: sayi(kartlar.length) }),
    bos: veri !== undefined && !sorgu.isPlaceholderData && kartlar.length === 0,
    /** Pano sütunları. Sütunu ve sayıyı sunucu verir. Kart kendi durumunun sütununda durur. */
    sutunlar: (veri?.durumlar ?? []).map((sutun) => ({
      kod: sutun.kod,
      ad: sutun.ad,
      sayiCumlesi: t('crm:destek.pano.sayi', { sayi: sayi(sutun.sayi) }),
      kartlar: kartlar.filter((kart) => kart.durum === sutun.kod),
    })),
    durumSecenekleri: (veri?.durumlar ?? []).map((sutun) => ({
      value: sutun.kod,
      label: sutun.ad,
    })),
    suzgec: {
      durum: durum ?? 'hepsi',
      kapsam: kapsam ?? 'hepsi',
      oncelik: oncelik ?? 'hepsi',
      ara,
    },
    suzgecVar: Object.keys(suzgec).length > 0,
    durumSec: (deger: string) => git(degisen({ durum: TALEP_DURUMLARI.find((d) => d === deger) })),
    kapsamSec: (deger: string) =>
      git(degisen({ kapsam: KAPSAMLAR.find((k) => k === deger && k !== 'hepsi') })),
    oncelikSec: (deger: string) => git(degisen({ oncelik: ONCELIKLER.find((o) => o === deger) })),
    aramaYap: (metin: string) => git(degisen({ ara: metin.trim() || undefined })),
    temizle: () => git({}, gorunum, true),
    gorunum,
    gorunumSec: (deger: string) =>
      git(suzgec, TALEP_GORUNUMLERI.find((g) => g === deger) ?? 'tablo'),
    /** Kullanıcının bu ekranda yapabildikleri. İzni sunucu verir. */
    izin,
    /** Yazamayan kullanıcı kartı sürükleyemez. Pano o zaman yalnız okunur. */
    tasinabilir: izin.yazabilir,
    tasima: {
      /** Kartı başka durumun sütununa taşır. Aynı sütuna bırakılan kart için istek gitmez. */
      tasi: (kartKodu: string, kaynak: string, hedef: string) => {
        const kart = kartlar.find((k) => k.kod === kartKodu);
        const yeniDurum = TALEP_DURUMLARI.find((d) => d === hedef);
        if (!kart || !yeniDurum || kaynak === hedef || guncelleme.isPending) return;
        if (!izin.yazabilir) return;
        setTasimaSonucu(null);
        setTasimaHatasi(null);
        guncelleme.mutate(
          { kod: kart.kod, istek: { durum: yeniDurum, surum: kart.surum } },
          {
            onSuccess: (yeni) =>
              setTasimaSonucu(t('crm:destek.pano.tasindi', { durum: yeni.talep.durum_adi })),
            onError: (h) => setTasimaHatasi(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
          },
        );
      },
      bekliyor: guncelleme.isPending,
      sonuc: tasimaSonucu,
      hata: tasimaHatasi,
      ipucu: t('crm:destek.pano.surukle'),
    },
  };
}

export type TaleplerModeli = ReturnType<typeof useTalepler>;
