import { useEffect, useRef } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import { fotoOku, type CekilenYuz, type SahaKisisi, type Yuz } from '@/baglanti/saha';
import { degistir, okunanlariYaz } from './kartlar';
import { kartviziOku, useYapayZekaDurumu } from './sorgular';
import type { KartAkisi } from './useTekKart';

const EN_COK_ISTEK = 2;
/** Alanlar yeni dolduysa kaydetme dokunuşu bu süre boyunca sayılmaz. Kişi dolan alanı görmeden kayıt olmaz. */
const GORME_SURESI_MS = 700;
const YUZLER = ['on', 'arka'] as const;

/** Odağın durduğu alan. Yalnız formu açık olan kişinin alanı sayılır. */
function odaktakiAlan(kimlik: string): string | null {
  const alan = document.activeElement?.closest<HTMLElement>('[data-kart-alani]');
  if (alan?.closest<HTMLElement>('[data-kisi]')?.dataset.kisi !== kimlik) return null;
  return alan.dataset.kartAlani ?? null;
}

const YAZI_YOK = new Set(['dogrulama', 'reddedildi']);

async function yuzuOku(foto: string, yuz: Yuz, sinyal: AbortSignal): Promise<Partial<CekilenYuz>> {
  if (!navigator.onLine) return { okuma: 'cevrimdisi' };
  try {
    const resim = await fotoOku(foto);
    if (!resim) return { okuma: 'okunmadi' };
    const sonuc = await kartviziOku(resim, sinyal);
    if (sonuc.cok_kart) return { okuma: 'cok-kart' };
    if (!sonuc.okundu) {
      const { kod = '', cumle } = sonuc.uretim_nedeni ?? {};
      return { okuma: 'okunmadi', cumle, bulanik: YAZI_YOK.has(kod) };
    }
    // Arka yüz boş olabilir. Ön yüzde hiç yazı yoksa fotoğraf bulanıktır.
    const { ad, soyad, kurum, telefonlar, eposta, adres, site } = sonuc;
    const bos = [ad, soyad, kurum, ...telefonlar, eposta, adres, site].every((d) => !d);
    if (yuz === 'on' && bos) return { okuma: 'okunmadi', bulanik: true };
    return { okuma: 'okundu', sonuc };
  } catch (h) {
    if (!navigator.onLine) return { okuma: 'cevrimdisi' };
    // Sunucunun 4xx cümlesi kişiye ne yapacağını söyler. Öteki hatalarda ekran kendi cümlesini yazar.
    return {
      okuma: 'okunmadi',
      cumle: h instanceof ApiHatasi && h.durum < 500 ? h.mesaj : undefined,
    };
  }
}

/**
 * Çekilen kartları arkada okutur, aynı anda en çok iki kart. Kişi beklemez.
 * Sonuç taslağa yazılır. Kart silindiyse ya da yenisi çekildiyse geç gelen cevap atılır.
 */
export function useKartOkuyucu(model: Pick<KartAkisi, 'taslak' | 'guncelle'>) {
  const yapayZeka = useYapayZekaDurumu();
  const suren = useRef(new Map<string, AbortController>());
  const sonYazma = useRef(-Infinity);
  const { kisiler, adim } = model.taslak;
  const etkin = adim === 'telefon' || adim === 'kartvizit';
  const acik = yapayZeka.data?.kullanilabilir;
  const soruluyor = yapayZeka.isPending && yapayZeka.fetchStatus !== 'paused';
  const { guncelle } = model;

  useEffect(() => {
    const istekler = suren.current;
    return () => {
      for (const istek of istekler.values()) istek.abort();
      istekler.clear();
    };
  }, [etkin]);

  useEffect(() => {
    if (!etkin) return undefined;
    /** Yüz hâlâ aynı fotoğrafı gösteriyorsa sonucu yazar. */
    const yaz = (kimlik: string, yuz: Yuz, foto: string, sonuc: Partial<CekilenYuz>) => {
      guncelle((t) => {
        const kisi = t.kisiler.find((k) => k.kimlik === kimlik);
        const eski = kisi?.yuzler[yuz];
        if (!kisi || eski?.foto !== foto) return {};
        const okunan: SahaKisisi = {
          ...kisi,
          yuzler: { ...kisi.yuzler, [yuz]: { ...eski, ...sonuc } },
        };
        const dolan = okunanlariYaz(okunan, odaktakiAlan(kimlik));
        if (dolan.alanlar !== okunan.alanlar) sonYazma.current = performance.now();
        return { kisiler: degistir(t.kisiler, dolan) };
      });
    };
    for (const { kimlik, yuzler } of kisiler) {
      for (const yuz of YUZLER) {
        const bu = yuzler[yuz];
        if (bu?.okuma !== 'bekliyor' || suren.current.has(bu.foto)) continue;
        if (!navigator.onLine) yaz(kimlik, yuz, bu.foto, { okuma: 'cevrimdisi' });
        else if (!acik && !soruluyor) yaz(kimlik, yuz, bu.foto, { okuma: 'kapali' });
        else if (acik && suren.current.size < EN_COK_ISTEK) {
          const istek = new AbortController();
          suren.current.set(bu.foto, istek);
          void yuzuOku(bu.foto, yuz, istek.signal).then((sonuc) => {
            if (istek.signal.aborted) return;
            suren.current.delete(bu.foto);
            yaz(kimlik, yuz, bu.foto, sonuc);
          });
        }
      }
    }
    // İnternet gelince bekleyen kartlar yeniden sıraya girer.
    const yenidenDene = () => {
      const bekleyen = kisiler.some((k) => YUZLER.some((y) => k.yuzler[y]?.okuma === 'cevrimdisi'));
      if (!bekleyen || !navigator.onLine) return;
      guncelle((t) => ({
        kisiler: t.kisiler.map((k) => ({
          ...k,
          yuzler: Object.fromEntries(
            Object.entries(k.yuzler).map(([ad, y]) => [
              ad,
              y.okuma === 'cevrimdisi' ? { ...y, okuma: 'bekliyor' } : y,
            ]),
          ),
        })),
      }));
    };
    yenidenDene();
    window.addEventListener('online', yenidenDene);
    return () => window.removeEventListener('online', yenidenDene);
  }, [kisiler, etkin, acik, soruluyor, guncelle]);

  return {
    /** Kart okuma açık mı? Kapalıysa fotoğraf yalnız kayda eklenir. */
    acik: acik === true,
    yeniDoldu: () => performance.now() - sonYazma.current < GORME_SURESI_MS,
  };
}

export type KartOkuyucu = ReturnType<typeof useKartOkuyucu>;
