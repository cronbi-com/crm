import { useQuery } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { keepPreviousData } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN, sorguAnahtari } from '@/baglanti/api';
import {
  oneriKipi,
  type AsistanBaglami,
  type AsistanGeriBildirimi,
  type AsistanKayitSonucu,
  useAsistanKonusmalari,
  useAsistanPortu,
  useAsistanSohbeti,
  type AsistanAsamasi,
  type AsistanKipi,
  type KipliOneri,
  type KipliSoru,
} from '@/baglanti/asistan';
import { hakedisGorurMu, useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { gecerliAyMi } from '@/uygulama/bicim';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { useAsistanBaglami } from '@/uygulama/hooks/useAsistanBaglami';
import { useKapsam } from '@/uygulama/hooks/useKapsam';
import { baglamKur, ekranBaglami, GENEL_EKRAN, kapsamCipleri, type KapsamTuru } from './kapsam';
import {
  crmKayitlariBul,
  kayitAdiOlabilir,
  useSonBakilanKayitlar,
  type CrmKayitTuru,
} from './crmKayitlari';
import { konusmaDeposu, useKonusmaDeposu, type Mesaj, type NiyetKipi } from './konusmaDeposu';
import { sayfalariAra, type SayfaSonucu } from './sayfaArama';

export interface KipSecenegi {
  deger: NiyetKipi;
  etiket: string;
}

export interface CipGorunumu {
  tur: KapsamTuru;
  etiket: string;
  acik: boolean;
}

export interface KonusmaOgesi {
  kimlik: string;
  baslik: string;
}

/** Soruyla gönderilen ek bağlam. Örneğin ekrandaki "Asistana sorun" düğmesinin kaydı. */
export interface SoruEki {
  nesne?: { tur: string; kimlik: string };
}

/** Yazarken kayıt aramasının en kısa metni. Sunucu da aynı sınırı uygular. */
const ARAMA_EN_AZ = 2;
/** Yazma durunca arama bu kadar sonra gider (milisaniye). Hareket süresi değildir. */
const ARAMA_GECIKMESI = 250;
/** Soru alanının altındaki kayıt sayısı. Liste konuşmayı aşağı itmesin diye kısadır. */
const YAZILAN_KAYIT_SAYISI = 4;
/** "Ara" kipinde kutu boşken görünen son bakılan kayıt sayısı. */
const SON_BAKILAN_SAYISI = 8;

export interface NiyetYuzeyiModeli {
  kip: NiyetKipi;
  kipler: KipSecenegi[];
  kipSec: (kip: NiyetKipi) => void;
  kipAciklamasi: string;
  yerTutucu: string;
  cipler: CipGorunumu[];
  cipDegistir: (tur: KapsamTuru) => void;
  metin: string;
  metinDegistir: (metin: string) => void;
  gonder: (metin?: string, ek?: SoruEki) => Promise<void>;
  aramaSonuclari: SayfaSonucu[] | null;
  /** "Ara" kipinde gönderilen metnin kayıt sonuçları. Arama yoksa `null` olur. */
  aramaKayitlari: AsistanKayitSonucu[] | null;
  /** Yazarken bulunan kayıtlar. Liste alanın altında açılır. */
  kayitOnerileri: AsistanKayitSonucu[];
  kayitListesiAcik: boolean;
  kayitListesiAyarla: (acik: boolean) => void;
  /** "Ara" dışındaki kiplerde yazılan kısa metne uyan kayıtlar. Alanın altında bağlantı olarak durur. */
  yazilanKayitlar: AsistanKayitSonucu[];
  /** Kutu boşken görünen, kullanıcının son açtığı kayıtlar. */
  sonBakilanlar: AsistanKayitSonucu[];
  /** Aranan kayıt türü. `null` bütün türlerdir. Yalnız "Ara" kipinde seçilir. */
  kayitTuru: CrmKayitTuru | null;
  kayitTuruSec: (tur: CrmKayitTuru | null) => void;
  /** Kullanıcı müşteri kayıtlarını görebiliyorsa ve "Ara" kipindeyse doğrudur. */
  kayitTuruSecilir: boolean;
  /** "Ara" kipinde gönderilen metin. */
  aramaSorgusu: string | null;
  /** Kayıt araması bu bağlantıda var mı? */
  kayitAramasiVar: boolean;
  /** Geri bildirimi gönderir. Bağlantı noktası desteklemiyorsa `null` olur. */
  geriBildirim: ((bildirim: AsistanGeriBildirimi) => Promise<void>) | null;
  oneriler: KipliOneri[];
  /** Öneri yanıtı geldiyse ya da gelemediyse doğrudur. Panelin boyu bundan sonra kendiliğinden uzamaz. */
  onerilerYerlesti: boolean;
  /** Öneriler ve son açılan kayıtlar yerleştiyse doğrudur. Altlarındaki içerik artık aşağı kaymaz. */
  icerikYerlesti: boolean;
  oneriSec: (oneri: KipliOneri) => Promise<void>;
  konusmalar: KonusmaOgesi[];
  aktifKonusma: string;
  konusmaSec: (kimlik: string) => void;
  yeniKonusma: () => void;
  /** Konuşmayı siler. Süren cevap kesilir. */
  konusmaSil: (kimlik: string) => void;
  mesajlar: Mesaj[];
  yukleniyor: boolean;
  /**
   * Süren çalışmanın aşaması. Çalışma yoksa `null` olur.
   * `bilinmiyor` sunucu henüz aşama bildirmedi demektir.
   */
  calismaAsamasi: AsistanAsamasi | 'bilinmiyor' | null;
  /** Süren cevabı durdurur. */
  durdur: () => void;
  ornekVeri: boolean;
}

type Parametreler = Partial<Record<'ay' | 'ortakKodu' | 'adayKodu' | 'firsatKodu', string>>;

/** Açık CRM kaydı. Asistan "bu kayıt" denince onu okur. */
function crmNesnesi(p: Parametreler): { tur: string; kimlik: string } | undefined {
  if (p.adayKodu) return { tur: 'aday', kimlik: p.adayKodu };
  if (p.firsatKodu) return { tur: 'firsat', kimlik: p.firsatKodu };
  return undefined;
}

/**
 * Niyet yüzeyinin ve asistan panelinin görünüm modeli.
 * Konuşma listesi Ant Design X `useXConversations` ile yönetilir ve ortak depoya yazılır.
 * Mesajlar Ant Design X `useXChat` ile yönetilir. İkisi de bağlantı katmanının kancasıdır.
 * Bu yüzden çekmece ve sayfa aynı konuşmayı görür.
 */
export function useNiyetYuzeyi(): NiyetYuzeyiModeli {
  const { t } = useTranslation();
  const depo = useKonusmaDeposu();
  const port = useAsistanPortu();
  const { oturum } = useOturum();
  const { kimlik } = useAktifAdres();
  const { baslik: ekranAdi } = useAdresBasligi(kimlik);
  const { ay: secilenAy } = useKapsam();
  const parametreler = useRouterState({
    select: (d) => (d.matches.at(-1)?.params ?? {}) as Parametreler,
    structuralSharing: true,
  });
  const [kapali, kapaliAyarla] = useState<ReadonlySet<KapsamTuru>>(new Set());
  const [metin, metinYaz] = useState('');
  const [aramaSorgusu, aramaSorgusuAyarla] = useState<string | null>(null);
  const metinDegistir = useCallback((yeni: string) => {
    metinYaz(yeni);
    // Kutu boşalınca eski sonuçlar kalkar. Yerine son açılan kayıtlar gelir.
    if (yeni.trim() === '') aramaSorgusuAyarla(null);
  }, []);

  const [secilenTur, kayitTuruSec] = useState<CrmKayitTuru | null>(null);

  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const oturumAnahtari = oturum
    ? `${oturum.kullanici.eposta}|${oturum.proje}|${oturum.aktifRol}`
    : null;
  useEffect(() => konusmaDeposu.oturumAyarla(oturumAnahtari), [oturumAnahtari]);
  // Depo yeni oturuma geçmeden önceki çizimde eski konuşma gösterilmez.
  const depoBuOturumun = depo.oturum === oturumAnahtari;
  const ay = parametreler.ay && gecerliAyMi(parametreler.ay) ? parametreler.ay : secilenAy;
  const ortakKodu = personel ? (parametreler.ortakKodu ?? null) : (oturum?.ortakKodu ?? null);
  const ekranKimligi = kimlik ?? 'genel';

  // Ekranın bağlamı (sözleşme C2): rotadaki kayıt, adres süzgeçleri ve ekrandaki kayıtlar.
  const ekran = useAsistanBaglami();
  // Düğmede ortağın kodu değil adı yazar. Kod yalnız soruya gider.
  const ortakAdi =
    (personel ? ekran.nesneAdi : oturum?.ortakAdi) ??
    (personel ? t('asistan:niyet.kapsam.seciliOrtak') : t('asistan:niyet.kapsam.kendiOrtak'));
  const ciplerHam = useMemo(
    () => kapsamCipleri({ ekranKimligi, ekranAdi, ay, ortakKodu, ortakAdi }),
    [ekranKimligi, ekranAdi, ay, ortakKodu, ortakAdi],
  );
  const cipler = ciplerHam.map((c): CipGorunumu => {
    const etiketler: Record<KapsamTuru, string> = {
      sayfa: t('asistan:niyet.kapsam.sayfa', { ad: c.ad }),
      ay: t('asistan:niyet.kapsam.ay', { ad: c.ad }),
      ortak: t('asistan:niyet.kapsam.ortak', { ad: c.ad }),
    };
    return { tur: c.tur, etiket: etiketler[c.tur], acik: !kapali.has(c.tur) };
  });

  const rotaNesnesi = useMemo(
    () => ekran.nesne ?? crmNesnesi(parametreler),
    [ekran.nesne, parametreler],
  );
  const onerilerSorgusu = useQuery({
    queryKey: [
      ...sorguAnahtari.asistanOnerileri(ekranKimligi),
      ay,
      rotaNesnesi?.tur ?? null,
      rotaNesnesi?.kimlik ?? null,
      oturumAnahtari,
    ],
    queryFn: () =>
      port.oneriler({ ekranKimligi, ay, ...(rotaNesnesi ? { nesne: rotaNesnesi } : {}) }),
    enabled: oturum !== null,
    staleTime: 5 * 60 * 1000,
  });
  const oneriler = useMemo(
    () => (onerilerSorgusu.data ?? []).map((o) => ({ ...o, kip: oneriKipi(o) })),
    [onerilerSorgusu.data],
  );

  const konusmaYonetimi = useAsistanKonusmalari({ kayit: depo, kaydet: konusmaDeposu.kaydet });
  const konusmaKodu = konusmaYonetimi.aktif;
  // Oturum değişince konuşma listesi bir çizim sonra yenilenir. O ana kadar mesaj gösterilmez.
  const hazir = depoBuOturumun && konusmaKodu === depo.aktif;
  const sohbet = useAsistanSohbeti({
    konusmaKodu,
    oturum: oturumAnahtari,
    hazir,
    durdurulduMetni: t('asistan:niyet.durduruldu'),
    mesajDeposuOku: konusmaYonetimi.mesajDeposuOku,
  });
  const mesajlar = hazir ? sohbet.mesajlar : [];
  // Konuşmanın son çalışması. Sunucu önceki soruyu ve cevabı bundan bulur.
  const oncekiCalisma = mesajlar.findLast((m) => m.cevap?.calismaKodu)?.cevap?.calismaKodu ?? null;
  const { sor: sohbetSor, durdur } = sohbet;
  const { baslikVer } = konusmaYonetimi;

  // Kayıt araması (sözleşme C12). Yazma durunca gider. Eski istek iptal edilir.
  // Müşteri kayıtları önce gelir. Asistanın kendi araması onları bulmaz.
  const portArar = port.kayitAra !== undefined;
  // Asistanın kendi araması ortakları ve kararları bulur. Hakedişi göremeyen rol yalnız CRM'de arar.
  const portAcik = oturum !== null && hakedisGorurMu(oturum.aktifRol);
  const araKipi = depo.kip === 'ara';
  const kayitTuru = araKipi ? secilenTur : null;
  const kayitAra = async (sorgu: string, sinyal: AbortSignal): Promise<AsistanKayitSonucu[]> => {
    // Kullanıcı tür seçtiyse yalnız o türün kayıtları aranır.
    if (kayitTuru) return crmKayitlariBul(sorgu, sinyal, kayitTuru);
    const [musteriKayitlari, otekiler] = await Promise.all([
      crmKayitlariBul(sorgu, sinyal),
      (portAcik ? port.kayitAra?.(sorgu, { sinyal }) : undefined) ?? [],
    ]);
    return [...musteriKayitlari, ...otekiler];
  };
  const [gecikmeliMetin, gecikmeliMetinAyarla] = useState('');
  // Kullanıcı listeyi kapatınca o anki sonuç saklanır. Yeni sonuç gelince liste yeniden açılır.
  const [kapatilanSonuc, kapatilanSonucAyarla] = useState<unknown>(undefined);
  // Öteki kiplerde kısa metin kayıt adı olabilir. O zaman kayıtlar alanın altında bağlantı olur.
  const aranir = portArar && (araKipi || kayitAdiOlabilir(metin));
  useEffect(() => {
    if (!aranir) return undefined;
    const zamanlayici = window.setTimeout(
      () => gecikmeliMetinAyarla(metin.trim()),
      ARAMA_GECIKMESI,
    );
    return () => window.clearTimeout(zamanlayici);
  }, [metin, aranir]);
  const canliKayitlar = useQuery({
    queryKey: ['asistan', 'arama', gecikmeliMetin, kayitTuru, oturumAnahtari],
    queryFn: ({ signal }) => kayitAra(gecikmeliMetin, signal),
    enabled: aranir && gecikmeliMetin.length >= ARAMA_EN_AZ,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
  const yazilanUyuyor = metin.trim().length >= ARAMA_EN_AZ;
  const kayitOnerileri = araKipi && yazilanUyuyor ? (canliKayitlar.data ?? []) : [];
  const yazilanKayitlar =
    !araKipi && aranir && yazilanUyuyor && !canliKayitlar.isPlaceholderData
      ? (canliKayitlar.data ?? []).slice(0, YAZILAN_KAYIT_SAYISI)
      : [];
  const kayitVerisi = canliKayitlar.data;
  const kayitListesiAcik = kayitVerisi !== undefined && kayitVerisi !== kapatilanSonuc;
  const kayitListesiAyarla = useCallback(
    (acik: boolean) => kapatilanSonucAyarla(acik ? undefined : kayitVerisi),
    [kayitVerisi],
  );
  const gonderilenKayitlar = useQuery({
    queryKey: ['asistan', 'arama', aramaSorgusu ?? '', kayitTuru, oturumAnahtari],
    queryFn: ({ signal }) => kayitAra(aramaSorgusu ?? '', signal),
    enabled: araKipi && portArar && (aramaSorgusu ?? '').length >= ARAMA_EN_AZ,
    staleTime: 60 * 1000,
  });
  const aramaKayitlari =
    araKipi && aramaSorgusu !== null && portArar
      ? aramaSorgusu.length < ARAMA_EN_AZ
        ? []
        : (gonderilenKayitlar.data ?? null)
      : null;

  const bakilanlarSorulur = oturum !== null && portArar;
  const bakilanlar = useSonBakilanKayitlar(bakilanlarSorulur);
  const onerilerYerlesti = !onerilerSorgusu.isPending || onerilerSorgusu.failureCount > 0;
  // Kutu boşken son açılan kayıtlar görünür. Süren konuşmanın önüne geçmez.
  const bakilanGorunur =
    metin.trim() === '' && (araKipi ? aramaSorgusu === null : mesajlar.length === 0);
  const sonBakilanlar = bakilanGorunur
    ? (bakilanlar.data ?? [])
        .filter((k) => kayitTuru === null || k.tur === kayitTuru)
        .slice(0, araKipi ? SON_BAKILAN_SAYISI : YAZILAN_KAYIT_SAYISI)
    : [];

  const { ekrandakiAiKayitlari, suzgec } = ekran;
  const sor = useCallback(
    async (soruMetni: string, kip: AsistanKipi, ek?: SoruEki) => {
      baslikVer(konusmaKodu, soruMetni);
      const temel = baglamKur(ciplerHam, kapali);
      // Sayfa kapsamı kapalıysa soru geneldir. O zaman ekranın kayıtları gönderilmez.
      const baglam: AsistanBaglami =
        temel.ekranKimligi === GENEL_EKRAN
          ? temel
          : {
              ...temel,
              ...ekranBaglami({
                kayitlar: ekrandakiAiKayitlari(),
                suzgec,
                nesne: ek?.nesne ?? rotaNesnesi,
              }),
            };
      const soru: KipliSoru = {
        metin: soruMetni,
        kip,
        baglam,
        ...(oncekiCalisma ? { oncekiCalisma } : {}),
      };
      await sohbetSor(soru);
    },
    [
      baslikVer,
      konusmaKodu,
      sohbetSor,
      ciplerHam,
      kapali,
      ekrandakiAiKayitlari,
      suzgec,
      rotaNesnesi,
      oncekiCalisma,
    ],
  );

  const gonder = useCallback(
    async (girdi?: string, ek?: SoruEki) => {
      const soruMetni = (girdi ?? metin).trim();
      if (!soruMetni) return;
      const kip = konusmaDeposu.durum().kip;
      if (kip === 'ara' && girdi === undefined) {
        aramaSorgusuAyarla(soruMetni);
        kayitListesiAyarla(false);
        return;
      }
      // Ekrandan gelen soru "Ara" kipinde de sorulur. Kip "Sor" olur.
      const soruKipi = kip === 'ara' ? 'sor' : kip;
      if (kip === 'ara') konusmaDeposu.kipSec('sor');
      if (girdi === undefined) metinDegistir('');
      await sor(soruMetni, soruKipi, ek);
    },
    [metin, metinDegistir, sor, kayitListesiAyarla],
  );

  const oneriSec = useCallback(
    async (oneri: KipliOneri) => {
      const kip = oneri.kip ?? 'sor';
      konusmaDeposu.kipSec(kip);
      await sor(oneri.metin, kip);
    },
    [sor],
  );

  const aramaSonuclari = useMemo(
    () =>
      depo.kip === 'ara' && aramaSorgusu !== null && kayitTuru === null
        ? sayfalariAra(aramaSorgusu, { personel, ay, cevir: (a) => t(a) })
        : null,
    [depo.kip, aramaSorgusu, kayitTuru, personel, ay, t],
  );

  const kipler: KipSecenegi[] = [
    { deger: 'ara', etiket: t('asistan:niyet.kip.ara') },
    { deger: 'sor', etiket: t('asistan:niyet.kip.sor') },
    { deger: 'taslak', etiket: t('asistan:niyet.kip.taslak') },
    // Gerçek sitede asistan işlem yapmaz. Bu kip yalnız örnek veride senaryo karşılaştırır.
    ...(ORNEK_VERI_ETKIN
      ? [{ deger: 'islem' as const, etiket: t('asistan:niyet.kip.islem') }]
      : []),
  ];
  const aciklamalar: Record<NiyetKipi, string> = {
    ara: t('asistan:niyet.kipAciklamasi.ara'),
    sor: t('asistan:niyet.kipAciklamasi.sor'),
    taslak: t('asistan:niyet.kipAciklamasi.taslak'),
    islem: t('asistan:niyet.kipAciklamasi.islem'),
  };
  const yerTutucular: Record<NiyetKipi, string> = {
    ara: t('asistan:niyet.yerTutucu.ara'),
    sor: t('asistan:niyet.yerTutucu.sor'),
    taslak: t('asistan:niyet.yerTutucu.taslak'),
    islem: t('asistan:niyet.yerTutucu.islem'),
  };

  return {
    kip: depo.kip,
    kipler,
    kipSec: (kip) => {
      konusmaDeposu.kipSec(kip);
      aramaSorgusuAyarla(null);
      kayitListesiAyarla(false);
    },
    kipAciklamasi: aciklamalar[depo.kip],
    yerTutucu: yerTutucular[depo.kip],
    cipler,
    cipDegistir: (tur) =>
      kapaliAyarla((eski) => {
        const yeni = new Set(eski);
        if (yeni.has(tur)) yeni.delete(tur);
        else yeni.add(tur);
        return yeni;
      }),
    metin,
    metinDegistir,
    gonder,
    aramaSonuclari,
    aramaKayitlari,
    kayitOnerileri,
    kayitListesiAcik: kayitListesiAcik && kayitOnerileri.length > 0,
    kayitListesiAyarla,
    kayitAramasiVar: portArar,
    yazilanKayitlar,
    sonBakilanlar,
    kayitTuru,
    kayitTuruSec,
    kayitTuruSecilir: araKipi && bakilanlar.isSuccess,
    aramaSorgusu,
    geriBildirim: port.geriBildirim ? (b) => port.geriBildirim?.(b) ?? Promise.resolve() : null,
    oneriler,
    onerilerYerlesti,
    icerikYerlesti:
      onerilerYerlesti &&
      (!bakilanlarSorulur || !bakilanlar.isPending || bakilanlar.failureCount > 0),
    oneriSec,
    konusmalar: (depoBuOturumun ? konusmaYonetimi.konusmalar : []).map((k) => ({
      kimlik: k.kimlik,
      baslik: k.baslik ?? t('asistan:panel.konusmaAdi', { no: k.no }),
    })),
    aktifKonusma: konusmaKodu,
    konusmaSec: konusmaYonetimi.sec,
    // Etkin konuşma boşsa yenisi açılmaz.
    yeniKonusma: () => {
      if (mesajlar.length > 0) konusmaYonetimi.yeni();
    },
    konusmaSil: konusmaYonetimi.sil,
    mesajlar,
    yukleniyor: hazir && sohbet.yukleniyor,
    calismaAsamasi: hazir ? sohbet.asama : null,
    durdur,
    ornekVeri: ORNEK_VERI_ETKIN,
  };
}
