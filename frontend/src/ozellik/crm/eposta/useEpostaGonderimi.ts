/**
 * E-posta gönderim sayfasının ViewModel kancası.
 *
 * Alıcıyı, hazır metni, eki ve teklif belgesini sunucu hazırlar. Kullanıcı metni şablonun üstünde değiştirir.
 * Metin değişince taslak, imza değişince kullanıcının imzası kendiliğinden kaydedilir.
 * Gönderimden önce bekleyen değişiklik kaydedilir. Böylece müşteriye giden e-posta ekrandakiyle aynıdır.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import type { Gonderim } from '../ortak/gonderim/useGonderimSonucu';
import { gecerliKodMu, hataMesaji, type SayfaDurumu } from '../ortak/model';
import {
  epostaOnizlemeSorgusu,
  epostaTaslagiKaydet,
  useEpostaGonder,
  useEpostaImzaKaydet,
  useEpostaOnizlemeSorgusu,
  useEpostaSecenekleriSorgusu,
  useEpostaTaslagiSorgusu,
  useTeklifSorgusu,
  type EpostaIstegi,
  type EpostaOnizleme,
  type EpostaTaslagi,
  type FormVerisi,
} from '../sorgular';
import { useOtomatikKayit, type KayitDurumu } from './useOtomatikKayit';

export interface EpostaHedefi {
  tur: 'tanitim' | 'teklif' | 'kisa';
  kayitTuru: 'aday' | 'firsat';
  kayitKodu: string;
  teklifKodu?: string;
}

const BOS_TASLAK: EpostaTaslagi = { alanlar: {}, metinler: {} };
const IMZA = 'imza:';
/** Kısa e-postanın düz metninin anahtarı. Metin şablonun üstünde değil yazı alanında yazılır. */
export const KISA_METIN = 'kisa:govde';
const TAM_ADRES = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Boş metni, boş listeyi ve tanımsız değeri atar. Sunucu boş alanı hazır değerle doldurur. */
function sade(alanlar: FormVerisi): FormVerisi {
  return Object.fromEntries(
    Object.entries(alanlar).filter(([, deger]) => {
      if (deger === undefined || deger === null || deger === false) return false;
      if (typeof deger === 'string') return deger.trim() !== '';
      return !Array.isArray(deger) || deger.length > 0;
    }),
  );
}

const ozelImzaVar = (metinler: EpostaTaslagi['metinler'] = {}) =>
  Object.keys(metinler).some((ad) => ad.startsWith(IMZA));

/** İki kaydın ortak durumu. Hata her şeyden önce gelir, sonra süren kayıt. */
function ortakDurum(...durumlar: KayitDurumu[]): KayitDurumu {
  const sira: KayitDurumu[] = ['hata', 'kaydediliyor', 'kaydedildi'];
  return sira.find((d) => durumlar.includes(d)) ?? 'bos';
}

/**
 * @param hedef E-postanın bağlı olduğu kayıt. Henüz bilinmiyorsa `null`.
 * @param gecerli Adresteki kod geçerli biçimdeyse doğrudur.
 */
export function useEpostaGonderimi(hedef: EpostaHedefi | null, gecerli: boolean) {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const secenekler = useEpostaSecenekleriSorgusu();
  const gonderme = useEpostaGonder();
  const imzaKaydetme = useEpostaImzaKaydet();
  /** Sıraya alınan e-posta. Metin artık değişmez. Gerçek sonucu `GonderimSonucu` izler. */
  const [gonderim, setGonderim] = useState<Gonderim | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const anahtar = useRef<string | null>(null);

  const istekHedefi = useMemo(
    () =>
      hedef && gecerli
        ? {
            tur: hedef.tur,
            kayit_turu: hedef.kayitTuru,
            kayit_kodu: hedef.kayitKodu,
            ...(hedef.teklifKodu ? { teklif_kodu: hedef.teklifKodu } : {}),
          }
        : null,
    [hedef, gecerli],
  );
  const taslakSorgusu = useEpostaTaslagiSorgusu(istekHedefi);

  // `icerik` ekrandaki son hâldir. `kararli` kaydedilen ve önizlemesi istenen hâldir.
  const [icerik, setIcerik] = useState<EpostaTaslagi | null>(null);
  const [kararli, setKararli] = useState<EpostaTaslagi | null>(null);
  const son = useRef<EpostaTaslagi>(BOS_TASLAK);
  const [geriAlinacak, setGeriAlinacak] = useState<EpostaTaslagi['metinler'] | null>(null);
  if (icerik === null && taslakSorgusu.data) {
    setIcerik(taslakSorgusu.data);
    setKararli(taslakSorgusu.data);
  }
  // Taslak okunamazsa sayfa açılmaz. Açılsaydı ilk harf kayıtlı taslağın üstüne yazılırdı.
  const taslakHatasi = icerik === null ? taslakSorgusu.error : null;
  // Bu sayı artınca şablon yeniden çizilir. Sunucunun belgesi aynı kalsa da ekrandaki yazı değişmiş olabilir.
  const [belgeSurumu, setBelgeSurumu] = useState(0);

  const ilkKitle = secenekler.data?.kitleler[0]?.kod;
  // Projenin hazır metni yoksa kitle listesi boş gelir. İstek yine gider ve sunucu nedenini söyler.
  const seceneklerGeldi = secenekler.data !== undefined;
  const istekKur = (deger: EpostaTaslagi): EpostaIstegi | null => {
    if (!istekHedefi || (istekHedefi.tur === 'tanitim' && !seceneklerGeldi)) return null;
    const alanlar =
      istekHedefi.tur === 'tanitim' && ilkKitle
        ? { kitle: ilkKitle, ...deger.alanlar }
        : deger.alanlar;
    return { ...istekHedefi, ...deger, alanlar };
  };
  const istek = kararli ? istekKur(kararli) : null;
  const onizlemeSorgusu = useEpostaOnizlemeSorgusu(istek);
  const ilkHata = taslakHatasi ?? onizlemeSorgusu.error;
  const sorguHatasi = ilkHata instanceof ApiHatasi ? ilkHata : null;
  // Sunucu bir metni reddederse son önizleme kalır. Kaybolsaydı kullanıcı metni düzeltemezdi.
  const [onizleme, setOnizleme] = useState<EpostaOnizleme | null>(null);
  const yeniOnizleme = onizlemeSorgusu.isError ? null : (onizlemeSorgusu.data ?? null);
  if (yeniOnizleme && yeniOnizleme !== onizleme) setOnizleme(yeniOnizleme);

  const taslakKaydi = useOtomatikKayit<EpostaTaslagi>(async (deger) => {
    setKararli(deger);
    if (istekHedefi) await epostaTaslagiKaydet({ ...istekHedefi, ...deger });
  });
  const imzaDegisen = useRef<Record<string, string>>({});
  const imzaKaydi = useOtomatikKayit<Record<string, string>>(async (alanlar) => {
    await imzaKaydetme.mutateAsync(alanlar);
    // Kaydedilen alan bir daha gönderilmez. Kayıt sürerken yazılan alan beklemede kalır.
    if (imzaDegisen.current === alanlar) imzaDegisen.current = {};
  });
  // Seçim yapılmadıysa taslak söyler. Taslakta özel imza varsa imza yalnız bu e-postadadır.
  const [imzaSecimi, setImzaSecimi] = useState<boolean | null>(null);
  // Teklif belgesi hesabın imzasını taşır. Bu yüzden teklifte bu seçim yoktur.
  const ozelImzaOlur = hedef?.tur !== 'teklif';
  const imzaBuEpostada = ozelImzaOlur && (imzaSecimi ?? ozelImzaVar(icerik?.metinler));
  const yarimAdres = useRef<string | null>(null);
  const kayitDurumu = ortakDurum(taslakKaydi.durum, imzaKaydi.durum);
  const kayitHatasi = taslakKaydi.hata ?? imzaKaydi.hata;

  function icerikYaz(yeni: EpostaTaslagi) {
    son.current = yeni;
    setIcerik(yeni);
    setHata(null);
    taslakKaydi.degisti(yeni);
  }

  /** Şablondaki bir metin değişti. Boş metin hazır metne döner. */
  function metinYaz(ad: string, deger: string, bitti = true) {
    if (!icerik || gonderiliyor || gonderim !== null) return;
    if (ad.startsWith(IMZA)) {
      const alan = ad.slice(IMZA.length);
      // Yarım yazılmış adres kaydedilmez. Adres tamamlanınca ya da satırdan çıkılınca kaydedilir.
      if (alan === 'eposta') {
        const yarim = !bitti && deger !== '' && !TAM_ADRES.test(deger);
        yarimAdres.current = yarim ? deger : null;
        if (yarim) return;
      }
      if (imzaBuEpostada) {
        metniTaslagaYaz(ad, deger);
        return;
      }
      setHata(null);
      imzaDegisen.current = { ...imzaDegisen.current, [alan]: deger };
      imzaKaydi.degisti(imzaDegisen.current);
      return;
    }
    metniTaslagaYaz(ad, deger);
  }

  function metniTaslagaYaz(ad: string, deger: string) {
    const onceki = guncelIcerik();
    if ((onceki.metinler[ad] ?? '') === deger.trim()) return;
    const kalan = Object.fromEntries(
      Object.entries(onceki.metinler).filter(([anahtar]) => anahtar !== ad),
    );
    setGeriAlinacak(null);
    icerikYaz({ ...onceki, metinler: deger.trim() ? { ...kalan, [ad]: deger } : kalan });
  }

  /** İmza değişikliği yalnız bu e-postada mı kalsın? Kapatınca kayıtlı imza geri gelir. */
  function imzaKapsamiSec(yalnizBuEposta: boolean) {
    if (!icerik || gonderiliyor || gonderim !== null) return;
    setImzaSecimi(yalnizBuEposta);
    const onceki = guncelIcerik();
    if (yalnizBuEposta || !ozelImzaVar(onceki.metinler)) return;
    const metinler = Object.fromEntries(
      Object.entries(onceki.metinler).filter(([ad]) => !ad.startsWith(IMZA)),
    );
    icerikYaz({ ...onceki, metinler });
    yenidenCiz();
    void taslakKaydi.bosalt();
  }

  /** Aynı anda gelen iki değişiklik birbirini ezmesin diye son hâl saklanır. */
  function guncelIcerik(): EpostaTaslagi {
    return son.current === BOS_TASLAK ? (icerik ?? BOS_TASLAK) : son.current;
  }

  /** CC ya da BCC satırı. Kullanıcı adresleri virgül, boşluk ya da yeni satırla ayırır. */
  function adresYaz(satir: 'cc' | 'bcc', yazi: string) {
    if (!icerik || gonderiliyor || gonderim !== null) return;
    const adresler = yazi.split(/[\s,;]+/).filter(Boolean);
    const onceki = guncelIcerik();
    if ((onceki[satir] ?? []).join(' ') === adresler.join(' ')) return;
    icerikYaz({ ...onceki, [satir]: adresler });
  }

  function dosyaSec(kod: string, secili: boolean) {
    if (!icerik || gonderiliyor || gonderim !== null) return;
    const onceki = guncelIcerik();
    const kalan = (onceki.ekler ?? []).filter((ek) => ek !== kod);
    icerikYaz({ ...onceki, ekler: secili ? [...kalan, kod] : kalan });
  }

  /** Adayın randevu bağlantısı e-postada olsun mu? Adresi önizlemede sunucu yazar. */
  function randevuSec(eklensin: boolean) {
    if (!icerik || gonderiliyor || gonderim !== null) return;
    const { randevu_baglantisi: onceki, ...kalan } = guncelIcerik();
    if (onceki === true && eklensin) {
      // Eski bağlantı iptal edilmişti ve yenisi oluştu. Seçim aynıdır, önizleme yenilenir.
      void onizlemeSorgusu.refetch();
      return;
    }
    icerikYaz(eklensin ? { ...kalan, randevu_baglantisi: true } : kalan);
    yenidenCiz();
    void taslakKaydi.bosalt();
  }

  /** Kitle, kart, ürün ve görüşme seçimi. Sunucu seçimi reddederse seçim kaydedilmez. */
  async function secenekYaz(alanlar: FormVerisi) {
    const yeni = { ...guncelIcerik(), alanlar: sade(alanlar) };
    const deneme = istekKur(yeni);
    if (deneme) await istemci.fetchQuery(epostaOnizlemeSorgusu(deneme));
    icerikYaz(yeni);
    await taslakKaydi.bosalt();
  }

  /** Şablon kaydedilmiş son hâliyle yeniden çizilir. Sunucunun reddettiği imza da bırakılır. */
  function yenidenCiz() {
    if (imzaKaydi.durum === 'hata') {
      imzaDegisen.current = {};
      imzaKaydi.vazgec();
    }
    setBelgeSurumu((n) => n + 1);
  }

  function hazirMetneDon() {
    const onceki = guncelIcerik();
    setGeriAlinacak(onceki.metinler);
    icerikYaz({ ...onceki, metinler: {} });
    yenidenCiz();
    void taslakKaydi.bosalt();
  }

  function metinleriGeriGetir() {
    if (!geriAlinacak) return;
    icerikYaz({ ...guncelIcerik(), metinler: geriAlinacak });
    setGeriAlinacak(null);
    yenidenCiz();
    void taslakKaydi.bosalt();
  }

  let durum: SayfaDurumu = 'yukleniyor';
  if (!gecerli || sorguHatasi?.durum === 404) durum = 'bulunamadi';
  else if (sorguHatasi?.durum === 403) durum = 'yasak';
  else if (onizleme || (sorguHatasi && !taslakHatasi)) durum = 'hazir';
  else if (taslakHatasi || onizlemeSorgusu.isError || secenekler.isError) durum = 'hata';

  function tekrarDene() {
    if (taslakHatasi) void taslakSorgusu.refetch();
    else void onizlemeSorgusu.refetch();
    if (secenekler.isError) void secenekler.refetch();
  }

  async function gonder() {
    if (gonderiliyor || gonderim !== null || !icerik) return;
    if (yarimAdres.current !== null) metinYaz('imza:eposta', yarimAdres.current);
    setHata(null);
    setGonderiliyor(true);
    try {
      const kayitlar = await Promise.all([taslakKaydi.bosalt(), imzaKaydi.bosalt()]);
      if (kayitlar.includes(false)) {
        setHata(t('crm:eposta.kayit.gonderilmedi'));
        return;
      }
      const sonIstek = istekKur(guncelIcerik());
      if (!sonIstek) return;
      // Ekranda duran önizleme günceldir. Yalnız son saniyede değişen metnin önizlemesi yeniden istenir.
      await istemci.fetchQuery({ ...epostaOnizlemeSorgusu(sonIstek), staleTime: Infinity });
      anahtar.current ??= globalThis.crypto.randomUUID();
      const yanit = await gonderme.mutateAsync({
        // Alıcı ya da teklif kullanıcı bakarken değiştiyse sunucu e-postayı göndermez.
        istek: { ...sonIstek, kaynak_izi: onizleme?.kaynak_izi },
        anahtar: anahtar.current,
      });
      setGonderim(yanit);
    } catch (h) {
      // Önceki hâl gitti ve kullanıcı bunu okudu. Yeniden gönderirse yeni hâl ayrı bir e-postadır.
      if (h instanceof ApiHatasi && h.kod === 'onceki-gonderildi') anahtar.current = null;
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    } finally {
      setGonderiliyor(false);
    }
  }

  // Sunucunun önizlemeyi reddettiği durumda sunucunun cümlesi. Örneğin adres yoksa.
  const onizlemeHatasi = onizlemeSorgusu.isError
    ? (hataMesaji(sorguHatasi) ?? t('crm:eposta.onizlemeHatasi'))
    : null;
  // Kaydedilmeyen ya da reddedilen metin ekranda kalır. Son geçerli belge onun yerine geçmez.
  const guncel =
    icerik === kararli &&
    (kayitDurumu === 'bos' || kayitDurumu === 'kaydedildi') &&
    onizlemeSorgusu.isSuccess &&
    !onizlemeSorgusu.isFetching &&
    !onizlemeSorgusu.isPlaceholderData;
  const konuAnahtari = onizleme?.konu_anahtari ?? '';
  return {
    hedef,
    durum,
    hataMesaji: hataMesaji(ilkHata),
    tekrarDene,
    /** Teklif e-postasında seçenek yoktur. İçeriği teklif belirler. */
    secenekVar: hedef?.tur === 'tanitim' && ilkKitle !== undefined,
    /** Seçenekler formunun ilk değeri. Seçim yapılmadıysa ilk kitle seçilidir. */
    secenekler: { ...(ilkKitle ? { kitle: ilkKitle } : {}), ...icerik?.alanlar } as FormVerisi,
    secenekYaz,
    hazir: secenekler.data?.gonderim_hazir ?? true,
    hazirCumlesi: secenekler.data?.gonderim_cumlesi ?? '',
    onizleme,
    onizlemeHatasi,
    /** Önizleme ekrandaki son metinle aynı mı? Değilse yenisi yoldadır. */
    onizlemeGuncel: guncel,
    belgeSurumu,
    konu: icerik?.metinler[konuAnahtari] ?? onizleme?.konu ?? '',
    konuAnahtari,
    kisaMetin: icerik?.metinler[KISA_METIN] ?? '',
    cc: icerik?.cc ?? [],
    bcc: icerik?.bcc ?? [],
    adresYaz,
    ekler: icerik?.ekler ?? [],
    dosyaSec,
    /** Randevu bağlantısı e-postada var mı? İptal edilen bağlantı e-postada yoktur. */
    randevuVar: icerik?.randevu_baglantisi === true && Boolean(onizleme?.randevu_baglantisi),
    randevuSec,
    metinYaz,
    ozelImzaOlur,
    imzaBuEpostada,
    imzaKapsamiSec,
    metinDegisti: icerik !== null && Object.keys(icerik.metinler).length > 0,
    hazirMetneDon,
    geriGetirilebilir: geriAlinacak !== null,
    metinleriGeriGetir,
    kayit: {
      durum: kayitDurumu,
      hata: kayitHatasi ? (hataMesaji(kayitHatasi) ?? t('crm:eposta.kayit.baglanti')) : null,
      yenidenDene: () => {
        void taslakKaydi.bosalt();
        void imzaKaydi.bosalt();
      },
    },
    /** Göndermeden önce okunan kısa özet: alıcı, marka, konu, kopyalar, dosyalar ve yanıt adresi. */
    ozet: onizleme
      ? {
          alici: t('crm:eposta.ozet.alici', {
            ad: onizleme.alici_adi,
            adres: onizleme.alici_adresi,
          }),
          marka: onizleme.marka,
          konu: icerik?.metinler[konuAnahtari] ?? onizleme.konu,
          cc: icerik?.cc ?? [],
          bcc: icerik?.bcc ?? [],
          dosyalar: onizleme.ekler.map((ek) => ek.ad),
          yanit: onizleme.yanit_adresi,
        }
      : null,
    aliciCumlesi: onizleme
      ? t('crm:eposta.alici', { ad: onizleme.alici_adi, adres: onizleme.alici_adresi })
      : '',
    gonderenCumlesi: onizleme ? t('crm:eposta.gonderen', { gonderen: onizleme.gonderen }) : '',
    yanitCumlesi: onizleme ? t('crm:eposta.yanit', { adres: onizleme.yanit_adresi }) : '',
    gonder,
    bekliyor: gonderiliyor,
    /** E-posta sıraya alındı. Bu, e-postanın gittiği anlamına gelmez. */
    kilitli: gonderim !== null,
    gonderim,
    // Önizleme aynı cümleyi zaten gösteriyorsa ikinci kez yazılmaz.
    hata: hata === onizlemeHatasi ? null : hata,
  };
}

export type EpostaGonderimModeli = ReturnType<typeof useEpostaGonderimi>;

/**
 * E-posta sayfasının adresinden hedefi çıkarır ve gönderim modelini kurar.
 * Teklif adresinde önce teklif okunur. Çünkü e-posta teklifin fırsatına bağlanır.
 */
export function useEpostaSayfasi(adresKimligi: string, kod: string) {
  const gecerli = gecerliKodMu(kod);
  const teklifMi = adresKimligi === 'crm-eposta-teklif';
  const adayMi = adresKimligi === 'crm-eposta-aday';
  const teklif = useTeklifSorgusu(teklifMi && gecerli ? kod : '');
  const firsatKodu = teklif.data?.firsat_kodu;
  const hedef = useMemo<EpostaHedefi | null>(() => {
    if (!gecerli) return null;
    if (!teklifMi) {
      return { tur: 'tanitim', kayitTuru: adayMi ? 'aday' : 'firsat', kayitKodu: kod };
    }
    return firsatKodu
      ? { tur: 'teklif', kayitTuru: 'firsat', kayitKodu: firsatKodu, teklifKodu: kod }
      : null;
  }, [gecerli, teklifMi, adayMi, kod, firsatKodu]);
  const model = useEpostaGonderimi(hedef, gecerli && !(teklifMi && teklif.isError));
  // Kısa e-postanın kendi taslağı vardır. Kullanıcı bölümü ilk açınca okunur ve sonra açık kalır.
  // Böylece bölüm değiştirince yazılan metin kaybolmaz.
  const [kisaIstendi, setKisaIstendi] = useState(false);
  const kisaHedef = useMemo<EpostaHedefi | null>(
    () => (kisaIstendi && hedef && !teklifMi ? { ...hedef, tur: 'kisa' } : null),
    [kisaIstendi, hedef, teklifMi],
  );
  const kisa = useEpostaGonderimi(kisaHedef, gecerli);
  let geriTuru: 'aday' | 'firsat' | 'teklif' = 'firsat';
  if (teklifMi) geriTuru = 'teklif';
  else if (adayMi) geriTuru = 'aday';
  const geriAdresleri = {
    aday: `/crm/adaylar/${kod}`,
    firsat: `/crm/firsatlar/${kod}`,
    teklif: `/crm/teklifler/${kod}`,
  };
  return {
    model,
    /** Teklif sayfasında kısa e-posta yoktur. Teklif her zaman belgesiyle gider. */
    kisaVar: !teklifMi,
    kisa,
    kisayiAc: () => setKisaIstendi(true),
    geriTuru,
    geriAdresi: geriAdresleri[geriTuru],
  };
}
