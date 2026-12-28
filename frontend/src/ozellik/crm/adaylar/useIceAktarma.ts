/**
 * İçe aktarma sayfalarının ViewModel kancası: adaylar, kişiler ve kurumlar.
 *
 * Kullanıcı bir CSV ya da Excel dosyası seçer. Sunucu dosyayı denetler: yeni, benzeri olan ve
 * hatalı satırı ayırır. Bu kanca dosyayı okur ve sunucuya yollar. Satırı doğrulamaz, başlığı
 * tanımaz ve benzer kayıt aramaz. Dosya yalnız satır listesine çevrilir.
 *
 * Adımlar: dosya, sütunlar, denetim ve aktarma. Sütunların alanını önce sunucu önerir. Kullanıcı
 * değiştirince denetim yeniden yapılır. 500 satırdan büyük dosya arka planda aktarılır.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { sayi } from '@/uygulama/bicim';
import { hataMesaji } from '../ortak/model';
import { csvSatirlari } from './csvOku';
import { eskiExcelDosyasiMi, excelDosyasiMi, excelSatirlari } from './excelOku';
import {
  useIceAktar,
  useIceAktarOnizle,
  useIceAktarSutunlari,
  type FormVerisi,
  type IceAktarmaIstegi,
  type IceAktarmaListesi,
  type IceAktarmaOnizleme,
  type IceAktarmaSutunlari,
} from '../sorgular';
import { useAktarimIsi } from './useAktarimIsi';

/** Sunucu bu sayıya kadar satırı hemen ekler. Daha büyük dosyayı arka planda ekler. */
const HEMEN_AKTARILAN = 500;
/** Sütunları tanımak için yollanan satır sayısı. */
const TANITIM_SATIRI = 20;
/** Denetimde önce bu kadar satır görünür. Telefonda aktarma düğmesi uzakta kalmaz. */
const ILK_GORUNEN = 20;
/** Sütunu almama seçeneğinin değeri. Seçim kutusu boş değeri seçilmemiş sayar. */
const ALMA = '-';

/** Listeye özel metinler. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
export function iceAktarmaMetinleri(t: TFunction, liste: IceAktarmaListesi) {
  switch (liste) {
    case 'aday':
      return {
        dosyaAciklama: t('crm:aktarim.dosyaAciklama'),
        yeni: (sayi: string) => t('crm:aktarim.yeni', { sayi }),
        aktar: t('crm:aktarim.aktar'),
        listeyeDon: t('crm:aktarim.listeyeDon'),
        geri: t('crm:geri.adaylar'),
        listeAdresi: '/crm/adaylar',
        form: 'ice-aktar' as const,
      };
    case 'kisi':
      return {
        dosyaAciklama: t('crm:aktarim.kisi.dosyaAciklama'),
        yeni: (sayi: string) => t('crm:aktarim.kisi.yeni', { sayi }),
        aktar: t('crm:aktarim.kisi.aktar'),
        listeyeDon: t('crm:aktarim.kisi.listeyeDon'),
        geri: t('crm:geri.kisiler'),
        listeAdresi: '/crm/kisiler',
        form: 'ice-aktar-kayit' as const,
      };
    case 'kurum':
      return {
        dosyaAciklama: t('crm:aktarim.kurum.dosyaAciklama'),
        yeni: (sayi: string) => t('crm:aktarim.kurum.yeni', { sayi }),
        aktar: t('crm:aktarim.kurum.aktar'),
        listeyeDon: t('crm:aktarim.kurum.listeyeDon'),
        geri: t('crm:geri.kurumlar'),
        listeAdresi: '/crm/kurumlar',
        form: 'ice-aktar-kayit' as const,
      };
  }
}

type SatirDurumu = IceAktarmaOnizleme['satirlar'][number]['durum'];

const ETIKET: Record<SatirDurumu, EtiketDurumu> = {
  yeni: 'onayli',
  mukerrer: 'bekliyor',
  hatali: 'iptal',
};

/** Denetim her zaman geçerli bir kaynakla istenir. Kaynak satırın denetimini değiştirmez. */
const DENETIM_KAYNAGI: IceAktarmaIstegi['kaynak'] = 'tavsiye';

export function useIceAktarma(liste: IceAktarmaListesi = 'aday') {
  const { t } = useTranslation();
  const metinler = iceAktarmaMetinleri(t, liste);
  const onizle = useIceAktarOnizle();
  const aktar = useIceAktar();
  const sutunlar = useIceAktarSutunlari();
  const is = useAktarimIsi(liste);
  const [dosya, setDosya] = useState<{ ad: string; satirlar: string[][] } | null>(null);
  /** Her sütunun alanı. Boş değer sütunun alınmayacağını söyler. */
  const [esleme, setEsleme] = useState<(string | null)[]>([]);
  const [dosyaHatasi, setDosyaHatasi] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [hepsiAcik, setHepsiAcik] = useState(false);
  const onizleme = onizle.data ?? null;
  /** Başlık satırı sayılmaz. */
  const satirSayisi = Math.max((dosya?.satirlar.length ?? 0) - 1, 0);
  const denetlenen = onizleme?.satirlar ?? [];
  const gorunen = hepsiAcik ? denetlenen : denetlenen.slice(0, ILK_GORUNEN);
  const buyuk = satirSayisi > HEMEN_AKTARILAN;

  /** Durumun ekranda yazan adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function durumAdi(durum: SatirDurumu): string {
    switch (durum) {
      case 'yeni':
        return t('crm:aktarim.durum.yeni');
      case 'mukerrer':
        return t('crm:aktarim.durum.mukerrer');
      case 'hatali':
        return t('crm:aktarim.durum.hatali');
    }
  }

  /** Denetimi seçilen eşlemeyle ister. Büyük dosyanın yalnız ilk satırları denetlenir. */
  function denetlet(satirlar: string[][], yeniEsleme: (string | null)[]) {
    setEsleme(yeniEsleme);
    aktar.reset();
    setHata(null);
    onizle.mutate({
      liste,
      satirlar: satirlar.slice(0, HEMEN_AKTARILAN + 1),
      esleme: yeniEsleme,
      ...(liste === 'aday' ? { kaynak: DENETIM_KAYNAGI } : {}),
    });
  }

  async function dosyaSec(secilen: File | null) {
    if (!secilen) return;
    setDosyaHatasi(null);
    setHata(null);
    aktar.reset();
    onizle.reset();
    sutunlar.reset();
    setEsleme([]);
    setHepsiAcik(false);
    // Eski Excel biçimi okunamaz. Kullanıcı nedenini ve çözümü okur.
    if (eskiExcelDosyasiMi(secilen.name)) {
      setDosya(null);
      setDosyaHatasi(t('crm:aktarim.eskiExcel'));
      return;
    }
    let satirlar: string[][];
    try {
      // Dosya yalnız satırlara çevrilir. Satırları sunucu denetler.
      satirlar = await (excelDosyasiMi(secilen.name)
        ? excelSatirlari(secilen)
        : csvSatirlari(secilen));
    } catch {
      setDosya(null);
      setDosyaHatasi(t('crm:aktarim.okunamadi'));
      return;
    }
    setDosya({ ad: secilen.name, satirlar });
    try {
      const bulunan = await sutunlar.mutateAsync({
        liste,
        satirlar: satirlar.slice(0, TANITIM_SATIRI + 1),
      });
      denetlet(
        satirlar,
        bulunan.sutunlar.map((sutun) => sutun.alan),
      );
    } catch (h) {
      setDosyaHatasi(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    }
  }

  function sutunSec(sira: number, alan: string) {
    if (!dosya) return;
    denetlet(
      dosya.satirlar,
      esleme.map((eski, i) => (i === sira - 1 ? (alan === ALMA ? null : alan) : eski)),
    );
  }

  /** Sütunun altındaki kısa bilgi. Kullanıcı seçimi değiştirirse eski bilgi silinir. */
  function sutunNotu(sutun: IceAktarmaSutunlari['sutunlar'][number]): string | null {
    const secilen = esleme[sutun.sira - 1] ?? null;
    if (secilen !== sutun.alan) return null;
    if (sutun.durum === 'onerilen') return t('crm:aktarim.sutun.onerilen');
    return sutun.durum === 'taninmayan' ? t('crm:aktarim.sutun.taninmayan') : null;
  }

  async function iceAktar(alanlar: FormVerisi) {
    if (!dosya || aktar.isPending || aktar.data || is.baslatiliyor) return;
    setHata(null);
    try {
      const istek: IceAktarmaIstegi = {
        liste,
        satirlar: dosya.satirlar,
        esleme,
        ...(liste === 'aday' ? { kaynak: alanlar.kaynak as IceAktarmaIstegi['kaynak'] } : {}),
        // Personel kayıtları kimin getirdiğini seçer. Ortağın formunda bu alan yoktur.
        ...(typeof alanlar.sahip_kodu === 'string' ? { sahip_kodu: alanlar.sahip_kodu } : {}),
      };
      if (!buyuk) {
        await aktar.mutateAsync(istek);
        return;
      }
      await is.baslat({ ...istek, dosya_adi: dosya.ad.slice(0, 140) });
      // Dosya sunucuya gitti. Ekranda yalnız aktarımın ilerlemesi kalır.
      setDosya(null);
      sutunlar.reset();
      onizle.reset();
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    }
  }

  return {
    /** Listeye özel metinler ve adresler: açıklama, düğme, geri bağlantısı ve formun adı. */
    metinler,
    dosyaSec,
    dosyaCumlesi: dosya ? t('crm:aktarim.secilen', { ad: dosya.ad }) : null,
    /** Sunucunun dosyayı reddettiği durumda sunucunun cümlesi. */
    dosyaHatasi,
    okunuyor: sutunlar.isPending,
    /** Arka planda süren ya da son biten aktarım. */
    is,
    /** Kaç sütun bulunduğunu ve hangilerinin tanınmadığını söyleyen cümle. Sunucu yazar. */
    sutunCumlesi: sutunlar.data?.cumle ?? null,
    sutunlar: (sutunlar.data?.sutunlar ?? []).map((sutun) => ({
      sira: sutun.sira,
      etiket: sutun.baslik
        ? t('crm:aktarim.sutun.etiket', { ad: sutun.baslik })
        : t('crm:aktarim.sutun.adsiz', { sira: sayi(sutun.sira) }),
      ornek: sutun.ornek ? t('crm:aktarim.sutun.ornek', { deger: sutun.ornek }) : null,
      secilen: esleme[sutun.sira - 1] ?? ALMA,
      not: sutunNotu(sutun),
    })),
    alanSecenekleri: [
      { value: ALMA, label: t('crm:aktarim.sutun.alma') },
      ...(sutunlar.data?.alanlar ?? []).map((alan) => ({ value: alan.kod, label: alan.ad })),
    ],
    sutunSec,
    /** Eşleme yanlışsa sunucunun cümlesi. */
    eslemeHatasi: onizle.isError ? (hataMesaji(onizle.error) ?? t('crm:durum.islemHatasi')) : null,
    denetleniyor: onizle.isPending,
    ozet: onizleme
      ? [
          ...(buyuk
            ? [
                t('crm:aktarim.buyuk', {
                  toplam: sayi(satirSayisi),
                  denetlenen: sayi(HEMEN_AKTARILAN),
                }),
              ]
            : []),
          metinler.yeni(sayi(onizleme.yeni_sayisi)),
          ...(onizleme.tamamlanan_telefon_sayisi > 0
            ? [
                t('crm:aktarim.tamamlananTelefon', {
                  sayi: sayi(onizleme.tamamlanan_telefon_sayisi),
                }),
              ]
            : []),
          ...(onizleme.mukerrer_sayisi > 0
            ? [t('crm:aktarim.mukerrer', { sayi: sayi(onizleme.mukerrer_sayisi) })]
            : []),
          ...(onizleme.hatali_sayisi > 0
            ? [t('crm:aktarim.hatali', { sayi: sayi(onizleme.hatali_sayisi) })]
            : []),
        ]
      : [],
    /** Gizli satır varsa düğmenin adı. */
    kalanSatirlar:
      denetlenen.length > gorunen.length
        ? t('crm:aktarim.kalanlar', { sayi: sayi(denetlenen.length - gorunen.length) })
        : null,
    hepsiniGoster: () => setHepsiAcik(true),
    satirlar: gorunen.map((satir) => ({
      sira: satir.sira,
      baslik: t('crm:aktarim.satir', { sira: sayi(satir.sira) }),
      /** Satırın kime ait olduğu. Sunucu yazar. */
      ad: satir.ozet,
      cumle: satir.cumle,
      /** Sunucunun satırdan okuduğu özel alanlar. Etiketi ve değeri sunucu verir. */
      ozelAlanlar: (satir.ozel_alanlar ?? []).map((alan) => ({
        etiket: alan.etiket,
        deger: alan.deger,
      })),
      etiket: ETIKET[satir.durum],
      durumAdi: durumAdi(satir.durum),
    })),
    /** Eklenecek kayıt varsa ve içe aktarma yapılmadıysa doğrudur. Büyük dosyanın kalanı denetlenmemiştir. */
    aktarilabilir: onizleme !== null && (buyuk || onizleme.yeni_sayisi > 0) && !aktar.data,
    iceAktar,
    bekliyor: aktar.isPending || is.baslatiliyor,
    sonuc: aktar.data?.cumle ?? null,
    hata,
  };
}

export type IceAktarmaModeli = ReturnType<typeof useIceAktarma>;
