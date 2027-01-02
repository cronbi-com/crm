/**
 * Fırsatın "Not" adımındaki tek yazı alanının ViewModel kancası.
 *
 * Kişi bu kayıtta aramayı başlattıysa yazısı telefon görüşmesi olarak kaydedilir. Son görüşmeyi yalnız
 * görüşme kaydı günceller. Kişi görüşemediyse ya da aramadıysa yazı düz nottur.
 * Kaydedilemeyen yazı türüyle birlikte sırada durur ve yeniden gönderilir.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cevapGelmediMi, hataMesaji, yazmaHatasi } from '../ortak/model';
import type { NotIslemi, NotYazimi } from '../ortak/useGorevIslemi';
import type { KayitModeli } from '../ortak/useKayitHali';
import { useGorusmeKuyrugu } from '../sorgular';

/** Görüşme yazısı en çok bu kadar karakter olur. Sunucunun görüşme formu aynı sınırı denetler. */
export const GORUSME_EN_UZUN = 500;
/** Not en çok bu kadar karakter olur. */
export const NOT_EN_UZUN = 1000;

export type YaziTuru = 'gorusme' | 'not';

/** `kayit`: yazının kaydı da fırsatın kayıt hâline girer. Sonucu orada yazar. */
export function useFirsatYazisi(kod: string, notIslemi: NotYazimi, kayit: KayitModeli) {
  const { t } = useTranslation();
  const gorusmeler = useGorusmeKuyrugu(kod);
  /** Arama başladı, sonucu daha yazılmadı. */
  const [aramaBekler, setAramaBekler] = useState(false);
  const [gorusemedi, setGorusemedi] = useState(false);
  const [aradi, setAradi] = useState(false);
  const [kaydedildi, setKaydedildi] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [gecisBekler, setGecisBekler] = useState(false);
  /** Kişi başka bir işe başlarsa bekleyen geçiş bırakılır. */
  const gecis = useRef<(() => void) | null>(null);
  /** Kaydı biten yazının geçişi. Öteki işlerin hâline bakar. */
  const [gecilecek, setGecilecek] = useState<{ git: () => void } | null>(null);

  const tur: YaziTuru = aramaBekler && !gorusemedi ? 'gorusme' : 'not';
  const gorusmeHatasi = (neden: Error | null) => {
    if (neden === null) return null;
    if (cevapGelmediMi(neden)) return yazmaHatasi(t, neden);
    return [t('crm:firsatAkisi.gorusmeKaydedilemedi'), hataMesaji(neden)].filter(Boolean).join(' ');
  };
  const gorusmeKimlikleri = new Set(gorusmeler.bekleyenler.map((g) => g.kimlik));
  const bekleyenler = [
    ...notIslemi.bekleyenler,
    ...gorusmeler.bekleyenler.map(({ kimlik, metin, hata: neden }) => ({
      kimlik,
      metin,
      hata: gorusmeHatasi(neden),
      cevapsiz: neden !== null && cevapGelmediMi(neden),
    })),
  ].toSorted((bir, iki) => bir.kimlik - iki.kimlik);
  const suren = bekleyenler.filter((yazi) => yazi.hata === null);
  const hatali = bekleyenler.filter((yazi) => yazi.hata !== null);
  const gorusmeBekler = gorusmeler.bekleyenler.length > 0;
  const gorusmeHatali = gorusmeler.bekleyenler.some((g) => g.hata !== null);

  const hataVar = useRef(false);
  useLayoutEffect(() => {
    hataVar.current = hatali.length > 0;
  });

  // Ayrılma sorusu burada atlanmaz. Süren başka kayıt varsa kişiye sorulur.
  // Başka bir iş olmadıysa kişi kalır ve nedenini okur.
  useEffect(() => {
    if (kayit.hal === 'oldu' || kayit.hal === 'suruyor') gecilecek?.git();
    // Yalnız yazının kaydı bitince çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gecilecek]);

  function gecistenVazgec() {
    gecis.current = null;
    setGecisBekler(false);
  }

  const cumleler = {
    gorusme: {
      suruyor: t('crm:firsatAkisi.gorusmeSuruyor'),
      oldu: () => t('crm:islem.gorusmeKaydedildi'),
    },
    not: {
      suruyor: t('crm:notlar.kaydediliyor'),
      oldu: () => t('crm:notlar.kaydedildi'),
    },
  };
  /** İsteğin sonucunu yazar. Kayıt bittiyse `true` döner. Hata sırada görünür. */
  const izle = (yazilan: YaziTuru, istek: Promise<unknown>): Promise<boolean> =>
    kayit.izle(istek, { ...cumleler[yazilan], hatayiFormYazar: true, yazi: true }).then(
      () => {
        if (yazilan === 'gorusme') setAradi(true);
        setKaydedildi(true);
        return true;
      },
      () => false,
    );

  function gonder(): Promise<boolean> | null {
    if (!notIslemi.yazabilir) return null;
    const metin = notIslemi.taslak.trim();
    if (metin === '') {
      setHata(t('crm:notlar.once'));
      return null;
    }
    if (tur === 'gorusme' && metin.length > GORUSME_EN_UZUN) {
      setHata(t('crm:firsatAkisi.gorusmeUzun', { sayi: GORUSME_EN_UZUN }));
      return null;
    }
    setHata(null);
    setAramaBekler(false);
    setGorusemedi(false);
    notIslemi.taslakDegistir('');
    return izle(tur, tur === 'gorusme' ? gorusmeler.yaz(metin) : notIslemi.yaz(metin));
  }

  return {
    tur,
    taslak: notIslemi.taslak,
    taslakVar: notIslemi.taslak.trim() !== '',
    yaz: (metin: string) => {
      setHata(null);
      kayit.birak();
      gecistenVazgec();
      notIslemi.taslakDegistir(metin);
    },
    aramaBekler,
    /** Kişi aramayı başlattı. Sonraki yazı görüşmedir. */
    aramaBasladi: () => {
      setAramaBekler(true);
      setGorusemedi(false);
      setAradi(false);
    },
    gorusemedi,
    gorusemediSec: (deger: boolean) => {
      setGorusemedi(deger);
      setHata(null);
    },
    /** Arama başladı ama kaydı daha bitmedi. */
    aramaSuruyor: aramaBekler || gorusmeBekler,
    /** Görüşme kaydedildi. Düğmeye basmak görüşmek değildir. */
    aradi: aradi && !aramaBekler && !gorusmeBekler,
    /** Yazıyı sıraya koyar. Yazı alınmadıysa `false` döner ve neden `hata` içindedir. */
    kaydet: () => {
      gecistenVazgec();
      return gonder() !== null;
    },
    /** Kayıt başarıyla bitince `gec` çalışır. Kaydedilemeyen yazı varsa kişi kayıtta kalır. */
    kaydetVeGec: (gec: () => void) => {
      if (gecis.current) return;
      const istek = gonder();
      if (!istek) return;
      gecis.current = gec;
      setGecisBekler(true);
      void istek.then((yazildi) => {
        const git = gecis.current === gec ? gec : null;
        if (git) gecistenVazgec();
        if (git && yazildi && !hataVar.current) setGecilecek({ git });
      });
    },
    gecisBekler,
    gecistenVazgec,
    kaydediyor: suren.length > 0,
    /** En az bir yazı kaydedildi mi? */
    kaydedildi,
    hatali: hatali.length > 0,
    gorusmeHatali,
    /** Kaydedilemeyen yazıların en az birinin cevabı hiç gelmedi. */
    cevapsiz: hatali.some((yazi) => yazi.cevapsiz),
    hata,
    /** Sıradaki yazılar. Not listesi parçası bunu çizer. */
    kuyruk: {
      ...notIslemi,
      bekleyenler,
      yenidenGonder: (kimlik: number) => {
        const gorusme = gorusmeler.bekleyenler.find((g) => g.kimlik === kimlik);
        if (gorusme) {
          if (gorusme.hata) void izle('gorusme', gorusmeler.yenidenYaz(gorusme));
          return;
        }
        const not = notIslemi.bekleyenler.find((b) => b.kimlik === kimlik);
        if (!not?.hata) return;
        notIslemi.sil(kimlik);
        void izle('not', notIslemi.yaz(not.metin));
      },
      sil: (kimlik: number) =>
        gorusmeKimlikleri.has(kimlik) ? gorusmeler.sil(kimlik) : notIslemi.sil(kimlik),
    } satisfies NotIslemi,
  };
}

export type FirsatYazisi = ReturnType<typeof useFirsatYazisi>;
