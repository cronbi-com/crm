/**
 * Yeni teklif sayfasının ViewModel kancası.
 *
 * Fırsatı sunucudan okur. İskontoyu, KDV'yi ve toplamı sunucu hesaplar.
 */
import { useNavigate } from '@tanstack/react-router';
import { gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import { useFirsatSorgusu, useTeklifEkle, type FormVerisi } from '../sorgular';
import { useTeklifHesabi } from './useTeklifHesabi';

/** Yeni teklif bir kalem satırıyla açılır. Kullanıcı yalnız ürünü seçer. */
const ILK_DEGERLER: FormVerisi = { kalemler: [{ miktar: 1, iskonto_yuzdesi: 0 }] };

export function useYeniTeklif(firsatKodu: string) {
  const gezin = useNavigate();
  const gecerli = gecerliKodMu(firsatKodu);
  const firsatSorgusu = useFirsatSorgusu(gecerli ? firsatKodu : '');
  const firsat = firsatSorgusu.data?.firsat ?? null;
  const ekleme = useTeklifEkle(firsatKodu);
  const hesap = useTeklifHesabi(gecerli ? firsatKodu : '');

  return {
    ...hesap,
    durum: sayfaDurumu(gecerli, firsatSorgusu),
    hataMesaji: hataMesaji(firsatSorgusu.error),
    tekrarDene: () => void firsatSorgusu.refetch(),
    firsatAdi: firsat?.ad ?? '',
    kurumAdi: firsat?.kurum_adi ?? null,
    /** Kapalı fırsata teklif hazırlanmaz. Kuralı sunucu da uygular. */
    firsatKapali: firsat !== null && !firsat.acik,
    baslangic: ILK_DEGERLER,
    kaydet: async (alanlar: FormVerisi) => {
      const yeni = await ekleme.mutateAsync(alanlar);
      await gezin({ to: `/crm/teklifler/${yeni.kod}` });
    },
  };
}

export type YeniTeklifModeli = ReturnType<typeof useYeniTeklif>;
