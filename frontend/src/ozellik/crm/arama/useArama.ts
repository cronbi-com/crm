/**
 * "Arama" sayfasının ViewModel kancası.
 *
 * Arama metni adreste durur. Eşleşmeyi sunucu yapar. Sunucu yalnız görünen kayıtları döner.
 * Bu kanca sonucu kaydın adresine ve tür adına çevirir.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import { aramaMetni, hataMesaji } from '../ortak/model';
import { useAramaSorgusu } from '../sorgular';

type Tur = 'aday' | 'firsat' | 'kisi' | 'kurum' | 'teklif';

const ADRES: Record<Tur, string> = {
  aday: '/crm/adaylar',
  firsat: '/crm/firsatlar',
  kisi: '/crm/kisiler',
  kurum: '/crm/kurumlar',
  teklif: '/crm/teklifler',
};

export function useArama() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const ara = aramaMetni(arama.ara);
  const kisa = ara !== undefined && ara.length < 2;
  const sorgu = useAramaSorgusu(ara ?? '');
  const veri = sorgu.data;

  /** Türün ekranda yazan adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function turAdi(tur: Tur): string {
    switch (tur) {
      case 'aday':
        return t('crm:arama.tur.aday');
      case 'firsat':
        return t('crm:arama.tur.firsat');
      case 'kisi':
        return t('crm:arama.tur.kisi');
      case 'kurum':
        return t('crm:arama.tur.kurum');
      case 'teklif':
        return t('crm:arama.tur.teklif');
    }
  }

  let durumCumlesi = t('crm:arama.baslangic');
  if (kisa) durumCumlesi = t('crm:arama.kisa');
  else if (veri && veri.toplam > veri.sonuclar.length) {
    durumCumlesi = t('crm:arama.fazla', {
      sayi: sayi(veri.toplam),
      gosterilen: sayi(veri.sonuclar.length),
    });
  } else if (veri) durumCumlesi = t('crm:arama.sonucSayisi', { sayi: sayi(veri.toplam) });

  return {
    ara,
    aramaYap: (metin: string) => {
      const yeni = metin.trim();
      void gezin({ to: '/crm/ara', search: yeni ? { ara: yeni } : {} });
    },
    temizle: () => void gezin({ to: '/crm/ara', search: {} }),
    /** En az 2 harfle arama yapıldı. Sonuç bölümü yalnız o zaman görünür. */
    aramaYapildi: ara !== undefined && !kisa,
    yukleniyor: ara !== undefined && !kisa && sorgu.isPending,
    hata: sorgu.isError && veri === undefined,
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Arama yapıldı ve hiçbir kayıt bulunmadı. */
    bos: veri !== undefined && veri.toplam === 0,
    durumCumlesi,
    sonuclar: (veri?.sonuclar ?? []).map((sonuc) => ({
      kod: sonuc.kod,
      ad: sonuc.ad,
      aciklama: sonuc.aciklama,
      turAdi: turAdi(sonuc.tur),
      adres: `${ADRES[sonuc.tur]}/${sonuc.kod}`,
    })),
  };
}

export type AramaModeli = ReturnType<typeof useArama>;
