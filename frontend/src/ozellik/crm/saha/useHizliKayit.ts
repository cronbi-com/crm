import { useNavigate, useRouter, useCanGoBack } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import {
  gitmeyenler,
  isDegistir,
  isEkle,
  isleriGonder,
  isSil,
  isSonucu,
  musteriYaz,
  sahaDurumu,
  taslakYaz,
  useSaha,
  yeniTaslak,
  type Adim,
  type Alanlar,
  type IsHatasi,
  type SahaIsi,
  type Taslak,
} from '@/baglanti/saha';
import { ayir, rakamlar, telefonSorunu } from '@/katalog/TelefonGirisi';
import { useMukerrerDenetimi, type MukerrerKaydi } from '../sorgular';
import { useHizliKayitSecenekleri, useKayitliMusteriler } from './sorgular';

const YENI_ADIMLARI: readonly Adim[] = ['telefon', 'kartvizit', 'not', 'randevu'];
const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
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

  // Özet ekranı kapanınca biten kaydın bilgisi silinir. Yarım kayıt durur.
  useEffect(
    () => () => {
      const son = sahaDurumu().taslak;
      if (son) taslakYaz(son.adim === 'ozet' ? null : { ...son, yarim: true });
    },
    [],
  );

  function degistir(degisim: Partial<Taslak>) {
    taslakYaz({ ...(sahaDurumu().taslak ?? ilk), ...degisim });
  }

  function gec(adim: Adim, ek: Partial<Taslak> = {}) {
    setBenzerler([]);
    degistir({ ...ek, adim, yarim: false });
  }

  function yeniMusteri() {
    setBenzerler([]);
    setIlk(yeniTaslak());
    taslakYaz(null);
  }

  /** Çekilen kartvizit kişinin seçtiği kayda gider. Reddedilen yeni kayıt sıradan çıkar. */
  function kartiTasi(eski: Taslak, musteri: string) {
    const eskiIsler = sahaDurumu().isler.filter((i) => i.musteri === eski.musteri);
    const reddedilen = eskiIsler.find((i) => i.govde.tur === 'aday' && i.durum === 'hata');
    if (reddedilen) {
      isSil(reddedilen.kimlik);
      for (const i of eskiIsler)
        if (i.govde.tur === 'foto') isDegistir(i.kimlik, { musteri, durum: 'bekliyor' });
    }
    if (eski.foto) {
      isEkle(musteri, { tur: 'foto', ...eski.foto });
      degistir({ foto: null, fotoEklendi: true });
    }
    void isleriGonder();
  }

  /** Var olan müşteriye not ve randevu yazılır. Kartvizit sorulmaz. */
  function kayitlaSurdur(k: MukerrerKaydi) {
    const ayni = kayit?.kod === k.kayit_kodu;
    const musteri = ayni ? taslak.musteri : yeniTaslak().musteri;
    const eski = sahaDurumu().taslak ?? ilk;
    taslakYaz({ ...eski, musteri, mevcut: true, adim: 'not', yarim: false });
    musteriYaz(musteri, { tur: k.kayit_turu, kod: k.kayit_kodu, ad: k.ad });
    if (!ayni) kartiTasi(eski, musteri);
    setBenzerler([]);
  }

  function kartviziteGec(mukerrerOnayi: boolean) {
    // Kişi önce kayıtlı müşteriyi seçip sonra döndüyse yeni müşteri ayrı bir kayıttır.
    gec('kartvizit', {
      mukerrerOnayi: mukerrerOnayi || taslak.mukerrerOnayi,
      ...(taslak.mevcut ? { mevcut: false, musteri: yeniTaslak().musteri } : {}),
    });
  }

  function alanlariKur(): Alanlar {
    const { iletisim: ana, telefon, eposta, kart } = sahaDurumu().taslak ?? ilk;
    const hazir = {
      kaynak: secenek.data?.kaynak,
      ...(secenek.data?.sahip_kodu ? { sahip_kodu: secenek.data.sahip_kodu } : {}),
    };
    const anaAlan = ana === 'telefon' ? { telefon } : { eposta };
    return doluAlanlar({ ...hazir, ...doluAlanlar(kart), ...anaAlan });
  }

  /** Kartviziti sıraya koyar. Aynı müşteri ikinci kez kaydedilmez, bilgisi değişir. */
  function kartiSirayaKoy(alanlar: Alanlar, mukerrer_onayi: boolean): string | null {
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
      return eski.kimlik;
    }
    const kimlik = isEkle(musteri, govde);
    musteriYaz(musteri, { tur: 'aday', kod: null, ad });
    return kimlik;
  }

  async function kartiKaydet(yineDe = false) {
    if (kaydediliyor) return;
    setBenzerler([]);
    setKaydediliyor(true);
    try {
      const t = sahaDurumu().taslak ?? ilk;
      const alanlar = alanlariKur();
      const kimlik = kartiSirayaKoy(alanlar, yineDe || t.mukerrerOnayi);
      if (yineDe) degistir({ mukerrerOnayi: true });
      if (t.foto) {
        isEkle(t.musteri, { tur: 'foto', ...t.foto });
        degistir({ foto: null, fotoEklendi: true });
      }
      const sonuc = kimlik ? await isSonucu(kimlik, KAYIT_BEKLEME_MS) : 'bekliyor';
      if (sonuc === 'bekliyor' || sonuc.durum !== 'hata') {
        gec('not');
        return;
      }
      if (sonuc.hata?.kod === 'mukerrer') {
        setBenzerler(await denetim.mutateAsync({ alanlar }).catch(() => []));
      }
    } finally {
      setKaydediliyor(false);
    }
  }

  function notEkle(metin: string) {
    const temiz = metin.trim();
    if (!temiz) return;
    isEkle(taslak.musteri, { tur: 'not', metin: temiz });
    void isleriGonder();
  }

  /** Not alanında yazılı duran metin de kaydedilir. Kişi "Ekleyin" demeyi unutabilir. */
  function notlariBitir() {
    const { notMetni } = sahaDurumu().taslak ?? ilk;
    notEkle(notMetni);
    gec(adimlar.includes('randevu') ? 'randevu' : 'ozet', { notMetni: '' });
  }

  function kapat() {
    if (geriVar) history.back();
    else void gezin({ to: '/crm/adaylar' });
  }

  const digerleri: SahaIsi[] = gitmeyenler(saha).filter((i) => i.musteri !== taslak.musteri);

  return {
    taslak,
    kayit,
    isler,
    adayIsi,
    kartHatasi,
    digerleri,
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
    oncekiAdim: taslak.adim === 'ozet' ? undefined : adimlar[sira - 1],
    sonNot: !adimlar.includes('randevu'),
    /** Taslağın son hâli. Bekleyen bir işin sonunda okunur. */
    guncel: () => sahaDurumu().taslak ?? ilk,
    degistir,
    gec,
    yeniMusteri,
    kayitlaSurdur,
    kartviziteGec,
    kartiKaydet,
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
