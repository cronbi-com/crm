import { useCallback, useEffect, useRef, useState } from 'react';
import {
  abone,
  kimlikUret,
  kisiTaslagiAc,
  kisiTaslagiDegistir,
  kisiTaslagiDolu,
  kisiTaslagiYaz,
  kisiYazildiMi,
  sahaAnahtari,
  sahaDurumu,
  useSaha,
  yeniTaslak,
  type KisiTaslagi,
  type SahaKisisi,
  type Taslak,
  type Yuz,
} from '@/baglanti/saha';
import { degistir, yuzuKoy } from './kartlar';
import { useCekim } from './useCekim';
import type { HizliKayitModeli } from './useHizliKayit';

/** Kart çeken ve kişi yazan ekranların ortak modeli. Hızlı kayıt da kayıt sayfası da bunu verir. */
export type KartAkisi = Pick<
  HizliKayitModeli,
  'taslak' | 'guncelle' | 'cekim' | 'kilitli' | 'kisiyiYaz'
> & {
  /** Kayıt sürüyor. Kart düğmeleri o sırada kapalıdır. */
  mesgul?: boolean;
};

/** İsteğin kimliği taslakla birlikte üretilir ve onunla saklanır. */
const bosKayit = (sunucuda: boolean): KisiTaslagi => ({
  zaman: 0,
  sunucuda,
  istek: { kimlik: kimlikUret() },
  taslak: {
    ...yeniTaslak(),
    adim: 'kartvizit',
    kisiler: [{ kimlik: kimlikUret(), yuzler: {}, alanlar: {} }],
  },
});

/**
 * Kayıt sayfasında yazılan tek kişi ve kartı. Hızlı kaydın parçaları bu modelle de çalışır.
 * Taslak hızlı kaydın cihazdaki deposunda, `anahtar` altında durur. Sayfa ya da oturum kapanınca
 * kalır. Yalnız kayıt bitince ya da kişi vazgeçince fotoğrafıyla birlikte silinir.
 * Bütün sekmeler aynı taslağı gösterir. Taslak birinde biterse ötekilerde `otekindeBitti` çağrılır.
 */
export function useTekKart(
  anahtar: string,
  sunucuda: boolean,
  { acik, otekindeBitti }: { acik: boolean; otekindeBitti: () => void },
): KartAkisi & {
  kisi: SahaKisisi;
  mesgul: boolean;
  /** Kayıt başlarken ve bitince çağrılır. */
  mesgulYaz: (mesgul: boolean) => void;
  /** Depodaki kayıt: isteğin kimliği, sunucunun kaydettiği kişi ve giden fotoğraflar. */
  kayit: KisiTaslagi;
  /** Kaydın son hâli. Bekleyen bir işin sonunda okunur. */
  sonKayit: () => KisiTaslagi;
  /** Kaydı değiştirir. Taslak artık bu ekranın değilse yazmaz ve `false` döner. */
  kayitYaz: (degisim: (k: KisiTaslagi) => Partial<KisiTaslagi>) => boolean;
  /** Silinirse emek kaybolur: yazı ya da çekilmiş fotoğraf var. */
  dolu: boolean;
  /** Kişinin kendi yazdığı bilgi var. */
  yazili: boolean;
  /** Kişi daha önce yarım kalmıştı. Pencere onunla açıldı. */
  yarim: boolean;
  /** Kayıt bitti ya da kişi vazgeçti. Yazı ve fotoğraf cihazdan silinir. */
  birak: () => void;
  /** Sunucudaki fotoğrafı karta koyar. Kart okunur, fotoğraf yeniden gönderilmez. */
  sunucudan: (yuz: Yuz, foto: string) => void;
} {
  const saha = useSaha();
  const [ilk, setIlk] = useState(() => bosKayit(sunucuda));
  const [sahip] = useState(sahaAnahtari);
  const [yarim, setYarim] = useState(() => {
    const kalan = sahaDurumu().kisiTaslaklari?.[anahtar];
    return kalan !== undefined && kisiTaslagiDolu(kalan);
  });
  const [mesgul, setMesgul] = useState(false);
  const surer = useRef(false);
  const birakildi = useRef(false);
  /** Depoda dolu bir taslak görüldü. Sonra yoksa öteki sekmede bitmiş ya da silinmiştir. */
  const gorulen = useRef(false);
  const bos = useRef(ilk);
  const kayit = saha.kisiTaslaklari?.[anahtar] ?? ilk;
  const { taslak } = kayit;

  // Yalnız görünen pencere taslağı açık sayar.
  useEffect(() => (acik ? kisiTaslagiAc(anahtar) : undefined), [acik, anahtar]);

  const bitince = useRef(otekindeBitti);
  useEffect(() => {
    bitince.current = otekindeBitti;
  });
  useEffect(() => {
    const bak = () => {
      if (birakildi.current || sahip !== sahaAnahtari()) return;
      const son = sahaDurumu().kisiTaslaklari?.[anahtar];
      const bitti = gorulen.current && !son;
      gorulen.current = son !== undefined && kisiTaslagiDolu(son);
      if (!bitti) return;
      // Eski kimlik biten kişinindir. Bu pencerede yazılacak yeni kişi yeni kimlik alır.
      bos.current = bosKayit(sunucuda);
      setIlk(bos.current);
      setYarim(false);
      bitince.current();
    };
    bak();
    return abone(bak);
  }, [anahtar, sahip, sunucuda]);

  const sonKayit = useCallback(
    () => sahaDurumu().kisiTaslaklari?.[anahtar] ?? bos.current,
    [anahtar],
  );
  const kayitYaz = useCallback(
    (degisim: (k: KisiTaslagi) => Partial<KisiTaslagi>) => {
      // Pencere bittikten ya da başka biri girdikten sonra gelen sonuç yazılmaz.
      if (birakildi.current || (sahip !== null && sahip !== sahaAnahtari())) return false;
      let gecerli = false;
      kisiTaslagiDegistir(anahtar, (son) => {
        // Taslak öteki sekmede bitti. Buradan geri yazılmaz.
        if (!son && gorulen.current) return undefined;
        gecerli = true;
        const taban = son ?? bos.current;
        const yeni = degisim(taban);
        return Object.keys(yeni).length > 0 ? { ...taban, ...yeni, zaman: Date.now() } : son;
      });
      return gecerli;
    },
    [anahtar, sahip],
  );
  const guncelle = useCallback(
    (degisim: (t: Taslak) => Partial<Taslak>) => {
      kayitYaz((k) => {
        const yeni = degisim(k.taslak);
        return Object.keys(yeni).length > 0 ? { taslak: { ...k.taslak, ...yeni } } : {};
      });
    },
    [kayitYaz],
  );
  const cekim = useCekim(guncelle, () => surer.current);
  const kisiyiYaz = useCallback(
    (kimlik: string, degisim: (k: SahaKisisi) => SahaKisisi) =>
      guncelle(({ kisiler }) =>
        kisiler.some((k) => k.kimlik === kimlik && degisim(k) !== k)
          ? { kisiler: kisiler.map((k) => (k.kimlik === kimlik ? degisim(k) : k)) }
          : {},
      ),
    [guncelle],
  );
  const [kisi] = taslak.kisiler;
  if (!kisi) throw new Error('Taslakta her zaman bir kişi vardır.');

  return {
    taslak,
    guncelle,
    cekim,
    kilitli: sunucuda || kayit.kayitli !== undefined,
    mesgul,
    mesgulYaz(yeni) {
      surer.current = yeni;
      setMesgul(yeni);
    },
    kisiyiYaz,
    kisi,
    kayit,
    sonKayit,
    kayitYaz,
    dolu: kisiTaslagiDolu(kayit),
    yazili: kisiYazildiMi(kisi),
    yarim,
    birak() {
      birakildi.current = true;
      if (sahip === null || sahip === sahaAnahtari()) kisiTaslagiYaz(anahtar, null);
    },
    sunucudan: (yuz, foto) =>
      guncelle(({ kisiler }) => {
        const [ilkKisi] = kisiler;
        return ilkKisi ? { kisiler: degistir(kisiler, yuzuKoy(ilkKisi, yuz, foto)) } : {};
      }),
  };
}
