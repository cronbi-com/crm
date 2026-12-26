/**
 * Bildirim tercihlerinin ViewModel kancası.
 *
 * Her bildirim türünde iki yol vardır: e-posta ve anlık bildirim. Kullanıcı kutuları işaretler ve
 * tek düğmeyle kaydeder. Kaydedilmeyen işaretler bu kancada durur. Kaydı ve sürümü sunucu tutar.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { useAnlikCihazlarSorgusu } from './useAnlikBildirim';
import {
  useBildirimTercihleriKaydet,
  useBildirimTercihleriSorgusu,
  type BildirimTercihi,
} from '../sorgular';

export type BildirimKanali = 'eposta' | 'anlik';
type Isaretler = Partial<Record<`${BildirimTercihi['tur']}:${BildirimKanali}`, boolean>>;

export function useBildirimTercihleri() {
  const { t } = useTranslation();
  const sorgu = useBildirimTercihleriSorgusu();
  const cihazlar = useAnlikCihazlarSorgusu();
  const kaydetme = useBildirimTercihleriKaydet();
  /** Kullanıcının değiştirdiği ama henüz kaydetmediği kutular. */
  const [isaretler, setIsaretler] = useState<Isaretler>({});
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  /** Türün adı ve ne zaman geldiği. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function turMetni(tur: BildirimTercihi['tur']): { ad: string; ne: string } {
    switch (tur) {
      case 'hatirlatma':
        return {
          ad: t('crm:bildirim.tur.hatirlatma'),
          ne: t('crm:bildirim.tercih.ne.hatirlatma'),
        };
      case 'atama':
        return { ad: t('crm:bildirim.tur.atama'), ne: t('crm:bildirim.tercih.ne.atama') };
      case 'teklif':
        return { ad: t('crm:bildirim.tur.teklif'), ne: t('crm:bildirim.tercih.ne.teklif') };
      case 'dosya':
        return { ad: t('crm:bildirim.tur.dosya'), ne: t('crm:bildirim.tercih.ne.dosya') };
      case 'talep':
        return { ad: t('crm:bildirim.tur.talep'), ne: t('crm:bildirim.tercih.ne.talep') };
      case 'musteri-yaniti':
        return {
          ad: t('crm:bildirim.tur.musteriYaniti'),
          ne: t('crm:bildirim.tercih.ne.musteriYaniti'),
        };
      case 'eposta-hatasi':
        return {
          ad: t('crm:bildirim.tur.epostaHatasi'),
          ne: t('crm:bildirim.tercih.ne.epostaHatasi'),
        };
    }
  }

  const veri = sorgu.data;
  const turler = (veri?.turler ?? []).map((x) => ({
    tur: x.tur,
    ...turMetni(x.tur),
    eposta: isaretler[`${x.tur}:eposta`] ?? x.eposta,
    anlik: isaretler[`${x.tur}:anlik`] ?? x.anlik,
  }));
  const degisenler = turler.filter((x) => {
    const kayitli = veri?.turler.find((k) => k.tur === x.tur);
    return kayitli?.eposta !== x.eposta || kayitli.anlik !== x.anlik;
  });

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    turler,
    /** E-postanın gideceği adres ya da neden gitmediği. Cümle sunucudan gelir. */
    epostaCumlesi: veri?.eposta_cumlesi ?? '',
    /** Doğruysa anlık bildirim seçilidir ama açık cihaz yoktur. Bildirim hiçbir yere gelmez. */
    cihazGerekli: turler.some((x) => x.anlik) && cihazlar.data?.cihazlar.length === 0,
    sec: (tur: BildirimTercihi['tur'], kanal: BildirimKanali, acik: boolean) => {
      setSonuc(null);
      setIsaretler((onceki) => ({ ...onceki, [`${tur}:${kanal}`]: acik }));
    },
    degisti: degisenler.length > 0,
    kaydet: () => {
      if (!veri || kaydetme.isPending || degisenler.length === 0) return;
      setSonuc(null);
      setHata(null);
      kaydetme.mutate(
        {
          surum: veri.surum,
          turler: degisenler.map(({ tur, eposta, anlik }) => ({ tur, eposta, anlik })),
        },
        {
          onSuccess: () => {
            setIsaretler({});
            setSonuc(t('crm:bildirim.tercih.kaydedildi'));
          },
          // İşaretler yerinde kalır. Kullanıcı yeniden kaydedebilir.
          onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
        },
      );
    },
    bekliyor: kaydetme.isPending,
    sonuc,
    hata,
  };
}
