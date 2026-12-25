/**
 * "Rehberden kişi seçin" penceresinin ViewModel kancası.
 * Rehberdeki kişi CRM'e yalnız kullanıcı seçince girer. Liste pencere açılınca okunur ve saklanmaz.
 */
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useRehberdenAl,
  useRehberSorgusu,
  type BaglantiTuru,
  type RehberKisisi,
} from '../sorgular';

/** İlk çizilen kişi sayısı. Rehberde binlerce kişi olabilir. */
const SAYFA = 50;

const sade = (metin: string) => metin.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
const rakamlar = (metin: string) => metin.replace(/\D/g, '');

/** Aramayı ad, kurum ve e-postada harfle, telefonda yalnız rakamla karşılaştırır. */
export function rehberdeAra(kisiler: readonly RehberKisisi[], aranan: string): RehberKisisi[] {
  const metin = sade(aranan);
  const sayi = /^[\d\s()+-]+$/.test(metin) ? rakamlar(metin).replace(/^0+/, '') : '';
  if (metin === '') return [...kisiler];
  return kisiler.filter(
    (k) =>
      [k.ad, k.kurum, k.eposta].some((x) => x !== null && sade(x).includes(metin)) ||
      (sayi !== '' && k.telefon !== null && rakamlar(k.telefon).includes(sayi)),
  );
}

export function useRehberPenceresi(tur: BaglantiTuru, acik: boolean) {
  const { t } = useTranslation();
  const sorgu = useRehberSorgusu(tur, acik);
  const ekleme = useRehberdenAl(tur);
  const [aranan, setAranan] = useState('');
  const [secim, setSecim] = useState<ReadonlySet<string>>(new Set());
  const [gorunen, setGorunen] = useState(SAYFA);
  const gecikmeli = useDeferredValue(aranan);

  const kisiler = sorgu.data?.kisiler ?? [];
  const sinir = sorgu.data?.secim_siniri ?? 0;
  const bulunan = rehberdeAra(kisiler, gecikmeli);
  const gosterilen = bulunan.slice(0, gorunen);
  const dahaVar = bulunan.length > gorunen;
  // Toplu seçim yalnız ekrandaki kişileri kapsar. Kullanıcı görmediği kişiyi CRM'e eklemez.
  const secilebilir = gosterilen.slice(0, sinir);
  const hepsiSecili = secilebilir.length > 0 && secilebilir.every((k) => secim.has(k.kimlik));
  const cok = secim.size > sinir;

  function sec(kimlik: string, secili: boolean) {
    const yeni = new Set(secim);
    if (secili) yeni.add(kimlik);
    else yeni.delete(kimlik);
    setSecim(yeni);
  }

  /** Ekrandaki kişileri seçer ya da bırakır. Bir istekteki sınır aşılmaz. */
  function hepsiniSec(secili: boolean) {
    const yeni = new Set(secim);
    for (const k of secilebilir) {
      if (secili) yeni.add(k.kimlik);
      else yeni.delete(k.kimlik);
    }
    setSecim(yeni);
  }

  /** Seçilenleri ekler. `bitince` sonuç gelince çalışır, ekran odağı sonuç cümlesine taşır. */
  function ekle(bitince?: () => void) {
    if (secim.size === 0 || cok || ekleme.isPending) return;
    ekleme.mutate([...secim], {
      onSuccess: () => {
        setSecim(new Set());
        bitince?.();
      },
    });
  }

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    cumle: sorgu.data?.cumle ?? '',
    bos: kisiler.length === 0,
    aranan,
    ara: (metin: string) => {
      setAranan(metin);
      setGorunen(SAYFA);
    },
    satirlar: gosterilen.map((k) => ({
      kimlik: k.kimlik,
      ad: k.ad,
      bilgi: [k.telefon, k.eposta, k.kurum].filter((x) => x !== null),
      secili: secim.has(k.kimlik),
    })),
    dahaVar,
    dahaFazla: () => setGorunen(gorunen + SAYFA),
    sec,
    hepsiEtiketi: dahaVar
      ? t('crm:baglanti.rehber.gorunenler', { sayi: secilebilir.length })
      : t('crm:baglanti.rehber.hepsi'),
    hepsiSecili,
    kismenSecili: !hepsiSecili && secilebilir.some((k) => secim.has(k.kimlik)),
    hepsiniSec,
    secilen: secim.size,
    sinirCumlesi: cok ? t('crm:baglanti.rehber.sinir', { sinir }) : null,
    ekle,
    bekliyor: ekleme.isPending,
    sonuc: ekleme.data?.cumle ?? null,
    atlanan: ekleme.data?.atlanan ?? [],
    hata: ekleme.isError ? (hataMesaji(ekleme.error) ?? t('crm:durum.islemHatasi')) : null,
  };
}
