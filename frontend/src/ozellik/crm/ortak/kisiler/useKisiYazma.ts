import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { fotoEkle, fotoOku, kimlikUret } from '@/baglanti/saha';
import { yazi, yuzleri } from '../../saha/kartlar';
import { useKartOkuyucu } from '../../saha/useKartOkuyucu';
import { useTekKart } from '../../saha/useTekKart';
import { ekGetir, useKartEkle, useKayitKisisiEkle, type KayitKisisi } from '../../sorgular';
import { hataMesaji } from '../model';

export type KisiKaydi = Pick<Sema<'CrmYeniKayitKisisi'>, 'kayit_turu' | 'kayit_kodu'>;

const YUZLER = ['on', 'arka'] as const;

/**
 * Kayda bir kişi yazar. Kişi elle yazılır ya da kartından okunur.
 * `kart` verilirse fotoğraf sunucudadır: oradan okunur ve yeniden gönderilmez.
 */
export function useKisiYazma(kayit: KisiKaydi, ilkKart: Sema<'CrmKartvizit'> | null) {
  const { t } = useTranslation();
  // Kayıt yenilenince aynı kart yeni bir nesneyle gelir. Pencere açıldığı karta bakar.
  const [kart] = useState(ilkKart);
  const model = useTekKart(kart !== null);
  const { kisi, sunucudan } = model;
  const okuyucu = useKartOkuyucu(model);
  const ekleme = useKayitKisisiEkle();
  const fotograf = useKartEkle(kayit.kayit_turu, kayit.kayit_kodu);
  const [hata, setHata] = useState<string | null>(null);
  const [bekliyor, setBekliyor] = useState(false);
  /** Kaydedilen kişi ve giden fotoğraflar. Yeniden denemede ikisi de ikinci kez gönderilmez. */
  const istek = useRef({ alanlar: '', kimlik: '' });
  const giden = useRef<{ alanlar: string; kisi: KayitKisisi; yeni: boolean } | null>(null);
  const fotolar = useRef(new Set<string>());
  const [fotografYok, setFotografYok] = useState(false);

  const yaz = useRef(sunucudan);
  useEffect(() => {
    yaz.current = sunucudan;
  });
  useEffect(() => {
    if (!kart) return undefined;
    let birakildi = false;
    void (async () => {
      for (const { yuz, kod } of kart.yuzler) {
        try {
          const foto = await fotoEkle(await ekGetir(kod));
          if (birakildi) return;
          yaz.current(yuz, foto);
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
  async function kaydet(): Promise<{ ad: string; yeni: boolean } | null> {
    if (bekliyor) return null;
    setBekliyor(true);
    setHata(null);
    try {
      const alanlar = {
        ad: yazi(kisi.alanlar.ad),
        ...Object.fromEntries(
          (['unvan', 'telefon', 'eposta'] as const)
            .map((ad) => [ad, yazi(kisi.alanlar[ad])] as const)
            .filter(([, deger]) => deger),
        ),
      };
      const ozet = JSON.stringify(alanlar);
      if (giden.current?.alanlar !== ozet) {
        // Aynı bilgi yeniden giderse aynı istektir. Bilgi değiştiyse istek de yenidir.
        if (istek.current.alanlar !== ozet) istek.current = { alanlar: ozet, kimlik: kimlikUret() };
        const sonuc = await ekleme.mutateAsync({
          istek: istek.current.kimlik,
          ...kayit,
          alanlar,
          ...(kart ? { kart_kimligi: kart.kimlik } : {}),
        });
        giden.current = { alanlar: ozet, ...sonuc };
      }
      const { kisi: kayitli, yeni } = giden.current;
      if (!kart && !(await fotograflariGonder(kayitli))) {
        setHata(t('kayitkisileri:fotografGitmedi'));
        return null;
      }
      return { ad: kayitli.ad, yeni };
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
      return null;
    } finally {
      setBekliyor(false);
    }
  }

  async function fotograflariGonder({ ana, kod }: KayitKisisi): Promise<boolean> {
    const sahip = kod ?? (ana ? 'ana' : undefined);
    for (const yuz of YUZLER) {
      const foto = kisi.yuzler[yuz]?.foto;
      if (!foto || fotolar.current.has(foto)) continue;
      try {
        const veri = await fotoOku(foto);
        if (!veri) continue;
        await fotograf.mutateAsync({ veri, kimlik: kisi.kimlik, yuz, kisi: sahip });
        fotolar.current.add(foto);
      } catch {
        return false;
      }
    }
    return true;
  }

  return {
    model,
    kisi,
    bekliyor,
    hata,
    /** Sunucudaki fotoğraf açılamadı. Kişi bilgiyi kendisi yazar. */
    fotografYok: fotografYok && yuzleri(kisi).length === 0,
    /** Alan daha yeni doldu. Kişi görmeden kayıt olmaz. */
    yeniDoldu: okuyucu.yeniDoldu,
    okuyorMu: okuyucu.acik,
    kaydet,
  };
}
