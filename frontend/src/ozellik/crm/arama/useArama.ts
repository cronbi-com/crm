/**
 * "Arama" sayfasının ViewModel kancası.
 *
 * Arama metni ve seçilen tür adreste durur. Eşleşmeyi ve sırayı sunucu yapar.
 * Sunucu yalnız görünen kayıtları döner. Bu kanca sonucu kaydın adresine ve tür adına çevirir.
 * Arama yokken kullanıcının son açtığı kayıtlar görünür.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useOturum } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { aramaMetni, hataMesaji } from '../ortak/model';
import type { UzakListe } from '../ortak/useSayfalama';
import { useAramaSorgusu } from '../sorgular';
import { kayitAdresi, TURLER } from './turler';
import { useSonBakilanlarSorgusu, type AramaTuru } from './useSonBakilan';

/** Türün ekranda yazan adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function turAdi(t: TFunction, tur: AramaTuru): string {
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

/** Sekmenin adı: türün çoğulu ve bulunan kayıt sayısı. */
function sekmeAdi(t: TFunction, tur: AramaTuru, adet: number): string {
  const d = { sayi: sayi(adet) };
  switch (tur) {
    case 'aday':
      return t('crm:arama.sekme.aday', d);
    case 'firsat':
      return t('crm:arama.sekme.firsat', d);
    case 'kisi':
      return t('crm:arama.sekme.kisi', d);
    case 'kurum':
      return t('crm:arama.sekme.kurum', d);
    case 'teklif':
      return t('crm:arama.sekme.teklif', d);
  }
}

export const HEPSI = 'hepsi';
const EN_KISA = 2;

export function useArama() {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const ara = aramaMetni(arama.ara);
  const tur = TURLER.find((x) => x === arama.tur);
  const kisa = ara !== undefined && ara.length < EN_KISA;
  const aramaYapildi = ara !== undefined && !kisa;
  const sorgu = useAramaSorgusu(ara ?? '', tur);
  const bakilanlar = useSonBakilanlarSorgusu(oturum !== null && !aramaYapildi);
  const veri = sorgu.data?.pages[0];

  function yaz(yeniAra: string | undefined, yeniTur?: AramaTuru) {
    const search = { ...(yeniAra ? { ara: yeniAra } : {}), ...(yeniTur ? { tur: yeniTur } : {}) };
    void gezin({ to: '/crm/ara', search });
  }

  const satir = (kayit: { tur: AramaTuru; kod: string; ad: string; aciklama: string }) => ({
    kod: kayit.kod,
    ad: kayit.ad,
    aciklama: kayit.aciklama,
    turAdi: turAdi(t, kayit.tur),
    adres: kayitAdresi(kayit.tur, kayit.kod),
  });

  let durumCumlesi = t('crm:arama.baslangic');
  if (kisa) durumCumlesi = t('crm:arama.kisa');
  else if (veri) durumCumlesi = t('crm:arama.sonucSayisi', { sayi: sayi(veri.toplam) });

  const uzak: UzakListe = {
    toplam: veri?.toplam ?? 0,
    getir: () => {
      if (sorgu.hasNextPage && !sorgu.isFetchingNextPage) void sorgu.fetchNextPage();
    },
    hata: sorgu.isFetchNextPageError,
  };
  const bulunanlar = (veri?.turler ?? []).filter((x) => x.sayi > 0 || x.tur === tur);

  return {
    ara,
    /** Yeni metin bütün türlerde aranır. Seçili sekmede sonuç olmayabilir. */
    aramaYap: (metin: string) => yaz(metin.trim() || undefined),
    temizle: () => yaz(undefined),
    tur: tur ?? HEPSI,
    turSec: (yeni: string) =>
      yaz(
        ara,
        TURLER.find((x) => x === yeni),
      ),
    /** Yalnız sonucu olan türler sekme olur. Tek tür varsa sekme çizilmez. */
    sekmeler:
      bulunanlar.length > 1 || tur
        ? [
            {
              value: HEPSI,
              label: t('crm:arama.sekme.hepsi', {
                sayi: sayi((veri?.turler ?? []).reduce((toplam, x) => toplam + x.sayi, 0)),
              }),
            },
            ...bulunanlar.map((x) => ({ value: x.tur, label: sekmeAdi(t, x.tur, x.sayi) })),
          ]
        : [],
    /** En az 2 harfle arama yapıldı. Sonuç bölümü yalnız o zaman görünür. */
    aramaYapildi,
    yukleniyor: aramaYapildi && sorgu.isPending,
    hata: sorgu.isError && veri === undefined,
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Arama yapıldı ve hiçbir kayıt bulunmadı. */
    bos: veri !== undefined && veri.toplam === 0,
    durumCumlesi,
    sonuclar: (sorgu.data?.pages ?? []).flatMap((sayfa) => sayfa.sonuclar).map(satir),
    uzak,
    sonBakilanlar: aramaYapildi ? [] : (bakilanlar.data ?? []).map(satir),
  };
}

export type AramaModeli = ReturnType<typeof useArama>;
export type AramaSatiri = AramaModeli['sonuclar'][number];
