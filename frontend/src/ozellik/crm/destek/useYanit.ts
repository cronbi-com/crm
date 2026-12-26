/**
 * "Yanıt yazın" bölümünün ViewModel kancası.
 *
 * Müşteriye yanıt ve iç not iki ayrı formdur. Her form kendi türünü gönderir.
 * Böylece sekme değişince metin kaybolmaz ve yanlış tarafa gitmez.
 * Dosya önce talebe eklenir, sonra yanıta bağlanır. Boyutu ve türü sunucu denetler.
 */
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import {
  hazirYanitDoldur,
  useEkEkle,
  useEklerSorgusu,
  useHazirYanitlarSorgusu,
  useTalepYanitla,
  type FormVerisi,
  type TalepAyrintisi,
} from '../sorgular';

export type YanitTuru = 'yanit' | 'ic-not';

/** Sunucunun bir yanıtta kabul ettiği dosya sayısı. */
const EN_COK_DOSYA = 5;

interface SecilenDosya {
  anahtar: number;
  dosya: File;
}

/** Bölüm sonucu ve hatayı talep sayfasının ortak satırına yazar. */
interface Bildirim {
  basla: () => void;
  sonuc: (cumle: string) => void;
  hata: (hata: unknown) => void;
}

export function useYanit(kod: string, veri: TalepAyrintisi | undefined, bildirim: Bildirim) {
  const { t } = useTranslation();
  const yanitlama = useTalepYanitla(kod);
  const ekleme = useEkEkle('talep', kod);
  const ekler = useEklerSorgusu('talep', veri?.yanitlanabilir && !CRM_KIPI ? kod : '');
  const hazirSorgusu = useHazirYanitlarSorgusu(veri?.yanitlanabilir === true);
  const [tur, setTur] = useState<YanitTuru>('yanit');
  // Anahtar değişince form yeniden kurulur. Gönderilen form boşalır, hazır yanıt metni kutuya girer.
  const [formlar, setFormlar] = useState<
    Record<YanitTuru, { anahtar: number; baslangic: FormVerisi }>
  >({ yanit: { anahtar: 0, baslangic: {} }, 'ic-not': { anahtar: 0, baslangic: {} } });
  const [dosyalar, setDosyalar] = useState<readonly SecilenDosya[]>([]);
  const [gidiyor, setGidiyor] = useState(false);
  const [hazirGeliyor, setHazirGeliyor] = useState(false);
  /** Kutuda yazı varken seçilen hazır yanıt. Kullanıcı karar verene kadar kutuya yazılmaz. */
  const [bekleyenHazir, setBekleyenHazir] = useState<string | null>(null);
  // Kutularda o an duran yazı. Hazır yanıt bu yazıyı kullanıcıya sormadan silmez.
  const yazilan = useRef<Record<YanitTuru, string>>({ yanit: '', 'ic-not': '' });
  const sonAnahtar = useRef(0);
  // Yüklenen dosyanın kodu. Yanıt hata alırsa ikinci denemede dosya yeniden yüklenmez.
  const yuklenen = useRef(new Map<number, string>());

  function formuKur(hedef: YanitTuru, baslangic: FormVerisi) {
    yazilan.current[hedef] = String(baslangic.metin ?? '');
    setFormlar((onceki) => ({
      ...onceki,
      [hedef]: { anahtar: onceki[hedef].anahtar + 1, baslangic },
    }));
  }

  function hazirYaz(metin: string, cumle: string) {
    setBekleyenHazir(null);
    formuKur('yanit', { metin });
    bildirim.sonuc(cumle);
  }

  async function dosyalariYukle(): Promise<string[]> {
    const kodlar: string[] = [];
    for (const { anahtar, dosya } of dosyalar) {
      const ekKodu = yuklenen.current.get(anahtar) ?? (await ekleme.mutateAsync(dosya)).kod;
      yuklenen.current.set(anahtar, ekKodu);
      kodlar.push(ekKodu);
    }
    return kodlar;
  }

  async function gonder(gonderilen: YanitTuru, alanlar: FormVerisi, coz = false) {
    if (gidiyor || hazirGeliyor || !veri) return;
    bildirim.basla();
    setGidiyor(true);
    const metin = String(alanlar.metin ?? '');
    try {
      if (gonderilen === 'ic-not') {
        await yanitlama.mutateAsync({ tur: 'ic-not', metin });
        bildirim.sonuc(t('crm:destek.talep.notEklendi'));
      } else {
        const kodlar = await dosyalariYukle();
        await yanitlama.mutateAsync({
          tur: 'yanit',
          metin,
          ...(kodlar.length > 0 ? { ekler: kodlar } : {}),
          ...(coz ? { coz, surum: veri.talep.surum } : {}),
        });
        bildirim.sonuc(coz ? t('crm:destek.talep.yanitVeCozum') : t('crm:destek.talep.yanitGitti'));
        setDosyalar([]);
        yuklenen.current.clear();
        setBekleyenHazir(null);
      }
      formuKur(gonderilen, {});
    } catch (h) {
      bildirim.hata(h);
    } finally {
      setGidiyor(false);
    }
  }

  return {
    tur,
    turSec: (deger: string) => setTur(deger === 'ic-not' ? 'ic-not' : 'yanit'),
    formlar,
    gonder,
    gidiyor,
    /** Kutudaki yazı değişti. */
    yazildi: (hedef: YanitTuru, alanlar: FormVerisi) => {
      yazilan.current[hedef] = String(alanlar.metin ?? '');
    },
    /** Talep çözüldü olabiliyorsa doğrudur. Geçişi sunucu belirler. */
    cozulebilir: veri?.sonraki_durumlar.includes('cozuldu') ?? false,
    hazirYanitlar: (hazirSorgusu.data ?? []).map((y) => ({ value: y.kod, label: y.baslik })),
    hazirYanitSec: async (hazirKod: string) => {
      if (gidiyor || hazirGeliyor) return;
      bildirim.basla();
      setBekleyenHazir(null);
      setHazirGeliyor(true);
      try {
        const metin = await hazirYanitDoldur(hazirKod, kod);
        if (yazilan.current.yanit.trim() === '') {
          hazirYaz(metin, t('crm:destek.talep.hazirYanitDoldu'));
        } else {
          setBekleyenHazir(metin);
        }
      } catch (h) {
        bildirim.hata(h);
      } finally {
        setHazirGeliyor(false);
      }
    },
    hazirGeliyor,
    /** Doğruysa ekran, hazır yanıtın kutudaki yazıyla ne olacağını sorar. */
    hazirSoruluyor: bekleyenHazir !== null,
    hazirSonunaEkle: () => {
      if (bekleyenHazir === null) return;
      hazirYaz(
        `${yazilan.current.yanit.trimEnd()}\n\n${bekleyenHazir}`,
        t('crm:destek.talep.hazirSoru.eklendi'),
      );
    },
    hazirDegistir: () => {
      if (bekleyenHazir !== null) hazirYaz(bekleyenHazir, t('crm:destek.talep.hazirYanitDoldu'));
    },
    hazirVazgec: () => setBekleyenHazir(null),
    /** Frappe CRM kipinde dosya bağlantısı yoktur. Sunucu kuralı gelmeden düğme çizilmez. */
    dosyaEklenebilir: !CRM_KIPI && ekler.data !== undefined,
    dosyaSiniri: dosyalar.length >= EN_COK_DOSYA,
    dosyaKabul: (ekler.data?.izinli_uzantilar ?? []).join(','),
    dosyaKurali: ekler.data?.kural_cumlesi ?? '',
    dosyalar: dosyalar.map((d) => ({ anahtar: d.anahtar, ad: d.dosya.name })),
    dosyaSec: (secilen: readonly File[]) => {
      bildirim.basla();
      const yeniler = secilen.map((dosya) => {
        sonAnahtar.current += 1;
        return { anahtar: sonAnahtar.current, dosya };
      });
      setDosyalar((onceki) => [...onceki, ...yeniler].slice(0, EN_COK_DOSYA));
    },
    dosyaCikar: (anahtar: number) => {
      setDosyalar((onceki) => onceki.filter((d) => d.anahtar !== anahtar));
    },
  };
}

export type YanitModeli = ReturnType<typeof useYanit>;
