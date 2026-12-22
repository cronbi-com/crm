/**
 * "Hesap bağlantıları" sayfasının ViewModel kancası.
 *
 * Bağlantıyı sunucu kurar ve yürütür. Bu kanca durumu gösterir, bağlantıyı başlatır ve bitirir.
 * Durum cümlesini, bağlı adresi ve eşitleme cümlesini sunucu yazar.
 * Ön yüz parola ya da belirteç istemez ve saklamaz. İzin sağlayıcının kendi sayfasında verilir.
 */
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useBaglantiBaslat,
  useBaglantiEsitle,
  useBaglantiKaldir,
  useBaglantilarSorgusu,
  type Baglanti,
  type BaglantiDurumu,
  type BaglantiTuru,
} from '../sorgular';
import { DURUM_ETIKETI, DURUM_EYLEMI, yetkiAdresiniCoz } from './baglantiModeli';

function durumAdi(t: TFunction, durum: BaglantiDurumu): string {
  switch (durum) {
    case 'kurulmadi':
      return t('crm:baglanti.durum.kurulmadi');
    case 'bagli-degil':
      return t('crm:baglanti.durum.bagliDegil');
    case 'bagli':
      return t('crm:baglanti.durum.bagli');
    case 'hata':
      return t('crm:baglanti.durum.hata');
  }
}

function isAdi(t: TFunction, is: Baglanti['is']): string {
  return is === 'posta' ? t('crm:baglanti.is.posta') : t('crm:baglanti.is.takvim');
}

/** Süren iş: hangi bağlantıda ne yapılıyor? */
interface Bekleyen {
  tur: BaglantiTuru;
  is: 'bagla' | 'kaldir' | 'esitle';
}

export function useBaglantilar() {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const sorgu = useBaglantilarSorgusu();
  const baslatma = useBaglantiBaslat();
  const kaldirma = useBaglantiKaldir();
  const esitleme = useBaglantiEsitle();
  const [bekleyen, setBekleyen] = useState<Bekleyen | null>(null);
  const [kaldirilacak, setKaldirilacak] = useState<BaglantiTuru | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const baglantilar = sorgu.data?.baglantilar ?? [];

  function basla(tur: BaglantiTuru, is: Bekleyen['is']): Baglanti | null {
    const baglanti = baglantilar.find((x) => x.tur === tur);
    if (!baglanti || bekleyen !== null) return null;
    setSonuc(null);
    setHata(null);
    setBekleyen({ tur, is });
    return baglanti;
  }

  const hataYaz = (h: unknown) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));

  /** İzin sayfasını aynı sekmede açar. Uygulama içi adres sayfayı yenilemeden açılır. */
  function adresiAc(adres: string) {
    const cozulen = yetkiAdresiniCoz(adres);
    if (cozulen === null) {
      setHata(t('crm:baglanti.adresGecersiz'));
      setBekleyen(null);
    } else if (cozulen.tur === 'ic') {
      void gezin({ to: cozulen.yol, search: cozulen.arama });
    } else {
      window.location.assign(cozulen.adres);
    }
  }

  /** Hesabı bağlar ya da yeniden bağlar. Sunucu izin sayfasının adresini verir. */
  function bagla(tur: BaglantiTuru) {
    const baglanti = baglantilar.find((x) => x.tur === tur);
    const eylem = baglanti ? DURUM_EYLEMI[baglanti.durum] : null;
    if (eylem !== 'bagla' && eylem !== 'yeniden-bagla') return;
    if (!basla(tur, 'bagla')) return;
    baslatma.mutate(
      // Sunucu, sağlayıcıdan dönünce kullanıcıyı bu yola gönderir. Yol tarayıcıdaki o anki yoldur.
      // Böylece ekran başka bir uygulamanın (panelin) içinde açıksa dönüş yine doğru yere olur.
      { tur, donusYolu: window.location.pathname },
      {
        onSuccess: (yanit) => adresiAc(yanit.adres),
        onError: (h) => {
          hataYaz(h);
          setBekleyen(null);
          void sorgu.refetch();
        },
      },
    );
  }

  function esitle(tur: BaglantiTuru) {
    if (!basla(tur, 'esitle')) return;
    esitleme.mutate(tur, {
      onSuccess: () => setSonuc(t('crm:baglanti.esitlemeIstendi')),
      onError: hataYaz,
      onSettled: () => setBekleyen(null),
    });
  }

  /** Kaldırma iki adımdır. Kullanıcı önce ne olacağını okur, sonra onaylar. */
  function kaldirmayiSor(tur: BaglantiTuru) {
    if (bekleyen !== null) return;
    setSonuc(null);
    setHata(null);
    setKaldirilacak(tur);
  }

  function kaldir() {
    if (kaldirilacak === null || !basla(kaldirilacak, 'kaldir')) return;
    kaldirma.mutate(kaldirilacak, {
      onSuccess: () => setSonuc(t('crm:baglanti.kaldirildi')),
      onError: hataYaz,
      onSettled: () => {
        setBekleyen(null);
        setKaldirilacak(null);
      },
    });
  }

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    cumle: sorgu.data?.cumle ?? '',
    /** Örnek veri açıksa ekran bunu tek cümleyle söyler. */
    ornekVeri: ORNEK_VERI_ETKIN,
    kartlar: baglantilar.map((b) => ({
      tur: b.tur,
      ad: b.ad,
      isAdi: isAdi(t, b.is),
      durum: b.durum,
      durumAdi: durumAdi(t, b.durum),
      etiketDurumu: DURUM_ETIKETI[b.durum],
      cumle: b.cumle,
      adresCumlesi: b.adres ? t('crm:baglanti.adres', { adres: b.adres }) : null,
      esitlemeCumlesi: b.esitleme_cumlesi,
      eylem: DURUM_EYLEMI[b.durum],
      /** Yalnız çalışan bağlantı eşitlenir. */
      esitlenebilir: b.durum === 'bagli',
    })),
    /** Kurulum durumu. Sunucu yalnız ayarları yönetebilen kullanıcıya dolu gönderir. */
    kurulum: (sorgu.data?.kurulum ?? []).map((k) => ({
      tur: k.tur,
      ad: k.ad,
      kuruldu: k.kuruldu,
      durumAdi: k.kuruldu ? t('crm:baglanti.kurulum.kuruldu') : t('crm:baglanti.kurulum.kurulmadi'),
      cumle: k.cumle,
    })),
    bagla,
    esitle,
    kaldirmayiSor,
    kaldir,
    vazgec: () => setKaldirilacak(null),
    kaldirilacak,
    bekleyen,
    sonuc,
    hata,
  };
}

export type BaglantilarModeli = ReturnType<typeof useBaglantilar>;
export type BaglantiKarti = BaglantilarModeli['kartlar'][number];
