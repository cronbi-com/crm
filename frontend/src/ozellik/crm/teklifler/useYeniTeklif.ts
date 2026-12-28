/**
 * Yeni teklif sayfasının ViewModel kancası.
 *
 * Fırsatı sunucudan okur. İskontoyu, KDV'yi ve toplamı sunucu hesaplar.
 * Kullanıcı görebildiği eski bir teklifi başlangıç olarak seçebilir. Fiyat her zaman bugünkü ürün fiyatıdır.
 */
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useFirsatSorgusu,
  useTeklifEkle,
  useTeklifBaslangiclariSorgusu,
  type FormVerisi,
  type TeklifBaslangici,
} from '../sorgular';
import { useTeklifHesabi } from './useTeklifHesabi';

/** Yeni teklif bir kalem satırıyla açılır. Kullanıcı yalnız ürünü seçer. */
const ILK_DEGERLER: FormVerisi = { kalemler: [{ miktar: 1, iskonto_yuzdesi: 0 }] };
/** Kullanıcı yazarken her harfte istek gitmez. */
const BEKLEME_MS = 200;

interface Kaynak {
  kod: string;
  yaziVar: boolean;
  kapananUrunVar: boolean;
}

/** Formun bir hâli: yazılan değerler ve formu dolduran eski teklif. */
interface FormHali {
  degerler: FormVerisi;
  kaynak: Kaynak | null;
}

interface Baslangic extends FormHali {
  /** Artınca form baştan kurulur. */
  sira: number;
  /** Eski teklif seçilmeden önceki hâller. Son hâl en sondadır. */
  onceki: FormHali[];
  /** Geri alınan hâl. Kullanıcı isterse yeniden getirir. */
  geriAlinan: FormHali | null;
}

/**
 * Eski teklifin yeni müşteriye taşınan değerleri: paketler, kapsamlar, kapak yazısı ve koşullar.
 * Geçerlilik günü ve iskonto eski müşteriye özeldir, taşınmaz.
 */
export function yeniMusteriyeUyarla(eski: FormVerisi): FormVerisi {
  const kalemler = Array.isArray(eski.kalemler) ? (eski.kalemler as FormVerisi[]) : [];
  return {
    ...eski,
    gecerlilik_tarihi: null,
    kalemler: kalemler.map((kalem) => ({ ...kalem, iskonto_yuzdesi: 0 })),
  };
}

export function useYeniTeklif(firsatKodu: string) {
  const gezin = useNavigate();
  const gecerli = gecerliKodMu(firsatKodu);
  const firsatSorgusu = useFirsatSorgusu(gecerli ? firsatKodu : '');
  const firsat = firsatSorgusu.data?.firsat ?? null;
  const [baslangic, setBaslangic] = useState<Baslangic>({
    degerler: ILK_DEGERLER,
    kaynak: null,
    sira: 0,
    onceki: [],
    geriAlinan: null,
  });
  const { kaynak } = baslangic;
  const ekleme = useTeklifEkle(firsatKodu, kaynak?.kod);
  const hesap = useTeklifHesabi(gecerli ? firsatKodu : '');
  const [aranan, setAranan] = useState('');
  const [sorulan, setSorulan] = useState('');
  useEffect(() => {
    const zamanlayici = setTimeout(() => setSorulan(aranan.trim()), BEKLEME_MS);
    return () => clearTimeout(zamanlayici);
  }, [aranan]);
  const eskiSorgusu = useTeklifBaslangiclariSorgusu(sorulan, firsat?.acik === true);
  const eskiTeklifler: TeklifBaslangici[] = eskiSorgusu.data?.teklifler ?? [];

  /** Formun şu anki hâli. Kullanıcının son yazdıkları da içindedir. */
  const simdiki: FormHali = { degerler: hesap.canli ?? baslangic.degerler, kaynak };

  function formuKur(yeni: Omit<Baslangic, 'sira'>) {
    setBaslangic((once) => ({ ...yeni, sira: once.sira + 1 }));
    hesap.degis(yeni.degerler);
  }

  function eskiTeklifleDoldur(kod: string) {
    const eski = eskiTeklifler.find((x) => x.kod === kod);
    if (!eski) return;
    const degerler = yeniMusteriyeUyarla(eski.form_degerleri);
    const { onceki, geriAlinan } = baslangic;
    formuKur({
      degerler,
      kaynak: {
        kod,
        yaziVar:
          Boolean(degerler.kapak_yazisi ?? degerler.kosullar) ||
          (degerler.kalemler as FormVerisi[]).some((k) => Boolean(k.kapsam)),
        kapananUrunVar: (degerler.kalemler as FormVerisi[]).some((k) => k.urun_kodu === undefined),
      },
      // Kullanıcının yazdığı hiçbir hâl silinmez. Geri alınmış hâl de sırada durur.
      onceki: [...onceki, ...(geriAlinan ? [geriAlinan] : []), simdiki],
      geriAlinan: null,
    });
  }

  function eskiTeklifiGeriAl() {
    const son = baslangic.onceki.at(-1);
    if (!son) return;
    formuKur({ ...son, onceki: baslangic.onceki.slice(0, -1), geriAlinan: simdiki });
  }

  function geriAlinaniGetir() {
    const { onceki, geriAlinan } = baslangic;
    if (!geriAlinan) return;
    formuKur({ ...geriAlinan, onceki: [...onceki, simdiki], geriAlinan: null });
  }

  return {
    ...hesap,
    durum: sayfaDurumu(gecerli, firsatSorgusu),
    hataMesaji: hataMesaji(firsatSorgusu.error),
    tekrarDene: () => void firsatSorgusu.refetch(),
    firsatAdi: firsat?.ad ?? '',
    kurumAdi: firsat?.kurum_adi ?? null,
    /** Kapalı fırsata teklif hazırlanmaz. Kuralı sunucu da uygular. */
    firsatKapali: firsat !== null && !firsat.acik,
    baslangic: baslangic.degerler,
    formSirasi: baslangic.sira,
    /** Başlangıç olarak seçilebilen teklifler. Kullanıcı yalnız görebildiklerini görür. */
    eskiTeklifler,
    /** Listeye sığmayan başka teklif var mı? Varsa ekran aramayı söyler. */
    eskiTeklifDevamiVar: eskiSorgusu.data?.devami_var === true,
    eskiTeklifAra: setAranan,
    eskiTeklifAraniyor: aranan.trim() !== sorulan || eskiSorgusu.isPlaceholderData,
    /** Hiç teklif yoksa seçim çizilmez. Arama boş dönerse seçim yerinde kalır. */
    eskiTeklifSecilir:
      eskiTeklifler.length > 0 || kaynak !== null || aranan !== '' || sorulan !== '',
    eskiTeklifHatasi: eskiSorgusu.isError,
    eskiTeklifBekliyor: eskiSorgusu.isFetching,
    eskiTeklifTekrarDene: () => void eskiSorgusu.refetch(),
    kaynak,
    eskiTeklifleDoldur,
    geriAlinabilir: baslangic.onceki.length > 0,
    eskiTeklifiGeriAl,
    getirilebilir: baslangic.geriAlinan !== null,
    geriAlinaniGetir,
    kaydet: async (alanlar: FormVerisi) => {
      const yeni = await ekleme.mutateAsync(alanlar);
      await gezin({ to: `/crm/teklifler/${yeni.kod}` });
    },
  };
}

export type YeniTeklifModeli = ReturnType<typeof useYeniTeklif>;
