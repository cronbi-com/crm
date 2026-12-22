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
  useTeklifGuncelle,
  useTeklifSorgusu,
  type TeklifDurumu,
} from '../sorgular';
import { useIzinler } from '../ortak/useIzinler';

export function useTeklif(kod: string) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const gecerli = gecerliKodMu(kod);
  const sorgu = useTeklifSorgusu(gecerli ? kod : '');
  const guncelle = useTeklifGuncelle(kod);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [pdfBekliyor, setPdfBekliyor] = useState(false);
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

  return {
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
