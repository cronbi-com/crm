import { useState } from 'react';
import {
  isEkle,
  isSil,
  isSonucu,
  useSaha,
  type RandevuTuru,
  type VerilenRandevu,
} from '@/baglanti/saha';
import { useBosSaatler } from '../sorgular';
import { ILK_GUN_SAYISI } from './gunler';

const RANDEVU_BEKLEME_MS = 15_000;

/** Ekranın o anki sorusu. */
export type RandevuSorusu = 'tur' | 'gun' | 'saat' | 'onay';

export interface RandevuSecimi {
  tur?: RandevuTuru;
  tarih?: string;
  saat?: string;
}

/**
 * Randevu seçimi: önce iş, sonra gün, sonra boş saat. Her ekranda tek soru vardır.
 * Seçilen saat o sırada dolarsa ekran bunu söyler ve boş saatleri yeniden okur.
 */
export function useRandevuSecimi({
  musteri,
  secim,
  degistir,
  verildi,
}: {
  musteri: string;
  secim: RandevuSecimi;
  degistir: (secim: RandevuSecimi) => void;
  verildi: () => void;
}) {
  const kayit = useSaha().musteriler[musteri];
  const [gunSayisi, setGunSayisi] = useState(ILK_GUN_SAYISI);
  const [dolanSaat, setDolanSaat] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const soru: RandevuSorusu = !secim.tur
    ? 'tur'
    : !secim.tarih
      ? 'gun'
      : !secim.saat
        ? 'saat'
        : 'onay';
  const kod = kayit?.kod ?? '';
  // Saatler gün seçilince okunur. Müşteri daha kaydedilmediyse okunacak takvim yoktur.
  const saatler = useBosSaatler(kod, kod && soru !== 'tur' ? secim.tarih : undefined);

  function sec(yeni: RandevuSecimi) {
    setHata(null);
    if (yeni.tarih !== secim.tarih || yeni.saat) setDolanSaat(null);
    degistir(yeni);
  }

  async function kaydet() {
    const { tur, tarih, saat } = secim;
    if (kaydediliyor || !tur || !tarih || !saat) return;
    setKaydediliyor(true);
    setHata(null);
    const randevu: VerilenRandevu = { tur, tarih, saat };
    const kimlik = isEkle(musteri, { tur: 'randevu', randevu });
    const sonuc = await isSonucu(kimlik, RANDEVU_BEKLEME_MS);
    setKaydediliyor(false);
    if (sonuc === 'bekliyor' || sonuc.durum !== 'hata') {
      verildi();
      return;
    }
    isSil(kimlik);
    if (sonuc.hata?.kod === 'saat-dolu') {
      setDolanSaat(saat);
      degistir({ tur, tarih });
      void saatler.refetch();
    } else setHata(sonuc.hata?.mesaj ?? null);
  }

  return {
    kayitVar: Boolean(kod),
    soru,
    secim,
    sec,
    gunSayisi,
    gunEkle: (adet: number) => setGunSayisi((s) => s + adet),
    saatler: saatler.isFetching && dolanSaat ? undefined : saatler.data?.saatler,
    saatHatasi: saatler.isError ? () => void saatler.refetch() : null,
    cevrimdisi: saatler.isPending && saatler.fetchStatus === 'paused',
    dolanSaat,
    hata,
    kaydediliyor,
    kaydet,
  };
}

export type RandevuSecimiModeli = ReturnType<typeof useRandevuSecimi>;
