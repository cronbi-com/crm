/**
 * Kaydın kartvizitlerini ekleyen, yenileyen ve silen ViewModel kancası.
 * Kimin yazabildiğini ve silebildiğini sunucu söyler. Fotoğraf cihazda küçülür, sonra gider.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { kimlikUret } from '@/baglanti/saha';
import { fotografiKucult } from '../../saha/fotograf';
import { useEkSil, useKartEkle, useEklerSorgusu, type KayitTuru } from '../../sorgular';
import { hataMesaji } from '../model';
import { useIzinler } from '../useIzinler';
import type { Yuz } from './kart';

export interface KartKaydi {
  tur: KayitTuru;
  kod: string;
}

/** Büyük fotoğraf penceresinin yapabildikleri. Çekim ekranı aynı işleri cihazdaki kartla yapar. */
export interface KartvizitModeli {
  yazabilir: boolean;
  silinebilir: (kod: string) => boolean;
  bekliyor: boolean;
  sonuc: string | null;
  hata: string | null;
  /** Yüzü çeker. Yüz doluysa yeni fotoğraf eskisinin yerine geçer. İş olmazsa `null` döner. */
  cek: (kart: string, yuz: Yuz, dosya: File) => Promise<string | null>;
  sil: (kod: string) => Promise<string | null>;
  /** Silinen fotoğraf "Geri alın" ile döner. O zaman silmeden önce soru sorulmaz. */
  geriAlinir?: boolean;
}

export function useKartvizitler({ tur, kod }: KartKaydi, pencereAcik: boolean) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const ekleme = useKartEkle(tur, kod);
  const silme = useEkSil();
  // Silme izni dosya listesindedir. Liste yalnız pencere açıkken istenir.
  const ekler = useEklerSorgusu(tur, pencereAcik ? kod : '').data?.ekler ?? [];
  const [hazirlaniyor, setHazirlaniyor] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  async function dene<T>(is: () => Promise<T>, basari: string): Promise<T | null> {
    setSonuc(null);
    setHata(null);
    setHazirlaniyor(true);
    try {
      const deger = await is();
      setSonuc(basari);
      return deger;
    } catch (h) {
      setHata(hataMesaji(h) ?? t('kartvizit:islemHatasi'));
      return null;
    } finally {
      setHazirlaniyor(false);
    }
  }

  async function gonder(dosya: File, kimlik: string, yuz: Yuz, kisi?: string): Promise<string> {
    let veri: Blob;
    try {
      veri = await fotografiKucult(dosya);
    } catch {
      setHata(t('saha:kart.fotografHatasi'));
      throw new Error('fotograf');
    }
    return (await ekleme.mutateAsync({ veri, kimlik, yuz, kisi })).kod;
  }

  return {
    yazabilir: izin.yazabilir,
    silinebilir: (kart: string) =>
      izin.yazabilir && (ekler.find((e) => e.kod === kart)?.silinebilir ?? false),
    bekliyor: hazirlaniyor,
    sonuc,
    hata,
    /** Yeni kart ekler. `kisi` karttaki kişinin kodudur, "ana" kaydın kendi kişisidir. */
    ekle: (dosya: File, kisi: string) =>
      dene(() => gonder(dosya, kimlikUret(), 'on', kisi), t('kartvizit:eklendi')),
    cek: (kart: string, yuz: Yuz, dosya: File) =>
      dene(() => gonder(dosya, kart, yuz), t('kartvizit:eklendi')),
    sil: (foto: string) =>
      dene(async () => {
        await silme.mutateAsync(foto);
        return foto;
      }, t('kartvizit:silindi')),
  } satisfies KartvizitModeli & Record<string, unknown>;
}
