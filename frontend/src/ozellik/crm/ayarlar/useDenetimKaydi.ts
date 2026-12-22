/**
 * "Denetim kaydı" sayfasının ViewModel kancası.
 *
 * Süzgeç ve sayfa adreste durur. Süzmeyi ve sayfalamayı sunucu yapar.
 * Süzgeç seçeneklerini ve her satırın cümlesini de sunucu verir.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { tarih } from '@/uygulama/bicim';
import { aramaMetni, hataMesaji, sayfaDurumu } from '../ortak/model';
import { useDenetimKaydiSorgusu, type DenetimEylemi } from '../sorgular';

const ADRES = '/crm/ayarlar/denetim-kaydi';
const HEPSI = 'hepsi';

type Arama = { eylem?: string; kullanici?: string; sayfa?: number };

function sayfaNo(deger: unknown): number {
  const sayi = Number(deger);
  return Number.isInteger(sayi) && sayi > 1 ? sayi : 1;
}

/** Adres sorgusunu kurar. Boş süzgeç ve ilk sayfa adrese yazılmaz. */
function aramaKur(eylem: string | null, kullanici: string | null, sayfa: number): Arama {
  return {
    ...(eylem ? { eylem } : {}),
    ...(kullanici ? { kullanici } : {}),
    ...(sayfa > 1 ? { sayfa } : {}),
  };
}

export function useDenetimKaydi() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const eylem = aramaMetni(arama.eylem) ?? null;
  const kullanici = aramaMetni(arama.kullanici) ?? null;
  const sayfa = sayfaNo(arama.sayfa);
  // Geçersiz işlem türünü sunucu reddeder. Burada denetlenmez.
  const sorgu = useDenetimKaydiSorgusu({ eylem: eylem as DenetimEylemi | null, kullanici, sayfa });
  const veri = sorgu.data;

  const git = (yeniEylem: string | null, yeniKullanici: string | null) =>
    void gezin({ to: ADRES, search: aramaKur(yeniEylem, yeniKullanici, 1) });

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Kaç kayıt bulunduğunu ve hangi sayfada olunduğunu söyleyen sunucu cümlesi. */
    cumle: veri?.cumle ?? '',
    satirlar: (veri?.kayitlar ?? []).map((kayit) => ({
      kod: kayit.kod,
      cumle: kayit.cumle,
      eylemAdi: kayit.eylem_adi,
      zamanCumlesi: t('crm:denetim.zaman', {
        tarih: tarih(kayit.zaman.slice(0, 10)),
        saat: kayit.zaman.slice(11, 16),
      }),
      kayitCumlesi:
        kayit.kayit_kodu && kayit.kayit_adi
          ? t('crm:denetim.kayit', { ad: kayit.kayit_adi, kod: kayit.kayit_kodu })
          : null,
    })),
    eylemSecenekleri: [
      { value: HEPSI, label: t('crm:denetim.butunEylemler') },
      ...(veri?.eylemler ?? []).map((s) => ({ value: s.kod, label: s.ad })),
    ],
    kullaniciSecenekleri: [
      { value: HEPSI, label: t('crm:denetim.butunKullanicilar') },
      ...(veri?.kullanicilar ?? []).map((s) => ({ value: s.kod, label: s.ad })),
    ],
    secili: { eylem: eylem ?? HEPSI, kullanici: kullanici ?? HEPSI },
    eylemSec: (deger: string) => git(deger === HEPSI ? null : deger, kullanici),
    kullaniciSec: (deger: string) => git(eylem, deger === HEPSI ? null : deger),
    suzgecVar: eylem !== null || kullanici !== null,
    temizle: () => git(null, null),
    adres: ADRES,
    /** Önceki ve sonraki sayfanın adres sorgusu. Sayfa yoksa `null`. */
    oncekiSayfa: veri && veri.sayfa > 1 ? aramaKur(eylem, kullanici, veri.sayfa - 1) : null,
    sonrakiSayfa:
      veri && veri.sayfa < veri.sayfa_sayisi ? aramaKur(eylem, kullanici, veri.sayfa + 1) : null,
  };
}

export type DenetimKaydiModeli = ReturnType<typeof useDenetimKaydi>;
