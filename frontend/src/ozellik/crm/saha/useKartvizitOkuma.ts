import { useEffect, useRef, useState } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import {
  alanIsareti,
  bosAlanlaraYaz,
  eskiOkumayiSil,
  kartEki,
  karttanOneriler,
  type Oneriler,
} from './okunanKart';
import { kartviziOku, useYapayZekaDurumu } from './sorgular';
import type { HizliKayitModeli } from './useHizliKayit';

/** `cumle` sunucunun yazdığı nedendir. Boşsa ekran kendi cümlesini yazar. */
export type OkumaDurumu =
  | { tur: 'bos' }
  | { tur: 'okunuyor' }
  | { tur: 'okundu'; sayi: number }
  | { tur: 'cevrimdisi' }
  | { tur: 'kapali' }
  | { tur: 'okunmadi'; cumle?: string };

/** Alanlar yeni dolduysa kaydetme dokunuşu bu süre boyunca sayılmaz. Kişi dolan alanı görmeden kayıt olmaz. */
const GORME_SURESI_MS = 700;

/** Odağın durduğu form alanı. Alanın adı `data-alan` özelliğindedir. */
const odaktakiAlan = (): string | null =>
  document.activeElement?.closest<HTMLElement>('[data-kart-alani]')?.dataset.kartAlani ?? null;

/**
 * Kartvizit fotoğrafını okutur ve yalnız boş alanları doldurur.
 * Okuma arkada sürer. Kişi bu sırada yazar, kaydeder ya da geri döner.
 */
export function useKartvizitOkuma(model: HizliKayitModeli) {
  const yapayZeka = useYapayZekaDurumu();
  const [durum, setDurum] = useState<OkumaDurumu>({ tur: 'bos' });
  const [bekleyen, setBekleyen] = useState<Oneriler>({});
  const istek = useRef<AbortController | null>(null);
  const sonYazma = useRef(-Infinity);
  const acik = yapayZeka.data?.kullanilabilir === true;

  useEffect(() => () => istek.current?.abort(), []);

  function yaz(oneriler: Oneriler, ek: { yeniKart?: boolean; kontrol?: string[]; not?: string }) {
    const son = model.guncel();
    const kart = ek.yeniKart ? eskiOkumayiSil(son) : son.kart;
    const sonuc = bosAlanlaraYaz(kart, oneriler, odaktakiAlan());
    model.degistir({
      kart: sonuc.kart,
      okunan: { ...(ek.yeniKart ? {} : son.okunan), ...sonuc.yazilan },
      ...(ek.yeniKart ? { kontrol: ek.kontrol ?? [], kartEki: ek.not ?? '' } : {}),
    });
    setBekleyen(sonuc.kalan);
    const sayi = Object.keys(sonuc.yazilan).length;
    if (sayi > 0) sonYazma.current = performance.now();
    return sayi;
  }

  /** Okumayı bırakır. Kişi kaydetti ya da fotoğrafı sildi: geç gelen cevap forma yazılmaz. */
  function birak() {
    istek.current?.abort();
    istek.current = null;
    setBekleyen({});
    setDurum({ tur: 'bos' });
  }

  async function oku(veri: string) {
    birak();
    if (!navigator.onLine) return setDurum({ tur: 'cevrimdisi' });
    if (!acik) return setDurum({ tur: 'kapali' });
    const bu = new AbortController();
    istek.current = bu;
    setDurum({ tur: 'okunuyor' });
    try {
      const kart = await kartviziOku(veri, bu.signal);
      if (bu.signal.aborted) return;
      if (!kart.okundu) {
        setDurum({ tur: 'okunmadi', cumle: kart.uretim_nedeni?.cumle });
        return;
      }
      const { oneriler, kontrol } = karttanOneriler(kart, model.guncel().iletisim);
      setDurum({
        tur: 'okundu',
        sayi: yaz(oneriler, { yeniKart: true, kontrol, not: kartEki(kart) }),
      });
    } catch (h) {
      if (bu.signal.aborted) return;
      const cevrimdisi = !navigator.onLine;
      // Sunucunun 4xx cümlesi kişiye ne yapacağını söyler. Öteki hatalarda ekran kendi cümlesini yazar.
      const cumle = h instanceof ApiHatasi && h.durum < 500 ? h.mesaj : undefined;
      setDurum(cevrimdisi ? { tur: 'cevrimdisi' } : { tur: 'okunmadi', cumle });
    }
  }

  return {
    /** Kart okuma açık mı? Kapalıysa fotoğraf yalnız kayda eklenir. */
    acik,
    durum,
    oku,
    birak,
    /** İmleç alandan çıkınca çağrılır. Alan hâlâ boşsa karttaki değer yazılır. */
    odakDegisti: () => {
      if (Object.keys(bekleyen).length > 0) yaz(bekleyen, {});
    },
    isaret: (ad: string) => alanIsareti(model.taslak, ad),
    yeniDoldu: () => performance.now() - sonYazma.current < GORME_SURESI_MS,
  };
}

export type KartvizitOkuma = ReturnType<typeof useKartvizitOkuma>;
