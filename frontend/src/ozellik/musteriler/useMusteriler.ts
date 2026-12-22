import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi, tarih, tarihGunu, tutar } from '@/uygulama/bicim';
import { useMusterilerSorgusu, type Musteri, type MusteriDurumu } from './sorgular';

/**
 * Personel projenin bütün müşterilerini görür. Bu sayı yüzleri bulabilir.
 * Liste önce 30 müşteri gösterir. Düğme her basışta 30 müşteri daha açar.
 * Sayfa adresi değişmez. Gösterilen sayı yalnız ekranın durumudur.
 */
export const SAYFA_BOYU = 30;

const DURUMLAR: readonly MusteriDurumu[] = ['aktif', 'ayrildi', 'iade'];

export type SecimDegeri = MusteriDurumu | 'hepsi';

export interface MusteriSatiri {
  kod: string;
  ad: string;
  durum: MusteriDurumu;
  durumMetni: string;
  cumleler: string[];
}

export interface BosBilgisi {
  baslik: string;
  aciklama: string;
  /** Süzgeç seçiliyse süzgeci kaldıran düğmenin yazısı. */
  hepsiniGoster: string | null;
}

export interface MusterilerGorunumu {
  yukleniyor: boolean;
  hata: boolean;
  yetkiYok: boolean;
  tekrarDene: () => void;
  /** Koyu cevap bölümünün başlığı. */
  ozetBasligi: string;
  ozet: string[];
  bos: BosBilgisi | null;
  satirlar: MusteriSatiri[];
  dahaFazlaVar: boolean;
  sayfaMetni: string | null;
  dahaFazlaGoster: () => void;
  /** Yeni açılan ilk satırın sırası. Odak bu satıra taşınır. */
  yeniIlkSira: number | null;
  secimDegeri: SecimDegeri;
  secenekler: { value: SecimDegeri; label: string }[];
  durumSec: (deger: SecimDegeri) => void;
}

/** Adresteki değer bilinmiyorsa süzgeç yok sayılır. */
export function durumCoz(deger: unknown): MusteriDurumu | null {
  return typeof deger === 'string' && (DURUMLAR as readonly string[]).includes(deger)
    ? (deger as MusteriDurumu)
    : null;
}

export function durumMetni(t: TFunction, durum: MusteriDurumu): string {
  switch (durum) {
    case 'aktif':
      return t('musteriler:secim.aktif');
    case 'ayrildi':
      return t('musteriler:secim.ayrildi');
    case 'iade':
      return t('musteriler:secim.iade');
  }
}

export function ozetCumleleri(
  t: TFunction,
  liste: Musteri[],
  durum: MusteriDurumu | null,
  personel: boolean,
): string[] {
  const adet = sayi(liste.length);
  if (durum === null) {
    const aktif = sayi(liste.filter((m) => m.durum === 'aktif').length);
    return personel
      ? [
          t('musteriler:ozet.projeHepsi', { sayi: adet }),
          t('musteriler:ozet.aktifSayisi', { sayi: aktif }),
        ]
      : [
          t('musteriler:ozet.hepsi', { sayi: adet }),
          t('musteriler:ozet.aktifSayisi', { sayi: aktif }),
        ];
  }
  switch (durum) {
    case 'aktif':
      return [
        personel
          ? t('musteriler:ozet.projeAktif', { sayi: adet })
          : t('musteriler:ozet.aktif', { sayi: adet }),
      ];
    case 'ayrildi':
      return [
        personel
          ? t('musteriler:ozet.projeAyrildi', { sayi: adet })
          : t('musteriler:ozet.ayrildi', { sayi: adet }),
      ];
    case 'iade':
      return [
        personel
          ? t('musteriler:ozet.projeIade', { sayi: adet })
          : t('musteriler:ozet.iade', { sayi: adet }),
      ];
  }
}

export function bosBilgisi(
  t: TFunction,
  durum: MusteriDurumu | null,
  personel: boolean,
): BosBilgisi {
  if (durum === null) {
    return {
      baslik: personel ? t('musteriler:bos.projeHepsi') : t('musteriler:bos.hepsi'),
      aciklama: t('musteriler:bos.hepsiAciklama'),
      hepsiniGoster: null,
    };
  }
  const baslik =
    durum === 'aktif'
      ? t('musteriler:bos.aktif')
      : durum === 'ayrildi'
        ? t('musteriler:bos.ayrildi')
        : t('musteriler:bos.iade');
  return {
    baslik,
    aciklama: t('musteriler:bos.suzgecAciklama'),
    hepsiniGoster: t('musteriler:bos.hepsiniGoster'),
  };
}

/** Bir müşterinin bütün bilgisini düz cümlelere çevirir. Hesap yapmaz. */
function satirCumleleri(
  t: TFunction,
  m: Musteri,
  personel: boolean,
  ortakKodu: string | null,
): string[] {
  const cumleler: string[] = [];
  const satis = tarih(m.satis_tarihi);

  if (m.durum === 'aktif') {
    cumleler.push(
      personel
        ? t('musteriler:satir.beriProje', { tarih: satis })
        : t('musteriler:satir.beriOrtak', { tarih: satis }),
    );
  } else {
    cumleler.push(
      personel
        ? t('musteriler:satir.olduProje', { tarih: tarihGunu(m.satis_tarihi) })
        : t('musteriler:satir.olduOrtak', { tarih: tarihGunu(m.satis_tarihi) }),
    );
  }
  if (m.durum === 'ayrildi') {
    cumleler.push(
      m.ayrilma_tarihi
        ? t('musteriler:satir.ayrildi', { tarih: tarihGunu(m.ayrilma_tarihi) })
        : t('musteriler:satir.ayrildiTarihsiz'),
    );
  }
  if (m.durum === 'iade') {
    cumleler.push(t('musteriler:satir.iade'));
  }

  cumleler.push(
    m.toplam_odeme > 0
      ? t('musteriler:satir.odeme', { tutar: tutar(m.toplam_odeme) })
      : t('musteriler:satir.odemeYok'),
  );

  if (personel) {
    cumleler.push(
      m.toplam_hakedis > 0
        ? t('musteriler:satir.hakedisProje', { tutar: tutar(m.toplam_hakedis) })
        : t('musteriler:satir.hakedisProjeYok'),
    );
  } else {
    cumleler.push(
      m.toplam_hakedis > 0
        ? t('musteriler:satir.hakedisOrtak', { tutar: tutar(m.toplam_hakedis) })
        : t('musteriler:satir.hakedisOrtakYok'),
    );
  }

  const ben = personel ? null : ortakKodu;
  cumleler.push(
    ben !== null && m.kapatan_kodu === ben
      ? t('musteriler:satir.kapatanSiz')
      : t('musteriler:satir.kapatanBaska', { kod: m.kapatan_kodu }),
  );
  if (m.tanistiran_kodu) {
    cumleler.push(
      ben !== null && m.tanistiran_kodu === ben
        ? t('musteriler:satir.tanistiranSiz')
        : t('musteriler:satir.tanistiranBaska', { kod: m.tanistiran_kodu }),
    );
  }

  if (m.tanistirma_bitis_tarihi) {
    const son = tarih(m.tanistirma_bitis_tarihi);
    cumleler.push(
      m.tanistirma_gecerli
        ? t('musteriler:satir.tanistirmaGecerli', { tarih: son })
        : t('musteriler:satir.tanistirmaGecersiz', { tarih: son }),
    );
  }
  return cumleler;
}

/** "Müşterilerim" ekranının görünüm modeli. */
export function useMusteriler(): MusterilerGorunumu {
  const { t } = useTranslation();
  const arama = useSearch({ strict: false }) as Record<string, unknown>;
  const yonlendir = useNavigate();
  const durum = durumCoz(arama.durum);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const ortakKodu = oturum?.ortakKodu ?? null;

  const sorgu = useMusterilerSorgusu(durum, oturum !== null);
  const liste = useMemo(() => sorgu.data ?? [], [sorgu.data]);

  const anahtar = durum ?? 'hepsi';
  const [sayfa, setSayfa] = useState<{ anahtar: string; adet: number; onceki: number | null }>({
    anahtar,
    adet: SAYFA_BOYU,
    onceki: null,
  });
  const gecerliSayfa =
    sayfa.anahtar === anahtar ? sayfa : { anahtar, adet: SAYFA_BOYU, onceki: null };
  const gosterilen = Math.min(gecerliSayfa.adet, liste.length);
  const kalan = liste.length - gosterilen;

  const satirlar = useMemo(
    () =>
      liste.slice(0, gosterilen).map((m) => ({
        kod: m.kod,
        ad: m.ad,
        durum: m.durum,
        durumMetni: durumMetni(t, m.durum),
        cumleler: satirCumleleri(t, m, personel, ortakKodu),
      })),
    [liste, gosterilen, t, personel, ortakKodu],
  );

  const dahaFazlaGoster = useCallback(() => {
    setSayfa({
      anahtar,
      adet: gecerliSayfa.adet + SAYFA_BOYU,
      onceki: gecerliSayfa.adet,
    });
  }, [anahtar, gecerliSayfa.adet]);

  const durumSec = useCallback(
    (deger: SecimDegeri) => {
      const yeni = deger === 'hepsi' ? undefined : durumCoz(deger);
      void yonlendir({
        to: '.',
        search: (onceki: Record<string, unknown>) => {
          const sonraki: Record<string, unknown> = { ...onceki };
          if (yeni) sonraki.durum = yeni;
          else delete sonraki.durum;
          return sonraki;
        },
      });
    },
    [yonlendir],
  );

  const hataNesnesi = sorgu.error;
  const yetkiYok = hataNesnesi instanceof ApiHatasi && hataNesnesi.durum === 403;
  const yukleniyor = oturumYukleniyor || (oturum !== null && sorgu.isPending);
  const yuklendi = !yukleniyor && sorgu.isSuccess;

  return {
    yukleniyor,
    hata: hataNesnesi !== null && !yetkiYok,
    yetkiYok,
    tekrarDene: () => void sorgu.refetch(),
    ozetBasligi: personel ? t('musteriler:ozet.projeBaslik') : t('musteriler:ozet.baslik'),
    ozet: yuklendi && liste.length > 0 ? ozetCumleleri(t, liste, durum, personel) : [],
    bos: yuklendi && liste.length === 0 ? bosBilgisi(t, durum, personel) : null,
    satirlar,
    dahaFazlaVar: kalan > 0,
    sayfaMetni:
      kalan > 0
        ? t('musteriler:liste.sayfa', { gosterilen: sayi(gosterilen), kalan: sayi(kalan) })
        : null,
    dahaFazlaGoster,
    yeniIlkSira: gecerliSayfa.onceki,
    secimDegeri: durum ?? 'hepsi',
    secenekler: [
      { value: 'hepsi', label: t('musteriler:secim.hepsi') },
      { value: 'aktif', label: t('musteriler:secim.aktif') },
      { value: 'ayrildi', label: t('musteriler:secim.ayrildi') },
      { value: 'iade', label: t('musteriler:secim.iade') },
    ],
    durumSec,
  };
}
