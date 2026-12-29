import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sorguAnahtari } from '@/baglanti/api';
import { CRM_KIPI } from '@/baglanti/kip';
import {
  benzerKarsilastirmaSecenekleri,
  type BenzerIstegi,
  type BirlestirmeSonucu,
} from '../mukerrerler/sorgular';
import { kayitAdresi } from '../ortak/GorevListesi';
import { hataMesaji } from '../ortak/model';
import { useIzinler } from '../ortak/useIzinler';
import { crmYenile, useMukerrerDenetimi, type FormVerisi, type MukerrerKaydi } from '../sorgular';

/** Formu kaydeden iş. `onay` doğruysa kullanıcı benzer kayıtları görmüş ve yine de kaydetmiştir. */
type Kaydet = (alanlar: FormVerisi, onay: boolean) => Promise<unknown>;

/** Bu kadar kaydın karşılaştırması uyarıdan önce yüklenir. Özet böylece uyarıyla birlikte görünür. */
const ONCEDEN_YUKLENEN = 3;

export interface BenzerOnayiGirdisi {
  /** Formun kaydettiği kaydın türü. */
  tur?: BenzerIstegi['form'];
  /** Düzenlenen aday. Verilirse yalnız o adayda değişen telefon ve e-posta aranır. */
  aday?: {
    kod: string;
    /** Formun doldurulduğu andaki sürüm. */
    surum: string;
    /** Sayfanın son okuduğu sürüm. Farklıysa aday bu arada değişmiştir. */
    guncelSurum: string;
  };
  /** Form bir kayıtla birleşti. Çekmece burada kapanır. Sonra kalan kayıt açılır. */
  birlesince?: () => void;
}

/**
 * Kayıttan önce benzer kayıt arar. Benzer kayıt varsa form kaydedilmez ve kayıtlar gösterilir.
 * Kullanıcı kayıtlara bakar. İsterse formu bir kayıtla birleştirir ya da yine de kaydeder.
 * Yazdıkları kaybolmaz.
 * Form değişirse eski onay ve eski karşılaştırma kalkar: `formDegisti`.
 */
export function useBenzerOnayi({ tur = 'aday', aday, birlesince }: BenzerOnayiGirdisi = {}) {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const gezin = useNavigate();
  const denetim = useMukerrerDenetimi();
  // Bağımsız CRM sunucusunda birleştirme ucu yoktur.
  const birlestirilir = useIzinler().birlestirebilir && !CRM_KIPI;
  const [benzerler, setBenzerler] = useState<MukerrerKaydi[]>([]);
  const [bekleyen, setBekleyen] = useState<{ alanlar: FormVerisi; kaydet: Kaydet } | null>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const [kaydediyor, setKaydediyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  // İkinci tıklama ekran yenilenmeden gelebilir. Kilit bu yüzden hemen kapanır.
  const kilit = useRef(false);

  function temizle() {
    setBenzerler([]);
    setBekleyen(null);
    setHata(null);
  }

  function istekKur({ kayit_turu, kayit_kodu }: MukerrerKaydi, alanlar: FormVerisi) {
    if (kayit_turu !== 'aday' && kayit_turu !== 'kisi' && kayit_turu !== 'kurum') return null;
    return {
      form: tur,
      alanlar,
      kayit_turu,
      kayit_kodu,
      ...(aday ? { aday_kodu: aday.kod, aday_surumu: aday.surum } : {}),
    } satisfies BenzerIstegi;
  }

  /** Benzer kayıt varsa `false` döner ve kaydetmez. */
  async function denetleyipKaydet(alanlar: FormVerisi, kaydet: Kaydet): Promise<boolean> {
    temizle();
    const eslesmeler = await denetim.mutateAsync({
      kayit_turu: tur,
      alanlar,
      ...(aday ? { aday_kodu: aday.kod } : {}),
    });
    if (eslesmeler.length > 0) {
      if (birlestirilir) {
        // Yüklenemeyen karşılaştırma uyarıyı engellemez. O satırın düğmesi pencereyi açar.
        await Promise.allSettled(
          eslesmeler.slice(0, ONCEDEN_YUKLENEN).flatMap((kayit) => {
            const istek = istekKur(kayit, alanlar);
            return istek
              ? [istemci.fetchQuery({ ...benzerKarsilastirmaSecenekleri(istek), staleTime: 0 })]
              : [];
          }),
        );
      }
      setBenzerler(eslesmeler);
      setBekleyen({ alanlar, kaydet });
      return false;
    }
    await kaydet(alanlar, false);
    return true;
  }

  /** Aynı anda tek iş yürür. O sırada form ve bütün düğmeler kapalıdır. */
  function calistir(is: () => Promise<void>) {
    if (kilit.current) return;
    kilit.current = true;
    setBekliyor(true);
    setHata(null);
    is()
      .catch((h: unknown) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')))
      .finally(() => {
        kilit.current = false;
        setBekliyor(false);
      });
  }

  function yineDeKaydet() {
    if (!bekleyen) return;
    calistir(async () => {
      setKaydediyor(true);
      try {
        await bekleyen.kaydet(bekleyen.alanlar, true);
        temizle();
      } finally {
        setKaydediyor(false);
      }
    });
  }

  /** Kalan kaydı açar. Silinen adayın sayfası yenilenmez: önce sayfa değişir, sonra kayıtlar tazelenir. */
  async function birlesti({ kayit_turu, kayit_kodu }: BirlestirmeSonucu) {
    birlesince?.();
    temizle();
    await gezin({
      to: kayitAdresi(kayit_turu, kayit_kodu),
      state: { birlesti: aday ? 'duzenleme' : 'yeni' },
      // Geri tuşu silinen adayın sayfasına dönmez.
      replace: aday !== undefined,
    });
    void crmYenile(istemci);
  }

  /** Yanıt kayboldu. Kayıtlar eskidi sayılır ama ekrandaki sayfa ve form yerinde kalır. */
  function eskidiSay() {
    void istemci.invalidateQueries({ queryKey: sorguAnahtari.crm(), refetchType: 'none' });
  }

  /** Onay yalnız gösterilen bilgiler içindir. Kayıt sürerken form zaten kapalıdır. */
  function formDegisti() {
    if (bekleyen && !kilit.current) temizle();
  }

  return {
    /** `birlestirme` boşsa bu kayıtta birleştirme seçeneği yoktur. */
    benzerler: benzerler.map((kayit, sira) => {
      const istek = birlestirilir && bekleyen ? istekKur(kayit, bekleyen.alanlar) : null;
      return {
        kayit,
        birlestirme: istek
          ? {
              istek,
              onceden: sira < ONCEDEN_YUKLENEN,
              calistir,
              birlesti,
              tazele: () => crmYenile(istemci),
              adayDegisti: aday !== undefined && aday.surum !== aday.guncelSurum,
              eskidiSay,
            }
          : null,
      };
    }),
    bekliyor,
    /** “Yine de kaydedin” işi sürüyor. */
    kaydediyor,
    hata,
    denetleyipKaydet,
    yineDeKaydet,
    formDegisti,
    temizle,
  };
}

export type BenzerOnayi = ReturnType<typeof useBenzerOnayi>;
