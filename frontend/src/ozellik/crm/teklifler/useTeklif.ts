/**
 * Teklif sayfasının ViewModel kancası.
 *
 * Teklifi sunucudan okur. Teklifin geçebileceği durumları sunucu söyler.
 * Kanca yalnız o durumlar için işlem verir.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dosyaIndir, gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  teklifPdfGetir,
  useTeklifBaglantisiIptal,
  useTeklifBaglantisiOlustur,
  useTeklifGuncelle,
  useTeklifSorgusu,
  type TeklifDurumu,
} from '../sorgular';
import { useIzinler } from '../ortak/useIzinler';

/**
 * Metni panoya yazan işlev. Metin söz olarak verilir, çünkü bağlantıyı önce sunucu oluşturabilir.
 * Testler sahte pano verir.
 */
export type PanoyaYaz = (metin: Promise<string>) => Promise<void>;

/**
 * Tarayıcının panosu. Safari panoya yalnız dokunma anında yazdırır.
 * Bu yüzden yazma hemen başlar ve metin söz olarak verilir. Sunucunun cevabı sonra gelir.
 */
function tarayiciPanosu(metin: Promise<string>): Promise<void> {
  const pano = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (!pano) return Promise.reject(new Error('Pano kullanılamıyor.'));
  if (typeof ClipboardItem !== 'undefined' && typeof pano.write === 'function') {
    const icerik = metin.then((m) => new Blob([m], { type: 'text/plain' }));
    return pano.write([new ClipboardItem({ 'text/plain': icerik })]);
  }
  return metin.then((m) => pano.writeText(m));
}

export function useTeklif(
  kod: string,
  { panoyaYaz = tarayiciPanosu }: { panoyaYaz?: PanoyaYaz } = {},
) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const baglantiOlustur = useTeklifBaglantisiOlustur(kod);
  const baglantiIptal = useTeklifBaglantisiIptal(kod);
  const gecerli = gecerliKodMu(kod);
  const sorgu = useTeklifSorgusu(gecerli ? kod : '');
  const guncelle = useTeklifGuncelle(kod);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [pdfBekliyor, setPdfBekliyor] = useState(false);
  /** Bağlantı işleminin sonucu. Çıktı bölümünde, bağlantının yanında yazar. */
  const [baglantiSonucu, setBaglantiSonucu] = useState<string | null>(null);
  const [baglantiHatasi, setBaglantiHatasi] = useState<string | null>(null);
  const teklif = sorgu.data ?? null;

  function durumDegistir(durum: TeklifDurumu) {
    if (!teklif || guncelle.isPending || !teklif.sonraki_durumlar.includes(durum)) return;
    if (!izin.teklifDurumuDegistirebilir) return;
    setSonuc(null);
    setHata(null);
    guncelle.mutate(
      { durum, surum: teklif.surum },
      {
        onSuccess: (yeni) => setSonuc(t('crm:teklif.durumDegisti', { durum: yeni.durum_adi })),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  /** PDF belgesini sunucudan alır ve tarayıcıya indirtir. Belgeyi sunucu hazırlar. */
  async function pdfIndir() {
    if (!teklif || pdfBekliyor) return;
    setSonuc(null);
    setHata(null);
    setPdfBekliyor(true);
    try {
      dosyaIndir(await teklifPdfGetir(teklif.kod), `Teklif-${teklif.kod}.pdf`);
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:eposta.pdfHatasi'));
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
    durumDegistir,
    bekliyor: guncelle.isPending,
    pdfIndir,
    pdfBekliyor,
    epostaAdresi: teklif ? `/crm/teklifler/${teklif.kod}/eposta` : '',
    sonuc,
    hata,
  };
}

export type TeklifModeli = ReturnType<typeof useTeklif>;
