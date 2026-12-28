import { useNavigate, useRouter, useCanGoBack } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  abone,
  gitmeyenler,
  siradakiniAc,
  isDegistir,
  isEkle,
  isleriGonder,
  isSil,
  isSonucu,
  kimlikUret,
  kisiFarki,
  musteriYaz,
  sahaAnahtari,
  sahaDurumu,
  taslakAc,
  taslakDegistir,
  taslaktaYaziVar,
  taslakYaz,
  useSaha,
  yeniTaslak,
  type Adim,
  type Alanlar,
  type IsHatasi,
  type KontrolEkrani,
  type SahaIsi,
  type SahaKisisi,
  type Taslak,
} from '@/baglanti/saha';
import { ayir, rakamlar, telefonSorunu } from '@/katalog/TelefonGirisi';
import { useMukerrerDenetimi, type MukerrerKaydi } from '../sorgular';
import {
  eksikIletisim,
  EPOSTA,
  firmaKumeleri,
  kartliMi,
  kartSorusu,
  kisiAdi,
  okunuyorMu,
  ortakFirma,
  soruyuCevapla,
  yazi,
  type KartSorusu,
} from './kartlar';
import { alanIsareti } from './okunanKart';
import { useHizliKayitSecenekleri, useKayitliMusteriler } from './sorgular';
import { useCekim } from './useCekim';

type KisiAlani = Extract<SahaIsi['govde'], { tur: 'kisi' }>['alanlar'];

const YENI_ADIMLARI: readonly Adim[] = ['telefon', 'kartvizit', 'not', 'randevu'];
/** Yavaş bağlantıda kişi bu kadar bekler. Sonra kayıt arkada sürer, kişi nota geçer. */
const KAYIT_BEKLEME_MS = 8_000;

/** Yazılan numaranın ya da e-postanın durumu. `tamam` ise sistem kaydı arar. */
export type IletisimDurumu =
  | { tur: 'bos' }
  | { tur: 'eksik'; kalan: number }
  | { tur: 'fazla'; sayi: number }
  | { tur: 'yanlis' }
  | { tur: 'tamam'; deger: string };

export function iletisimDurumu(t: Pick<Taslak, 'iletisim' | 'telefon' | 'eposta'>): IletisimDurumu {
  if (t.iletisim === 'eposta') {
    const deger = t.eposta.trim();
    if (!deger) return { tur: 'bos' };
    return EPOSTA.test(deger) ? { tur: 'tamam', deger } : { tur: 'yanlis' };
  }
  const { ulke, numara, eksikKod } = ayir(t.telefon);
  const hane = rakamlar(numara).length;
  if (hane === 0) return { tur: 'bos' };
  if (!eksikKod && telefonSorunu(t.telefon) === null) return { tur: 'tamam', deger: t.telefon };
  if (ulke.iso !== 'TR' || eksikKod) return { tur: 'yanlis' };
  return hane < 10 ? { tur: 'eksik', kalan: 10 - hane } : { tur: 'fazla', sayi: hane - 10 };
}

export const adimlari = (t: Taslak, randevuOlur: boolean): readonly Adim[] =>
  t.mevcut ? ['telefon', 'not', ...(randevuOlur ? (['randevu'] as const) : [])] : YENI_ADIMLARI;

/** Kontrol adımında görünen ekran. Yalnız kişinin açtığı ekran taslakta yazar, ötekileri kartlar belirler. */
export type GorunenEkran =
  | { tur: 'soru'; soru: KartSorusu }
  | { tur: 'firma'; kumeler: ReturnType<typeof firmaKumeleri> }
  | { tur: 'tek'; kisi: SahaKisisi }
  | { tur: 'liste' }
  | { tur: 'kisi'; kisi: SahaKisisi }
  | { tur: 'kim' }
  | { tur: 'iletisim'; kisi: SahaKisisi };

export function kontrolEkrani({
  kisiler,
  cevaplar,
  ekran,
  tekFirma,
}: Pick<Taslak, 'kisiler' | 'cevaplar' | 'ekran' | 'tekFirma'>): GorunenEkran {
  const [ilk] = kisiler;
  if (ekran && ekran.tur !== 'kim') {
    const kisi = kisiler.find((k) => k.kimlik === ekran.kimlik);
    if (kisi) return { tur: ekran.tur, kisi };
  }
  const soru = kartSorusu(kisiler, cevaplar);
  if (soru) return { tur: 'soru', soru };
  if (!tekFirma) {
    const kumeler = firmaKumeleri(kisiler);
    if (kumeler.length > 1) return { tur: 'firma', kumeler };
  }
  if (kisiler.length === 1 && ilk) return { tur: 'tek', kisi: ilk };
  // Hiçbir kart okunmadıysa kontrol edecek bilgi yoktur. Kişi kartın resminden seçilir.
  const okunan = kisiler.some((k) => kisiAdi(k) !== '' || okunuyorMu(k));
  return ekran?.tur === 'kim' || !okunan ? { tur: 'kim' } : { tur: 'liste' };
}

/** Boş alanları atar. */
const doluAlanlar = (alanlar: Alanlar): Alanlar =>
  Object.fromEntries(
    Object.entries(alanlar)
      .map(([ad, d]) => [ad, typeof d === 'string' ? d.trim() : d] as const)
      .filter(([, d]) => d !== '' && d !== undefined && d !== null),
  );

/**
 * Hızlı kaydın görünüm modeli. Yazılan her şey cihazdaki taslakta durur.
 * Geri dönmek, sayfayı yenilemek ve internetin kesilmesi yazılanı silmez.
 */
export function useHizliKayit() {
  const saha = useSaha();
  const gezin = useNavigate();
  const { history } = useRouter();
  const geriVar = useCanGoBack();
  const secenek = useHizliKayitSecenekleri();
  const denetim = useMukerrerDenetimi();
  const [ilk, setIlk] = useState(yeniTaslak);
  const [sahip] = useState(sahaAnahtari);
  const bos = useRef(ilk);
  /** Depoda bu ekranın kaydı görüldü. Sonra yoksa kayıt bitmiş ya da silinmiştir. */
  const gorulen = useRef(false);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [benzerler, setBenzerler] = useState<MukerrerKaydi[]>([]);

  const taslak = saha.taslak ?? ilk;
  const kayit = saha.musteriler[taslak.musteri];
  const isler = saha.isler.filter((i) => i.musteri === taslak.musteri);
  const adayIsi = isler.find((i) => i.govde.tur === 'aday');
  const kartHatasi: IsHatasi | null =
    isler.find((i) => i.durum === 'hata' && ['aday', 'aday-duzelt'].includes(i.govde.tur))?.hata ??
    null;

  const iletisim = iletisimDurumu(taslak);
  const aranan = taslak.adim === 'telefon' && iletisim.tur === 'tamam' ? iletisim.deger : null;
  const kayitlilar = useKayitliMusteriler(taslak.iletisim, aranan);

  const adimlar = adimlari(taslak, kayit?.tur === 'aday');
  const sira = Math.max(0, adimlar.indexOf(taslak.adim));

  useEffect(() => taslakAc(), []);
  const bosla = useCallback(() => {
    // Eski kimlik biten müşterinindir. Yeni yazılan bilgi yeni kimlik alır.
    bos.current = yeniTaslak();
    setIlk(bos.current);
    setBenzerler([]);
  }, []);
  useEffect(() => {
    const bak = () => {
      if (sahip !== sahaAnahtari()) return;
      const son = sahaDurumu().taslak;
      const bitti = gorulen.current && !son;
      gorulen.current = son !== null;
      if (bitti) bosla();
    };
    bak();
    return abone(bak);
  }, [sahip, bosla]);

  /** Taslağın son hâlini okuyup değiştirir. Arkada biten iş kişinin o an yazdığını ezmez. */
  const guncelle = useCallback(
    (degisim: (t: Taslak) => Partial<Taslak>) => {
      // Ekran kapandıktan sonra gelen sonuç, sonra giren kişinin deposuna yazılmaz.
      if (sahip !== null && sahip !== sahaAnahtari()) return;
      taslakDegistir((son) => {
        // Kayıt öteki sekmede bitti. Buradan geri yazılmaz.
        if (!son && gorulen.current) return son;
        const taban = son ?? bos.current;
        const yeni = degisim(taban);
        return Object.keys(yeni).length > 0 ? { ...taban, ...yeni } : son;
      });
    },
    [sahip],
  );
  const cekim = useCekim(guncelle);

  function degistir(degisim: Partial<Taslak>) {
    guncelle(() => degisim);
  }

  function kisiyiYaz(kimlik: string, degisim: (k: SahaKisisi) => SahaKisisi) {
    guncelle(({ kisiler }) => ({
      kisiler: kisiler.map((k) => (k.kimlik === kimlik ? degisim(k) : k)),
    }));
  }

  function gec(adim: Adim, ek: Partial<Taslak> = {}) {
    setBenzerler([]);
    degistir({ ekran: undefined, silinen: undefined, ...ek, adim, yarim: false });
  }

  function yeniMusteri() {
    taslakYaz(null);
    bosla();
  }

  /** Sunucu eski bilgiyi almış olabilir. Eski istek aynen gider, düzeltme arkasından gider. */
  function kisiyiDuzelt(musteri: string, kisi: string, ilkGiden: KisiAlani, alanlar: KisiAlani) {
    const duzeltmeler = sahaDurumu().isler.flatMap((i) =>
      i.musteri === musteri && i.govde.tur === 'kisi-duzelt' && i.govde.kisi === kisi
        ? [{ kimlik: i.kimlik, durum: i.durum, govde: i.govde }]
        : [],
    );
    const bekleyen = duzeltmeler.find((i) => i.durum !== 'bitti');
    const onceki = duzeltmeler.findLast((i) => i.durum === 'bitti')?.govde.alanlar ?? ilkGiden;
    const govde = { tur: 'kisi-duzelt', kisi, onceki, alanlar } as const;
    if (Object.keys(kisiFarki(onceki, alanlar)).length === 0) {
      if (bekleyen) isSil(bekleyen.kimlik);
    } else if (bekleyen) isDegistir(bekleyen.kimlik, { govde, durum: 'bekliyor', hata: undefined });
    else isEkle(musteri, govde);
  }

  /** Kişileri ve kartlarını sıraya koyar. Sırada olan ya da giden iş ikinci kez eklenmez. */
  function kisileriSirayaKoy(musteri: string, ana: string | null) {
    const { kisiler } = sahaDurumu().taslak ?? ilk;
    for (const kisi of kisiler) {
      const { kimlik, yuzler } = kisi;
      const buIsler = sahaDurumu().isler.filter((i) => i.musteri === musteri);
      for (const yuz of ['on', 'arka'] as const) {
        const { foto, veri } = yuzler[yuz] ?? {};
        if (foto && !buIsler.some((i) => i.govde.tur === 'foto' && i.govde.foto === foto))
          isEkle(musteri, { tur: 'foto', kart: { kimlik, yuz }, foto, veri });
      }
      const ad = kisiAdi(kisi);
      if (kimlik === ana || !ad) continue;
      const alanlar = {
        ...doluAlanlar({
          unvan: kisi.alanlar.unvan,
          telefon: kisi.alanlar.telefon,
          eposta: kisi.alanlar.eposta,
        }),
        ad,
      };
      const govde = { tur: 'kisi', kisi: kimlik, alanlar } as const;
      const eski = buIsler.find((i) => i.govde.tur === 'kisi' && i.govde.kisi === kimlik);
      if (!eski) isEkle(musteri, govde);
      else if (eski.durum === 'hata' || (eski.durum === 'bekliyor' && !eski.denendi))
        isDegistir(eski.kimlik, { govde, durum: 'bekliyor', hata: undefined });
      else if (eski.govde.tur === 'kisi')
        kisiyiDuzelt(musteri, kimlik, eski.govde.alanlar, alanlar);
    }
  }

  /**
   * Var olan müşteriye not ve randevu yazılır. Çekilen kartlar ve kişiler de o kayda gider.
   * Sunucunun reddettiği yeni kayıt ve ona bağlı işler sıradan çıkar.
   */
  function kayitlaSurdur(k: MukerrerKaydi) {
    const ayni = kayit?.kod === k.kayit_kodu;
    const musteri = ayni ? taslak.musteri : yeniTaslak().musteri;
    const eski = sahaDurumu().taslak ?? ilk;
    taslakYaz({ ...eski, musteri, mevcut: true, adim: 'not', yarim: false, ekran: undefined });
    musteriYaz(musteri, { ...(ayni ? kayit : {}), tur: k.kayit_turu, kod: k.kayit_kodu, ad: k.ad });
    if (!ayni) {
      const eskiIsler = sahaDurumu().isler.filter((i) => i.musteri === eski.musteri);
      if (eskiIsler.some((i) => i.govde.tur === 'aday' && i.durum === 'hata'))
        for (const i of eskiIsler) isSil(i.kimlik);
      if (eski.adim === 'kartvizit') kisileriSirayaKoy(musteri, null);
      void isleriGonder();
    }
    setBenzerler([]);
  }

  /** Kartsız yol: numara ya da e-posta yazıldı. Kişinin öteki bilgisi sonraki adımda yazılır. */
  function kartviziteGec(mukerrerOnayi: boolean) {
    const t = sahaDurumu().taslak ?? ilk;
    const [kisi = { kimlik: kimlikUret(), yuzler: {}, alanlar: {} }] = t.kisiler;
    const alan = t.iletisim === 'telefon' ? { telefon: t.telefon } : { eposta: t.eposta.trim() };
    // Kişi önce kayıtlı müşteriyi seçip sonra döndüyse yeni müşteri ayrı bir kayıttır.
    gec('kartvizit', {
      kisiler: [{ ...kisi, alanlar: { ...kisi.alanlar, ...alan } }],
      mukerrerOnayi: mukerrerOnayi || taslak.mukerrerOnayi,
      ...(taslak.mevcut ? { mevcut: false, musteri: yeniTaslak().musteri } : {}),
    });
  }

  function alanlariKur(ana: SahaKisisi): Alanlar {
    const { kart, kisiler } = sahaDurumu().taslak ?? ilk;
    const hazir = {
      kaynak: secenek.data?.kaynak,
      ...(secenek.data?.sahip_kodu ? { sahip_kodu: secenek.data.sahip_kodu } : {}),
    };
    return doluAlanlar({
      ...hazir,
      ...doluAlanlar(kart),
      ...ana.alanlar,
      kurum_adi: ortakFirma(kart, kisiler),
    });
  }

  /** Kartviziti sıraya koyar. Aynı müşteri ikinci kez kaydedilmez, bilgisi değişir. */
  function kartiSirayaKoy(alanlar: Alanlar, ana: string, mukerrer_onayi: boolean): string | null {
    const { musteri, sonKart } = sahaDurumu().taslak ?? ilk;
    const metin = JSON.stringify(alanlar);
    const eski = sahaDurumu().isler.find((i) => i.musteri === musteri && i.govde.tur === 'aday');
    const govde = { tur: 'aday', alanlar, mukerrer_onayi } as const;
    const ad = typeof alanlar.ad === 'string' ? alanlar.ad : '';
    const kod = sahaDurumu().musteriler[musteri]?.kod ?? null;
    if (eski?.durum === 'bitti' || kod) {
      const duzeltme = sahaDurumu().isler.find(
        (i) => i.musteri === musteri && i.govde.tur === 'aday-duzelt' && i.durum !== 'bitti',
      );
      if (metin === sonKart && !duzeltme) return null;
      // Şemada boş kalan alan sunucuda da boşalır. Bu yüzden silinen alanın adı boş gönderilir.
      const onceki = sonKart ? (JSON.parse(sonKart) as Alanlar) : {};
      const bosalan = Object.fromEntries(Object.keys(onceki).map((a) => [a, '']));
      const yeni = { tur: 'aday-duzelt', alanlar: { ...bosalan, ...alanlar } } as const;
      degistir({ sonKart: metin });
      if (!duzeltme) return isEkle(musteri, yeni);
      isDegistir(duzeltme.kimlik, { govde: yeni, durum: 'bekliyor', hata: undefined });
      return duzeltme.kimlik;
    }
    degistir({ sonKart: metin });
    if (eski && eski.durum === 'bekliyor' && eski.denendi) {
      // Sunucu eski bilgiyi almış olabilir. Eski istek aynen gider, düzeltme arkasından gider.
      return metin === sonKart ? eski.kimlik : isEkle(musteri, { tur: 'aday-duzelt', alanlar });
    }
    if (eski) {
      isDegistir(eski.kimlik, { govde, durum: 'bekliyor', hata: undefined });
      musteriYaz(musteri, { tur: 'aday', kod: null, ad, ana });
      return eski.kimlik;
    }
    const kimlik = isEkle(musteri, govde);
    musteriYaz(musteri, { tur: 'aday', kod: null, ad, ana });
    return kimlik;
  }

  /** Müşteriyi, öteki kişileri ve kartları kaydeder. `anaKimlik` en çok konuşulan kişidir. */
  async function kaydet(anaKimlik: string, yineDe = false): Promise<void> {
    if (kaydediliyor) return;
    const { ana: eskiAna, kisiler } = sahaDurumu().taslak ?? ilk;
    const baska = kisiler.find(
      (k) => k.kimlik === anaKimlik && kayit?.kod && eskiAna !== anaKimlik,
    );
    if (baska) {
      // Müşteri zaten kaydedildi. Yeni kayıt açılmaz, iki kişinin yeri değişir.
      anaKisiyiDegistir(baska);
      gec('not');
      return;
    }
    setBenzerler([]);
    setKaydediliyor(true);
    try {
      const t = sahaDurumu().taslak ?? ilk;
      const ana = t.kisiler.find((k) => k.kimlik === anaKimlik);
      if (!ana) return;
      const alanlar = alanlariKur(ana);
      let onay = yineDe || t.mukerrerOnayi;
      const kaydetVeBekle = async () => {
        const kimlik = kartiSirayaKoy(alanlar, anaKimlik, onay);
        kisileriSirayaKoy(t.musteri, anaKimlik);
        void isleriGonder();
        return kimlik ? await isSonucu(kimlik, KAYIT_BEKLEME_MS) : 'bekliyor';
      };
      degistir({ ana: anaKimlik, mukerrerOnayi: onay });
      // Beklerken öteki sekme bu kaydı bitirmiş olabilir. Bu ekrandaki yeni kayıt değişmez.
      const surer = () => sahaDurumu().taslak?.musteri === t.musteri;
      let sonuc = await kaydetVeBekle();
      if (!surer()) return;
      if (sonuc !== 'bekliyor' && sonuc.hata?.kod === 'mukerrer') {
        const bulunan = await denetim.mutateAsync({ alanlar }).catch(() => []);
        if (!surer()) return;
        // Birden çok kişi yalnız bir adayda toplanır. Kişiler listesindeki kayıt buna engel değildir.
        const uygun =
          t.kisiler.length > 1 ? bulunan.filter((k) => k.kayit_turu === 'aday') : bulunan;
        if (uygun.length > 0 || bulunan.length === 0) {
          setBenzerler(uygun);
          return;
        }
        onay = true;
        degistir({ mukerrerOnayi: true });
        sonuc = await kaydetVeBekle();
      }
      if (surer() && (sonuc === 'bekliyor' || sonuc.durum !== 'hata')) gec('not');
    } finally {
      setKaydediliyor(false);
    }
  }

  /** Not ve randevu bundan sonra seçilen kişi için yazılır. Sunucu iki kişinin yerini değiştirir. */
  function anaKisiyiDegistir(kisi: SahaKisisi) {
    const { musteri, ana } = sahaDurumu().taslak ?? ilk;
    if (kisi.kimlik !== ana) {
      kisileriSirayaKoy(musteri, ana ?? null);
      const { telefon, eposta } = kisi.alanlar;
      isEkle(musteri, {
        tur: 'ana-kisi',
        kisi: kisi.kimlik,
        ad: kisiAdi(kisi),
        ...(yazi(telefon) ? { telefon: yazi(telefon) } : {}),
        ...(yazi(eposta) ? { eposta: yazi(eposta) } : {}),
      });
      void isleriGonder();
    }
    degistir({ ana: kisi.kimlik, ekran: undefined });
  }

  /** "En çok kiminle konuştunuz?" sorusunun cevabı. Eksik bilgi varsa önce o sorulur. */
  function kisiyiSec(kimlik: string) {
    const { kisiler, adim } = sahaDurumu().taslak ?? ilk;
    const kisi = kisiler.find((k) => k.kimlik === kimlik);
    if (!kisi) return;
    if (eksikIletisim(kisi, true) || !kisiAdi(kisi))
      degistir({ ekran: { tur: 'iletisim', kimlik } });
    else if (adim === 'kartvizit') void kaydet(kimlik);
    else anaKisiyiDegistir(kisi);
  }

  /** Farklı firmaların kartları ayrı müşteri olur. İlk firma şimdi, ötekiler sırayla kaydedilir. */
  function firmalariAyir(ayri: boolean) {
    guncelle(({ kisiler, sirada = [] }) => {
      const [ilkFirma, ...oteki] = firmaKumeleri(kisiler);
      if (!ayri || !ilkFirma) return { tekFirma: true };
      return { kisiler: ilkFirma.kisiler, sirada: [...oteki, ...sirada] };
    });
  }

  function notEkle(metin: string) {
    const temiz = metin.trim();
    if (!temiz) return;
    isEkle(taslak.musteri, { tur: 'not', metin: temiz });
    void isleriGonder();
  }

  /** Not alanında yazılı duran metin de kaydedilir. Kişi "Ekleyin" demeyi unutabilir. */
  function notlariBitir(sonraki: 'randevu' | 'ozet') {
    const { notMetni } = sahaDurumu().taslak ?? ilk;
    notEkle(notMetni);
    gec(sonraki, { notMetni: '' });
  }

  /** Geri oku her adımda vardır. İlk adımda ekranı kapatır, çekilen kartlar durur. */
  function geri() {
    const { ekran, kisiler } = taslak;
    const adsiz = kisiler.every((k) => !kisiAdi(k));
    if (ekran?.tur === 'iletisim') degistir({ ekran: { tur: 'kim' } });
    else if (ekran && !(ekran.tur === 'kim' && adsiz)) degistir({ ekran: undefined });
    else if (adimlar[sira - 1]) gec(adimlar[sira - 1] ?? 'telefon');
    else kapat();
  }

  function kapat() {
    if (geriVar) history.back();
    else void gezin({ to: '/crm/adaylar' });
  }

  const gorunen = kontrolEkrani(taslak);
  const kartliVar = taslak.adim === 'telefon' && taslak.kisiler.some(kartliMi);
  const firma = ortakFirma(taslak.kart, taslak.kisiler);
  const firmaKisisi = taslak.kisiler.find((k) => yazi(k.alanlar.kurum_adi)) ?? taslak.kisiler[0];
  const kaydedilmeyen =
    taslak.adim === 'telefon' || taslak.adim === 'kartvizit' ? taslak.kisiler : [];
  // Kişi zaten kayıtlıydı ve yazılan bilgi değişmedi. Kullanıcı görene kadar söylenir.
  const yazilmayan = saha.isler.filter((i) => i.yazilmayan);
  const digerleri: SahaIsi[] = gitmeyenler(saha).filter((i) => i.musteri !== taslak.musteri);

  return {
    taslak,
    kayit,
    isler,
    adayIsi,
    kartHatasi,
    digerleri,
    yazilmayan,
    musteriler: saha.musteriler,
    secenek: secenek.data,
    secenekHatasi: secenek.isError ? () => void secenek.refetch() : null,
    iletisim,
    kayitlilar: {
      araniyor: aranan !== null && kayitlilar.isPending && kayitlilar.fetchStatus !== 'paused',
      denetlenemedi:
        aranan !== null &&
        (kayitlilar.isError || (kayitlilar.isPending && kayitlilar.fetchStatus === 'paused')),
      /** Süren aramanın sonucunu bekler. Arama başarısızsa boş liste döner. */
      bekle: async () => (await kayitlilar.refetch({ cancelRefetch: false })).data ?? [],
      // Kişi kaydettiği müşterinin numarasına geri döndüyse kendi kaydı benzer sayılmaz.
      liste: (aranan ? (kayitlilar.data ?? []) : []).filter(
        (k) => taslak.mevcut || k.kayit_kodu !== kayit?.kod,
      ),
    },
    benzerler,
    kaydediliyor,
    adimNo: sira + 1,
    adimSayisi: adimlar.length,
    geri: taslak.adim === 'ozet' ? null : geri,
    randevuOlur: adimlar.includes('randevu'),
    ekran: gorunen,
    /** Görünen ekranın adı. Ad değişince odak yeni ekranın başlığına gelir. */
    odakEkrani:
      taslak.adim === 'kartvizit'
        ? gorunen.tur
        : (taslak.ekran?.tur ?? (kartliVar ? 'kartli' : '')),
    cekim,
    firma,
    /** Firma karttan okunduysa alanın altında yazar. Kişi değiştirince işaret kalkar. */
    firmaIsareti: firmaKisisi
      ? alanIsareti({ ...firmaKisisi, alanlar: { kurum_adi: firma } }, 'kurum_adi')
      : null,
    /** Müşteri sunucuda açıldı. Kart fotoğrafı artık yalnız kaydın kendi sayfasında silinir. */
    kilitli: Boolean(kayit?.kod),
    /** Sunucuya giden öteki kişiler. Bilgileri kaydın kendi sayfasında değişir. */
    kaydedilenler: new Set(Object.keys(kayit?.kisiler ?? {}).filter((k) => k !== taslak.ana)),
    /** Daha kaydedilmeyen kartların sayısı. Yeni müşteriye başlamadan önce sorulur. */
    kaydedilmeyenKart:
      (kayit?.kod ? 0 : kaydedilmeyen.filter(kartliMi).length) +
      (taslak.sirada ?? []).flatMap((f) => f.kisiler).length,
    /** Kaydedilmemiş yazı ya da not var. Yeni müşteriye başlamadan önce sorulur. */
    yaziVar: taslaktaYaziVar(taslak),
    anaAdi: kisiAdi(taslak.kisiler.find((k) => k.kimlik === taslak.ana)) || (kayit?.ad ?? ''),
    /** Taslağın son hâli. Bekleyen bir işin sonunda okunur. */
    guncel: () => sahaDurumu().taslak ?? ilk,
    degistir,
    guncelle,
    kisiyiYaz,
    ekranAc: (ekran?: KontrolEkrani) => degistir({ ekran }),
    soruyuCevapla: (soru: KartSorusu, ayni: boolean) =>
      guncelle(({ kisiler, cevaplar = [] }) => {
        const { cevap, kisiler: yeni } = soruyuCevapla(kisiler, soru, ayni, kimlikUret());
        return { kisiler: yeni, cevaplar: [...cevaplar, cevap].filter(Boolean) };
      }),
    firmalariAyir,
    kisiyiSec,
    gec,
    yeniMusteri,
    siradaki: () => {
      setBenzerler([]);
      siradakiniAc();
    },
    kayitlaSurdur,
    kartviziteGec,
    kaydet,
    notEkle,
    notlariBitir,
    kapat,
    kaydiAc: () => {
      if (!kayit?.kod) return;
      const yol = kayit.tur === 'kisi' ? 'kisiler' : 'adaylar';
      void gezin({ to: `/crm/${yol}/${kayit.kod}` });
    },
  };
}

export type HizliKayitModeli = ReturnType<typeof useHizliKayit>;
