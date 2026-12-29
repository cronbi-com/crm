/**
 * Benzer kayıt uyarısındaki bir satırın ViewModel kancası.
 *
 * Satır formu bu kayıtla karşılaştırır ve ne olacağını tıklamadan önce söyler.
 * Bilgiler çakışmıyorsa tek tıklama birleştirir. Çakışıyorsa ya da karşılaştırma yoksa pencere açılır.
 * Çakışan her bilginin seçimi sunucuya gider. Sunucu eksik seçimde hiçbir şey yazmaz.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { karsilastirmaModeli, yalnizBunda, type KarsilastirmaVerisi } from './karsilastirmaModeli';
import {
  benzerKarsilastirmaSecenekleri,
  useBenzerBirlestir,
  type BenzerIstegi,
  type BenzerKarsilastirma,
  type BirlestirmeSonucu,
} from './sorgular';

export interface BenzerBirlestirmeGirdisi {
  istek: BenzerIstegi;
  /** Karşılaştırma uyarıyla birlikte yüklendi. Öteki satırlarda pencere açılınca istenir. */
  onceden: boolean;
  /** Formu kilitler ve işi yürütür. Başka bir iş sürüyorsa hiçbir şey yapmaz. */
  calistir: (is: () => Promise<void>) => void;
  /** Kayıtlar birleşti. Kalan kaydı açar. */
  birlesti: (sonuc: BirlestirmeSonucu) => Promise<void>;
  /** İşlem yapılamadı. Ekrandaki kayıtları tazeler. */
  tazele: () => Promise<void>;
  /** Düzenlenen aday, form açıldıktan sonra değişti. */
  adayDegisti: boolean;
  /** Yanıt kaybolunca kayıtları eskimiş sayar. Ekranı yenilemez. */
  eskidiSay: () => void;
}

/** Ara sunucunun yanıtları. Asıl sunucu işi yapmış olabilir. */
const ARA_SUNUCU_HATALARI = [502, 503, 504];

/** İstek gitti ama sonucu bilinmiyor. `baglanti-yok` kodunda istek hiç gitmemiştir. */
function sonucBelirsizMi(hata: unknown): boolean {
  if (!(hata instanceof ApiHatasi)) return true;
  return hata.kod !== 'baglanti-yok' && ARA_SUNUCU_HATALARI.includes(hata.durum);
}

type Alan = KarsilastirmaVerisi['farklar'][number];

/** Kullanıcının tıklamadan önce okuyacağı bilgiler. */
function ozetle(veri: BenzerKarsilastirma, model: KarsilastirmaVerisi) {
  const { kalan, silinen, farklar, birlesenler } = model;
  const degeri = (alan: Alan, kod: string) => alan.degerler.find((d) => d.kod === kod)?.deger;
  return {
    /** Yeni kayıt formunda silinecek kayıt yoktur. */
    silinen: silinen.surum ? silinen : null,
    kalan,
    eklenenler: [
      ...farklar
        .filter((a) => !a.kilitli && a.secili === silinen.kod && !degeri(a, kalan.kod))
        .map((a) => a.ad),
      // Kalan kaydın bölgesi yarım doluydu. Yalnız eklenen parça yazar.
      ...birlesenler
        .filter((a) => a.deger !== degeri(a, kalan.kod))
        .map((a) => `${a.ad} (${yalnizBunda(a.deger, degeri(a, kalan.kod)) || a.deger})`),
    ],
    /** Kullanıcının seçemediği ama kalan kayıtta değişecek bilgiler. Örneğin “Aramayın” durumu. */
    degisenler: farklar.flatMap((a) => {
      const deger = degeri(a, silinen.kod);
      return a.kilitli && a.secili === silinen.kod && deger
        ? [{ ad: a.ad, deger, aciklama: a.aciklama ?? '' }]
        : [];
    }),
    /** Kullanıcının seçemediği ve kalan kayda geçmeyen bilgiler. */
    gecmeyenler: farklar.flatMap((a) => {
      const deger = degeri(a, silinen.kod);
      return a.kilitli && a.secili === kalan.kod && deger ? [`${a.ad} (${deger})`] : [];
    }),
    tasinanlar: silinen.baglilar,
    notaYazilanlar: veri.yeri_olmayanlar.map((y) => y.ad),
    iptalIsler: model.iptalIsler,
  };
}

export type BenzerOzeti = ReturnType<typeof ozetle>;

export function useBenzerBirlestirme({
  istek,
  onceden,
  calistir,
  birlesti,
  tazele,
  adayDegisti,
  eskidiSay,
}: BenzerBirlestirmeGirdisi) {
  const { t } = useTranslation();
  const [pencereAcik, setPencereAcik] = useState(false);
  const [kalanSecimi, setKalanSecimi] = useState<string>();
  const [secimler, setSecimler] = useState<Record<string, string>>({});
  const [hata, setHata] = useState<string | null>(null);
  /** İstek gitti ama yanıt gelmedi. Kalan kaydın bağlantısı cümlenin yanında durur. */
  const [belirsiz, setBelirsiz] = useState<{ ad: string; kod: string } | null>(null);
  const [birlesiyor, setBirlesiyor] = useState(false);
  // Sunucu isteği geri çevirdi. Yeni karşılaştırma gelene kadar birleştirme kapalıdır.
  const [tazeleniyor, setTazeleniyor] = useState(false);
  const istemci = useQueryClient();
  const birlestirme = useBenzerBirlestir();
  const sorgu = useQuery({
    ...benzerKarsilastirmaSecenekleri(istek),
    enabled: onceden || pencereAcik,
  });

  function modelKur(veri: BenzerKarsilastirma) {
    const ilkKalan = veri.onerilen_kalan;
    const ilk = karsilastirmaModeli(t, veri, { ilkKalan, kalanSecimi: undefined, secimler: {} });
    // Kalacak kayıt değişince çakışan bilgilerin seçimi kendiliğinden değişmez.
    const varsayilan = Object.fromEntries(ilk.farklar.map((a) => [a.kod, a.secili]));
    const cakisan = Object.fromEntries(
      veri.cakisanlar.flatMap((kod) => {
        const secili = secimler[kod] ?? varsayilan[kod];
        return secili ? [[kod, secili]] : [];
      }),
    );
    const model = karsilastirmaModeli(t, veri, { ilkKalan, kalanSecimi, secimler: cakisan });
    const [kayitli] = veri.kayitlar;
    const duzenleme = istek.aday_kodu !== undefined;
    // Düzenlemede durum gibi bilgiler formda yoktur. Bu yüzden kaydın adı yazar.
    const kayitliAdi = duzenleme ? t('crm:benzer.benzerKayit') : t('crm:benzer.kayitli');
    const gelenAdi = duzenleme ? t('crm:benzer.duzenlenen') : t('crm:benzer.formdaki');
    return {
      ...model,
      duzenleme,
      cakisanlar: model.farklar
        .filter((a) => veri.cakisanlar.includes(a.kod))
        .map((a) => ({
          ...a,
          degerler: a.degerler.map((d) => ({
            ...d,
            kaynak: d.kod === kayitli?.kayit_kodu ? kayitliAdi : gelenAdi,
          })),
        })),
      ozet: ozetle(veri, model),
    };
  }
  const { error } = sorgu;
  // Karşılaştırma yalnız düzenlenen aday değiştiyse bu hatayı alır.
  // Sonuç bilinmiyorsa adayı bu birleştirme değiştirmiş olabilir. O zaman yalnız belirsizlik yazar.
  const adayEski =
    belirsiz === null &&
    (adayDegisti || (error instanceof ApiHatasi && error.kod === 'surum-eski' && !sorgu.data));
  const model = sorgu.data && !adayEski ? modelKur(sorgu.data) : null;

  /**
   * Hata cümlesini ve formun kilidini bekletmeden kayıtları tazeler.
   * Sunucu geri çevirdiyse eski karşılaştırma silinir. Kullanıcı onunla yeniden birleştiremez.
   */
  function yenile(geriCevrildi: boolean) {
    if (!geriCevrildi) {
      void tazele();
      return;
    }
    setTazeleniyor(true);
    void tazele().finally(() => {
      void istemci.resetQueries({ queryKey: benzerKarsilastirmaSecenekleri(istek).queryKey });
      setTazeleniyor(false);
    });
  }

  function birlestir() {
    const veri = sorgu.data;
    if (!veri || !model || model.engel || tazeleniyor || adayEski) return;
    const [kayitli] = veri.kayitlar;
    if (!kayitli) return;
    calistir(async () => {
      setHata(null);
      setBelirsiz(null);
      setBirlesiyor(true);
      try {
        const sonuc = await birlestirme.mutateAsync({
          // `istek` adayın form açıldığı andaki sürümünü taşır.
          ...istek,
          // Kullanıcının gördüğü sürüm gider. Kayıt değiştiyse sunucu hiçbir şey yazmaz.
          kayit_surumu: kayitli.surum,
          ...(model.duzenleme ? { kalan_kodu: model.kalan.kod } : {}),
          // Yalnız sorulan bilgiler gider. Alan bu arada dolduysa sunucu yeniden sordurur.
          secimler: Object.fromEntries(model.cakisanlar.map((a) => [a.kod, a.secili])),
        });
        await birlesti(sonuc);
      } catch (h) {
        if (!(h instanceof ApiHatasi) || sonucBelirsizMi(h)) {
          // Sunucu işi yapmış olabilir. Sürüm ikinci işlemi önler.
          eskidiSay();
          setBelirsiz({ ad: model.kalan.ad, kod: model.kalan.kod });
          return;
        }
        // Bağlantı yoksa durum 0 gelir. O istek sunucuya ulaşmadı, karşılaştırma ekranda kalır.
        yenile(h.durum >= 400 && h.durum < 500);
        setHata(h.mesaj);
        // Sunucu seçim istiyor. Kullanıcı farklı bilgileri hemen görür.
        if (h.kod === 'secim-eksik') setPencereAcik(true);
      } finally {
        setBirlesiyor(false);
      }
    });
  }

  // Kayıt artık yoksa ya da izin kalktıysa seçenek görünmez. Neden de yazmaz.
  const kapali = error instanceof ApiHatasi && (error.durum === 403 || error.durum === 404);
  return {
    sorgu,
    model,
    sunulur: !kapali && !adayEski && !model?.engel,
    /** Aday değişti. Kullanıcı çekmeceyi yeniden açana kadar birleştirme yoktur. */
    adayEski,
    hata: adayEski ? null : hata,
    belirsiz: belirsiz ? { ...belirsiz, tur: istek.kayit_turu } : null,
    birlesiyor,
    tazeleniyor,
    birlestir,
    /** Uyarıdaki düğme. Soru yoksa birleştirir, varsa pencereyi açar. */
    basla: () => {
      if (tazeleniyor) return;
      if (model && model.cakisanlar.length === 0) {
        birlestir();
        return;
      }
      setHata(null);
      setBelirsiz(null);
      setPencereAcik(true);
    },
    pencereAcik,
    pencereyiKapat: () => {
      setPencereAcik(false);
      setHata(null);
    },
    kalaniSec: setKalanSecimi,
    degerSec: (alan: string, kod: string) => setSecimler((eski) => ({ ...eski, [alan]: kod })),
  };
}

export type BenzerBirlestirmeModeli = ReturnType<typeof useBenzerBirlestirme>;
