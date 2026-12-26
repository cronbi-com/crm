/**
 * Kaydın "Dosyalar" bölümünün ViewModel kancası.
 *
 * Dosyanın boyutunu ve türünü sunucu denetler. Bu kanca dosyayı yalnız yollar.
 * Kimin silebildiğini de sunucu söyler. Silme iki adımdır: önce onay sorulur, sonra silinir.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { tarih } from '@/uygulama/bicim';
import {
  ekGetir,
  useEkEkle,
  useEklerSorgusu,
  useEkSil,
  type Ek,
  type KayitTuru,
} from '../sorgular';
import { dosyaIndir, hataMesaji } from './model';
import { useIzinler } from './useIzinler';

export function useDosyalar(kayitTuru: KayitTuru, kayitKodu: string) {
  const { t } = useTranslation();
  const sorgu = useEklerSorgusu(kayitTuru, kayitKodu);
  const ekleme = useEkEkle(kayitTuru, kayitKodu);
  const silme = useEkSil();
  const izin = useIzinler();
  const [silinecekKod, setSilinecekKod] = useState<string | null>(null);
  const [indirilen, setIndirilen] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const ekler: readonly Ek[] = sorgu.data?.ekler ?? [];
  const silinecek = ekler.find((ek) => ek.kod === silinecekKod) ?? null;

  function basla() {
    setSonuc(null);
    setHata(null);
  }

  function basarisiz(h: unknown) {
    setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
  }

  /** Dosyayı ekler ve kodunu döner. Eklenemezse `null` döner. */
  async function ekle(dosya: File | null): Promise<string | null> {
    if (!dosya || ekleme.isPending || !izin.yazabilir) return null;
    basla();
    try {
      const eklenen = await ekleme.mutateAsync(dosya);
      setSonuc(t('crm:dosyalar.eklendi', { ad: eklenen.ad }));
      return eklenen.kod;
    } catch (h) {
      basarisiz(h);
      return null;
    }
  }

  async function indir(kod: string) {
    const ek = ekler.find((x) => x.kod === kod);
    if (!ek || indirilen !== null) return;
    basla();
    setIndirilen(kod);
    try {
      dosyaIndir(await ekGetir(kod), ek.ad);
      setSonuc(t('crm:dosyalar.indirildi', { ad: ek.ad }));
    } catch (h) {
      basarisiz(h);
    } finally {
      setIndirilen(null);
    }
  }

  async function sil() {
    if (!silinecek || silme.isPending) return;
    basla();
    try {
      await silme.mutateAsync(silinecek.kod);
      setSonuc(t('crm:dosyalar.silindi', { ad: silinecek.ad }));
      setSilinecekKod(null);
    } catch (h) {
      basarisiz(h);
    }
  }

  let durum: 'yukleniyor' | 'hata' | 'hazir' = 'hazir';
  if (sorgu.data === undefined) durum = sorgu.isError ? 'hata' : 'yukleniyor';

  return {
    durum,
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Hangi dosyanın eklenebildiğini söyleyen sunucu cümlesi. */
    kural: sorgu.data?.kural_cumlesi ?? '',
    /** Dosya seçme penceresinin gösterdiği uzantılar. Listeyi sunucu verir. */
    kabul: (sorgu.data?.izinli_uzantilar ?? []).join(','),
    dosyalar: ekler.map((ek) => ({
      kod: ek.kod,
      ad: ek.ad,
      boyutCumlesi: ek.boyut_cumlesi,
      ekleyenCumlesi: ek.siz
        ? t('crm:dosyalar.sizEklediniz', { tarih: tarih(ek.tarih) })
        : t('crm:dosyalar.ekleyen', { ad: ek.ekleyen_adi, tarih: tarih(ek.tarih) }),
      silinebilir: ek.silinebilir,
      indiriliyor: indirilen === ek.kod,
    })),
    ekle,
    /** Kullanıcı dosya ekleyebiliyorsa doğrudur. İzni sunucu verir. */
    eklenebilir: izin.yazabilir,
    ekleniyor: ekleme.isPending,
    indir,
    silinecek: silinecek ? { kod: silinecek.kod, ad: silinecek.ad } : null,
    silmeyiSor: (kod: string) => {
      basla();
      setSilinecekKod(kod);
    },
    vazgec: () => setSilinecekKod(null),
    sil,
    siliniyor: silme.isPending,
    sonuc,
    hata,
  };
}

export type DosyalarModeli = ReturnType<typeof useDosyalar>;
