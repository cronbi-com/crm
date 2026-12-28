import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import {
  fotoEkle,
  fotoOku,
  kesinRetMi,
  kisiFarki,
  yapilmadiMi,
  yazilmayanlar,
  type Alanlar,
  type KaydedilenKisi,
  type SahaKisisi,
  type Taslak,
} from '@/baglanti/saha';
import { yazi, yuzleri } from '../../saha/kartlar';
import { useKartOkuyucu } from '../../saha/useKartOkuyucu';
import { useTekKart } from '../../saha/useTekKart';
import {
  ekGetir,
  useKartEkle,
  useKayitKisisiEkle,
  useKisiDuzelt,
  type KisiBilgisi,
} from '../../sorgular';
import { hataMesaji } from '../model';

export type KisiKaydi = Pick<Sema<'CrmYeniKayitKisisi'>, 'kayit_turu' | 'kayit_kodu'>;

const YUZLER = ['on', 'arka'] as const;

/** Yarım kalan kişinin cihazdaki yeri. Her kaydın ve her kartın taslağı ayrıdır. */
export const kisiAnahtari = (
  { kayit_turu, kayit_kodu }: KisiKaydi,
  kart: Pick<Sema<'CrmKartvizit'>, 'kimlik'> | null,
): string => `${kayit_turu}:${kayit_kodu}:${kart?.kimlik ?? 'yeni'}`;

/** Kişi kaydedildi. Ekranda kaydedilen bilgi kalır, okuma durur ve fotoğraflar gönderilir. */
const kilitle = (taslak: Taslak, alanlar: Alanlar): Taslak => ({
  ...taslak,
  adim: 'not',
  silinen: undefined,
  kisiler: taslak.kisiler.map((k) => ({
    ...k,
    alanlar,
    yuzler: Object.fromEntries(
      Object.entries(k.yuzler).map(([yuz, y]) => [yuz, { ...y, okuma: 'okundu' as const }]),
    ),
  })),
});

/** Kişinin sunucuya giden bilgisi. Boş alan gönderilmez. */
function bilgisi(kisi: SahaKisisi | undefined): KisiBilgisi {
  const alanlar = kisi?.alanlar ?? {};
  return {
    ad: yazi(alanlar.ad),
    ...Object.fromEntries(
      (['unvan', 'telefon', 'eposta'] as const)
        .map((ad) => [ad, yazi(alanlar[ad])] as const)
        .filter(([, deger]) => deger),
    ),
  };
}
const farkliMi = (bir: KisiBilgisi, iki: KisiBilgisi) =>
  Object.keys(kisiFarki(bir, iki)).length > 0;

/**
 * Kayda bir kişi yazar. Kişi elle yazılır ya da kartından okunur.
 * `kart` verilirse fotoğraf sunucudadır: oradan okunur ve yeniden gönderilmez.
 */
export function useKisiYazma(
  kayit: KisiKaydi,
  ilkKart: Sema<'CrmKartvizit'> | null,
  pencere: { acik: boolean; otekindeBitti: () => void },
) {
  const { t } = useTranslation();
  // Kayıt yenilenince aynı kart yeni bir nesneyle gelir. Pencere açıldığı karta bakar.
  const [kart] = useState(ilkKart);
  const model = useTekKart(kisiAnahtari(kayit, kart), kart !== null, pencere);
  const { kisi, sunucudan, kayit: saklanan, sonKayit, kayitYaz, mesgul: bekliyor } = model;
  const okuyucu = useKartOkuyucu(model);
  const ekleme = useKayitKisisiEkle();
  const duzeltme = useKisiDuzelt();
  const fotograf = useKartEkle(kayit.kayit_turu, kayit.kayit_kodu, { yenilemeyiBekle: false });
  const [hata, setHata] = useState<string | null>(null);
  const [fotografYok, setFotografYok] = useState(false);

  const son = useRef({ sunucudan, yuzler: kisi.yuzler });
  useEffect(() => {
    son.current = { sunucudan, yuzler: kisi.yuzler };
  });
  useEffect(() => {
    if (!kart) return undefined;
    let birakildi = false;
    void (async () => {
      for (const { yuz, kod } of kart.yuzler) {
        try {
          // Yarım kalan taslakta fotoğraf duruyorsa yeniden okunmaz. Kişinin yazdığı kalır.
          const eski = son.current.yuzler[yuz]?.foto;
          if (eski && (await fotoOku(eski))) continue;
          const foto = await fotoEkle(await ekGetir(kod));
          if (birakildi) return;
          son.current.sunucudan(yuz, foto);
        } catch {
          if (!birakildi) setFotografYok(true);
        }
      }
    })();
    return () => {
      birakildi = true;
    };
  }, [kart]);

  /** Kişiyi, sonra kartının fotoğraflarını gönderir. Olmazsa neden yazılır ve `null` döner. */
  async function kaydet(): Promise<KaydedilenKisi | null> {
    // Hazırlanan fotoğraf taslağa girmeden kayıt başlamaz. Yoksa kişi fotoğrafsız biter.
    if (bekliyor || model.cekim.suruyorMu()) return null;
    model.mesgulYaz(true);
    setHata(null);
    try {
      if (!sonKayit().kayitli && !(await kisiyiGonder())) return null;
      if (sonKayit().duzeltilecek && !(await duzeltmeyiGonder())) return null;
      if (!kart && !(await fotograflariGonder())) return null;
      return sonKayit().kayitli ?? null;
    } catch (h) {
      setHata(hataMesaji(h) ?? t('kayitkisileri:yanitGelmedi'));
      return null;
    } finally {
      model.mesgulYaz(false);
    }
  }

  /**
   * Yanıtı kaybolan istekten sonra bilgi değiştiyse önce eski istek aynı kimlikle tamamlanır.
   * Sunucu aynı kimlikte ilk kişiyi döner ve yeni bilgiye bakmaz. Düzeltme ayrıca yazılır.
   */
  async function kisiyiGonder(): Promise<boolean> {
    const { istek, taslak } = sonKayit();
    const [yazilan] = taslak.kisiler;
    // Kayıp fotoğraf kişi kaydedilmeden söylenir. Kişi o zaman kartı yeniden çekebilir.
    for (const yuz of YUZLER) {
      const foto = yazilan?.yuzler[yuz]?.foto;
      if (kart || !foto || (await fotoOku(foto).catch(() => undefined)) !== null) continue;
      setHata(t('kayitkisileri:fotografYok'));
      return false;
    }
    const giden = istek.giden ?? bilgisi(yazilan);
    if (!kayitYaz(() => ({ istek: { kimlik: istek.kimlik, giden } }))) return false;
    try {
      const { kisi: acilan, yeni } = await ekleme.mutateAsync({
        istek: istek.kimlik,
        ...kayit,
        alanlar: giden,
        ...(kart ? { kart_kimligi: kart.kimlik } : {}),
      });
      // Kişi zaten kayıtlıysa sunucu onu değiştirmez. Yazılmayan bilgi kullanıcıya söylenir.
      const yazilmayan = yeni ? undefined : yazilmayanlar(giden, acilan);
      const sonuc = yeni ? 'eklendi' : istek.giden && !yazilmayan ? 'kaydedildi' : 'kayitliydi';
      const { ad, kod, ana } = acilan;
      const kayitli = { ad, kod, ana, sonuc, yazilmayan } as const;
      // Sunucu kişiyi kaydetti. Bundan sonra kişi ikinci kez gitmez.
      return kayitYaz((k) =>
        farkliMi(giden, bilgisi(k.taslak.kisiler[0]))
          ? { kayitli, duzeltilecek: true }
          : { kayitli, taslak: kilitle(k.taslak, giden) },
      );
    } catch (h) {
      // Yanıtı kaybolan eski istek için bu yanıtlar bir şey söylemez. Eski istek belirsiz kalır.
      const eskiBelirsiz = istek.giden && (!kesinRetMi(h) || h.durum === 403);
      if (!yapilmadiMi(h) || eskiBelirsiz) throw h;
      // Sunucu kişiyi açmadı. Düzeltilmiş bilgi varsa hemen o gider.
      const surer = kayitYaz(() => ({ istek: { kimlik: istek.kimlik } }));
      if (surer && istek.giden && farkliMi(giden, bilgisi(sonKayit().taslak.kisiler[0])))
        return kisiyiGonder();
      throw h;
    }
  }

  /** Kaydedilen kişiye sonradan yazılan düzeltmeyi yazar. */
  async function duzeltmeyiGonder(): Promise<boolean> {
    const { kayitli, istek, taslak } = sonKayit();
    if (!kayitli || !istek.giden) return true;
    const yeni = bilgisi(taslak.kisiler[0]);
    let yazildi = false;
    if (kayitli.kod) {
      try {
        await duzeltme.mutateAsync({ kod: kayitli.kod, onceki: istek.giden, yeni });
        yazildi = true;
      } catch (h) {
        const izinYok = kesinRetMi(h) && [403, 404].includes(h.durum);
        if (!izinYok) {
          setHata([t('kayitkisileri:duzeltmeGitmedi'), hataMesaji(h)].filter(Boolean).join(' '));
          return false;
        }
      }
    }
    const son = yazildi ? yeni : istek.giden;
    // Düzeltmeyle yazılan bilgi artık eksik değildir.
    const yazilan = kisiFarki(istek.giden, yeni);
    const eksik = Object.entries(kayitli.yazilmayan ?? {}).filter(([ad]) => !(ad in yazilan));
    const yazilmayan = eksik.length > 0 ? Object.fromEntries(eksik) : undefined;
    return kayitYaz((k) => ({
      duzeltilecek: false,
      kayitli: yazildi
        ? { ...kayitli, ad: 'ad' in yazilan ? yeni.ad : kayitli.ad, yazilmayan }
        : { ...kayitli, sonuc: 'duzeltilmedi' as const },
      taslak: kilitle(k.taslak, son),
    }));
  }

  async function fotograflariGonder(): Promise<boolean> {
    // Her turda son hâl okunur. Öteki sekmede eklenen fotoğraf da gider.
    for (;;) {
      const { kayitli, gidenler = [], taslak } = sonKayit();
      const [sahibi] = taslak.kisiler;
      const yuz = YUZLER.find((y) => {
        const foto = sahibi?.yuzler[y]?.foto;
        return foto && !gidenler.includes(foto);
      });
      const foto = yuz && sahibi?.yuzler[yuz]?.foto;
      if (!kayitli || !yuz || !foto) return kayitli !== undefined;
      try {
        const veri = await fotoOku(foto);
        if (!veri) {
          setHata(t('kayitkisileri:kayitliFotografYok'));
          return false;
        }
        const kisininKodu = kayitli.kod ?? (kayitli.ana ? 'ana' : undefined);
        await fotograf.mutateAsync({
          veri,
          kimlik: sahibi.kimlik,
          yuz,
          kisi: kisininKodu,
          istek: foto,
        });
      } catch {
        setHata(t('kayitkisileri:fotografGitmedi'));
        return false;
      }
      if (!kayitYaz(({ gidenler: onceki = [] }) => ({ gidenler: [...onceki, foto] }))) return false;
    }
  }

  /** Kayda gitmeyen fotoğraf bu cihazda duruyor mu? Okunamazsa var sayılır ve silmeden önce sorulur. */
  async function fotografDuruyorMu(): Promise<boolean> {
    const { gidenler = [], taslak } = sonKayit();
    for (const { foto } of taslak.kisiler.flatMap(yuzleri))
      if (!gidenler.includes(foto) && (await fotoOku(foto).catch(() => undefined)) !== null)
        return true;
    return false;
  }

  return {
    model,
    kisi,
    bekliyor,
    hata,
    /** Sunucunun kaydettiği kişi. Varsa alanlar kilitlidir ve yalnız fotoğraf gönderilir. */
    kayitli: saklanan.duzeltilecek ? undefined : saklanan.kayitli,
    /** Kişi ilk bilgiyle kaydedildi, düzeltme daha gitmedi. */
    duzeltilecek: saklanan.duzeltilecek === true,
    /** Yanıt gelmedi. Kişi kaydedilmiş olabilir. */
    belirsiz: saklanan.istek.giden !== undefined && !saklanan.kayitli,
    /** Sunucudaki fotoğraf açılamadı. Kişi bilgiyi kendisi yazar. */
    fotografYok: fotografYok && yuzleri(kisi).length === 0,
    /** Alan daha yeni doldu. Kişi görmeden kayıt olmaz. */
    yeniDoldu: okuyucu.yeniDoldu,
    okuyorMu: okuyucu.acik,
    kaydet,
    fotografDuruyorMu,
    birak: model.birak,
  };
}
