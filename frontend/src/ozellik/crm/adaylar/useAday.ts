/**
 * Bir adayın sayfasının ViewModel kancası.
 *
 * Bilgi, görevler, notlar, geçmiş ve öneriler sunucudan gelir.
 * Yazma isteği okunan sürümü geri gönderir. Sürüm eskiyse sunucu 409 döner.
 * O zaman sunucunun cümlesi gösterilir ve kayıt yeniden okunur.
 * Kimin yazabildiğini ve satış temsilcisini kimin değiştirebildiğini sunucu söyler.
 * Ekran yalnız izin verilen kontrolü gösterir. Yetkiyi sunucu yine denetler.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adresEtkinMi, CRM_KIPI } from '@/baglanti/kip';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import {
  adayDurumMetni,
  epostaBaglantisi,
  gecerliKodMu,
  hataMesaji,
  sayfaDurumu,
  telefonBaglantisi,
} from '../ortak/model';
import { useGorevIslemi, useNotIslemi } from '../ortak/useGorevIslemi';
import { useIzinler } from '../ortak/useIzinler';
import { useKayitHali } from '../ortak/useKayitHali';
import { useSurumGecisleri } from '../ortak/useSurumGecisleri';
import {
  type Aday,
  type AdayAyrintisi,
  useAdayDonustur,
  useAdayGuncelle,
  useAdaySorgusu,
  useAnaKisiGecisleri,
  useDurumKatalogu,
  useIzinlerSorgusu,
  useSorumlularSorgusu,
  type AdayDurumu,
  type FormVerisi,
} from '../sorgular';

/**
 * CRM'in kendi e-posta sayfasının adresi. CRM e-postası kapalıysa ya da kullanıcı yazamıyorsa `undefined` döner.
 * O zaman e-posta kullanıcının kendi programında açılır. Süreci biten ya da aranmak istemeyen adayda `null` döner.
 */
export function izlenenEpostaAdresi(
  aday: Pick<Aday, 'kod' | 'durum' | 'arama' | 'eposta'>,
  yazabilir: boolean,
): string | null | undefined {
  if (!yazabilir || !adresEtkinMi('crm-eposta-aday')) return undefined;
  const kapali = aday.durum === 'kayip' || aday.durum === 'donustu' || aday.arama === 'aramayin';
  return kapali || !epostaBaglantisi(aday.eposta) ? null : `/crm/adaylar/${aday.kod}/eposta`;
}

/** Aday geldikten sonra liste en çok bu kadar beklenir, milisaniye. Sonra sayfa listesiz açılır. */
export const ILK_CIZIM_SINIRI = 3_000;

/**
 * Sorgunun ilk cevabı hâlâ yoldaysa doğrudur. Hata da bir cevaptır.
 * İstemci hatalı isteği yeniden dener. Sayfa o denemeyi beklemez.
 */
const ilkCevapYolda = (sorgu: { isLoading: boolean; failureCount: number }): boolean =>
  sorgu.isLoading && sorgu.failureCount === 0;

/**
 * Yazabilen kullanıcı not alanının üstünde "Müşterinin yolu" listesini görür.
 * Liste sonradan gelirse not alanı aşağı kayar. Kullanıcı o anda yanlış yere basar.
 * Bu yüzden liste adayın cevabı beklenmeden istenir. Sayfa ilk açılışta ikisini birlikte bekler.
 * Listeyi kimin göreceğini izin söyler. Bu yüzden sayfa iznin ilk cevabını da bekler.
 */
function useIlkCizim(kod: string, sorgu: ReturnType<typeof useAdaySorgusu>, yazabilir: boolean) {
  const gecerli = gecerliKodMu(kod);
  const izinler = useIzinlerSorgusu();
  const katalog = useDurumKatalogu(!CRM_KIPI && yazabilir && gecerli);
  // Çizilen sayfa iskelete dönmez. Liste yeniden istense de açık form korunur.
  const [cizilenKod, setCizilenKod] = useState<string | null>(null);
  const durum = sayfaDurumu(gecerli, sorgu);
  const acilir = durum === 'hazir' && cizilenKod !== kod;
  const bekler = acilir && !CRM_KIPI && (ilkCevapYolda(izinler) || ilkCevapYolda(katalog));
  // Hiç cevap vermeyen istek sayfayı kapalı tutmaz. Süre dolunca aday listesiz açılır.
  useEffect(() => {
    if (!bekler) return;
    const sinir = setTimeout(() => setCizilenKod(kod), ILK_CIZIM_SINIRI);
    return () => clearTimeout(sinir);
  }, [bekler, kod]);
  if (bekler) return 'yukleniyor';
  if (acilir) setCizilenKod(kod);
  return durum;
}

export function useAday(kod: string) {
  const { t } = useTranslation();
  const gecerli = gecerliKodMu(kod);
  const { oturum } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const sorgu = useAdaySorgusu(gecerli ? kod : '');
  const guncelle = useAdayGuncelle(kod);
  const donusum = useAdayDonustur(kod);
  const izin = useIzinler();
  const durum = useIlkCizim(kod, sorgu, izin.yazabilir);
  // Satış temsilcisini kimin değiştirebildiğini sunucu söyler. Rol adına bakılmaz.
  const sorumlular = useSorumlularSorgusu(izin.sorumluAtayabilir && gecerli);
  const gorevIslemi = useGorevIslemi();
  const notIslemi = useNotIslemi('aday', kod);
  const kayit = useKayitHali();
  const { izle } = kayit;
  const { yazildi: gecisYaz, guncelSurum } = useSurumGecisleri(useAnaKisiGecisleri(kod));

  const ayrinti = sorgu.data;
  const aday = ayrinti?.aday ?? null;

  const yazildi = (once: string, { aday: yeni }: AdayAyrintisi) => gecisYaz(once, yeni.surum);

  /** Tek alanı değiştirir. Sonucu ve hatayı ortak kayıt hâli yazar. */
  function degistir(
    istek: { durum: AdayDurumu } | { sahip_kodu: string },
    oldu: string | null,
    olmadi: string,
  ) {
    if (!aday) return;
    const surum = guncelSurum(aday.surum);
    const yazma = guncelle.mutateAsync(
      { ...istek, surum },
      { onSuccess: (yeni) => yazildi(surum, yeni) },
    );
    izle(yazma, {
      oldu: (yeni) => oldu ?? t('crm:aday.durumDegisti', { durum: adayDurumMetni(t, yeni.aday) }),
      olmadi,
    }).catch(() => undefined);
  }

  function durumDegistir(durum: AdayDurumu) {
    if (guncelle.isPending || durum === aday?.durum || !izin.yazabilir) return;
    degistir({ durum }, null, t('crm:aday.durumDegismedi'));
  }

  function sorumluDegistir(sahipKodu: string) {
    if (guncelle.isPending || sahipKodu === aday?.sahip_kodu || !izin.sorumluAtayabilir) return;
    degistir(
      { sahip_kodu: sahipKodu },
      t('crm:aday.sorumluDegisti'),
      t('crm:aday.sorumluDegismedi'),
    );
  }

  /**
   * Adayın bilgilerini değiştirir. Hata olursa form açık kalır ve cümle orada görünür.
   * `surum` formun açıldığı andaki sürümdür. Kayıt sonra değiştiyse sunucu hiçbir şey yazmaz.
   */
  async function duzenle(alanlar: FormVerisi, onay: boolean, surum: string): Promise<void> {
    const yazma = guncelle.mutateAsync({ alanlar, mukerrer_onayi: onay, surum });
    yazildi(
      surum,
      await izle(yazma, { oldu: () => t('crm:aday.duzenlendi'), hatayiFormYazar: true }),
    );
  }

  /** Adayı fırsata dönüştürür. Açılan fırsatın kodunu döner. */
  async function donustur(alanlar: FormVerisi): Promise<string> {
    if (!aday) throw new Error('Aday yok.');
    const yazma = donusum.mutateAsync({ surum: aday.surum, alanlar });
    return (await izle(yazma, { hatayiFormYazar: true })).firsat_kodu;
  }

  return {
    durum,
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    aday,
    personel,
    /** Kullanıcının bu ekranda yapabildikleri. İzni sunucu verir. */
    izin,
    durumMetni: aday ? adayDurumMetni(t, aday) : '',
    /** Müşteri "Aramayın" dedi. Arama ve tanıtım e-postası düğmeleri görünmez. */
    aramayin: aday?.arama === 'aramayin',
    /** Aday sürüyor mu? Kayıp ve dönüşmüş adayda işlem yapılmaz. */
    suruyor: aday !== null && aday.durum !== 'kayip' && aday.durum !== 'donustu',
    donustu: aday?.durum === 'donustu',
    /** Görüşmesi biten adayın randevusu olmaz. Aynı kuralı sunucu da denetler. */
    randevuVerilebilir:
      aday !== null &&
      !['kapali', 'firsat', 'abonelik', 'donustu'].includes(aday.adim) &&
      !['liste-bekleniyor', 'urun-yukleniyor'].includes(aday.tanisma ?? ''),
    telefon: telefonBaglantisi(aday?.telefon ?? null),
    eposta: epostaBaglantisi(aday?.eposta ?? null),
    gorevler: ayrinti?.gorevler ?? [],
    /** Kayıttaki kişiler. Ana kişi en üsttedir. */
    kisiler: ayrinti?.kisiler ?? [],
    notlar: ayrinti?.notlar ?? [],
    destekTalepleri: ayrinti?.destek_talepleri,
    hareketler: ayrinti?.hareketler ?? [],
    oneriler: ayrinti?.oneriler ?? [],
    /** Sistemin önerdiği takip günleri. */
    takipOnerileri: ayrinti?.takip_onerileri ?? null,
    /** Adayın dönüştüğü fırsat. Kullanıcı göremiyorsa yalnız nedeni gelir. */
    donusenFirsat: ayrinti?.donusen_firsat ?? null,
    sorumlular: sorumlular.data ?? [],
    /** Bilgiler değiştirilebilir mi? Kararı ve cümleyi sunucu verir. */
    duzenleme: ayrinti?.duzenleme ?? null,
    duzenlemeDegerleri: ayrinti?.form_degerleri,
    guncelSurum,
    durumDegistir,
    sorumluDegistir,
    duzenle,
    donustur,
    durumBekliyor: guncelle.isPending,
    /** Adaya yazan bütün işlerin ortak hâli: sonuç, temsilci, bilgiler ve dönüşüm. */
    kayit,
    gorevIslemi,
    notIslemi,
  };
}

export type AdayModeli = ReturnType<typeof useAday>;
