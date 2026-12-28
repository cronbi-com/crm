/**
 * Bir fırsatın sayfasının ViewModel kancası.
 *
 * Fırsat şu soruları cevaplar: müşteri kim, ilgili kişi kim, ihtiyaç ne, sorumlu kim,
 * aşama ne, tutar ne, son görüşmede ne oldu, sıradaki iş ne ve ne zaman, satış kazanıldı mı,
 * kaybedildiyse neden. Eksik cevabı sunucu söyler. Sonraki aşamayı da sunucu verir.
 * Yazma isteği okunan sürümü geri gönderir. Sürüm eskiyse sunucunun cümlesi gösterilir.
 */
import { useNavigate } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import {
  useFirsatGuncelle,
  useFirsatSorgusu,
  useSorumlularSorgusu,
  useTekliflerSorgusu,
  type Asama,
  type AsamaKodu,
  type Firsat,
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
  const gecerli = gecerliKodMu(kod);
  const sorgu = useFirsatSorgusu(gecerli ? kod : '');
  const { durum, teklifler } = useIlkCizim(kod, sorgu, teklifCizilir);
  const guncelle = useFirsatGuncelle(kod);
  const gorevIslemi = useGorevIslemi();
  const notIslemi = useNotIslemi('firsat', kod);
  const izin = useFirsatIzinleri();
  const [asamaSonucu, setAsamaSonucu] = useState<string | null>(null);
  const [asamaHatasi, setAsamaHatasi] = useState<string | null>(null);
  // Satış temsilcisini kimin değiştirebildiğini sunucu söyler. Rol adına bakılmaz.
  const sorumlular = useSorumlularSorgusu(izin.sorumluAtayabilir && gecerli);
  const [sorumluSonucu, setSorumluSonucu] = useState<string | null>(null);
  const [sorumluHatasi, setSorumluHatasi] = useState<string | null>(null);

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

  const tutarSorusunaGit = (teklif: string) =>
    void gezin({ to: `/crm/teklifler/${teklif}`, hash: FIRSAT_SORUSU });

  /**
   * Kabul edilmiş teklif varsa tutar sorusunu açar, yoksa fırsatı kazanıldı yapar.
   * Müşteri teklifi sayfa açıkken de onaylayabilir. Teklifler bu yüzden yeniden okunur.
   */
  async function kazan() {
    if (teklifOkunuyor) return;
    setAsamaSonucu(null);
    setAsamaHatasi(null);
    if (teklifSorulur) {
      setTeklifOkunuyor(true);
      const { data, isError, error } = await teklifler.refetch();
      setTeklifOkunuyor(false);
      if (isError) {
        setAsamaHatasi(hataMesaji(error) ?? t('crm:firsat.teklifOkunamadi'));
        return;
      }
      const kabul = kabulEdilen(data);
      if (kabul) {
        tutarSorusunaGit(kabul);
        return;
      }
    }
    asamayiYaz('kazanildi');
  }

  /** Fırsatı başka aşamaya taşır. "Kaybedildi" aşaması için `kaybet` kullanılır. */
  function asamaDegistir(asama: AsamaKodu) {
    if (!firsat || guncelle.isPending || asama === firsat.asama || asama === 'kaybedildi') return;
    if (!izin.yazabilir) return;
    if (asama === 'kazanildi') void kazan();
    else asamayiYaz(asama);
  }

  function asamayiYaz(asama: AsamaKodu) {
    if (!firsat) return;
    setAsamaSonucu(null);
    setAsamaHatasi(null);
    guncelle.mutate(
      { asama, surum: firsat.surum },
      {
        onSuccess: (yeni) =>
          setAsamaSonucu(t('crm:firsat.asamaDegisti', { asama: yeni.firsat.asama_adi })),
        onError: (hata) => setAsamaHatasi(hataMesaji(hata) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  /** Fırsatı kaybedildi yapar. Kayıp nedeni zorunludur. Nedeni sunucu da denetler. */
  async function kaybet(alanlar: FormVerisi): Promise<void> {
    if (!firsat) throw new Error('Fırsat yok.');
    const yeni = await guncelle.mutateAsync({
      asama: 'kaybedildi',
      kayip_nedeni: alanlar.kayip_nedeni as KayipNedeni,
      surum: firsat.surum,
    });
    setAsamaHatasi(null);
    setAsamaSonucu(t('crm:firsat.asamaDegisti', { asama: yeni.firsat.asama_adi }));
  }

  /** Fırsatı başka satış temsilcisine devreder. İzni ve sürümü sunucu yine denetler. */
  function sorumluDegistir(sahipKodu: string) {
    if (!firsat || guncelle.isPending || sahipKodu === firsat.sahip_kodu) return;
    if (!izin.sorumluAtayabilir) return;
    setSorumluSonucu(null);
    setSorumluHatasi(null);
    guncelle.mutate(
      { sahip_kodu: sahipKodu, surum: firsat.surum },
      {
        onSuccess: () => setSorumluSonucu(t('crm:aday.sorumluDegisti')),
        onError: (hata) => setSorumluHatasi(hataMesaji(hata) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  /** Tutarı, beklenen kapanış gününü ve ihtiyacı değiştirir. */
  async function duzenle(alanlar: FormVerisi): Promise<void> {
    if (!firsat) throw new Error('Fırsat yok.');
    await guncelle.mutateAsync({ alanlar, surum: firsat.surum });
    setAsamaHatasi(null);
    setAsamaSonucu(t('crm:islem.bilgilerKaydedildi'));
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
    eksikler: (firsat?.eksikler ?? []).map((eksik) => eksikCumlesi(t, eksik)),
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
    sorumluSonucu,
    sorumluHatasi,
    kaybet,
    duzenle,
    asamaBekliyor: guncelle.isPending || teklifOkunuyor,
    /** Kabul edilmiş teklifin kodu. Doluysa sıradaki iş fırsatın tutarını seçmektir. */
    kabulTeklifi,
    tutarSorusunaGit,
    asamaSonucu,
    asamaHatasi,
    gorevIslemi,
    notIslemi,
  };
}

export type FirsatModeli = ReturnType<typeof useFirsat>;
