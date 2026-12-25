/**
 * "Telefon takvimi" bölümünün ViewModel kancası.
 *
 * Kullanıcı kendine gizli bir takvim adresi alır. Telefonun takvim uygulaması bu adresi okur.
 * Durum cümlesini ve hazır ekleme adreslerini backend yazar. Ekran adres kurmaz.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { tarayiciPanosu, type PanoyaYaz } from '../ortak/panoyaYaz';
import {
  useTelefonTakvimiIsi,
  useTelefonTakvimiSorgusu,
  type TelefonTakvimiIsi,
} from '../sorgular';

/** Önce sorulan işler. İkisi de eski adresi hemen geçersiz yapar. */
export type SorulanIs = Exclude<TelefonTakvimiIsi, 'ac'>;

export function useTelefonTakvimi({ panoyaYaz = tarayiciPanosu }: { panoyaYaz?: PanoyaYaz } = {}) {
  const { t } = useTranslation();
  const sorgu = useTelefonTakvimiSorgusu();
  const islem = useTelefonTakvimiIsi();
  const [soru, setSoru] = useState<SorulanIs | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const veri = sorgu.data;

  function yap(is: TelefonTakvimiIsi, basari: string) {
    if (islem.isPending) return;
    setSonuc(null);
    setHata(null);
    islem.mutate(is, {
      onSuccess: () => setSonuc(basari),
      onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      onSettled: () => setSoru(null),
    });
  }

  async function kopyala() {
    if (!veri?.adres) return;
    setSonuc(null);
    setHata(null);
    try {
      await panoyaYaz(Promise.resolve(veri.adres));
      setSonuc(t('crm:telefonTakvimi.kopyalandi'));
    } catch {
      setHata(t('crm:telefonTakvimi.kopyalanamadi'));
    }
  }

  let etiket: { durum: EtiketDurumu; metin: string };
  if (!veri?.acik) etiket = { durum: 'kurulmadi', metin: t('crm:telefonTakvimi.etiket.kapali') };
  else if (veri.son_okuma_cumlesi === null)
    etiket = { durum: 'bekliyor', metin: t('crm:telefonTakvimi.etiket.hazir') };
  else etiket = { durum: 'onayli', metin: t('crm:telefonTakvimi.etiket.calisiyor') };

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    acik: veri?.acik ?? false,
    etiket,
    cumle: veri?.cumle ?? '',
    sonOkumaCumlesi: veri?.son_okuma_cumlesi ?? null,
    adres: veri?.adres ?? null,
    iphoneAdresi: veri?.telefon_adresi ?? undefined,
    googleAdresi: veri?.google_adresi ?? undefined,
    outlookAdresi: veri?.outlook_adresi ?? undefined,
    /** Yanlışsa Google ve Outlook adresi okuyamaz. Ekran nedenini söyler. */
    ulasilir: veri?.internetten_ulasilir ?? true,
    ac: () => yap('ac', t('crm:telefonTakvimi.acildi')),
    kopyala: () => void kopyala(),
    sor: (is: SorulanIs) => {
      setSonuc(null);
      setHata(null);
      setSoru(is);
    },
    vazgec: () => setSoru(null),
    onayla: () => {
      if (soru === 'yenile') yap('yenile', t('crm:telefonTakvimi.yenilendi'));
      else if (soru === 'kapat') yap('kapat', t('crm:telefonTakvimi.kapandi'));
    },
    soru,
    bekliyor: islem.isPending,
    sonuc,
    hata,
  };
}

export type TelefonTakvimiModeli = ReturnType<typeof useTelefonTakvimi>;
