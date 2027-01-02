/**
 * Bir fırsatın sayfasının ViewModel kancası.
 *
 * Fırsat şu soruları cevaplar: müşteri kim, ilgili kişi kim, ihtiyaç ne, sorumlu kim,
 * aşama ne, tutar ne, son görüşmede ne oldu, sıradaki iş ne ve ne zaman, satış kazanıldı mı,
 * kaybedildiyse neden. Eksik cevabı sunucu söyler. Sonraki aşamayı da sunucu verir.
 * Yazma isteği okunan sürümü geri gönderir. Sürüm eskiyse sunucunun cümlesi gösterilir.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sorguAnahtari } from '@/baglanti/api';
import { adresEtkinMi } from '@/baglanti/kip';
import type { Adim } from '@/katalog/NumaraliAdimlar';
import {
  asamaEtiketi,
  gecerliKodMu,
  hataMesaji,
  sayfaDurumu,
  telefonBaglantisi,
} from '../ortak/model';
import { useGorevIslemi, useNotIslemi } from '../ortak/useGorevIslemi';
import { useFirsatIzinleri } from '../ortak/useIzinler';
import { useKayitHali, YapilmadiHatasi } from '../ortak/useKayitHali';
import { useSurumGecisleri } from '../ortak/useSurumGecisleri';
import {
  teklifleriOku,
  useFirsatGuncelle,
  useFirsatSorgusu,
  useSorumlularSorgusu,
  useTekliflerSorgusu,
  type Asama,
  type AsamaKodu,
  type Firsat,
  type FirsatAyrintisi,
  type FormVerisi,
  type KayipNedeni,
  type Teklif,
} from '../sorgular';
import { FIRSAT_SORUSU } from '../teklifler/firsatSorusu';

/** Süren aşamaların adımları. Geçilen aşama yapıldı, şimdiki aşama sıradaki görünür. */
function adimlar(asamalar: readonly Asama[], firsat: Firsat): Adim[] {
  const suren = asamalar.filter((a) => a.acik).sort((x, y) => x.sira - y.sira);
  const simdiki = asamalar.find((a) => a.kod === firsat.asama);
  return suren.map((asama) => {
    let durum: Adim['durum'] = 'bekliyor';
    if (!firsat.acik || !simdiki || asama.sira < simdiki.sira) durum = 'yapildi';
    else if (asama.kod === simdiki.kod) durum = 'siradaki';
    return { metin: asama.ad, durum };
  });
}

/** Teklif adımındaki iş son teklifin durumuna bağlıdır. */
export type TeklifHali = 'okunuyor' | 'okunamadi' | 'yok' | Teklif['durum'];

function teklifHali(
  sorgu: Pick<ReturnType<typeof useTekliflerSorgusu>, 'data' | 'isError'>,
  kabulVar: boolean,
): TeklifHali {
  if (!sorgu.data) return sorgu.isError ? 'okunamadi' : 'okunuyor';
  const [son] = sorgu.data;
  if (!son) return 'yok';
  if (kabulVar) return 'kabul';
  // Son teklif reddedilse de cevabı beklenen eski teklif olabilir.
  if (son.durum === 'red' && sorgu.data.some((x) => x.durum === 'gonderildi')) return 'gonderildi';
  return son.durum;
}

export type FirsatEksigi = Firsat['eksikler'][number];

/** Eksik bilginin ne yapılacağını söyleyen cümlesi. */
export function eksikCumlesi(t: TFunction, eksik: Firsat['eksikler'][number]): string {
  switch (eksik) {
    case 'kisi':
      return t('crm:firsat.eksik.kisi');
    case 'ihtiyac':
      return t('crm:firsat.eksik.ihtiyac');
    case 'son-gorusme':
      return t('crm:firsat.eksik.sonGorusme');
    case 'siradaki-is':
      return t('crm:firsat.eksik.siradakiIs');
    case 'kapanis':
      return t('crm:firsat.eksik.kapanis');
  }
}

/**
 * "Teklif" aşamasında üst kart son teklifi de çizer. Teklif sonradan gelirse kartın boyu değişir
 * ve altındaki eylem düğmeleri yerinden oynar. Bu yüzden teklif fırsatla aynı anda istenir ve
 * sayfa ilk açılışta ikisini birlikte bekler. Hata da bir cevaptır: kart çizilir, hata yerinde görünür.
 */
function useIlkCizim(
  kod: string,
  sorgu: ReturnType<typeof useFirsatSorgusu>,
  teklifCizilir: boolean,
) {
  const gecerli = gecerliKodMu(kod);
  const teklifler = useTekliflerSorgusu(gecerli && adresEtkinMi('crm-teklif') ? kod : '', {
    kendiliginden: teklifCizilir,
  });
  // Çizilen sayfa iskelete dönmez. Aşama değişse de teklif yeniden istense de açık form korunur.
  const [cizilenKod, setCizilenKod] = useState<string | null>(null);
  const durum = sayfaDurumu(gecerli, sorgu);
  if (durum !== 'hazir' || cizilenKod === kod) return { durum, teklifler };
  // `isLoading` yalnız ilk istek yoldayken doğrudur. Kapalı sorguda ve hatada yanlıştır.
  if (sorgu.data?.firsat.asama === 'teklif' && teklifler.isLoading) {
    return { durum: 'yukleniyor' as const, teklifler };
  }
  setCizilenKod(kod);
  return { durum, teklifler };
}

/**
 * `teklifCizilir`: Ekran teklifi göstermiyorsa `false` verilir. O zaman teklif açılışta istenmez,
 * yalnız fırsat kazanıldı yapılırken okunur.
 */
export function useFirsat(kod: string, { teklifCizilir = true }: { teklifCizilir?: boolean } = {}) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const istemci = useQueryClient();
  const gecerli = gecerliKodMu(kod);
  const sorgu = useFirsatSorgusu(gecerli ? kod : '');
  const { durum, teklifler } = useIlkCizim(kod, sorgu, teklifCizilir);
  const guncelle = useFirsatGuncelle(kod);
  const gorevIslemi = useGorevIslemi();
  const notIslemi = useNotIslemi('firsat', kod);
  const izin = useFirsatIzinleri();
  const kayit = useKayitHali();
  const { yazildi, guncelSurum } = useSurumGecisleri();
  /** Sıranın sonundaki iş. Boşsa fırsata yazan iş yoktur. */
  const sira = useRef<Promise<void> | null>(null);
  /** Sırada bekleyen ya da süren düğme istekleri. Aynı düğmenin ikinci basışı yeni iş açmaz. */
  const istenen = useRef(new Set<string>());
  /** Kazanma isteğini durduran teklif. Müşteri onu kabul etti, önce fırsatın tutarı seçilir. */
  const [tutarTeklifi, setTutarTeklifi] = useState<string | null>(null);
  /** Kişi kazanmayı istedi ve ekrandan çıkmadı. */
  const tutaraGider = useRef(false);
  // Satış temsilcisini kimin değiştirebildiğini sunucu söyler. Rol adına bakılmaz.
  const sorumlular = useSorumlularSorgusu(izin.sorumluAtayabilir && gecerli);

  const ayrinti = sorgu.data;
  const firsat = ayrinti?.firsat ?? null;
  const asamalar = ayrinti?.asamalar ?? [];
  const simdiki = firsat ? asamalar.find((a) => a.kod === firsat.asama) : undefined;

  // Kabul edilen teklifin tutarı fırsatın tutarından farklı olabilir. Önce tutar sorulur.
  const teklifSorulur =
    firsat?.acik === true && izin.yazabilir && adresEtkinMi('crm-teklif') && gecerli;
  const [teklifOkunuyor, setTeklifOkunuyor] = useState(false);
  const kabulEdilen = (liste: readonly Teklif[] | undefined) =>
    liste?.find((teklif) => teklif.firsat_onerisi !== null)?.kod ?? null;
  const kabulTeklifi = teklifSorulur ? kabulEdilen(teklifler.data) : null;

  const tutarSorusunaGit = useCallback(
    (teklif: string) => void gezin({ to: `/crm/teklifler/${teklif}`, hash: FIRSAT_SORUSU }),
    [gezin],
  );
  const tutarSorusundanVazgec = useCallback(() => {
    tutaraGider.current = false;
  }, []);
  useEffect(() => {
    if (!tutarTeklifi || kayit.hal !== 'yapilmadi' || !tutaraGider.current) return;
    tutaraGider.current = false;
    tutarSorusunaGit(tutarTeklifi);
  }, [tutarTeklifi, kayit.hal, tutarSorusunaGit]);

  /**
   * Fırsata yazan her iş bu sıradan geçer. İki iş aynı anda sürmez, sonraki öncekinin bitmesini bekler.
   * Sıraya giren iş atılmaz. Sonucunu ve hatasını kayıt hâli yazar.
   */
  function siraya<T>(
    is: () => Promise<T>,
    cumleler: Parameters<typeof kayit.izle<T>>[1],
  ): Promise<T> {
    const onceki = sira.current;
    const sonuc = kayit.izle(onceki ? onceki.then(is) : is(), cumleler);
    const izi = sonuc.then(
      () => undefined,
      () => undefined,
    );
    sira.current = izi;
    void izi.then(() => {
      if (sira.current === izi) sira.current = null;
    });
    return sonuc;
  }

  /** Aynı düğmenin süren isteği varsa yenisini açmaz. O isteğin sonucu zaten yazılacaktır. */
  function birKez(ad: string, is: () => Promise<unknown>) {
    if (istenen.current.has(ad)) return;
    istenen.current.add(ad);
    const bitti = () => istenen.current.delete(ad);
    void is().then(bitti, bitti);
  }

  /** Yalnız sıradaki işin içinden çağrılır. Kişinin kendi yazmaları `surum` değerini eskitmez. */
  async function gonder(
    istek: Omit<Parameters<typeof guncelle.mutateAsync>[0], 'surum'>,
    surum: string,
  ) {
    const gonderilen = guncelSurum(surum);
    const yeni = await guncelle.mutateAsync({ ...istek, surum: gonderilen });
    yazildi(gonderilen, yeni.firsat.surum);
    return yeni;
  }

  const asamaCumlesi = ({ firsat: yeni }: FirsatAyrintisi) =>
    t('crm:firsat.asamaDegisti', { asama: yeni.asama_adi });

  /**
   * Teklifi okur. Müşteri teklifi sayfa açıkken de onaylayabilir, bu yüzden yeniden okunur.
   * Kabul edilen teklif varsa kodu döner. O zaman önce fırsatın tutarı sorulur.
   * Okuma ekrana bağlı değildir. Kişi beklemeden çıkarsa eski bilgiye bakılıp aşama yazılmaz.
   */
  async function kabulOku(): Promise<string | null> {
    setTeklifOkunuyor(true);
    try {
      const liste = await teklifleriOku(kod);
      istemci.setQueryData(sorguAnahtari.crmTeklifler(kod), liste);
      return kabulEdilen(liste);
    } catch (h) {
      throw new YapilmadiHatasi(
        `${t('crm:firsat.asamaDegismedi')} ${hataMesaji(h) ?? t('crm:firsat.teklifOkunamadi')}`,
      );
    } finally {
      setTeklifOkunuyor(false);
    }
  }

  /** Fırsatı başka aşamaya taşır. "Kaybedildi" aşaması için `kaybet` kullanılır. */
  function asamaDegistir(asama: AsamaKodu) {
    if (!firsat || asama === firsat.asama || asama === 'kaybedildi' || !izin.yazabilir) return;
    const { surum } = firsat;
    const teklifOkunur = asama === 'kazanildi' && teklifSorulur;
    // Teklifin okunması ve aşamanın yazılması tek iştir. Araya başka yazma girmez.
    const tasi = async () => {
      const kabul = teklifOkunur ? await kabulOku() : null;
      if (kabul === null) return gonder({ asama }, surum);
      setTutarTeklifi(kabul);
      throw new YapilmadiHatasi(t('crm:firsat.kabul.yapilmadi'));
    };
    birKez(`asama:${asama}`, () => {
      tutaraGider.current = teklifOkunur;
      setTutarTeklifi(null);
      return siraya(tasi, {
        suruyor: t('crm:firsat.asamaKaydediliyor'),
        oldu: asamaCumlesi,
        olmadi: t('crm:firsat.asamaDegismedi'),
      });
    });
  }

  /**
   * Fırsatı kaybedildi yapar. Kayıp nedeni zorunludur. Nedeni sunucu da denetler.
   * `surum` formun açıldığı andaki sürümdür.
   */
  async function kaybet(alanlar: FormVerisi, surum: string): Promise<void> {
    await siraya(
      () =>
        gonder({ asama: 'kaybedildi', kayip_nedeni: alanlar.kayip_nedeni as KayipNedeni }, surum),
      { oldu: asamaCumlesi, hatayiFormYazar: true },
    );
  }

  /** Fırsatı başka satış temsilcisine devreder. İzni ve sürümü sunucu yine denetler. */
  function sorumluDegistir(sahipKodu: string) {
    if (!firsat || sahipKodu === firsat.sahip_kodu || !izin.sorumluAtayabilir) return;
    const { surum } = firsat;
    birKez(`sahip:${sahipKodu}`, () =>
      siraya(() => gonder({ sahip_kodu: sahipKodu }, surum), {
        oldu: () => t('crm:aday.sorumluDegisti'),
        olmadi: t('crm:aday.sorumluDegismedi'),
      }),
    );
  }

  /** Ekleme formundaki bilgileri değiştirir. Aşama ve satış temsilcisi kendi yoluyla değişir. */
  async function duzenle(alanlar: FormVerisi, surum: string): Promise<void> {
    await siraya(() => gonder({ alanlar }, surum), {
      oldu: () => t('crm:islem.bilgilerKaydedildi'),
      hatayiFormYazar: true,
    });
  }

  const kisi = ayrinti?.ilgili_kisi ?? null;

  let kapali: 'kazanildi' | 'kaybedildi' | null = null;
  if (firsat?.asama === 'kazanildi' || firsat?.asama === 'kaybedildi') kapali = firsat.asama;

  return {
    durum,
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    firsat,
    /** Kullanıcının bu ekranda yapabildikleri. İzni sunucu verir. */
    izin,
    asamaEtiketi: simdiki ? asamaEtiketi(simdiki) : ('acik' as const),
    asamaSecenekleri: [...asamalar]
      .sort((x, y) => x.sira - y.sira)
      .map((a) => ({ value: a.kod, label: a.ad })),
    adimlar: firsat ? adimlar(asamalar, firsat) : [],
    /** Sıradaki aşamayı sunucu verir. Kapalı fırsatta yoktur. */
    sonrakiAsama: ayrinti?.sonraki_asama ?? null,
    kapali,
    /** İlgili kişi. `arama` alanı `tel:` bağlantısıdır. Müşteri aranmak istemiyorsa `null` olur. */
    ilgiliKisi: kisi
      ? { ...kisi, arama: kisi.aranmasin ? null : telefonBaglantisi(kisi.telefon) }
      : null,
    eksikler: (firsat?.eksikler ?? []).map((kod) => ({ kod, cumle: eksikCumlesi(t, kod) })),
    gorevler: ayrinti?.gorevler ?? [],
    /** Kayıttaki kişiler. Ana kişi en üsttedir. */
    kisiler: ayrinti?.kisiler ?? [],
    notlar: ayrinti?.notlar ?? [],
    destekTalepleri: ayrinti?.destek_talepleri,
    hareketler: ayrinti?.hareketler ?? [],
    oneriler: ayrinti?.oneriler ?? [],
    asamaDegistir,
    sorumlular: sorumlular.data ?? [],
    sorumluDegistir,
    kaybet,
    duzenle,
    asamaBekliyor: guncelle.isPending || teklifOkunuyor,
    /** Kabul edilmiş teklifin kodu. Doluysa sıradaki iş fırsatın tutarını seçmektir. */
    kabulTeklifi,
    teklifHali: teklifHali(teklifler, kabulTeklifi !== null),
    /** Fırsatın en yeni teklifinin kodu. */
    sonTeklifKodu: teklifler.data?.[0]?.kod ?? null,
    tutarSorusunaGit,
    /** Kişi ekrandan çıkıyor. Süren teklif okuması onu tutar sorusuna götürmez. */
    tutarSorusundanVazgec,
    /** Fırsata yazan işlerin ve "Not" adımındaki yazıların ortak kayıt hâli. */
    kayit,
    /** Kazanma isteği kabul edilmiş teklif yüzünden yapılmadıysa o teklif. Sıradaki iş tutarı seçmektir. */
    tutarTeklifi: kayit.hata ? tutarTeklifi : null,
    gorevIslemi,
    notIslemi,
  };
}

export type FirsatModeli = ReturnType<typeof useFirsat>;
