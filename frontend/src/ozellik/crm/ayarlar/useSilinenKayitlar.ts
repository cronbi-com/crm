/**
 * "Silinen kayıtlar" sayfasının ViewModel kancası.
 * Tür seçimi ve sayfa adreste durur. Neyin geri alınabildiğini sunucu söyler.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sayi, tarih } from '@/uygulama/bicim';
import { aramaMetni, hataMesaji, sayfaDurumu } from '../ortak/model';
import { useGeriAl, useSilinenlerSorgusu, type SilinenTuru } from '../ortak/silme/sorgular';
import { kayitSayfasi } from '../ortak/silme/turler';
import { useIzinler } from '../ortak/useIzinler';

const ADRES = '/crm/ayarlar/silinen-kayitlar';
const HEPSI = 'hepsi';
/** Sunucu bir sayfada bu kadar kayıt verir. */
const SAYFA_BOYUTU = 20;

/** Tür seçenekleri. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function turSecenekleri(t: TFunction): { value: SilinenTuru; label: string }[] {
  return [
    { value: 'adaylar', label: t('crm:silinenler.tur.adaylar') },
    { value: 'firsatlar', label: t('crm:silinenler.tur.firsatlar') },
    { value: 'kisiler', label: t('crm:silinenler.tur.kisiler') },
    { value: 'kurumlar', label: t('crm:silinenler.tur.kurumlar') },
    { value: 'gorevler', label: t('crm:silinenler.tur.gorevler') },
    { value: 'teklifler', label: t('crm:silinenler.tur.teklifler') },
    { value: 'urunler', label: t('crm:silinenler.tur.urunler') },
    { value: 'destek/talepler', label: t('crm:silinenler.tur.talepler') },
    { value: 'notlar', label: t('crm:silinenler.tur.notlar') },
    { value: 'hareketler', label: t('crm:silinenler.tur.hareketler') },
    { value: 'ozel-alanlar', label: t('crm:silinenler.tur.ozelAlanlar') },
  ];
}

export function useSilinenKayitlar() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const { ayarYonetebilir } = useIzinler();
  // Özel alan bir ayardır. Silinen özel alanı yalnız ayarları yöneten kullanıcı görür.
  const secenekler = turSecenekleri(t).filter((s) => s.value !== 'ozel-alanlar' || ayarYonetebilir);
  const tur = secenekler.find((s) => s.value === aramaMetni(arama.tur))?.value ?? null;
  const istenen = Number(arama.sayfa);
  const sayfa = Number.isInteger(istenen) && istenen > 1 ? istenen : 1;
  const sorgu = useSilinenlerSorgusu(tur, sayfa);
  const geriAlma = useGeriAl();
  const [sonuc, setSonuc] = useState<{ cumle: string; adres: string | null } | null>(null);
  /** Geri alınan kayıtlar. Liste yenilenene kadar satırları çizilmez, düğmelerine yeniden basılmaz. */
  const [gelenler, setGelenler] = useState<readonly string[]>([]);
  const [hata, setHata] = useState<string | null>(null);
  const veri = sorgu.data;
  const toplam = veri?.toplam ?? 0;
  const sayfaSayisi = Math.max(1, Math.ceil(toplam / SAYFA_BOYUTU));
  const adresKur = (no: number) => ({ ...(tur ? { tur } : {}), ...(no > 1 ? { sayfa: no } : {}) });

  async function geriAl(silinenKod: string, ad: string) {
    if (geriAlma.isPending) return;
    setSonuc(null);
    setHata(null);
    try {
      const kayit = await geriAlma.mutateAsync(silinenKod);
      setGelenler((eski) => [...eski, silinenKod]);
      setSonuc({
        cumle: kayit.cumle ?? t('crm:silme.geldi', { ad }),
        adres: kayitSayfasi(kayit.tur, kayit.kod),
      });
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    }
  }

  let cumle = t('crm:silinenler.sayi', { sayi: sayi(toplam) });
  if (toplam === 0) cumle = tur ? t('crm:silinenler.turdeYok') : t('crm:silinenler.yok');

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    cumle,
    satirlar: (veri?.satirlar ?? [])
      .filter((satir) => !gelenler.includes(satir.silinen_kod))
      .map((satir) => ({
        kod: satir.silinen_kod,
        ad: satir.ad,
        turAdi: satir.tur_adi,
        cumle: t('crm:silinenler.kim', {
          ad: satir.silen_adi,
          tarih: tarih(satir.silinme_zamani.slice(0, 10)),
          saat: satir.silinme_zamani.slice(11, 16),
        }),
        /** Geri alınamıyorsa nedeni. Düğmenin yerinde yazar. */
        engel: satir.geri_alinabilir ? null : (satir.engel ?? t('crm:silinenler.geriAlinamaz')),
        bekliyor: geriAlma.isPending && geriAlma.variables === satir.silinen_kod,
      })),
    seciliTur: tur ?? HEPSI,
    turSecenekleri: [{ value: HEPSI, label: t('crm:silinenler.butunTurler') }, ...secenekler],
    turSec: (deger: string) => {
      setSonuc(null);
      setHata(null);
      void gezin({ to: ADRES, search: deger === HEPSI ? {} : { tur: deger } });
    },
    geriAl: (kod: string, ad: string) => void geriAl(kod, ad),
    sonuc,
    hata,
    adres: ADRES,
    oncekiSayfa: sayfa > 1 ? adresKur(Math.min(sayfa - 1, sayfaSayisi)) : null,
    sonrakiSayfa: sayfa < sayfaSayisi ? adresKur(sayfa + 1) : null,
  };
}

export type SilinenKayitlarModeli = ReturnType<typeof useSilinenKayitlar>;
