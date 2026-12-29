/**
 * "Denetim kaydı" sayfasının ViewModel kancası.
 *
 * Süzgeç ve sayfa adreste durur. Süzmeyi ve sayfalamayı sunucu yapar.
 * Süzgeç seçeneklerini ve her satırın cümlesini de sunucu verir.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { tarih } from '@/uygulama/bicim';
import { kayitAdresi } from '../ortak/GorevListesi';
import { aramaMetni, hataMesaji, sayfaDurumu } from '../ortak/model';
import { useDenetimKaydiSorgusu, type DenetimEylemi } from '../sorgular';

const ADRES = '/crm/ayarlar/denetim-kaydi';
const HEPSI = 'hepsi';

/** Adreste duran süzgeç. Seçilmeyen alan `null` olur. */
interface Suzgec {
  eylem: string | null;
  kullanici: string | null;
  ilkGun: string | null;
  sonGun: string | null;
}
const BOS_SUZGEC: Suzgec = { eylem: null, kullanici: null, ilkGun: null, sonGun: null };

type Arama = { eylem?: string; kullanici?: string; ilk?: string; son?: string; sayfa?: number };

function sayfaNo(deger: unknown): number {
  const sayi = Number(deger);
  return Number.isInteger(sayi) && sayi > 1 ? sayi : 1;
}

/** Adres sorgusunu kurar. Boş süzgeç ve ilk sayfa adrese yazılmaz. */
function aramaKur({ eylem, kullanici, ilkGun, sonGun }: Suzgec, sayfa: number): Arama {
  return {
    ...(eylem ? { eylem } : {}),
    ...(kullanici ? { kullanici } : {}),
    ...(ilkGun ? { ilk: ilkGun } : {}),
    ...(sonGun ? { son: sonGun } : {}),
    ...(sayfa > 1 ? { sayfa } : {}),
  };
}

/** Satırın kaydını açan adres. Teklifin görevi yoktur, bu yüzden adresi burada kurulur. */
function satirAdresi({ tur, kod }: Sema<'CrmDenetimBaglantisi'>): string {
  return tur === 'teklif' ? `/crm/teklifler/${kod}` : kayitAdresi(tur, kod);
}

/**
 * Satırda değişen bilgiler. Ekran sunucudan önce güncellenebilir.
 * Eski sunucu bu alanı göndermez. O zaman liste boş olur ve satır eskisi gibi görünür.
 */
function degisiklikleriOku({
  degisiklikler,
}: Partial<Sema<'CrmDenetimKaydi'>>): Sema<'CrmDenetimDegisikligi'>[] {
  return degisiklikler ?? [];
}

export function useDenetimKaydi() {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const suzgec: Suzgec = {
    eylem: aramaMetni(arama.eylem) ?? null,
    kullanici: aramaMetni(arama.kullanici) ?? null,
    ilkGun: aramaMetni(arama.ilk) ?? null,
    sonGun: aramaMetni(arama.son) ?? null,
  };
  const sayfa = sayfaNo(arama.sayfa);
  // Geçersiz işlem türünü ve bozuk günü sunucu reddeder. Burada denetlenmez.
  const sorgu = useDenetimKaydiSorgusu({
    ...suzgec,
    eylem: suzgec.eylem as DenetimEylemi | null,
    sayfa,
  });
  const veri = sorgu.data;
  // Süzgeç, yeni liste beklenirken ve hata olunca da yerinde durur. Seçeneklerini son yanıt verir.
  const [sonYanit, sonYanitiAyarla] = useState(veri);
  if (veri && veri !== sonYanit) sonYanitiAyarla(veri);

  const git = (degisen: Partial<Suzgec>) =>
    void gezin({ to: ADRES, search: aramaKur({ ...suzgec, ...degisen }, 1) });

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Süzgeçler çizilebilir mi? İlk yanıt gelmeden seçenekler bilinmez. */
    seceneklerVar: sonYanit !== undefined,
    /** Sayfa değişti ve yeni satırlar bekleniyor. O sırada eski satırlar durur. */
    guncelleniyor: sorgu.isPlaceholderData,
    /** Kaç kayıt bulunduğunu ve hangi sayfada olunduğunu söyleyen sunucu cümlesi. */
    cumle: veri?.cumle ?? '',
    satirlar: (veri?.kayitlar ?? []).map((kayit) => ({
      kod: kayit.kod,
      cumle: kayit.cumle,
      eylemAdi: kayit.eylem_adi,
      /** Etiketin ikonu. Sunucu silmeyi ve geri almayı aynı türle yazar. İkon ikisine de uyar. */
      eylemDurumu: kayit.eylem === 'silme' ? ('kayit' as const) : ('taslak' as const),
      zamanCumlesi: t('crm:denetim.zaman', {
        tarih: tarih(kayit.zaman.slice(0, 10)),
        saat: kayit.zaman.slice(11, 16),
      }),
      kayitCumlesi:
        kayit.kayit_kodu && kayit.kayit_adi
          ? t('crm:denetim.kayit', { ad: kayit.kayit_adi, kod: kayit.kayit_kodu })
          : null,
      /** Kaydı açan bağlantı. Kayıt silindiyse ya da görülemiyorsa `null` olur. */
      kayitBaglantisi:
        kayit.kayit_baglantisi && kayit.kayit_adi
          ? {
              adres: satirAdresi(kayit.kayit_baglantisi),
              metin: t('crm:denetim.kaydiAcin', { ad: kayit.kayit_adi }),
            }
          : null,
      degisiklikler: degisiklikleriOku(kayit),
    })),
    eylemSecenekleri: [
      { value: HEPSI, label: t('crm:denetim.butunEylemler') },
      ...(sonYanit?.eylemler ?? []).map((s) => ({ value: s.kod, label: s.ad })),
    ],
    kullaniciSecenekleri: [
      { value: HEPSI, label: t('crm:denetim.butunKullanicilar') },
      ...(sonYanit?.kullanicilar ?? []).map((s) => ({ value: s.kod, label: s.ad })),
    ],
    secili: {
      eylem: suzgec.eylem ?? HEPSI,
      kullanici: suzgec.kullanici ?? HEPSI,
      ilkGun: suzgec.ilkGun,
      sonGun: suzgec.sonGun,
    },
    eylemSec: (deger: string) => git({ eylem: deger === HEPSI ? null : deger }),
    kullaniciSec: (deger: string) => git({ kullanici: deger === HEPSI ? null : deger }),
    /**
     * İlk gün son günden sonraysa öteki uç da o güne taşınır. Böylece ters aralık seçilemez.
     */
    ilkGunSec: (gun: string | null) =>
      git({ ilkGun: gun, ...(gun && suzgec.sonGun && gun > suzgec.sonGun ? { sonGun: gun } : {}) }),
    sonGunSec: (gun: string | null) =>
      git({ sonGun: gun, ...(gun && suzgec.ilkGun && gun < suzgec.ilkGun ? { ilkGun: gun } : {}) }),
    suzgecVar: Object.values(suzgec).some((deger) => deger !== null),
    temizle: () => git(BOS_SUZGEC),
    adres: ADRES,
    /** Önceki ve sonraki sayfanın adres sorgusu. Sayfa yoksa `null`. */
    oncekiSayfa: veri && veri.sayfa > 1 ? aramaKur(suzgec, veri.sayfa - 1) : null,
    sonrakiSayfa: veri && veri.sayfa < veri.sayfa_sayisi ? aramaKur(suzgec, veri.sayfa + 1) : null,
  };
}

export type DenetimKaydiModeli = ReturnType<typeof useDenetimKaydi>;
