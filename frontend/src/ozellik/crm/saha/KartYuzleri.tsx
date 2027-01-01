import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSahaFotosu, type SahaKisisi, type Yuz } from '@/baglanti/saha';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import {
  ArrowCounterClockwiseIcon,
  CameraIcon,
  CheckIcon,
  IdentificationCardIcon,
  WarningIcon,
} from '@/tasarim/simge';
import { FotografSecici } from '../ortak/kartvizit/FotografSecici';
import { useFotografAdresi } from '../ortak/kartvizit/fotografAdresi';
import type { Kart } from '../ortak/kartvizit/kart';
import { KartPenceresi } from '../ortak/kartvizit/KartPenceresi';
import { KartSablonu, YuzAdi } from '../ortak/kartvizit/KartSablonu';
import { useKartPenceresi } from '../ortak/kartvizit/useKartPenceresi';
import { kartliMi, kisiAdi, yuzleri } from './kartlar';
import type { KartAkisi } from './useTekKart';
import stiller from './kartlar.module.css';
import saha from './saha.module.css';

const YUZLER = ['on', 'arka'] as const;
/** İkinci çekim de okunmazsa kişi bilgiyi kendisi yazar. Üçüncü çekim istenmez. */
const EN_COK_DENEME = 2;

/** Cihazdaki kartı büyük fotoğraf penceresinin anladığı biçime çevirir. */
export const cihazKarti = (kisi: SahaKisisi): Kart => ({
  kimlik: kisi.kimlik,
  ad: kisiAdi(kisi),
  yuzler: YUZLER.flatMap((yuz) => {
    const foto = kisi.yuzler[yuz]?.foto;
    return foto ? [{ yuz, kod: foto, yerel: true }] : [];
  }),
});

/**
 * Kartın küçük resmi. Fotoğraf çekilmediyse taslak resim, hazırlanırken ya da okunurken parıltı görünür.
 * Fotoğraf açılamazsa kutuda bunu söyleyen yazı durur. Kutu dar ise yalnız uyarı simgesi görünür.
 */
export function KucukKart({
  kisi,
  yuz,
  buyut,
}: {
  kisi: SahaKisisi;
  yuz: Yuz;
  buyut?: { no: number; ac: (dugme: HTMLButtonElement) => void };
}) {
  const { t } = useTranslation();
  const cekilen = kisi.yuzler[yuz];
  const { adres, cizilemedi } = useFotografAdresi(useSahaFotosu(cekilen?.foto));
  const [acilan, setAcilan] = useState<string>();
  if (!cekilen) return <KartSablonu yuz={yuz} />;
  const resim =
    adres === null ? (
      <span className={stiller.acilamadi} data-parca="fotograf-acilamadi">
        <WarningIcon aria-hidden size={20} />
        <span>{t('kartvizit:acilamadi')}</span>
      </span>
    ) : (
      <span
        className={stiller.parilti}
        data-gecis={!adres || cekilen.okuma === 'bekliyor' ? 'parilti' : undefined}
      >
        {adres ? (
          <img
            src={adres}
            alt=""
            className={stiller.resim}
            onLoad={buyut ? () => setAcilan(cekilen.foto) : undefined}
            onError={cizilemedi}
          />
        ) : (
          <span className={stiller.resim} data-parca="fotograf-hazirlaniyor" />
        )}
      </span>
    );
  if (!buyut) return resim;
  const { no } = buyut;
  const acildi = adres && acilan === cekilen.foto;
  function duyuru() {
    if (adres === null) {
      return yuz === 'on'
        ? t('saha:kartlar.onAcilamadi', { no })
        : t('saha:kartlar.arkaAcilamadi', { no });
    }
    if (!acildi) return null;
    return yuz === 'on'
      ? t('saha:kartlar.onCekildi', { no })
      : t('saha:kartlar.arkaCekildi', { no });
  }
  return (
    <>
      <button
        type="button"
        className={stiller.fotografDugmesi}
        aria-haspopup="dialog"
        onClick={(olay) => buyut.ac(olay.currentTarget)}
      >
        {/* Ekran okuyucu düğmenin adından sonra fotoğraf hatasını da okur. */}
        <span className={stiller.gizliAd}>
          {yuz === 'on' ? t('saha:kartlar.buyut.on', { no }) : t('saha:kartlar.buyut.arka', { no })}
        </span>{' '}
        {resim}
      </button>
      {/* Yazıları okuma durumu ayrı bildirilir. Burada yalnız bu yüzün fotoğrafı duyurulur. */}
      <span role="status" aria-atomic="true" className={saha.ekranDisi}>
        {duyuru()}
      </span>
      {acildi ? (
        <p className={stiller.cekildi} aria-hidden="true">
          <CheckIcon aria-hidden size={20} /> {t('saha:kartlar.cekildi')}
        </p>
      ) : null}
    </>
  );
}

/** Kişinin kartını tam ekran açan pencere. Son fotoğraf, pencere kapandıktan sonra silinir. */
export function useKisiKarti(model: KartAkisi, kisi: SahaKisisi, no: number) {
  const { t } = useTranslation();
  const silinecek = useRef<string | null>(null);
  const { pencere: islemler } = model.cekim;
  const { cizilir, ac, pencere } = useKartPenceresi(`cekim-${kisi.kimlik}`, {
    kapaninca: () => {
      if (silinecek.current) void islemler.sil(silinecek.current);
      silinecek.current = null;
    },
  });
  const kart = cihazKarti(kisi);
  return {
    ac,
    pencere: cizilir ? (
      <KartPenceresi
        {...pencere}
        ad={kart.ad || t('saha:kartlar.kisi', { no })}
        kartlar={[kart]}
        donus={t('kartvizit:kaydaDonun')}
        model={
          model.kilitli || model.mesgul
            ? undefined
            : {
                ...islemler,
                sil: (foto) => {
                  if (yuzleri(kisi).length > 1) return islemler.sil(foto);
                  silinecek.current = foto;
                  return Promise.resolve(foto);
                },
              }
        }
      />
    ) : null,
  };
}

/** "Kartı açın" düğmesi. Kart yoksa hiçbir şey çizmez. */
export function KartiAcin({ model, kisi, no }: { model: KartAkisi; kisi: SahaKisisi; no: number }) {
  const { t } = useTranslation();
  const { ac, pencere } = useKisiKarti(model, kisi, no);
  const ilk = kisi.yuzler.on ? 'on' : 'arka';
  return (
    <>
      <IkincilDugme
        icon={<IdentificationCardIcon aria-hidden size={20} />}
        aria-haspopup="dialog"
        onClick={(olay) => ac(olay.currentTarget, ilk)}
      >
        {t('saha:kartlar.ac')}
      </IkincilDugme>
      {pencere}
    </>
  );
}

/** Okunamayan yüzün nedeni ve ne yapılacağı. */
export function OkumaSorunu({
  model,
  kisi,
  yuz,
}: {
  model: KartAkisi;
  kisi: SahaKisisi;
  yuz: Yuz;
}) {
  const { t } = useTranslation();
  const bu = kisi.yuzler[yuz];
  if (bu?.okuma !== 'okunmadi' && bu?.okuma !== 'cok-kart') return null;
  const cok = bu.okuma === 'cok-kart';
  const yenidenCekilir = !model.kilitli && (cok || (bu.bulanik && bu.deneme < EN_COK_DENEME));
  const neden = cok
    ? t('saha:kartlar.cokKart')
    : bu.bulanik
      ? t('saha:kartlar.okunmuyor')
      : (bu.cumle ?? t('saha:kartlar.okunamadi'));
  return (
    <div className={stiller.bolum} data-parca="okuma-sorunu">
      <p className={stiller.uyari}>
        <WarningIcon aria-hidden size={20} />
        <span>
          {neden} {bu.bulanik && !yenidenCekilir ? t('saha:kartlar.sizYazin') : null}
        </span>
      </p>
      {yenidenCekilir ? (
        <FotografSecici
          kamera
          disabled={model.mesgul}
          icon={<CameraIcon aria-hidden size={20} />}
          secildi={([dosya]) => dosya && void model.cekim.yuzCek(kisi.kimlik, yuz, dosya)}
        >
          {t('kartvizit:yenidenCek')}
        </FotografSecici>
      ) : null}
    </div>
  );
}

/** Kartın ön ve arka yüzü yan yana. Çekilmeyen yüzde taslak resim ve "Çekin" düğmesi vardır. */
export function KartYuzleri({
  model,
  kisi,
  no,
}: {
  model: KartAkisi;
  kisi: SahaKisisi;
  no: number;
}) {
  const { t } = useTranslation();
  const { ac, pencere } = useKisiKarti(model, kisi, no);
  return (
    <>
      <div className={stiller.yuzler}>
        {YUZLER.map((yuz) => (
          <div key={yuz} className={stiller.yuz} data-yuz={yuz}>
            <YuzAdi yuz={yuz} />
            {kisi.yuzler[yuz] ? (
              <KucukKart kisi={kisi} yuz={yuz} buyut={{ no, ac: (dugme) => ac(dugme, yuz) }} />
            ) : (
              <>
                <KartSablonu yuz={yuz} />
                <FotografSecici
                  kamera
                  disabled={model.mesgul}
                  icon={<CameraIcon aria-hidden size={20} />}
                  aria-label={t(yuz === 'on' ? 'saha:kartlar.cek.on' : 'saha:kartlar.cek.arka', {
                    no,
                  })}
                  secildi={([dosya]) => dosya && void model.cekim.yuzCek(kisi.kimlik, yuz, dosya)}
                >
                  {t('kartvizit:cek')}
                </FotografSecici>
              </>
            )}
          </div>
        ))}
      </div>
      {YUZLER.map((yuz) => (
        <OkumaSorunu key={yuz} model={model} kisi={kisi} yuz={yuz} />
      ))}
      {pencere}
    </>
  );
}

/**
 * Kartın ön yüzünü çeken büyük düğme. İçinde ön yüzün taslak resmi durur.
 * `kisi` verilirse kart o kişinindir, verilmezse her fotoğraf yeni bir kişidir.
 */
export function KameraDugmesi({
  model,
  ana = false,
  kisi,
}: {
  model: KartAkisi;
  ana?: boolean;
  kisi?: SahaKisisi;
}) {
  const { t } = useTranslation();
  return (
    <FotografSecici
      kamera
      ana={ana}
      block
      disabled={model.mesgul}
      bekliyor={model.cekim.bekliyor}
      secildi={(dosyalar) => {
        const [ilk] = dosyalar;
        if (!kisi) void model.cekim.kartEkle(dosyalar);
        else if (ilk) void model.cekim.yuzCek(kisi.kimlik, 'on', ilk);
      }}
    >
      <span className={stiller.kameraIci}>
        <span className={stiller.kameraKarti}>
          <KartSablonu yuz="on" />
        </span>
        <span>{t('saha:kartlar.onYuzuCekin')}</span>
        <CameraIcon aria-hidden size={24} />
      </span>
    </FotografSecici>
  );
}

/** Çekimin iletileri: fotoğraf açılmadı, telefonda yer yok ya da kart silindi. */
export function CekimIletileri({ model }: { model: KartAkisi }) {
  const { t } = useTranslation();
  const { cekim } = model;
  return (
    <div aria-live="polite" className={stiller.bolum}>
      {cekim.hata ? <p className={saha.hata}>{cekim.hata}</p> : null}
      {cekim.yerYok ? (
        <p className={stiller.uyari}>
          <WarningIcon aria-hidden size={20} /> <span>{t('saha:kartlar.yerYok')}</span>
        </p>
      ) : null}
      {model.taslak.silinen ? (
        <div className={stiller.icin}>
          <span>{t('saha:kartlar.silindi')}</span>
          <IkincilDugme
            disabled={model.mesgul}
            icon={<ArrowCounterClockwiseIcon aria-hidden size={20} />}
            onClick={cekim.geriAl}
          >
            {t('saha:not.geriAl')}
          </IkincilDugme>
        </div>
      ) : null}
    </div>
  );
}

/** Kişinin kartı: küçük resim ve "Kartı açın". Kart yoksa çekme düğmesi durur. */
export function KisininKarti({ model, kisi }: { model: KartAkisi; kisi: SahaKisisi }) {
  if (!kartliMi(kisi)) return model.kilitli ? null : <KameraDugmesi model={model} kisi={kisi} />;
  return (
    <>
      <div className={stiller.kisi}>
        <span className={stiller.kucukKart}>
          <KucukKart kisi={kisi} yuz={kisi.yuzler.on ? 'on' : 'arka'} />
        </span>
        <KartiAcin model={model} kisi={kisi} no={model.taslak.kisiler.indexOf(kisi) + 1} />
      </div>
      <OkumaSorunu model={model} kisi={kisi} yuz="on" />
    </>
  );
}
