import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { CRM_KIPI } from '@/baglanti/kip';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import {
  CalendarPlusIcon,
  EnvelopeSimpleIcon,
  HandshakeIcon,
  LinkIcon,
  NoteIcon,
  UserPlusIcon,
} from '@/tasarim/simge';
import { AdimliAkis, type AkisAdimi } from '../ortak/adimli/AdimliAkis';
import { ayniSoz, type Bitis } from '../ortak/adimli/AdimParcalari';
import adimStilleri from '../ortak/adimli/AdimParcalari.module.css';
import type { IsSecenegi } from '../ortak/adimli/IsSecenekleri';
import type { KaynakIstegi } from '../ortak/adimli/KaynakAkordeonu';
import { TelefonSatiri } from '../ortak/adimli/TelefonSatiri';
import { useAkisAdimi } from '../ortak/adimli/useAkisAdimi';
import { AyrilmaSorusu } from '../ortak/AyrilmaSorusu';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { kayitHatasiniGoster } from '../ortak/KayitDurumu';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import type { EkIslem } from '../ortak/KayitIslemleri';
import {
  ADIM_ETIKETI,
  adayDurumAdi,
  adayDurumuCoz,
  SECILEBILIR_ADAY_DURUMLARI,
} from '../ortak/model';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { Bolum } from '../ortak/parcalar';
import { SilmeNedeni } from '../ortak/silme/KayitYonetimi';
import silme from '../ortak/silme/silme.module.css';
import { Pencere } from '../ortak/silme/SilmeYuzeyi';
import { SorumluSecimi } from '../ortak/SorumluSecimi';
import { useKayitEylemleri } from '../saha/KayitEylemleri';
import type { Aday } from '../sorgular';
import { AdayDuzenle, duzenlenirMi } from './AdayDuzenle';
import { AdayKaynaklari } from './AdayKaynaklari';
import { AramaYani, DenemeYani, NotYani, SonrasiYani } from './AdayYani';
import {
  AramaAdimi,
  aranmamaNedeni,
  NotAdimi,
  SonrakiIsAdimi,
  SonucAdimi,
  type EpostaYolu,
  type KayitYollari,
} from './AkisAdimlari';
import { GeriAlinmazUyarisi } from './DurumSecici';
import { izlenenEpostaAdresi, type AdayModeli } from './useAday';
import { useGorusmeSonucu, type KayitSonucu } from './useGorusmeSonucu';
import { useRandevuBaglantisi, type RandevuBaglantisiModeli } from './useRandevuBaglantisi';

/** Adımlar işin sırasındadır. Kodlar adreste yazar. */
const ADIMLAR = ['arama', 'sonuc', 'not', 'sonrasi'] as const;
type Adim = (typeof ADIMLAR)[number];

/** Bekleyen randevu, çalışan bağlantı ve son işlemin sonucu. İkisi de yoksa bölüm boştur. */
function RandevuBaglantisi({ model }: { model: RandevuBaglantisiModeli }) {
  const { t } = useTranslation();
  return (
    <>
      {model.randevuCumlesi ? <p className={stiller.cumle}>{model.randevuCumlesi}</p> : null}
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      {model.baglanti ? (
        <div className={stiller.cumleler} data-bolum="randevu-baglantisi">
          <p className={stiller.cumle}>{t('crm:randevu.aciklama')}</p>
          {/* Bağlantının hangi güne kadar çalıştığını sunucu söyler. */}
          <p className={stiller.cumle}>{model.baglanti.cumle}</p>
          <p className={stiller.ikincilCumle}>{t('crm:randevu.adres')}</p>
          <p className={stiller.ucAdresi}>{model.baglanti.adres}</p>
          {ORNEK_VERI_ETKIN ? (
            <p className={stiller.ikincilCumle}>{t('crm:randevu.ornekVeri')}</p>
          ) : null}
          <EylemSatiri>
            <IkincilDugme disabled={model.bekliyor} onClick={model.iptalEt}>
              {t('crm:randevu.iptal')}
            </IkincilDugme>
          </EylemSatiri>
        </div>
      ) : null}
    </>
  );
}

/** Fırsata dönüşen adayın uyarısı. Fırsatı doğrudan açar. Kullanıcı göremiyorsa nedenini yazar. */
function DonusenFirsat({ firsat }: { firsat: AdayModeli['donusenFirsat'] }) {
  const { t } = useTranslation();
  return (
    <BilgiKutusu>
      <p className={stiller.cumle}>
        {firsat?.kod ? t('crm:aday.donustu') : t('crm:aday.donustuKapali')}
      </p>
      {firsat?.kod ? (
        <Link to={`/crm/firsatlar/${firsat.kod}`} className={stiller.kayitBaglantisi}>
          {t('crm:aday.firsatiAcin', { ad: firsat.ad ?? firsat.kod })}
        </Link>
      ) : null}
      {firsat?.cumle ? <p className={stiller.cumle}>{firsat.cumle}</p> : null}
    </BilgiKutusu>
  );
}

/** Yalın Frappe CRM'de durum grupları yoktur. Durum tek seçim kutusundan değişir. */
function GenelDurum({ aday, model }: { aday: Aday; model: AdayModeli }) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('crm:aday.durumBasligi')}>
      <MarkaliSecim
        etiket={t('crm:aday.durumEtiketi')}
        value={aday.durum}
        disabled={model.durumBekliyor}
        onChange={(deger) => {
          const durum = adayDurumuCoz(deger);
          if (durum) model.durumDegistir(durum);
        }}
        options={SECILEBILIR_ADAY_DURUMLARI.map((durum) => ({
          value: durum,
          label: adayDurumAdi(t, durum),
        }))}
      />
    </Bolum>
  );
}

/** Kayıttan sonra açılacak iş bu adayda yapılmıyorsa nedeni. Yapılıyorsa boştur. */
function kapanmaNedeni(aday: Aday): 'crm:akis.engel.aramayin' | 'crm:akis.engel.kapandi' | null {
  if (aday.arama === 'aramayin') return 'crm:akis.engel.aramayin';
  return aday.durum === 'kayip' || aday.durum === 'donustu' ? 'crm:akis.engel.kapandi' : null;
}

/** Kaydedilen iş. Adım çubuğu biten adımda ne yapıldığını bununla söyler. */
interface Yapilan {
  sonuc: string | null;
  not: 'not' | 'takip' | null;
}

/**
 * Adayın çok adımlı iş akışı. Aday sayfası ve "Liste ve ayrıntı" görünümü aynı akışı çizer.
 * Yarım giriş burada durur. Adım değişince kaybolmaz, yalnız adaydan çıkarken sorulur.
 */
export function AdayIcerigi({
  model,
  aday,
  listede = false,
  siradakineGec = null,
  bitis = null,
}: {
  model: AdayModeli;
  aday: Aday;
  /** "Liste ve ayrıntı" görünümünde doğrudur. Adım adrese adayın koduyla birlikte yazılır. */
  listede?: boolean;
  /** Listede sıradaki aday varsa kayıttan sonra oraya gider. */
  siradakineGec?: ((sonuc: KayitSonucu) => void) | null;
  /** Kaydetmeden gidilen yer: sıradaki aday ya da liste. */
  bitis?: Bitis | null;
}) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const [donusumAcik, setDonusumAcik] = useState(false);
  /** Kaydedilmemiş iş için soru. Türü açılınca belli olur, açıkken düğmeler değişmez. */
  const [donusumSorusu, setDonusumSorusu] = useState<{ acik: boolean; tur: 'sonuc' | 'not' }>({
    acik: false,
    tur: 'sonuc',
  });
  const [randevuSorusu, setRandevuSorusu] = useState(false);
  const [kisiEklenir, setKisiEklenir] = useState(false);
  const [kaynakIstegi, setKaynakIstegi] = useState<KaynakIstegi | null>(null);
  const [arandi, setArandi] = useState(false);
  const [yapilan, setYapilan] = useState<Yapilan | null>(null);
  /** Kayıttan sonra açılmayan işin nedeni. Yalnız istendiği adımda yazar. */
  const [engel, setEngel] = useState<{ adim: Adim; metin: string } | null>(null);
  /** Basılan düğme kalktıysa odak adımın başlığına gelir. Sayı her istekte artar. */
  const [odakIstegi, setOdakIstegi] = useState(0);
  const basliktanSurdur = () => setOdakIstegi((onceki) => onceki + 1);
  /** Kayıt soru kapanırken bittiyse açılmayan işin nedeni şimdi görünür alana gelir. */
  const soruKapandi = () => {
    basliktanSurdur();
    kayitHatasiniGoster();
  };
  /** Kayıt bitince yapılacak iş. Kişi adım değiştirirse bırakılır. */
  const bekleyenIs = useRef<((sonuc: KayitSonucu) => void) | null>(null);
  /** Dönüşüm bitince fırsata gidilir mi? Kişi başka yere gitmek istediyse gidilmez. */
  const firsataGider = useRef(false);
  // Kişi sayfadan çıktıysa kaydın sonucu onu başka yere götürmez.
  useLayoutEffect(
    () => () => {
      bekleyenIs.current = null;
      firsataGider.current = false;
    },
    [],
  );
  /** Kaydı biten aday. Sıradaki adaya geçiş öteki işlerin hâline bakar. */
  const [gecis, setGecis] = useState<KayitSonucu | null>(null);
  const randevu = useRandevuBaglantisi(aday.kod);
  // Sonucu yazamayan kişide tek adım vardır: adayın bilgisi.
  const sonucAlani = !CRM_KIPI && model.izin.yazabilir;
  const { adim: adrestekiAdim, git } = useAkisAdimi(ADIMLAR, listede ? aday.kod : null);
  const adim: Adim = sonucAlani ? adrestekiAdim : 'arama';
  const { yaz: kayitYaz } = model.kayit;
  useLayoutEffect(() => {
    bekleyenIs.current = null;
    // Kayıt son adıma geçirir ve sonucu orada yazar. Öteki adımlarda eski sonuç durmaz.
    if (adim !== 'sonrasi') kayitYaz(null);
  }, [adim, kayitYaz]);
  // CRM kendi e-postasını gönderebiliyorsa tek giriş odur. Gönderilen e-posta kayıtta izlenir.
  const izlenen = izlenenEpostaAdresi(aday, model.izin.yazabilir);
  const epostaAdresi = izlenen !== undefined ? izlenen : model.aramayin ? null : model.eposta;
  let epostaYolu: EpostaYolu | null = null;
  if (izlenen) {
    epostaYolu = { ad: t('crm:aday.epostaHazirla'), onClick: () => void gezin({ to: izlenen }) };
  } else if (epostaAdresi) epostaYolu = { ad: t('crm:aday.eposta'), href: epostaAdresi };
  const hizli = useKayitEylemleri({ tur: 'aday', kod: aday.kod, ad: aday.ad }, basliktanSurdur);
  const hizliAcik = sonucAlani && model.suruyor;
  const sonuc = useGorusmeSonucu(aday, model, sonucAlani);
  const aramaBasladi = sonucAlani
    ? () => {
        setArandi(true);
        git('sonuc');
      }
    : undefined;
  const neden = aranmamaNedeni(model);
  const temsilciSecilir =
    !model.donustu && model.izin.sorumluAtayabilir && model.sorumlular.length > 0;

  /**
   * Kayıt olmazsa kişi adımında kalır. Sonucun kendisi düzeltilecekse sonuç adımına döner.
   * Kişi kaydı beklemeden başka adıma gittiyse adımı değişmez. Süren kayıt varsa iş onun bitmesini bekler.
   */
  function kaydet(sonra: (sonuc: KayitSonucu) => void) {
    bekleyenIs.current = sonra;
    setEngel(null);
    if (sonuc.bekliyor) return;
    const ozet: Yapilan = {
      sonuc: sonuc.durum.secilen?.ad ?? null,
      not: sonuc.not.trim() ? 'not' : sonuc.takip ? 'takip' : null,
    };
    sonuc.kaydet(
      (kayit) => {
        setYapilan((onceki) => ({
          sonuc: ozet.sonuc ?? onceki?.sonuc ?? null,
          not: ozet.not ?? onceki?.not ?? null,
        }));
        basliktanSurdur();
        const is = bekleyenIs.current;
        bekleyenIs.current = null;
        is?.(kayit);
      },
      (sonucDuzeltilir) => {
        const bekledi = bekleyenIs.current !== null;
        bekleyenIs.current = null;
        if (sonucDuzeltilir && bekledi) git('sonuc');
      },
    );
  }
  // Ayrılma sorusu burada atlanmaz. Yarım yazı ya da süren başka kayıt varsa kişiye sorulur.
  useEffect(() => {
    if (!gecis) return;
    const { hal } = model.kayit;
    if (hal === 'oldu' || hal === 'suruyor') siradakineGec?.(gecis);
    // Başka bir iş olmadı. Kişi kalır ve nedenini okur.
    else git('sonrasi');
    // Yalnız kayıt bitince çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gecis]);
  // Süren kaydın düğmesi yeni basış almaz.
  const yollar: KayitYollari = {
    kaydet: () => {
      if (!sonuc.bekliyor) kaydet(() => git('sonrasi'));
    },
    kaydetVeGec: siradakineGec
      ? () => {
          if (!sonuc.bekliyor) kaydet(setGecis);
        }
      : null,
  };

  /** Kapanan adayda iş açılmaz ve nedeni yazar. İşi açan her yol buradan geçer. */
  function kapaliysaSoyle(
    guncel: Aday,
    acilmadi: 'crm:akis.engel.donusum' | 'crm:akis.engel.randevu',
    ac: () => void,
  ) {
    const nedeni = kapanmaNedeni(guncel);
    if (nedeni) setEngel({ adim, metin: `${t(nedeni)} ${t(acilmadi)}` });
    else ac();
  }

  /** Önce kaydeder, sonra işi açar. Kaydedilen sonuç adayı kapattıysa iş açılmaz ve nedeni yazar. */
  function kaydetVeAc(
    acilmadi: 'crm:akis.engel.donusum' | 'crm:akis.engel.randevu',
    ac: () => void,
  ) {
    kaydet((kayit) => kapaliysaSoyle(kayit.aday, acilmadi, ac));
  }

  const secilenAd = sonuc.durum.secilen?.ad ?? null;
  const notVar = sonuc.not.trim() !== '';
  const notBekler = notVar || sonuc.takipSecildi;
  let sonucOzeti = yapilan?.sonuc ? t('crm:akis.kaydedildi', { ozet: yapilan.sonuc }) : null;
  // Kaydın sürdüğünü tek cümle söyler. Çubuk o sırada yalnız seçileni yazar.
  if (secilenAd) {
    sonucOzeti = sonuc.bekliyor ? secilenAd : t('crm:akis.kaydedilmedi', { ozet: secilenAd });
  }
  let notOzeti: string | null = null;
  if (sonuc.bekliyor) notOzeti = null;
  else if (notVar) notOzeti = t('crm:akis.notYazildi');
  else if (sonuc.takipSecildi) notOzeti = t('crm:akis.takipSecildi');
  else if (yapilan?.not === 'not') notOzeti = t('crm:akis.notKaydedildi');
  else if (yapilan?.not === 'takip') notOzeti = t('crm:akis.takipKaydedildi');
  // Düğmeye basmak görüşmek değildir. Arama, sonucu kaydedilince biter.
  const aramaBitti = arandi && Boolean(yapilan?.sonuc);
  let aramaOzeti = arandi ? t('crm:akis.aramaBasladi') : null;
  if (aramaBitti) aramaOzeti = t('crm:akis.aradiniz');
  const adimlar: AkisAdimi<Adim>[] = [
    {
      kod: 'arama',
      ad: t('crm:akis.adim.arama'),
      ozet: aramaOzeti,
      ozetYeterli: true,
      bitti: aramaBitti,
    },
    {
      kod: 'sonuc',
      ad: t('crm:akis.adim.sonuc'),
      ozet: sonucOzeti,
      bitti: secilenAd === null && Boolean(yapilan?.sonuc),
    },
    {
      kod: 'not',
      ad: t('crm:akis.adim.not'),
      ozet: notOzeti,
      ozetYeterli: !notVar && (sonuc.takipSecildi || yapilan?.not === 'takip'),
      bitti: !notBekler && Boolean(yapilan?.not),
    },
    { kod: 'sonrasi', ad: t('crm:akis.adim.sonrasi') },
  ];
  let kaydedilmeyen: string | null = null;
  if (sonuc.girisVar && !sonuc.bekliyor) {
    kaydedilmeyen = secilenAd
      ? t('crm:akis.kaydedilmeyenSonuc', { sonuc: secilenAd })
      : t('crm:akis.kaydedilmeyenYazi');
  }

  const randevuVerilir = hizliAcik && model.randevuVerilebilir && !model.aramayin;
  const donusur = model.suruyor && model.izin.firsatYazabilir;
  const yarimNot = hizliAcik && hizli.yarimNot;
  // Dönüşen aday bu sayfadan çıkar. Kaydedilmemiş iş varsa dönüşümden önce sorulur.
  const donusumuAc = () =>
    kapaliysaSoyle(aday, 'crm:akis.engel.donusum', () => setDonusumAcik(true));
  const donusumSorusunuKapat = () => setDonusumSorusu((onceki) => ({ ...onceki, acik: false }));
  const kaydetVeDonustur = () => {
    donusumSorusunuKapat();
    kaydetVeAc('crm:akis.engel.donusum', () =>
      yarimNot ? setDonusumSorusu({ acik: true, tur: 'not' }) : setDonusumAcik(true),
    );
  };
  // Kayıt zaten sürüyorsa sorulmaz. İş kaydın bitmesini bekler.
  const donusturmeyeBasla = () => {
    setEngel(null);
    if (sonuc.bekliyor) kaydetVeDonustur();
    else if (sonucAlani && sonuc.girisVar) setDonusumSorusu({ acik: true, tur: 'sonuc' });
    else if (yarimNot) setDonusumSorusu({ acik: true, tur: 'not' });
    else donusumuAc();
  };
  const hizliAc = (kimlik: string) =>
    hizli.eylemler.find((e) => e.kimlik === kimlik)?.tiklandi ?? (() => undefined);
  // Randevu adayın durumunu değiştirir ve takip görevini kapatır. Seçilen sonuç önce kaydedilir.
  const kaydetVeRandevuVer = () => {
    setRandevuSorusu(false);
    kaydetVeAc('crm:akis.engel.randevu', hizliAc('randevu'));
  };
  const randevuyaBasla = () => {
    setEngel(null);
    if (sonuc.bekliyor) kaydetVeRandevuVer();
    else if (sonuc.durum.secilen || sonuc.takipSecildi) setRandevuSorusu(true);
    else hizliAc('randevu')();
  };
  const baglantiVerilir = model.suruyor && model.randevuVerilebilir;
  const isler: IsSecenegi[] = [
    ...(randevuVerilir
      ? [
          {
            kod: 'randevu',
            simge: CalendarPlusIcon,
            ad: t('saha:aday.randevuVerin'),
            aciklama: t('crm:akis.is.randevu'),
            tiklandi: randevuyaBasla,
          },
        ]
      : []),
    ...(baglantiVerilir
      ? [
          {
            kod: 'randevu-baglantisi',
            simge: LinkIcon,
            ad: t('crm:randevu.kopyala'),
            aciklama: t('crm:akis.is.baglanti'),
            tiklandi: () => void randevu.kopyala(),
          },
        ]
      : []),
    ...(epostaYolu
      ? [
          {
            kod: 'eposta',
            simge: EnvelopeSimpleIcon,
            ad: epostaYolu.ad,
            aciklama: t('crm:akis.is.eposta'),
            ...('href' in epostaYolu
              ? { href: epostaYolu.href }
              : { tiklandi: epostaYolu.onClick }),
          },
        ]
      : []),
    ...(donusur
      ? [
          {
            kod: 'donustur',
            simge: HandshakeIcon,
            ad: t('crm:islem.donustur'),
            aciklama: t('crm:akis.is.donustur'),
            tiklandi: donusturmeyeBasla,
          },
        ]
      : []),
    ...(hizliAcik
      ? [
          {
            kod: 'kisi',
            simge: UserPlusIcon,
            ad: t('kayitkisileri:ekle'),
            aciklama: t('crm:akis.is.kisi'),
            tiklandi: () => {
              setKaynakIstegi((onceki) => ({ kod: 'kisiler', sira: (onceki?.sira ?? 0) + 1 }));
              setKisiEklenir(true);
            },
          },
          {
            kod: 'hizli-not',
            simge: NoteIcon,
            ad: t('crm:akis.is.hizliNotAdi'),
            aciklama: t('crm:akis.is.hizliNot'),
            tiklandi: hizliAc('not'),
          },
        ]
      : []),
  ];
  // Son adımda iş satırı olarak duran işlem burada yinelenmez.
  const ekIslemler: EkIslem[] = [
    ...(baglantiVerilir && adim !== 'sonrasi'
      ? [
          {
            kimlik: 'randevu',
            etiket: t('crm:randevu.kopyala'),
            ac: () => void randevu.kopyala(),
            bekliyor: randevu.bekliyor,
          },
        ]
      : []),
    // Dönüştürmek fırsat açmaktır. Fırsat yazamayan kullanıcı düğmeyi görmez.
    ...(donusur && adim !== 'sonrasi'
      ? [{ kimlik: 'donustur', etiket: t('crm:islem.donustur'), ac: donusturmeyeBasla }]
      : []),
  ];

  const temsilci = temsilciSecilir ? (
    <SorumluSecimi
      sahipKodu={aday.sahip_kodu}
      sahipAdi={aday.sahip_adi}
      sorumlular={model.sorumlular}
      bekliyor={model.durumBekliyor}
      degistir={model.sorumluDegistir}
    >
      {CRM_KIPI ? null : <p className={stiller.ikincilCumle}>{t('crm:aday.sorumluYardimi')}</p>}
    </SorumluSecimi>
  ) : (
    <Bolum baslik={t('crm:alan.sorumlu')}>
      <p className={stiller.cumle}>{aday.sahip_adi}</p>
    </Bolum>
  );

  const yanlar = {
    arama: (
      <>
        <AramaYani aday={aday} model={model} aramaBasladi={aramaBasladi} />
        {/* Sonuç yazmayan kişide son adım yoktur. Temsilci burada durur. */}
        {sonucAlani ? null : temsilci}
      </>
    ),
    sonuc: <DenemeYani aday={aday} model={model} />,
    not: <NotYani aday={aday} model={model} />,
    sonrasi: (
      <SonrasiYani temsilci={temsilci} eposta={sonuc.durum.eposta} firsat={model.donusenFirsat} />
    ),
  };

  const nedenCumlesi = {
    aramayin: t('crm:aday.aramayin'),
    donustu: null,
    kapali: t('crm:akis.kapali'),
    numarasiz: `${t('crm:aday.telefonYok')} ${duzenlenirMi(model) ? t('crm:akis.numaraEkleyin') : ''}`,
  };
  const basliklar = {
    arama: {
      baslik: neden === null ? t('crm:akis.baslik.arama') : t('crm:akis.baslik.aranmaz'),
      aciklama: neden === null ? null : nedenCumlesi[neden],
    },
    sonuc: {
      baslik: t('crm:akis.baslik.sonuc'),
      aciklama: arandi && !sonuc.girisVar && !yapilan ? t('crm:gorusmeSonucu.aramadanSonra') : null,
    },
    not: { baslik: t('crm:akis.baslik.not'), aciklama: null },
    sonrasi: {
      baslik: t('crm:akis.baslik.sonrasi'),
      aciklama: null,
    },
  }[adim];

  const isBaslikta = adim === 'arama' && ayniSoz(aday.siradaki_is, basliklar.baslik);

  return (
    <>
      <AyrilmaSorusu
        kod={aday.kod}
        yarim={(sonucAlani && sonuc.girisVar && !sonuc.bekliyor) || yarimNot}
        kayit={model.kayit.hal}
        yaziGider={sonuc.bekliyor}
        sorulunca={() => {
          bekleyenIs.current = null;
          firsataGider.current = false;
        }}
      />
      <AdimliAkis
        ad={aday.ad}
        durum={<DurumEtiketi durum={ADIM_ETIKETI[aday.adim]} metin={model.durumMetni} />}
        yonetim={<AdayDuzenle model={model} aday={aday} />}
        kimlik={
          aday.telefon && !model.aramayin ? (
            <TelefonSatiri
              numara={aday.telefon}
              adres={model.telefon}
              aramaBasladi={aramaBasladi}
            />
          ) : null
        }
        etiket={t('crm:akis.adimlar')}
        adimlar={sonucAlani ? adimlar : adimlar.slice(0, 1)}
        simdiki={adim}
        git={git}
        baslik={basliklar.baslik}
        aciklama={basliklar.aciklama}
        kayit={{
          sonuc: sonuc.kayitDurumu.sonuc,
          hata:
            [sonuc.kayitDurumu.hata, engel?.adim === adim ? engel.metin : null]
              .filter(Boolean)
              .join(' ') || null,
        }}
        odakIstegi={odakIstegi}
        baslikKalir={isBaslikta}
        yan={yanlar[adim]}
        kaynaklar={
          <AdayKaynaklari
            aday={aday}
            model={model}
            // Yalın CRM'de notlar ilk adımın içindedir.
            gizli={CRM_KIPI && model.izin.yazabilir ? ['notlar'] : []}
            kilitliAsamalar={adim === 'sonuc' ? (sonuc.durum.kilit?.adimlar ?? []) : []}
            sonucYazar={sonucAlani}
            aramaBasladi={aramaBasladi}
            eposta={epostaAdresi}
            temsilciGoster={!temsilciSecilir}
            ekIslemler={ekIslemler}
            istek={kaynakIstegi}
            kisiEkleme={{ istendi: kisiEklenir, karsilandi: () => setKisiEklenir(false) }}
            // Bağlantı nereden kopyalandıysa sonucu orada yazar.
            islemEki={adim === 'sonrasi' ? null : <RandevuBaglantisi model={randevu} />}
          />
        }
      >
        {adim === 'arama' ? (
          <AramaAdimi
            aday={aday}
            model={model}
            neden={neden}
            isBaslikta={isBaslikta}
            aramaBasladi={aramaBasladi}
            sonucaGec={sonucAlani ? () => git('sonuc') : null}
            eposta={epostaYolu}
            bitis={bitis}
          >
            {model.donustu ? <DonusenFirsat firsat={model.donusenFirsat} /> : null}
            <IzinBilgisi izin={model.izin} />
          </AramaAdimi>
        ) : null}
        {adim === 'arama' && CRM_KIPI && model.izin.yazabilir ? (
          <>
            {model.donustu ? null : <GenelDurum aday={aday} model={model} />}
            <Bolum baslik={t('crm:notlar.baslik')}>
              <NotGunlugu notlar={model.notlar} islem={model.notIslemi} />
            </Bolum>
          </>
        ) : null}
        {adim === 'arama' ? (
          // Silemeyen kişi nedenini işin altında okur. Cümle numarayı ve işi aşağı itmez.
          <div className={adimStilleri.silme}>
            <SilmeNedeni tur="adaylar" duzenlenir={duzenlenirMi(model)} />
          </div>
        ) : null}
        {adim === 'sonuc' ? (
          <SonucAdimi aday={aday} model={sonuc} yollar={yollar} notaGec={() => git('not')} />
        ) : null}
        {adim === 'not' ? <NotAdimi model={sonuc} yollar={yollar} /> : null}
        {adim === 'sonrasi' ? (
          <SonrakiIsAdimi
            durum={sonuc.durum}
            girisVar={sonuc.girisVar}
            kaydedilmeyen={kaydedilmeyen}
            bekliyor={sonuc.bekliyor}
            yollar={yollar}
            isler={isler}
            bitis={bitis}
          >
            {model.donustu ? <DonusenFirsat firsat={model.donusenFirsat} /> : null}
            <RandevuBaglantisi model={randevu} />
          </SonrakiIsAdimi>
        ) : null}
      </AdimliAkis>
      {hizliAcik ? hizli.pencere : null}
      <Pencere
        acik={donusumSorusu.acik}
        kapat={donusumSorusunuKapat}
        kapandi={soruKapandi}
        baslik={t('crm:ayrilma.baslik')}
        altAlan={
          <div className={stiller.cekmeceAlti}>
            <div className={silme.kararlar}>
              <IkincilDugme
                onClick={() => {
                  donusumSorusunuKapat();
                  donusumuAc();
                }}
              >
                {t('crm:akis.kaydetmedenDonustur')}
              </IkincilDugme>
              {donusumSorusu.tur === 'sonuc' ? (
                <AnaDugme onClick={kaydetVeDonustur}>{t('crm:akis.kaydetVeDonustur')}</AnaDugme>
              ) : (
                <AnaDugme onClick={donusumSorusunuKapat}>{t('crm:ayrilma.kal')}</AnaDugme>
              )}
            </div>
          </div>
        }
      >
        <p className={silme.soru}>
          {donusumSorusu.tur === 'sonuc' ? t('crm:akis.donusumSorusu') : t('crm:ayrilma.soru')}
        </p>
        <GeriAlinmazUyarisi model={sonuc.durum} />
      </Pencere>
      <Pencere
        acik={randevuSorusu}
        kapat={() => setRandevuSorusu(false)}
        kapandi={soruKapandi}
        baslik={t('crm:ayrilma.baslik')}
        altAlan={
          <div className={stiller.cekmeceAlti}>
            <div className={silme.kararlar}>
              <IkincilDugme onClick={() => setRandevuSorusu(false)}>
                {t('crm:ayrilma.kal')}
              </IkincilDugme>
              <AnaDugme onClick={kaydetVeRandevuVer}>{t('crm:akis.kaydetVeRandevu')}</AnaDugme>
            </div>
          </div>
        }
      >
        <p className={silme.soru}>{t('crm:akis.randevuSorusu')}</p>
        <GeriAlinmazUyarisi model={sonuc.durum} />
      </Pencere>
      <FormCekmecesi
        acik={donusumAcik}
        kapat={() => setDonusumAcik(false)}
        kapaninca={basliktanSurdur}
        baslik={t('crm:islem.donusturBasligi')}
        // Fırsat bir kuruma bağlıdır. Kurumu yazılmamış adayda form kurumu da sorar.
        form={aday.kurum_adi ? 'donusum' : 'donusum-kurumsuz'}
        baslangic={{ firsat_adi: aday.kurum_adi || aday.ad }}
        gonderEtiketi={t('crm:islem.donusturKaydet')}
        gonder={async (alanlar) => {
          firsataGider.current = true;
          const firsatKodu = await model.donustur(alanlar);
          if (!firsataGider.current) return;
          setDonusumAcik(false);
          // Kaydedilmemiş iş dönüşümden önce soruldu. Aynı soru ikinci kez çıkmaz.
          void gezin({ to: `/crm/firsatlar/${firsatKodu}`, ignoreBlocker: true });
        }}
      />
    </>
  );
}
