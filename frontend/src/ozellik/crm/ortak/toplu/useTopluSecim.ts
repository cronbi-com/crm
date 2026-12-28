/**
 * Listede çoklu seçim. Toplu işlem bu seçimle çalışır.
 *
 * Geniş ekranın tablosunda kutular hep görünür. Telefonda ve kart listesinde "Kayıt seçin" düğmesi açar.
 * Kullanıcı tek tek en çok 100 kayıt seçer. "Hepsini seçin" listenin filtresini gönderir. Kayıtları sunucu bulur.
 * Filtre ya da arama değişince seçim boşalır. Böylece ekranda olmayan kayıt seçili kalmaz.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import type { VeriSecimi } from '@/katalog/VeriGorunumu/model';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import type { ListeDenetimi } from '../liste/useListeDenetimi';
import { useIzinler } from '../useIzinler';
import { topluIslemler } from './islemler';
import type { TopluTur } from './sorgular';

export const SECIM_SINIRI = 100;
const BOS: ReadonlyMap<string, string> = new Map();

export interface SecilenKayit {
  kod: string;
  ad: string;
  surum: string;
}

/** Görevin adı `baslik` alanındadır. Seçim öteki kayıtlardaki gibi `ad` bekler. */
export const secilenGorev = (g: { kod: string; baslik: string; surum: string }): SecilenKayit => ({
  kod: g.kod,
  ad: g.baslik,
  surum: g.surum,
});

export function useTopluSecim<K extends SecilenKayit>({
  tur,
  denetim,
  gorunum,
  kartlar,
  toplam,
  etkin = true,
}: {
  tur: TopluTur;
  denetim: ListeDenetimi;
  gorunum: string;
  /** Ekrana gelen kayıtlar. Sürümü buradan okunur. */
  kartlar: readonly K[];
  /** Listeye uyan kayıt sayısı. */
  toplam: number | null;
  /** Kullanıcının bu listede yapabileceği toplu iş yoksa yanlıştır. O zaman kutu çizilmez. */
  etkin?: boolean;
}) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const genis = useYerlesim() === 'masaustu';
  const [secilen, setSecilen] = useState(BOS);
  const [hepsi, setHepsi] = useState(false);
  const [kip, setKip] = useState(false);
  const [sinirda, setSinirda] = useState(false);

  const liste = JSON.stringify([denetim.sorgu.kosul, denetim.baglam]);
  const [sonListe, setSonListe] = useState(liste);
  function birak() {
    setSecilen(BOS);
    setHepsi(false);
    setSinirda(false);
  }
  if (liste !== sonListe) {
    setSonListe(liste);
    birak();
  }

  // Frappe CRM kipinde toplu işlemin karşılığı yoktur. Orada kutu çizilmez.
  // Kullanıcının yapabileceği işlem yoksa da kutu çizilmez.
  const islemler = etkin ? topluIslemler(tur, izin, denetim.baglam.durum) : [];
  // Görev listesinin kendi kutuları görevi bitirir. İkinci kutu karışırdı, seçim tablodadır.
  const kartta = tur === 'aday' || tur === 'kisi' || tur === 'kurum';
  const acilir =
    islemler.length > 0 && !CRM_KIPI && (gorunum === 'tablo' || (gorunum === 'liste' && kartta));
  const hepGorunur = genis && gorunum === 'tablo';
  const acik = acilir && (kip || hepGorunur);

  const seciliMi = (kod: string) => hepsi || secilen.has(kod);
  /** Kayıtları seçime ekler ya da çıkarır. Sınır dolunca kalan kayıtlar eklenmez. */
  function degistir(kayitlar: readonly SecilenKayit[], secili: boolean) {
    const yeni = new Map(secilen);
    let tasti = false;
    for (const { kod, surum } of kayitlar) {
      if (!secili) yeni.delete(kod);
      else if (yeni.has(kod) || yeni.size < SECIM_SINIRI) yeni.set(kod, surum);
      else tasti = true;
    }
    setHepsi(false);
    setSinirda(tasti);
    setSecilen(yeni);
  }

  return {
    tur,
    islemler,
    acik,
    /** "Kayıt seçin" düğmesi gerekli mi? Kutular hep görünüyorsa gerekmez. */
    dugmeVar: acilir && !hepGorunur,
    kip,
    kipDegistir: () => {
      if (kip) birak();
      setKip(!kip);
    },
    sayi: hepsi ? (toplam ?? 0) : secilen.size,
    toplam,
    hepsi,
    sinirda,
    /** Seçilmeyen kayıt varsa listeye uyanların hepsi seçilebilir. */
    hepsiSecilir: !hepsi && secilen.size > 0 && toplam !== null && toplam > secilen.size,
    hepsiniSec: () => {
      setHepsi(true);
      setSinirda(false);
    },
    birak,
    seciliMi,
    etiket: (ad: string) => t('crm:topluIslem.kutu', { ad }),
    degistir,
    /** Sunucuya giden seçim. Listede kaydın yeni sürümü varsa o gider, çünkü kullanıcı onu görür. */
    istek: () => {
      if (hepsi) {
        const suzgec = { ...denetim.baglam, ...denetim.sorgu };
        delete suzgec.sirala;
        return { suzgec, beklenen_sayi: toplam ?? 0 };
      }
      const surumler = new Map(kartlar.map((k) => [k.kod, k.surum]));
      return {
        kayitlar: [...secilen].map(([kod, surum]) => ({ kod, surum: surumler.get(kod) ?? surum })),
      };
    },
    tabloSecimi: <T extends SecilenKayit>(
      gorunen: readonly T[],
    ): VeriSecimi<{ kod: string }> | undefined => {
      if (!acik) return undefined;
      const adlar = new Map(gorunen.map((k) => [k.kod, k]));
      const sayi = gorunen.filter((k) => seciliMi(k.kod)).length;
      return {
        seciliMi: (satir) => seciliMi(satir.kod),
        etiket: (satir) => t('crm:topluIslem.kutu', { ad: adlar.get(satir.kod)?.ad ?? satir.kod }),
        degistir: (satir, secili) => {
          const kayit = adlar.get(satir.kod);
          if (kayit) degistir([kayit], secili);
        },
        hepsi: {
          etiket: t('crm:topluIslem.ekrandakiler'),
          durum: sayi === 0 ? 'yok' : sayi === gorunen.length ? 'hepsi' : 'bazi',
          degistir: (secili) => degistir(gorunen, secili),
        },
      };
    },
  };
}

export type TopluSecim = ReturnType<typeof useTopluSecim>;
