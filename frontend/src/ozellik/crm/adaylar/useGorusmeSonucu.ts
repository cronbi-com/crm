/**
 * Görüşme sonucunun ViewModel kancası.
 *
 * Temsilci telefonu kapatınca durumu, notu ve sonraki takip gününü tek alanda yazar.
 * Hepsi tek istekle kaydedilir. Kayıt olmazsa yazılanlar ekranda kalır.
 * Yalnız not yazıldıysa not beklemeden listeye iner. Böylece art arda not yazılır.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { adayDurumMetni, hataMesaji } from '../ortak/model';
import { useGorusmeSonucuYaz, type Aday, type Gorev, type TakipOnerileri } from '../sorgular';
import type { NotIslemi } from '../ortak/useGorevIslemi';
import { useDurumSecici } from './useDurumSecici';

export const GORUSME_SECIMLERI = ['yok', 'arama', 'eposta', 'toplanti', 'ziyaret'] as const;
export type GorusmeSecimi = (typeof GORUSME_SECIMLERI)[number];

/** Bu durumları müşteriyle konuşan kişi seçer. Görüşme türü önce "telefonla" gelir. */
const KONUSULAN_DURUMLAR = new Set(['gorusuldu', 'tekrar-aranacak', 'aramayin']);

interface Taslak {
  takip: string | undefined;
  /** Kişinin seçtiği tür. Boşsa tür seçilen durumdan bulunur. */
  tur: GorusmeSecimi | null;
  gorevBitti: boolean;
}
const BOS: Taslak = { takip: undefined, tur: null, gorevBitti: false };

export function useGorusmeSonucu(
  aday: Aday,
  personel: boolean,
  gorevler: readonly Gorev[],
  notIslemi: NotIslemi,
  takipOnerileri: TakipOnerileri | null,
) {
  const { t } = useTranslation();
  const durum = useDurumSecici(aday, personel);
  const kaydetme = useGorusmeSonucuYaz();
  const [taslak, setTaslak] = useState<Taslak>(BOS);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [eksik, setEksik] = useState(false);

  const suruyor = aday.durum !== 'kayip' && aday.durum !== 'donustu' && aday.arama !== 'aramayin';
  const sorular = durum.secilen?.sorular ?? [];
  // Durum günü kendi soruyorsa ya da kaydı kapatıyorsa ayrıca takip günü sorulmaz.
  const takipAcik =
    !sorular.some((s) => s.alan === 'tarih') &&
    !durum.secilen?.kapatir &&
    (suruyor || durum.secim !== null);
  // "Açmadı" seçilince sonraki iş günü hazır gelir. Temsilcinin seçtiği gün önce gelir.
  const onerilen = takipOnerileri?.durumlar.find((x) => x.durum === durum.secilen?.kod)?.tarih;
  const takipGunu = takipAcik ? (taslak.takip ?? onerilen) : undefined;
  const konusuldu =
    durum.secim !== null &&
    (durum.secim.grup === 'ilgi' || KONUSULAN_DURUMLAR.has(durum.secim.durum));
  const tur = taslak.tur ?? (konusuldu ? 'arama' : 'yok');
  // Günü gelen ilk açık görev. Temsilci çoğu zaman bu görev için aramıştır.
  const gorev = gorevler.find((g) => g.durum === 'acik' && g.zaman !== 'sonra') ?? null;

  function degistir(yeni: Partial<Taslak>) {
    setTaslak((eski) => ({ ...eski, ...yeni }));
    setSonuc(null);
    setEksik(false);
    kaydetme.reset();
  }

  /** `gecilecek` doğruysa not da kaydın bitmesini bekler. Kaydedilemeyen not kaybolmaz. */
  function kaydet(bitince: (durumDegisti: boolean) => void, gecilecek = false) {
    if (kaydetme.isPending) return;
    setSonuc(null);
    const not = notIslemi.taslak.trim();
    const takip = takipGunu;
    const { secim } = durum;
    if (!secim && !not && !takip && tur === 'yok') {
      kaydetme.reset();
      setEksik(true);
      return;
    }
    setEksik(false);
    if (!gecilecek && !secim && !takip && tur === 'yok' && !(taslak.gorevBitti && gorev)) {
      kaydetme.reset();
      notIslemi.kaydet();
      bitince(false);
      return;
    }
    kaydetme.mutate(
      {
        kod: aday.kod,
        ...(secim ? { ...secim, surum: aday.surum } : {}),
        ...(not ? { not } : {}),
        ...(takip ? { takip_tarihi: takip } : {}),
        ...(tur === 'yok' ? {} : { gorusme_turu: tur }),
        ...(taslak.gorevBitti && gorev ? { tamamlanan_gorev: gorev.kod } : {}),
      },
      {
        onSuccess: (yeni) => {
          durum.sifirla();
          setTaslak(BOS);
          notIslemi.taslakDegistir('');
          setSonuc(
            secim
              ? t('crm:aday.durumDegisti', { durum: adayDurumMetni(t, yeni.aday) })
              : t('crm:gorusmeSonucu.kaydedildi'),
          );
          bitince(secim !== null);
        },
        onError: (h) => {
          // Seçilen saat bu sırada doldu. Kullanıcı yenilenen listeden başka saat seçer.
          if (h instanceof ApiHatasi && h.kod === 'saat-dolu') durum.cevapla({ saat: undefined });
        },
      },
    );
  }

  let hata = eksik ? t('crm:gorusmeSonucu.eksik') : notIslemi.hata;
  if (kaydetme.error) hata = hataMesaji(kaydetme.error) ?? t('crm:durum.islemHatasi');

  return {
    durum: {
      ...durum,
      grupAc: (kod: Parameters<typeof durum.grupAc>[0]) => {
        degistir({});
        durum.grupAc(kod);
      },
      durumSec: (kod: string) => {
        degistir({});
        durum.durumSec(kod);
      },
    },
    not: notIslemi.taslak,
    notYaz: (not: string) => {
      degistir({});
      notIslemi.taslakDegistir(not);
    },
    takipAcik,
    takip: takipGunu,
    takipYaz: (takip: string | undefined) => degistir({ takip }),
    tur: tur as GorusmeSecimi,
    turSec: (secilen: GorusmeSecimi) => degistir({ tur: secilen }),
    /** Bu görüşmeyle bitebilecek görev. Yoksa boştur. */
    gorev,
    gorevBitti: taslak.gorevBitti,
    gorevSec: (gorevBitti: boolean) => degistir({ gorevBitti }),
    kaydet,
    bekliyor: kaydetme.isPending,
    sonuc: sonuc ?? notIslemi.sonuc,
    hata,
  };
}
