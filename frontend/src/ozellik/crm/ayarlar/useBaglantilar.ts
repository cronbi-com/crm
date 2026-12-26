/**
 * "Hesap bağlantıları" sayfasının ViewModel kancası.
 *
 * Bağlantıyı sunucu kurar ve yürütür. Bu kanca durumu gösterir, bağlantıyı başlatır ve bitirir.
 * Durum cümlesini, bağlı adresi ve eşitleme cümlesini sunucu yazar.
 * Ön yüz parola ya da belirteç istemez ve saklamaz. İzin sağlayıcının kendi sayfasında verilir.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ORNEK_VERI_ETKIN, sorguAnahtari } from '@/baglanti/api';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { tarayiciPanosu } from '../ortak/panoyaYaz';
import {
  useBaglantiBaslat,
  useBaglantiEsitle,
  useBaglantiKaldir,
  useBaglantiKur,
  useBaglantilarSorgusu,
  type Baglanti,
  type BaglantiDurumu,
  type BaglantiTuru,
} from '../sorgular';
import {
  BEKLEME_SINIRI,
  donusuOku,
  DURUM_ETIKETI,
  DURUM_EYLEMI,
  SAGLAYICILAR,
  SORMA_ARALIGI,
  yetkiAdresiniCoz,
  type DonusSonucu,
} from './baglantiModeli';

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

/** Bağlanmayan hesabın satırı ne işe yaradığını söyler. */
function isCumlesi(t: TFunction, is: Baglanti['is']): string {
  switch (is) {
    case 'posta':
      return t('crm:baglanti.is.posta');
    case 'takvim':
      return t('crm:baglanti.is.takvim');
    case 'kisi':
      return t('crm:baglanti.is.kisi');
  }
}

function kaldirmaCumlesi(t: TFunction, is: Baglanti['is'], ad: string): string {
  switch (is) {
    case 'posta':
      return t('crm:baglanti.kaldirAciklama.posta', { ad });
    case 'takvim':
      return t('crm:baglanti.kaldirAciklama.takvim', { ad });
    case 'kisi':
      return t('crm:baglanti.kaldirAciklama.kisi', { ad });
  }
}

function donusCumlesi(t: TFunction, sonuc: Exclude<DonusSonucu, 'tamam'>): string {
  switch (sonuc) {
    case 'izin-verilmedi':
      return t('crm:baglanti.donus.izinVerilmedi');
    case 'izin-eksik':
      return t('crm:baglanti.donus.izinEksik');
    case 'yonetici-onayi':
      return t('crm:baglanti.donus.yoneticiOnayi');
    case 'baglanamadi':
      return t('crm:baglanti.donus.baglanamadi');
  }
}

/** Sunucunun arka planda yaptığı eşitleme. Son eşitleme zamanı değişince iş bitmiştir. */
interface Eslesme {
  tur: string;
  onceki: string | null;
}

/** Süren iş: hangi bağlantıda ne yapılıyor? */
interface Bekleyen {
  tur: BaglantiTuru;
  is: 'bagla' | 'kaldir' | 'esitle' | 'kur';
}

export function useBaglantilar() {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const istemci = useQueryClient();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  // Dönüş sonucu bir kez okunur. Adres hemen temizlenir. Sayfa yenilenince eski sonuç görünmez.
  const [donus] = useState(() => donusuOku(arama));
  const [suren, setSuren] = useState<Eslesme | null>(
    donus?.sonuc === 'tamam' ? { tur: donus.tur, onceki: null } : null,
  );
  const sorgu = useBaglantilarSorgusu(suren ? SORMA_ARALIGI : false);
  const baslatma = useBaglantiBaslat();
  const kaldirma = useBaglantiKaldir();
  const esitleme = useBaglantiEsitle();
  const kurma = useBaglantiKur();
  const [bekleyen, setBekleyen] = useState<Bekleyen | null>(null);
  const [kaldirilacak, setKaldirilacak] = useState<BaglantiTuru | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const baglantilar = sorgu.data?.baglantilar ?? [];

  const surenSatir = suren ? baglantilar.find((x) => x.tur === suren.tur) : undefined;
  if (
    suren &&
    surenSatir &&
    (surenSatir.son_esitleme !== suren.onceki || surenSatir.durum === 'hata')
  ) {
    setSuren(null);
    if (surenSatir.durum !== 'hata')
      setSonuc(t('crm:baglanti.esitlemeBitti', { ad: surenSatir.ad }));
  }

  const donusVar = donus !== null;
  useEffect(() => {
    if (donusVar) void gezin({ to: '.', search: {}, replace: true });
  }, [donusVar, gezin]);

  useEffect(() => {
    if (!suren) return undefined;
    const sayac = window.setTimeout(() => {
      setSuren(null);
      setHata(t('crm:baglanti.esitlemeUzadi'));
    }, BEKLEME_SINIRI);
    return () => {
      window.clearTimeout(sayac);
      // İş bitti. Kişi, görev ve e-posta listeleri yeni veriyi okur.
      void istemci.invalidateQueries({ queryKey: sorguAnahtari.crm() });
    };
  }, [suren, istemci, t]);

  // Kullanıcı izin sayfasından tarayıcının geri düğmesiyle döner. Tarayıcı ekranı olduğu gibi geri getirir.
  // Başlatma işi artık sürmez, düğmeler yeniden açılır.
  useEffect(() => {
    const geriGelindi = (olay: PageTransitionEvent) => {
      if (olay.persisted) setBekleyen(null);
    };
    window.addEventListener('pageshow', geriGelindi);
    return () => window.removeEventListener('pageshow', geriGelindi);
  }, []);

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
    const baglanti = basla(tur, 'esitle');
    if (!baglanti) return;
    esitleme.mutate(tur, {
      onSuccess: () => setSuren({ tur, onceki: baglanti.son_esitleme }),
      onError: hataYaz,
      onSettled: () => setBekleyen(null),
    });
  }

  /** Yönetici kişi bağlantısını takvimin ayarıyla kurar. */
  function kur(tur: BaglantiTuru) {
    const baglanti = basla(tur, 'kur');
    if (!baglanti) return;
    kurma.mutate(tur, {
      onSuccess: () => setSonuc(t('crm:baglanti.kurulum.kurulduSonucu', { ad: baglanti.ad })),
      onError: hataYaz,
      onSettled: () => setBekleyen(null),
    });
  }

  async function donusAdresiniKopyala(adres: string) {
    setHata(null);
    try {
      await tarayiciPanosu(Promise.resolve(adres));
      setSonuc(t('crm:baglanti.kurulum.kopyalandi'));
    } catch {
      setHata(t('crm:baglanti.kurulum.kopyalanamadi'));
    }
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
      onSuccess: () => {
        // Kaldırılan hesabın eşitlemesi beklenmez.
        setSuren((eski) => (eski?.tur === kaldirilacak ? null : eski));
        setSonuc(t('crm:baglanti.kaldirildi'));
      },
      onError: hataYaz,
      onSettled: () => {
        setBekleyen(null);
        setKaldirilacak(null);
      },
    });
  }

  const kartlar = baglantilar.map((b) => ({
    tur: b.tur,
    ad: b.ad,
    is: b.is,
    durum: b.durum,
    durumAdi: durumAdi(t, b.durum),
    etiketDurumu: DURUM_ETIKETI[b.durum],
    // Bağlanmayan hesap ne işe yaradığını, öteki durumlar sunucunun cümlesini yazar.
    cumle: b.durum === 'bagli-degil' ? isCumlesi(t, b.is) : b.durum === 'bagli' ? null : b.cumle,
    adres: b.adres,
    esitlemeCumlesi:
      b.durum === 'bagli' && suren?.tur === b.tur
        ? t('crm:baglanti.esitleniyor')
        : b.esitleme_cumlesi,
    kaldirmaCumlesi: kaldirmaCumlesi(t, b.is, b.ad),
    eylem: DURUM_EYLEMI[b.durum],
    /** Yalnız çalışan bağlantı eşitlenir. */
    esitlenebilir: b.durum === 'bagli',
    esitleniyor: suren?.tur === b.tur,
  }));

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    cumle: sorgu.data?.cumle ?? '',
    /** Örnek veri açıksa ekran bunu tek cümleyle söyler. */
    ornekVeri: ORNEK_VERI_ETKIN,
    /** Google ve Microsoft hesapları. Yönetici hiçbirini kurmadıysa grup tek cümle yazar. */
    gruplar: SAGLAYICILAR.map(({ kimlik, ad, turler }) => {
      const satirlar = kartlar.filter((k) => turler.includes(k.tur));
      return { kimlik, ad, satirlar, kuruldu: satirlar.some((k) => k.durum !== 'kurulmadi') };
    }),
    kartlar,
    /** İzin sayfasından başarısız dönüşün nedeni. */
    donusSorunu:
      donus && donus.sonuc !== 'tamam' && sonuc === null && bekleyen === null
        ? donusCumlesi(t, donus.sonuc)
        : null,
    /** Kurulum durumu. Sunucu yalnız ayarları yönetebilen kullanıcıya dolu gönderir. */
    kurulum: (sorgu.data?.kurulum ?? []).map((k) => ({
      tur: k.tur,
      ad: k.ad,
      kuruldu: k.kuruldu,
      durumAdi: k.kuruldu ? t('crm:baglanti.kurulum.kuruldu') : t('crm:baglanti.kurulum.kurulmadi'),
      cumle: k.cumle,
      takvimleKurulur: k.takvimle_kurulur,
      donusAdresi: k.donus_adresi,
    })),
    kur,
    donusAdresiniKopyala,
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
