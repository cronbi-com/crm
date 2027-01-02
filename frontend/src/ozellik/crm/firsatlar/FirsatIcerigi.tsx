import { useNavigate } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adresEtkinMi, CRM_KIPI } from '@/baglanti/kip';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { AdimliAkis, type AkisAdimi } from '../ortak/adimli/AdimliAkis';
import { KaydedilmediUyarisi, type Bitis } from '../ortak/adimli/AdimParcalari';
import adimStilleri from '../ortak/adimli/AdimParcalari.module.css';
import { TelefonSatiri } from '../ortak/adimli/TelefonSatiri';
import { useAkisAdimi } from '../ortak/adimli/useAkisAdimi';
import { AyrilmaSorusu } from '../ortak/AyrilmaSorusu';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { KayitYonetimi, SilmeNedeni } from '../ortak/silme/KayitYonetimi';
import { useDuzenleme } from '../ortak/silme/useDuzenleme';
import { IslemFormlari, type IslemFormu } from '../ortak/KayitIslemleri';
import { SorumluSecimi } from '../ortak/SorumluSecimi';
import { useAcilisKaydi } from '../ortak/useAcilisKaydi';
import { yalnizAdimDegisir } from '../ortak/yarimIs';
import type { Firsat } from '../sorgular';
import { AsamaAdimi, GorusmeAdimi, NotAdimi, TeklifAdimi } from './FirsatAdimlari';
import { FirsatKaynaklari } from './FirsatKaynaklari';
import { MusteriYani, NotYani, SatisYani } from './FirsatYani';
import type { FirsatEksigi, FirsatModeli, TeklifHali } from './useFirsat';
import { useFirsatYazisi } from './useFirsatYazisi';

/** Adımlar işin sırasındadır. Kodlar adreste yazar. */
const ADIMLAR = ['gorusme', 'not', 'teklif', 'asama'] as const;
type Adim = (typeof ADIMLAR)[number];

/** Teklif adımının başlığı son teklifin durumuna uyar. */
const TEKLIF_BASLIGI = {
  okunuyor: 'crm:firsatAkisi.baslik.teklifOkunuyor',
  okunamadi: 'crm:firsatAkisi.baslik.teklifOkunuyor',
  yok: 'crm:firsatAkisi.baslik.teklif',
  taslak: 'crm:firsatAkisi.baslik.teklifTaslak',
  gonderildi: 'crm:firsatAkisi.baslik.teklifGonderildi',
  kabul: 'crm:firsatAkisi.baslik.teklifKabul',
  red: 'crm:firsatAkisi.baslik.teklifRed',
} as const satisfies Record<TeklifHali, string>;

/**
 * Fırsatın çok adımlı iş akışı. Fırsat sayfası ve "Liste ve ayrıntı" görünümü aynı akışı çizer.
 * Kişinin yapamayacağı işin adımı çizilmez. Yarım not burada durur, adım değişince kaybolmaz.
 */
export function FirsatIcerigi({
  model,
  firsat,
  listede = false,
  bitis = null,
  siradakineGec = null,
}: {
  model: FirsatModeli;
  firsat: Firsat;
  /** "Liste ve ayrıntı" görünümünde doğrudur. Adım adrese fırsatın koduyla birlikte yazılır. */
  listede?: boolean;
  /** Bu fırsatla iş bitince gidilen yer: sıradaki fırsat ya da liste. */
  bitis?: Bitis | null;
  /** Kaydedince gidilen sıradaki fırsat. Yoksa boştur. */
  siradakineGec?: (() => void) | null;
}) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const [kayipAcik, setKayipAcik] = useState(false);
  const [islemFormu, setIslemFormu] = useState<IslemFormu | null>(null);
  /** Basılan düğme kalktıysa odak adımın başlığına gelir. Sayı her istekte artar. */
  const [odakSirasi, setOdakSirasi] = useState(0);
  const basliktanSurdur = () => setOdakSirasi((onceki) => onceki + 1);
  const duzenleme = useDuzenleme();
  // İlk değerleri sunucu hazırlar. Şirketin fırsat için tanımladığı alanlar da içindedir.
  const acilis = useAcilisKaydi(duzenleme.acik && model.izin.yazabilir, {
    degerler: firsat.form_degerleri,
    surum: firsat.surum,
  });
  const { izin, notIslemi, ilgiliKisi } = model;
  // Kayıp formu da açıldığı andaki sürümü gönderir. Başkasının değişikliği ezilmez.
  const kayipAcilisi = useAcilisKaydi(kayipAcik, { degerler: {}, surum: firsat.surum });
  const yazi = useFirsatYazisi(firsat.kod, notIslemi, model.kayit);

  const teklifVar = firsat.acik && izin.yazabilir && adresEtkinMi('crm-teklif');
  const cizilir: Record<Adim, boolean> = {
    gorusme: true,
    not: notIslemi.yazabilir,
    teklif: teklifVar,
    // Kapanan fırsat buradan yeniden açılır.
    asama: izin.yazabilir,
  };
  const mevcut = ADIMLAR.filter((kod) => cizilir[kod]);
  const { adim: adrestekiAdim, git: adimaGit } = useAkisAdimi(ADIMLAR, listede ? firsat.kod : null);
  // Başka adıma giden kişi bu kayıtla sürdürür. Bekleyen "sıradaki fırsat" geçişi bırakılır.
  const git = (yeni: Adim) => {
    yazi.gecistenVazgec();
    adimaGit(yeni);
  };
  const adim: Adim = cizilir[adrestekiAdim] ? adrestekiAdim : 'gorusme';
  // Biten işin cümlesi yazıldığı adımda kalır. Geri tuşu da adım değiştirir.
  const { kayit } = model;
  const { yaz: kayitYaz } = kayit;
  const oncekiAdim = useRef(adim);
  useLayoutEffect(() => {
    if (oncekiAdim.current === adim) return;
    oncekiAdim.current = adim;
    kayitYaz(null);
  }, [adim, kayitYaz]);
  const sonrakiAdim = mevcut[mevcut.indexOf(adim) + 1];
  const devam = sonrakiAdim ? () => git(sonrakiAdim) : null;
  const notaGec = cizilir.not ? () => git('not') : null;
  const aramaBasladi = notaGec
    ? () => {
        yazi.aramaBasladi();
        notaGec();
      }
    : undefined;

  const { taslakVar, hatali } = yazi;
  let notOzeti = yazi.kaydedildi ? t('crm:akis.notKaydedildi') : null;
  if (taslakVar) notOzeti = t('crm:akis.notYazildi');
  else if (hatali) {
    notOzeti = yazi.cevapsiz ? t('crm:notlar.cevapsiz') : t('crm:notlar.kaydedilemedi');
  } else if (yazi.kaydediyor) notOzeti = t('crm:notlar.suruyor');
  const notBitti = yazi.kaydedildi && !taslakVar && !hatali && !yazi.kaydediyor;
  let gorusmeOzeti = yazi.aramaSuruyor ? t('crm:akis.aramaBasladi') : null;
  if (yazi.aradi) gorusmeOzeti = t('crm:akis.aradiniz');
  const bilgiler: Record<Adim, Omit<AkisAdimi<Adim>, 'kod'>> = {
    gorusme: {
      ad: t('crm:firsatAkisi.adim.gorusme'),
      ozet: gorusmeOzeti,
      ozetYeterli: true,
      bitti: yazi.aradi,
    },
    not: { ad: t('crm:firsatAkisi.adim.not'), ozet: notOzeti, bitti: notBitti },
    teklif: {
      ad: t('crm:firsatAkisi.adim.teklif'),
      ozet: model.kabulTeklifi ? t('crm:firsatAkisi.kabulEdildi') : null,
      bitti: model.kabulTeklifi !== null,
    },
    asama: { ad: t('crm:firsatAkisi.adim.asama') },
  };
  const adimlar = mevcut.map((kod) => ({ kod, ...bilgiler[kod] }));

  function gorusmeBasligi(): { baslik: string; aciklama: string | null } {
    if (model.kapali) {
      return {
        baslik: t('crm:firsatAkisi.baslik.kapali'),
        aciklama:
          model.kapali === 'kazanildi' ? t('crm:firsat.kazanildi') : t('crm:firsat.kaybedildi'),
      };
    }
    if (ilgiliKisi?.aranmasin) {
      return {
        baslik: t('crm:firsatAkisi.baslik.aranmaz'),
        aciklama: t('crm:firsat.kisi.aranmasin'),
      };
    }
    let aciklama: string | null = null;
    if (ilgiliKisi && !ilgiliKisi.arama) {
      aciklama = t('crm:firsat.kisi.telefonYok', { ad: ilgiliKisi.ad });
    }
    return { baslik: t('crm:firsatAkisi.baslik.gorusme'), aciklama };
  }
  const basliklar = {
    gorusme: gorusmeBasligi(),
    not: {
      baslik: t(
        yazi.tur === 'gorusme'
          ? 'crm:firsatAkisi.baslik.gorusmeYazisi'
          : 'crm:firsatAkisi.baslik.not',
      ),
      aciklama: yazi.aramaBekler ? t('crm:firsatAkisi.aramadanSonra') : null,
    },
    teklif: {
      baslik: t(TEKLIF_BASLIGI[model.teklifHali]),
      aciklama: model.teklifHali === 'gonderildi' ? t('crm:firsatAkisi.cevapGelince') : null,
    },
    asama: {
      baslik: t(firsat.acik ? 'crm:firsatAkisi.baslik.asama' : 'crm:firsatAkisi.baslik.sonuc'),
      aciklama: model.kapali ? gorusmeBasligi().aciklama : null,
    },
  }[adim];

  const temsilciSecilir = izin.sorumluAtayabilir && model.sorumlular.length > 0;
  const temsilci = temsilciSecilir ? (
    <SorumluSecimi
      sahipKodu={firsat.sahip_kodu}
      sahipAdi={firsat.sahip_adi}
      sorumlular={model.sorumlular}
      bekliyor={model.asamaBekliyor}
      degistir={model.sorumluDegistir}
    >
      {CRM_KIPI ? null : <p className={stiller.ikincilCumle}>{t('crm:firsat.sorumluYardimi')}</p>}
    </SorumluSecimi>
  ) : null;
  const yanlar = {
    gorusme: (
      <>
        <MusteriYani firsat={firsat} />
        {cizilir.asama ? null : temsilci}
      </>
    ),
    not: <NotYani firsat={firsat} model={model} />,
    teklif: <SatisYani firsat={firsat} adim="teklif" />,
    asama: (
      <>
        <SatisYani firsat={firsat} adim="asama" />
        {temsilci}
      </>
    ),
  };

  const telefon = ilgiliKisi && !ilgiliKisi.aranmasin ? ilgiliKisi.telefon : null;
  /** Eksik bilginin yazıldığı form. Arama başladıysa görüşmenin yeri "Not" adımıdır, ikinci form açılmaz. */
  const eksigeGit = (kod: FirsatEksigi) => {
    if (kod === 'son-gorusme' || kod === 'siradaki-is') {
      if (!notaGec || (kod === 'son-gorusme' && yazi.tur === 'gorusme')) return notaGec;
      return () => setIslemFormu(kod === 'son-gorusme' ? 'gorusme' : 'gorev');
    }
    return izin.yazabilir ? duzenleme.ac : null;
  };
  const kayipSor = () => setKayipAcik(true);
  // "Not" adımı kaydedilemeyen yazıyı düğmeleriyle birlikte kendisi gösterir.
  const notaDonulur = hatali && adim !== 'not';
  let yaziHatasi: string | null = null;
  if (notaDonulur) {
    if (yazi.cevapsiz) yaziHatasi = t('crm:firsatAkisi.yaziCevapsiz');
    else if (yazi.gorusmeHatali) yaziHatasi = t('crm:firsatAkisi.gorusmeHatasi');
    else yaziHatasi = t('crm:firsatAkisi.notHatasi');
  }
  // "Aşama" adımının ana düğmesi zaten tutar sorusuna götürür.
  const tutarTeklifi = adim === 'asama' ? null : model.tutarTeklifi;
  return (
    <>
      <AyrilmaSorusu
        kod={firsat.kod}
        yarim={taslakVar || hatali}
        kayit={kayit.hal}
        sorulunca={() => {
          yazi.gecistenVazgec();
          model.tutarSorusundanVazgec();
        }}
        {...(listede ? { kalirMi: yalnizAdimDegisir } : {})}
      />
      <AdimliAkis
        ad={firsat.ad}
        durum={<DurumEtiketi durum={model.asamaEtiketi} metin={firsat.asama_adi} />}
        yonetim={
          <KayitYonetimi
            sikisik
            duzenle={izin.yazabilir ? { etiket: t('crm:firsat.duzenle'), ac: duzenleme.ac } : null}
            silinmez={firsat.asama === 'kazanildi'}
            sil={{ tur: 'firsatlar', kod: firsat.kod, ad: firsat.ad, surum: firsat.surum }}
          />
        }
        kimlik={
          telefon ? (
            <TelefonSatiri
              numara={telefon}
              adres={ilgiliKisi?.arama ?? null}
              aramaBasladi={aramaBasladi}
            />
          ) : null
        }
        etiket={t('crm:firsatAkisi.adimlar')}
        adimlar={adimlar}
        simdiki={adim}
        git={git}
        baslik={basliklar.baslik}
        aciklama={basliklar.aciklama}
        kayit={{
          sonuc: kayit.sonuc,
          hata: [kayit.hata, yaziHatasi].filter(Boolean).join(' ') || null,
          eylem:
            tutarTeklifi || notaDonulur ? (
              <EylemSatiri>
                {tutarTeklifi ? (
                  <IkincilDugme onClick={() => model.tutarSorusunaGit(tutarTeklifi)}>
                    {t('crm:firsat.kabul.tutariSecin')}
                  </IkincilDugme>
                ) : null}
                {notaDonulur ? (
                  <IkincilDugme onClick={() => git('not')}>
                    {t('crm:firsatAkisi.notaDonun')}
                  </IkincilDugme>
                ) : null}
              </EylemSatiri>
            ) : null,
        }}
        // Yazılan eksiğin düğmesi de kalkar.
        odakIstegi={`${odakSirasi} ${kayit.sonuc ?? ''} ${model.eksikler.length}`}
        yan={yanlar[adim]}
        kaynaklar={
          <FirsatKaynaklari
            firsat={firsat}
            model={model}
            temsilciGoster={!temsilciSecilir}
            teklifAdimiVar={teklifVar}
            islemlerAdimda={adim === 'not'}
            epostaHazirla={
              adresEtkinMi('crm-eposta-firsat')
                ? () => void gezin({ to: `/crm/firsatlar/${firsat.kod}/eposta` })
                : null
            }
            aramaBasladi={aramaBasladi}
          />
        }
      >
        {adim !== 'not' && taslakVar ? (
          <KaydedilmediUyarisi
            eylem={
              <IkincilDugme
                onClick={() => {
                  // Düğme uyarıyla birlikte kalkar. Odak adımın başlığına gelir.
                  if (yazi.kaydet()) basliktanSurdur();
                  else git('not');
                }}
              >
                {yazi.tur === 'gorusme'
                  ? t('crm:firsatAkisi.gorusmeyiKaydet')
                  : t('crm:notlar.ekle')}
              </IkincilDugme>
            }
          >
            {yazi.tur === 'gorusme'
              ? t('crm:firsatAkisi.kaydedilmeyenGorusme')
              : t('crm:firsatAkisi.kaydedilmeyenNot')}
          </KaydedilmediUyarisi>
        ) : null}
        {adim === 'gorusme' ? (
          <>
            <GorusmeAdimi
              firsat={firsat}
              model={model}
              aramaBasladi={aramaBasladi}
              notaGec={notaGec}
              asamayaGec={cizilir.asama ? () => git('asama') : null}
              bitis={bitis}
            >
              {/* Not ve görev yazabilen kişi fırsatı neden değiştiremediğini burada okur. */}
              <IzinBilgisi izin={izin} tur={notIslemi.yazabilir ? 'firsat' : 'kayit'} />
            </GorusmeAdimi>
            <div className={adimStilleri.silme}>
              <SilmeNedeni tur="firsatlar" duzenlenir={izin.yazabilir} />
            </div>
          </>
        ) : null}
        {adim === 'not' ? (
          <NotAdimi
            firsat={firsat}
            model={model}
            yazi={yazi}
            aramaBasladi={aramaBasladi}
            siradakineGec={siradakineGec}
            devam={devam}
            bitis={bitis}
          />
        ) : null}
        {adim === 'teklif' ? (
          <TeklifAdimi
            firsat={firsat}
            model={model}
            hazirla={() => void gezin({ to: `/crm/firsatlar/${firsat.kod}/teklif` })}
            taslagiAc={() => void gezin({ to: `/crm/teklifler/${model.sonTeklifKodu}` })}
            asamayaGec={() => git('asama')}
          />
        ) : null}
        {adim === 'asama' ? (
          <AsamaAdimi
            firsat={firsat}
            model={model}
            kayipSor={kayipSor}
            eksigeGit={eksigeGit}
            bitis={bitis}
          />
        ) : null}
      </AdimliAkis>
      <FormCekmecesi
        acik={duzenleme.acik && izin.yazabilir}
        kapat={duzenleme.kapat}
        // Eksik bilgi yazılınca formu açan cümle kalkar.
        kapaninca={basliktanSurdur}
        baslik={t('crm:islem.duzenleBasligi')}
        aciklama={
          izin.sorumluAtayabilir
            ? t('crm:firsat.duzenleAciklama')
            : t('crm:firsat.duzenleAciklamaOrtak')
        }
        form="firsat-duzenle"
        acilis={acilis}
        gonderEtiketi={t('crm:islem.duzenleKaydet')}
        gonder={(alanlar) => model.duzenle(alanlar, acilis.surum)}
      />
      <IslemFormlari
        kayitTuru="firsat"
        kayitKodu={firsat.kod}
        acik={islemFormu}
        kapat={() => setIslemFormu(null)}
        bitti={kayitYaz}
        kapaninca={basliktanSurdur}
      />
      <FormCekmecesi
        acik={kayipAcik}
        kapat={() => setKayipAcik(false)}
        kapaninca={basliktanSurdur}
        baslik={t('crm:islem.kayipBasligi')}
        aciklama={t('crm:firsat.kayipAciklama')}
        form="kayip"
        gonderEtiketi={t('crm:islem.kayipKaydet')}
        acilis={kayipAcilisi}
        gonder={(alanlar) => model.kaybet(alanlar, kayipAcilisi.surum)}
      />
    </>
  );
}
