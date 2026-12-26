/**
 * Teklifi düzenleme ve kopyalama sayfasının ViewModel kancası.
 *
 * İki iş aynı formu kullanır. Formun ilk değerlerini sunucu verir.
 * Düzenleme aynı taslağı değiştirir. Kopyalama kaynağını bilen yeni bir taslak kaydeder.
 */
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import { useTeklifDuzenle, useTeklifEkle, useTeklifSorgusu, type FormVerisi } from '../sorgular';
import { useTeklifHesabi } from './useTeklifHesabi';

export type TeklifKipi = 'duzenle' | 'kopyala';

export function useTeklifDuzenleme(kod: string, kip: TeklifKipi) {
  const gezin = useNavigate();
  const gecerli = gecerliKodMu(kod);
  const sorgu = useTeklifSorgusu(gecerli ? kod : '');
  const teklif = sorgu.data ?? null;
  const firsatKodu = teklif?.firsat_kodu ?? '';
  const duzenleme = useTeklifDuzenle(kod);
  const ekleme = useTeklifEkle(firsatKodu, kod);
  // Form açılırken okunan sürüm kullanılır. Teklif o arada değişirse sunucu kaydı reddeder.
  const [acilis, setAcilis] = useState<{ degerler: FormVerisi; surum: string } | null>(null);
  if (teklif && acilis === null) {
    setAcilis({ degerler: teklif.form_degerleri, surum: teklif.surum });
  }
  const hesap = useTeklifHesabi(firsatKodu, acilis?.degerler ?? null);
  const kalemler = acilis?.degerler.kalemler;

  return {
    ...hesap,
    durum: sayfaDurumu(gecerli, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    kod,
    firsatAdi: teklif?.firsat_adi ?? '',
    kurumAdi: teklif?.kurum_adi ?? null,
    firsatKapali: teklif !== null && !teklif.firsat_acik,
    /** Gönderilen teklif düzenlenmez. Kullanıcı teklifi kopyalar. */
    duzenlenemez: kip === 'duzenle' && teklif !== null && teklif.durum !== 'taslak',
    /** Ürün kapandıysa sunucu o satırı ürünsüz verir. */
    kapananUrunVar:
      Array.isArray(kalemler) &&
      (kalemler as FormVerisi[]).some((kalem) => kalem.urun_kodu === undefined),
    baslangic: acilis?.degerler,
    kaydet: async (alanlar: FormVerisi) => {
      const yeni =
        kip === 'kopyala'
          ? await ekleme.mutateAsync(alanlar)
          : await duzenleme.mutateAsync({ alanlar, surum: acilis?.surum ?? '' });
      await gezin({ to: `/crm/teklifler/${yeni.kod}` });
    },
    kopyalamayaGit: () => void gezin({ to: `/crm/teklifler/${kod}/kopyala` }),
  };
}

export type TeklifDuzenlemeModeli = ReturnType<typeof useTeklifDuzenleme>;
