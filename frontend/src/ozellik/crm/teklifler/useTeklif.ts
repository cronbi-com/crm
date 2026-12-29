/**
 * Teklif sayfasının ViewModel kancası.
 *
 * Teklifi sunucudan okur. Teklifin geçebileceği durumları sunucu söyler.
 * Kanca yalnız o durumlar için işlem verir.
 */
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { bolunmezTutar, dosyaIndir, gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  teklifPdfGetir,
  useTeklifBaglantisiIptal,
  useTeklifBaglantisiOlustur,
  useTeklifFirsataIsle,
  useTeklifGuncelle,
  useTeklifKarariDuzelt,
  useTeklifSorgusu,
  type TeklifDurumu,
} from '../sorgular';
import { tarayiciPanosu, type PanoyaYaz } from '../ortak/panoyaYaz';
import { useFirsatIzinleri } from '../ortak/useIzinler';
import { teklifEngeli } from './duzenlemeEngeli';

export function useTeklif(
  kod: string,
  { panoyaYaz = tarayiciPanosu }: { panoyaYaz?: PanoyaYaz } = {},
) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const izin = useFirsatIzinleri();
  const firsataIsleme = useTeklifFirsataIsle(kod);
  const [simdiKabulEdildi, setSimdiKabulEdildi] = useState(false);
  const [firsatSonucu, setFirsatSonucu] = useState<string | null>(null);
  const [firsatHatasi, setFirsatHatasi] = useState<string | null>(null);
  const baglantiOlustur = useTeklifBaglantisiOlustur(kod);
  const baglantiIptal = useTeklifBaglantisiIptal(kod);
  const gecerli = gecerliKodMu(kod);
  const sorgu = useTeklifSorgusu(gecerli ? kod : '');
  const guncelle = useTeklifGuncelle(kod);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  /** Onay penceresinde bekleyen karar. */
  const [karar, setKarar] = useState<'kabul' | 'red' | null>(null);
  /** Kabul penceresinde seçilen paket. Seçenekli teklifte zorunludur. */
  const [paket, setPaket] = useState<number | null>(null);
  const [paketHatasi, setPaketHatasi] = useState<string | null>(null);
  const duzeltme = useTeklifKarariDuzelt(kod);
  const [pdfBekliyor, setPdfBekliyor] = useState(false);
  const [pdfHatasi, setPdfHatasi] = useState<string | null>(null);
  /** Bağlantı işleminin sonucu. Çıktı bölümünde, bağlantının yanında yazar. */
  const [baglantiSonucu, setBaglantiSonucu] = useState<string | null>(null);
  const [baglantiHatasi, setBaglantiHatasi] = useState<string | null>(null);
  const teklif = sorgu.data ?? null;

  function durumDegistir(durum: TeklifDurumu) {
    if (!teklif || guncelle.isPending || !teklif.sonraki_durumlar.includes(durum)) return;
    if (!izin.teklifDurumuDegistirebilir) return;
    setSonuc(null);
    setHata(null);
    // Kabul ve ret kolay geri alınmaz. Kullanıcı önce pencerede onaylar.
    if ((durum === 'kabul' || durum === 'red') && karar !== durum) {
      setPaket(null);
      setPaketHatasi(null);
      setKarar(durum);
      return;
    }
    const paketli = teklif.sunum === 'secenek' && durum === 'kabul';
    if (paketli && paket === null) {
      setPaketHatasi(t('crm:teklif.paket.secin'));
      return;
    }
    guncelle.mutate(
      { durum, surum: teklif.surum, ...(paketli && paket !== null ? { paket } : {}) },
      {
        onSuccess: (yeni) => {
          setSonuc(t('crm:teklif.durumDegisti', { durum: yeni.durum_adi }));
          setSimdiKabulEdildi(yeni.durum === 'kabul');
          setKarar(null);
        },
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  /** Yanlış kararı düzeltir. Gerekçeyi ve yetkiyi sunucu denetler. */
  function karariDuzelt(
    durum: TeklifDurumu,
    gerekce: string,
    secilenPaket: number | null,
    bitti: () => void,
  ) {
    if (!teklif || duzeltme.isPending) return;
    duzeltme.mutate(
      {
        durum,
        gerekce,
        surum: teklif.surum,
        ...(secilenPaket === null ? {} : { paket: secilenPaket }),
      },
      {
        onSuccess: (yeni) => {
          setHata(null);
          setSimdiKabulEdildi(false);
          setSonuc(t('crm:teklif.karar.duzeltildi', { durum: yeni.durum_adi }));
          bitti();
        },
      },
    );
  }

  // Muhasebe teklifin durumunu değiştirir ama fırsatı değiştiremez. Öneriyi yalnız yazabilen kullanıcı görür.
  const firsatOnerisi = izin.yazabilir ? (teklif?.firsat_onerisi ?? null) : null;

  /** Kullanıcının seçtiği tutarı yazar ve fırsatı kazanıldı yapar. Tutarı sunucu da doğrular. */
  function firsataIsle(tutar: number) {
    if (!teklif || !firsatOnerisi || firsataIsleme.isPending) return;
    setFirsatHatasi(null);
    const { firsat_surumu, firsat_tutari } = firsatOnerisi;
    firsataIsleme.mutate(
      { surum: teklif.surum, firsat_surumu, tutar },
      {
        onSuccess: () =>
          setFirsatSonucu(
            tutar === firsat_tutari
              ? t('crm:teklif.oneri.ayniKaldi', { tutar: bolunmezTutar(tutar) })
              : t('crm:teklif.oneri.oldu', { tutar: bolunmezTutar(tutar) }),
          ),
        onError: (h) => setFirsatHatasi(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  /** PDF belgesini sunucudan alır ve tarayıcıya indirtir. Belgeyi sunucu hazırlar. */
  async function pdfIndir() {
    if (!teklif || pdfBekliyor) return;
    setPdfHatasi(null);
    setPdfBekliyor(true);
    try {
      dosyaIndir(await teklifPdfGetir(teklif.kod), `Teklif-${teklif.kod}.pdf`);
    } catch (h) {
      setPdfHatasi(hataMesaji(h) ?? t('crm:eposta.pdfHatasi'));
    } finally {
      setPdfBekliyor(false);
    }
  }

  /**
   * Teklifin web bağlantısını panoya kopyalar. Bağlantı yoksa önce sunucu oluşturur.
   * Pano kapalıysa adres ekranda kalır ve kullanıcı adresi elle kopyalar.
   */
  async function baglantiyiKopyala() {
    if (!teklif || !izin.yazabilir || baglantiOlustur.isPending) return;
    setBaglantiSonucu(null);
    setBaglantiHatasi(null);
    let olusturmaHatasi: unknown = null;
    const adres = teklif.baglanti
      ? Promise.resolve(teklif.baglanti.adres)
      : baglantiOlustur.mutateAsync().then(
          (baglanti) => baglanti.adres,
          (h: unknown) => {
            olusturmaHatasi = h ?? new Error('Bağlantı oluşturulamadı.');
            throw h;
          },
        );
    // Pano hemen reddederse söz sahipsiz kalmasın.
    adres.catch(() => undefined);
    try {
      await panoyaYaz(adres);
      setBaglantiSonucu(t('crm:teklif.baglantiKopyalandi'));
    } catch {
      setBaglantiHatasi(
        olusturmaHatasi === null
          ? t('crm:teklif.baglantiKopyalanamadi')
          : (hataMesaji(olusturmaHatasi) ?? t('crm:durum.islemHatasi')),
      );
    }
  }

  function baglantiyiIptalEt() {
    if (!teklif?.baglanti || !izin.yazabilir || baglantiIptal.isPending) return;
    setBaglantiSonucu(null);
    setBaglantiHatasi(null);
    baglantiIptal.mutate(undefined, {
      onSuccess: () => setBaglantiSonucu(t('crm:teklif.baglantiIptalEdildi')),
      onError: (h) => setBaglantiHatasi(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
    });
  }

  return {
    /** Teklifin geçerli web bağlantısı. Adresi ve cümlesi sunucudan gelir. Yoksa `null` olur. */
    baglanti: teklif?.baglanti ?? null,
    baglantiyiKopyala,
    baglantiyiIptalEt,
    baglantiBekliyor: baglantiOlustur.isPending || baglantiIptal.isPending,
    baglantiSonucu,
    baglantiHatasi,
    durum: sayfaDurumu(gecerli, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    teklif,
    /** Kullanıcının bu ekranda yapabildikleri. İzni sunucu verir. */
    izin,
    /** Durumu değiştiremeyen kullanıcı için liste boştur. Düğme çizilmez. */
    sonrakiDurumlar: izin.teklifDurumuDegistirebilir ? (teklif?.sonraki_durumlar ?? []) : [],
    /** Taslak teklif düzenlenir. Gönderilen teklif yalnız kopyalanır. */
    duzenlenebilir: izin.yazabilir && teklif?.durum === 'taslak' && teklif.firsat_acik,
    /** Yazabilen kullanıcı teklifi neden düzenleyemiyor? Kapanan fırsatın teklifi kopyalanamaz. */
    duzenlemeEngeli:
      teklif && izin.yazabilir ? teklifEngeli(t, teklif.durum, teklif.firsat_acik) : null,
    kopyalanabilir: izin.yazabilir && teklif?.firsat_acik === true,
    duzenlemeyeGit: () => void gezin({ to: `/crm/teklifler/${kod}/duzenle` }),
    kopyalamayaGit: () => void gezin({ to: `/crm/teklifler/${kod}/kopyala` }),
    /** Kabul edilen teklifin fırsata önerdiği tutar. Fırsat kapalıysa `null`. */
    firsatOnerisi,
    firsataIsle,
    firsatBekliyor: firsataIsleme.isPending,
    firsatSonucu,
    firsatHatasi,
    /** Kullanıcı teklifi bu ekranda kabul edildi yaptı. Soru o zaman odağı alır. */
    simdiKabulEdildi,
    durumDegistir,
    karar,
    paket,
    paketSec: (sira: number) => {
      setPaket(sira);
      setPaketHatasi(null);
    },
    paketHatasi,
    kararVazgec: () => {
      setKarar(null);
      setHata(null);
    },
    kararOnayla: () => {
      if (karar) durumDegistir(karar);
    },
    karariDuzelt,
    duzeltmeyiBaslat: () => {
      setSonuc(null);
      duzeltme.reset();
    },
    duzeltmeBekliyor: duzeltme.isPending,
    duzeltmeHatasi: duzeltme.isError
      ? (hataMesaji(duzeltme.error) ?? t('crm:durum.islemHatasi'))
      : null,
    /** Teklifin e-postası sırada bekliyor. Sonuç gelene kadar teklif değişmez ve yeniden gönderilmez. */
    epostaSirada: teklif?.eposta_gonderimi?.durum === 'kuyrukta',
    bekliyor: guncelle.isPending,
    pdfIndir,
    pdfBekliyor,
    pdfHatasi,
    epostaAdresi: teklif ? `/crm/teklifler/${teklif.kod}/eposta` : '',
    sonuc,
    hata,
  };
}

export type TeklifModeli = ReturnType<typeof useTeklif>;
