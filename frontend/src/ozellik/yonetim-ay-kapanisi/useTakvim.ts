import { useCallback, useMemo, useState } from 'react';
import { gecerliAyMi } from '@/uygulama/bicim';
import { useTakvimSorgusu, type TakvimOlayi } from './model';

/**
 * Takvim bölümünün görünüm modeli.
 *
 * Olaylar ve tutarlar sunucudan gelir. Bu kanca tutar hesaplamaz.
 * Yalnız ayın günlerini dizer, olayları güne göre gruplar ve sayar.
 */

/** Olay türlerinin ekrandaki üç kümesi. Her kümenin rengi, simgesi ve adı ayrıdır. */
export type OlayKumesi = 'odeme' | 'kapanis' | 'baglanti';
export type TakvimSuzgeci = 'hepsi' | OlayKumesi;

export const KUMELER: readonly OlayKumesi[] = ['odeme', 'kapanis', 'baglanti'];

export function olayKumesi(olay: Pick<TakvimOlayi, 'tur'>): OlayKumesi {
  switch (olay.tur) {
    case 'odeme_gunu':
      return 'odeme';
    case 'baglanti_bitisi':
      return 'baglanti';
    case 'ay_sonu':
    case 'kapanis_adimi':
    case 'kapanis_bekliyor':
      return 'kapanis';
  }
}

export interface TakvimGunu {
  /** "2026-11-30" */
  tarih: string;
  gunNo: number;
  /** 0 pazar, 6 cumartesi. */
  haftaGunu: number;
  kumeler: OlayKumesi[];
  olaySayisi: number;
  bugun: boolean;
}

export interface AjandaGunu {
  tarih: string;
  bugun: boolean;
  olaylar: TakvimOlayi[];
}

/** "2026-11" ayına n ay ekler. Yalnız takvimde gezinmek içindir. */
export function ayKaydir(ay: string, n: number): string {
  const [yil = 0, no = 1] = ay.split('-').map(Number);
  const toplam = yil * 12 + (no - 1) + n;
  const yeniYil = Math.floor(toplam / 12);
  const yeniAy = (toplam % 12) + 1;
  return `${String(yeniYil).padStart(4, '0')}-${String(yeniAy).padStart(2, '0')}`;
}

/** Ayın bütün günleri. Her gün o günün olay kümelerini taşır. */
export function gunleriKur(ay: string, olaylar: TakvimOlayi[], bugun: string): TakvimGunu[] {
  const [yil = 0, no = 1] = ay.split('-').map(Number);
  const gunSayisi = new Date(yil, no, 0).getDate();
  const gunler: TakvimGunu[] = [];
  for (let gun = 1; gun <= gunSayisi; gun += 1) {
    const tarih = `${ay}-${String(gun).padStart(2, '0')}`;
    const ayniGun = olaylar.filter((o) => o.tarih === tarih);
    gunler.push({
      tarih,
      gunNo: gun,
      haftaGunu: new Date(yil, no - 1, gun).getDay(),
      kumeler: KUMELER.filter((k) => ayniGun.some((o) => olayKumesi(o) === k)),
      olaySayisi: ayniGun.length,
      bugun: tarih === bugun,
    });
  }
  return gunler;
}

/** Olayları güne göre gruplar. Sunucu olayları tarihe göre sıralı verir. */
export function ajandaKur(olaylar: TakvimOlayi[], bugun: string): AjandaGunu[] {
  const gruplar: AjandaGunu[] = [];
  for (const olay of olaylar) {
    const son = gruplar[gruplar.length - 1];
    if (son && son.tarih === olay.tarih) son.olaylar.push(olay);
    else gruplar.push({ tarih: olay.tarih, bugun: olay.tarih === bugun, olaylar: [olay] });
  }
  return gruplar;
}

export function useTakvim(baslangicAyi: string) {
  const [ay, setAy] = useState(baslangicAyi);
  const [suzgec, setSuzgec] = useState<TakvimSuzgeci>('hepsi');
  const [seciliGun, setSeciliGun] = useState<string | null>(null);

  const [sayfaAyi, setSayfaAyi] = useState(baslangicAyi);

  // Sayfanın ayı değişirse takvim de o aya döner. Durum çizim sırasında güncellenir.
  if (sayfaAyi !== baslangicAyi) {
    setSayfaAyi(baslangicAyi);
    setAy(baslangicAyi);
    setSeciliGun(null);
  }

  const gecerli = gecerliAyMi(ay);
  const sorgu = useTakvimSorgusu(gecerli ? ay : '');
  const veri = sorgu.data?.ay === ay ? sorgu.data : undefined;

  const gorunenOlaylar = useMemo(() => {
    const olaylar = veri?.olaylar ?? [];
    return suzgec === 'hepsi' ? olaylar : olaylar.filter((o) => olayKumesi(o) === suzgec);
  }, [veri, suzgec]);

  const gunler = useMemo(
    () => (veri ? gunleriKur(ay, gorunenOlaylar, veri.bugun) : []),
    [veri, ay, gorunenOlaylar],
  );
  const ajanda = useMemo(
    () => (veri ? ajandaKur(gorunenOlaylar, veri.bugun) : []),
    [veri, gorunenOlaylar],
  );

  const aySec = useCallback((n: number) => {
    setAy((simdiki) => ayKaydir(simdiki, n));
    setSeciliGun(null);
  }, []);

  const suzgecSec = useCallback((yeni: TakvimSuzgeci) => {
    setSuzgec(yeni);
    setSeciliGun(null);
  }, []);

  return {
    ay,
    gecerli,
    yukleniyor: gecerli && !veri && !sorgu.isError,
    hata: sorgu.isError,
    tekrarDene: () => void sorgu.refetch(),
    bugun: veri?.bugun ?? null,
    gunler,
    ajanda,
    olaySayisi: gorunenOlaylar.length,
    olayGunuSayisi: ajanda.length,
    suzgec,
    suzgecSec,
    seciliGun,
    gunSec: setSeciliGun,
    oncekiAy: () => aySec(-1),
    sonrakiAy: () => aySec(1),
  };
}

export type TakvimGorunumu = ReturnType<typeof useTakvim>;
