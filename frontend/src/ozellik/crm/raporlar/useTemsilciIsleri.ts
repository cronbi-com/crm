/**
 * Temsilcilerin iş sayıları ve bir sayının arkasındaki kayıtlar.
 * Sayıları sunucu verir. Kanca sayı saymaz, yalnız işi olmayan temsilcileri ayırır.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sayi, tarih } from '@/uygulama/bicim';
import { kayitAdresi } from '../ortak/GorevListesi';
import { hataMesaji } from '../ortak/model';
import { useTemsilciKayitlariSorgusu, type TemsilciOlcutu, type TemsilciSatiri } from '../sorgular';
import { olcutAdi } from './adlar';
import type { RaporSuzgeciModeli } from './useRaporSuzgeci';

/** Sütunların sırası ve sayının yanıttaki alanı. */
export const OLCUTLER = [
  ['arama', 'arama_sayisi'],
  ['eposta', 'eposta_sayisi'],
  ['gorusme', 'gorusme_sayisi'],
  ['biten-gorev', 'biten_gorev_sayisi'],
  ['geciken-gorev', 'geciken_gorev_sayisi'],
  ['aranmamis-aday', 'aranmamis_aday_sayisi'],
] as const satisfies readonly (readonly [TemsilciOlcutu, keyof TemsilciSatiri])[];

const issizMi = (satir: TemsilciSatiri) => OLCUTLER.every(([, alan]) => satir[alan] === 0);

export function useTemsilciIsleri(suzgec: RaporSuzgeciModeli) {
  const { t } = useTranslation();
  const [hepsi, setHepsi] = useState(false);
  const { temsilciler: sorgu } = suzgec;
  const satirlar = sorgu.data?.temsilciler ?? [];
  // Tek temsilci varsa satırı sıfırlarla da görünür. "Hiç işim yok" da bir cevaptır.
  const isliler = satirlar.length === 1 ? satirlar : satirlar.filter((s) => !issizMi(s));
  const issizSayisi = satirlar.length - isliler.length;

  const olcut = OLCUTLER.find(([kod]) => kod === suzgec.acikOlcut)?.[0] ?? null;
  const kisi = suzgec.acikKisi ?? '';
  const acik = olcut !== null && kisi.length > 0;
  const kayitSorgusu = useTemsilciKayitlariSorgusu(acik ? olcut : null, kisi, suzgec.suzgec);
  const yanit = kayitSorgusu.data;

  return {
    yukleniyor: sorgu.isPending,
    hata: sorgu.isError && sorgu.data === undefined ? (hataMesaji(sorgu.error) ?? '') : null,
    tekrarDene: () => void sorgu.refetch(),
    satirlar: hepsi ? satirlar : isliler,
    issizSayisi: hepsi ? 0 : issizSayisi,
    hepsiniGoster: () => setHepsi(true),
    kayitlariAc: suzgec.kayitlariAc,
    pencere: {
      acik,
      kapat: suzgec.kayitlariKapat,
      baslik:
        acik && yanit
          ? t('crm:rapor.temsilci.pencere', {
              ad: yanit.sorumlu.ad,
              olcut: olcutAdi(t, olcut),
            })
          : olcut
            ? olcutAdi(t, olcut)
            : '',
      yukleniyor: acik && kayitSorgusu.isPending,
      hata: kayitSorgusu.isError ? (hataMesaji(kayitSorgusu.error) ?? '') : null,
      tekrarDene: () => void kayitSorgusu.refetch(),
      toplamCumlesi: yanit ? t('crm:rapor.temsilci.toplam', { sayi: sayi(yanit.toplam) }) : '',
      sinirCumlesi:
        yanit && yanit.toplam > yanit.kayitlar.length
          ? t('crm:rapor.temsilci.sinir', { sayi: sayi(yanit.kayitlar.length) })
          : null,
      kayitlar: (yanit?.kayitlar ?? []).map((k, sira) => ({
        anahtar: `${k.kayit_turu}-${k.kayit_kodu}-${sira}`,
        ad: k.kayit_adi,
        adres: kayitAdresi(k.kayit_turu, k.kayit_kodu),
        metin: k.metin,
        gun: k.tarih ? tarih(k.tarih) : null,
      })),
    },
  };
}

export type TemsilciPenceresiModeli = ReturnType<typeof useTemsilciIsleri>['pencere'];
