import type { Sema } from '@/baglanti/api';
import type { KayitKisisi } from '../../sorgular';

type Kartvizit = Sema<'CrmKartvizit'>;

export interface KisiKartlari {
  /** Her kişinin kartları. Sıra kişilerin sırasıdır. */
  kisilerin: Kartvizit[][];
  /** Fotoğrafı duran ama kişisi yazılmamış kartlar. */
  kisisiz: Kartvizit[];
  /** Kişisi bu listede olmayan kartlar. Örneğin kişi sonradan silinmiştir. */
  oteki: Kartvizit[];
}

function onunMu({ kisi: sahip }: Kartvizit, kisi: KayitKisisi): boolean {
  if (!sahip) return false;
  if (sahip.kod) return sahip.kod === kisi.kod;
  if (sahip.ana) return kisi.ana;
  // Kullanıcının göremediği kişinin kodu gelmez. O zaman yalnız adı bilinir.
  return kisi.kod === null && !kisi.ana && sahip.ad === kisi.ad;
}

/** Kartları kişilere dağıtır. Her kart yalnız bir yerde durur, hiçbir kart kaybolmaz. */
export function kartlariDagit(
  kisiler: readonly KayitKisisi[],
  kartlar: readonly Kartvizit[],
): KisiKartlari {
  const sonuc: KisiKartlari = { kisilerin: kisiler.map(() => []), kisisiz: [], oteki: [] };
  for (const kart of kartlar) {
    const yer = kisiler.findIndex((k) => onunMu(kart, k));
    if (!kart.kisi) sonuc.kisisiz.push(kart);
    else (sonuc.kisilerin[yer] ?? sonuc.oteki).push(kart);
  }
  return sonuc;
}
