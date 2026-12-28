/**
 * "Yapay zekâ" ekranının çekmeceleri: anahtar ekleme, değer değiştirme, sağlayıcı ekleme ve modeller.
 * Çekmece telefonda alttan, masaüstünde sağdan açılır. Kapanınca odak onu açan düğmeye döner.
 * Gönderim sürerken çekmece kapanmaz. Hata olursa çekmece açık kalır ve sunucunun cümlesi yazar.
 */
import { Drawer, Input } from 'antd';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { YzApiTuru } from '@/baglanti/api/yapayZeka';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import ortak from '../ortak/crm.module.css';
import { GizliAlan, type GizliAlanBaglantisi } from './GizliAlan';
import { KOD_KALIBI } from './model';
import type {
  IslemSonucu,
  ModelDegerleri,
  SaglayiciGorunumu,
  YapayZekaModeli,
} from './useYapayZeka';
import stiller from './YapayZeka.module.css';

interface CekmeceBaglantisi {
  /** Form "iş sürüyor" der. İş sürerken çekmece kapanmaz. */
  mesgulBildir: (mesgul: boolean) => void;
  /** Çekmece kapanırken çalışacak işi kaydeder. Dönen işlev kaydı siler. */
  kapanistaCalistir: (is: () => void) => () => void;
  /** Çekmeceyi kapatır. Önce kayıtlı kapanış işleri çalışır. */
  kapat: () => void;
}

const CekmeceBaglami = createContext<CekmeceBaglantisi>({
  mesgulBildir: () => undefined,
  kapanistaCalistir: () => () => undefined,
  kapat: () => undefined,
});

interface CekmeceOzellikleri {
  acik: boolean;
  kapat: () => void;
  baslik: string;
  children: ReactNode;
}

/**
 * Çekmecenin kabuğu. İçerik çekmece kapanınca yok edilir.
 * Böylece her açılış boş bir formla başlar ve önceki açılışın yazdıkları kalmaz.
 * Çekmece kapanırken formun kayıtlı işleri çalışır. Örneğin parola kutusu hemen boşalır.
 */
function Cekmece({ acik, kapat, baslik, children }: CekmeceOzellikleri) {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const yasam = useKapanincaKaldir(acik);
  const [mesgul, setMesgul] = useState(false);
  const kapanisIsleri = useRef(new Set<() => void>());
  const sonKapat = useRef(kapat);
  useEffect(() => {
    sonKapat.current = kapat;
  }, [kapat]);
  const baglanti = useMemo<CekmeceBaglantisi>(
    () => ({
      mesgulBildir: setMesgul,
      kapanistaCalistir: (is) => {
        kapanisIsleri.current.add(is);
        return () => kapanisIsleri.current.delete(is);
      },
      kapat: () => {
        for (const is of kapanisIsleri.current) is();
        sonKapat.current();
      },
    }),
    [],
  );
  return (
    <Drawer
      open={acik}
      onClose={mesgul ? undefined : baglanti.kapat}
      placement={genis ? 'right' : 'bottom'}
      size={genis ? 'min(100vw, 30rem)' : 'auto'}
      title={baslik}
      closable={{ 'aria-label': t('yapay-zeka:form.kapat') }}
      keyboard={!mesgul}
      mask={{ closable: !mesgul }}
      {...yasam}
      classNames={{ close: ortak.cekmeceKapat }}
      styles={genis ? undefined : altSayfaStilleri('icerik')}
    >
      <CekmeceBaglami.Provider value={baglanti}>{children}</CekmeceBaglami.Provider>
    </Drawer>
  );
}

interface KabukOzellikleri {
  aciklama?: string;
  gonderEtiketi: string;
  /** Formu gönderir. `true` dönerse çekmece kapanır. Hata cümlesini kendisi gösterir. */
  gonder: () => Promise<boolean>;
  bekliyor: boolean;
  /** Ekranda başka bir işlem sürüyorsa doğrudur. O zaman form gönderilmez. */
  baskaIsSuruyor: boolean;
  hata: string | null;
  /** Gönderim başarısız olunca odağı düzeltilecek alana verir. */
  hataOdagi?: () => void;
  children: ReactNode;
}

/** Formun ortak kabuğu: açıklama, alanlar, hata satırı ve iki düğme. */
function Kabuk({
  aciklama,
  gonderEtiketi,
  gonder,
  bekliyor,
  baskaIsSuruyor,
  hata,
  hataOdagi,
  children,
}: KabukOzellikleri) {
  const { t } = useTranslation();
  const { mesgulBildir, kapat } = useContext(CekmeceBaglami);
  useEffect(() => {
    mesgulBildir(bekliyor);
    return () => mesgulBildir(false);
  }, [bekliyor, mesgulBildir]);

  function gonderildi(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    // Başka bir işlem sürerken form gönderilmez. Böylece yazılan değer boşuna silinmez.
    if (bekliyor || baskaIsSuruyor) return;
    void gonder().then((tamam) => {
      if (tamam) kapat();
      // Alanlar yeniden açılınca odak düzeltilecek alana gider.
      else requestAnimationFrame(() => hataOdagi?.());
    });
  }

  return (
    // Tarayıcının kendi doğrulaması kapalıdır. Hata cümlesini ekran yazar.
    // Yöntem "post"tur: betik çalışmasa da alanlar adrese yazılmaz.
    <form
      className={stiller.form}
      method="post"
      onSubmit={gonderildi}
      noValidate
      autoComplete="off"
    >
      {aciklama ? <p className={ortak.cumle}>{aciklama}</p> : null}
      {children}
      {hata ? (
        <p className={ortak.hataSatiri} role="alert">
          {hata}
        </p>
      ) : null}
      {baskaIsSuruyor ? (
        <p className={ortak.ikincilCumle} role="status">
          {t('yapay-zeka:sonuc.mesgul')}
        </p>
      ) : null}
      <div className={stiller.formDugmeleri}>
        <AnaDugme htmlType="submit" loading={bekliyor} disabled={baskaIsSuruyor}>
          {gonderEtiketi}
        </AnaDugme>
        <IkincilDugme disabled={bekliyor} onClick={kapat}>
          {t('yapay-zeka:form.vazgec')}
        </IkincilDugme>
      </div>
    </form>
  );
}

/** Çekmece kapanırken parola kutusunu boşaltır. Kapanış hareketi sürerken de değer kalmaz. */
function useKapanistaSil(gizli: RefObject<GizliAlanBaglantisi | null>) {
  const { kapanistaCalistir } = useContext(CekmeceBaglami);
  useEffect(() => kapanistaCalistir(() => gizli.current?.sil()), [gizli, kapanistaCalistir]);
}

interface AlanOzellikleri {
  kimlik: string;
  etiket: string;
  yardim?: string;
  hata?: string | null;
  children: (aciklayanlar: string) => ReactNode;
}

/** Form alanı: görünür etiket, yardım cümlesi, denetim ve hata cümlesi. */
function Alan({ kimlik, etiket, yardim, hata, children }: AlanOzellikleri) {
  const aciklayanlar = [yardim ? `${kimlik}-yardim` : '', hata ? `${kimlik}-hata` : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={stiller.alan}>
      <label htmlFor={kimlik} className={stiller.alanEtiketi}>
        {etiket}
      </label>
      {yardim ? (
        <p id={`${kimlik}-yardim`} className={stiller.yardim}>
          {yardim}
        </p>
      ) : null}
      {children(aciklayanlar)}
      {hata ? (
        <p id={`${kimlik}-hata`} className={ortak.hataSatiri}>
          {hata}
        </p>
      ) : null}
    </div>
  );
}

/** Formun gönderim durumu: süren istek ve sunucunun hata cümlesi. */
function useGonderim() {
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  async function calistir(islem: () => Promise<IslemSonucu>, ek = ''): Promise<boolean> {
    setBekliyor(true);
    setHata(null);
    try {
      const sonuc = await islem();
      if (!sonuc.tamam) setHata([sonuc.metin, ek].filter(Boolean).join(' '));
      return sonuc.tamam;
    } finally {
      setBekliyor(false);
    }
  }
  return { bekliyor, hata, setHata, calistir };
}

export interface AnahtarEkleOzellikleri {
  acik: boolean;
  kapat: () => void;
  model: YapayZekaModeli;
  /** Çekmece bu sağlayıcı seçili açılır. Verilmezse kullanıcı sağlayıcıyı seçer. */
  saglayici: string | null;
}

/**
 * Anahtar ekleme çekmecesi. Bir sağlayıcıya istenen sayıda anahtar eklenir.
 * Seçim listesi ekli sağlayıcıları ve henüz ekli olmayan bilinen sağlayıcıları taşır.
 * Bilinen sağlayıcıya ilk anahtar eklenince sunucu sağlayıcıyı kendiliğinden ekler.
 * Adresi gereken sağlayıcı (örneğin Azure) önce "Sağlayıcı ekleyin" ile eklenir.
 */
export function AnahtarEkleCekmecesi({ acik, kapat, model, saglayici }: AnahtarEkleOzellikleri) {
  const { t } = useTranslation();
  return (
    <Cekmece acik={acik} kapat={kapat} baslik={t('yapay-zeka:form.anahtarEkleBaslik')}>
      <AnahtarEkleFormu model={model} saglayici={saglayici} />
    </Cekmece>
  );
}

function AnahtarEkleFormu({
  model,
  saglayici,
}: Pick<AnahtarEkleOzellikleri, 'model' | 'saglayici'>) {
  const { t } = useTranslation();
  const kok = useId();
  const gizli = useRef<GizliAlanBaglantisi>(null);
  const ekliler = model.saglayicilar.map((s) => ({ value: s.kod, label: s.ad }));
  const yeniler = model.eklenebilir
    .filter((s) => !s.adresGerekli)
    .map((s) => ({ value: s.kod, label: s.ad }));
  const [kod, setKod] = useState<string | null>(saglayici ?? ekliler[0]?.value ?? null);
  const [etiket, setEtiket] = useState('');
  const [hatalar, setHatalar] = useState<{ kod?: string; etiket?: string; deger?: string }>({});
  const gonderim = useGonderim();
  const yeniSaglayici = kod !== null && yeniler.some((s) => s.value === kod);

  useKapanistaSil(gizli);

  async function gonder(): Promise<boolean> {
    const temizEtiket = etiket.trim();
    // Önce kutudaki değer dışarı verilmeden denetlenir. Eksik varsa istek gitmez.
    const durum = gizli.current?.durum() ?? 'bos';
    const bulunan = {
      kod: kod === null ? t('yapay-zeka:form.saglayiciSec') : undefined,
      etiket: temizEtiket === '' ? t('yapay-zeka:form.etiketBos') : undefined,
      deger:
        durum === 'bos'
          ? t('yapay-zeka:form.degerBos')
          : durum === 'gecersiz'
            ? t('yapay-zeka:form.degerGecersiz')
            : undefined,
    };
    setHatalar(bulunan);
    if (kod === null || bulunan.etiket || bulunan.deger) return false;
    // Değer kutudan alınır ve kutu hemen boşalır. Değer yalnız bu işlevin içinde yaşar.
    const deger = gizli.current?.degeriAlVeSil() ?? '';
    return gonderim.calistir(
      () => model.anahtarEkle(kod, temizEtiket, deger),
      t('yapay-zeka:form.degerSilindi'),
    );
  }

  return (
    <Kabuk
      aciklama={t('yapay-zeka:anahtar.tanim')}
      gonderEtiketi={t('yapay-zeka:form.anahtarEkleKaydet')}
      gonder={gonder}
      hataOdagi={() => gizli.current?.odakla()}
      bekliyor={gonderim.bekliyor}
      baskaIsSuruyor={model.bekleyen !== null && !gonderim.bekliyor}
      hata={gonderim.hata}
    >
      <div className={stiller.alan}>
        <MarkaliSecim
          id={`${kok}-saglayici`}
          etiket={t('yapay-zeka:form.saglayici')}
          value={kod ?? undefined}
          placeholder={t('yapay-zeka:form.saglayiciSec')}
          onChange={(deger) => setKod(deger)}
          options={[
            ...(ekliler.length > 0
              ? [{ label: t('yapay-zeka:form.ekliGrubu'), options: ekliler }]
              : []),
            ...(yeniler.length > 0
              ? [{ label: t('yapay-zeka:form.yeniGrubu'), options: yeniler }]
              : []),
          ]}
        />
        {hatalar.kod ? <p className={ortak.hataSatiri}>{hatalar.kod}</p> : null}
        {yeniSaglayici ? (
          <p className={stiller.yardim}>{t('yapay-zeka:form.yeniSaglayiciNotu')}</p>
        ) : null}
      </div>
      <Alan
        kimlik={`${kok}-etiket`}
        etiket={t('yapay-zeka:form.etiket')}
        yardim={t('yapay-zeka:form.etiketYardim')}
        hata={hatalar.etiket}
      >
        {(aciklayanlar) => (
          <Input
            id={`${kok}-etiket`}
            value={etiket}
            maxLength={80}
            autoComplete="off"
            aria-required="true"
            aria-invalid={hatalar.etiket ? true : undefined}
            aria-describedby={aciklayanlar}
            className={stiller.kontrol}
            onChange={(olay) => setEtiket(olay.target.value)}
          />
        )}
      </Alan>
      <Alan
        kimlik={`${kok}-deger`}
        etiket={t('yapay-zeka:form.deger')}
        yardim={t('yapay-zeka:form.degerYardim')}
        hata={hatalar.deger}
      >
        {(aciklayanlar) => (
          <GizliAlan
            ref={gizli}
            kimlik={`${kok}-deger`}
            aciklayanlar={aciklayanlar}
            gecersiz={Boolean(hatalar.deger)}
            devreDisi={gonderim.bekliyor}
          />
        )}
      </Alan>
    </Kabuk>
  );
}

export interface DegerOzellikleri {
  /** Değeri değişecek anahtar. `null` ise çekmece kapalıdır. */
  anahtar: { kimlik: string; etiket: string } | null;
  kapat: () => void;
  model: YapayZekaModeli;
}

/** Anahtarın değerini değiştirme çekmecesi. Eski değer gösterilmez. Kullanıcı yeni değeri baştan yazar. */
export function DegerCekmecesi({ anahtar, kapat, model }: DegerOzellikleri) {
  const { t } = useTranslation();
  // Çekmece kapanırken başlık boş kalmasın diye son anahtar hatırlanır.
  const [son, setSon] = useState(anahtar);
  if (anahtar !== null && anahtar.kimlik !== son?.kimlik) setSon(anahtar);
  return (
    <Cekmece
      acik={anahtar !== null}
      kapat={kapat}
      baslik={t('yapay-zeka:form.degerBaslik', { etiket: son?.etiket ?? '' })}
    >
      {son ? <DegerFormu key={son.kimlik} kimlik={son.kimlik} model={model} /> : null}
    </Cekmece>
  );
}

function DegerFormu({ kimlik, model }: { kimlik: string; model: YapayZekaModeli }) {
  const { t } = useTranslation();
  const kok = useId();
  const gizli = useRef<GizliAlanBaglantisi>(null);
  const [degerHatasi, setDegerHatasi] = useState<string | null>(null);
  const gonderim = useGonderim();

  useKapanistaSil(gizli);

  async function gonder(): Promise<boolean> {
    // Önce kutudaki değer dışarı verilmeden denetlenir. Eksik varsa istek gitmez.
    const durum = gizli.current?.durum() ?? 'bos';
    if (durum !== 'tamam') {
      setDegerHatasi(
        durum === 'bos' ? t('yapay-zeka:form.degerBos') : t('yapay-zeka:form.degerGecersiz'),
      );
      return false;
    }
    setDegerHatasi(null);
    // Değer kutudan alınır ve kutu hemen boşalır. Değer yalnız bu işlevin içinde yaşar.
    const deger = gizli.current?.degeriAlVeSil() ?? '';
    return gonderim.calistir(
      () => model.degeriYenile(kimlik, deger),
      t('yapay-zeka:form.degerSilindi'),
    );
  }

  return (
    <Kabuk
      aciklama={t('yapay-zeka:form.degerAciklama')}
      gonderEtiketi={t('yapay-zeka:form.degerKaydet')}
      gonder={gonder}
      hataOdagi={() => gizli.current?.odakla()}
      bekliyor={gonderim.bekliyor}
      baskaIsSuruyor={model.bekleyen !== null && !gonderim.bekliyor}
      hata={gonderim.hata}
    >
      <Alan
        kimlik={`${kok}-deger`}
        etiket={t('yapay-zeka:form.deger')}
        yardim={t('yapay-zeka:form.degerYardim')}
        hata={degerHatasi}
      >
        {(aciklayanlar) => (
          <GizliAlan
            ref={gizli}
            kimlik={`${kok}-deger`}
            aciklayanlar={aciklayanlar}
            gecersiz={degerHatasi !== null}
            devreDisi={gonderim.bekliyor}
          />
        )}
      </Alan>
    </Kabuk>
  );
}

const OZEL = '__ozel__';

function apiTuruAdi(t: TFunction, tur: YzApiTuru): string {
  switch (tur) {
    case 'anthropic_messages':
      return t('yapay-zeka:apiTuru.anthropicMessages');
    case 'responses':
      return t('yapay-zeka:apiTuru.responses');
    case 'gemini':
      return t('yapay-zeka:apiTuru.gemini');
    case 'chat_completions':
      return t('yapay-zeka:apiTuru.chatCompletions');
  }
}

export interface SaglayiciEkleOzellikleri {
  acik: boolean;
  kapat: () => void;
  model: YapayZekaModeli;
}

/**
 * Sağlayıcı ekleme çekmecesi. Liste sunucunun verdiği eklenebilir sağlayıcılardır.
 * Adres alanı yalnız sunucu "adres gerekli" dediğinde ve özel sağlayıcıda görünür.
 * Özel sağlayıcıda kullanıcı kodu, konuşma biçimini ve adresi kendisi yazar.
 */
export function SaglayiciEkleCekmecesi({ acik, kapat, model }: SaglayiciEkleOzellikleri) {
  const { t } = useTranslation();
  return (
    <Cekmece acik={acik} kapat={kapat} baslik={t('yapay-zeka:form.saglayiciEkleBaslik')}>
      <SaglayiciEkleFormu model={model} />
    </Cekmece>
  );
}

function SaglayiciEkleFormu({ model }: Pick<SaglayiciEkleOzellikleri, 'model'>) {
  const { t } = useTranslation();
  const kok = useId();
  const [secim, setSecim] = useState<string>(model.eklenebilir[0]?.kod ?? OZEL);
  const [kod, setKod] = useState('');
  const [adres, setAdres] = useState('');
  const [api, setApi] = useState<YzApiTuru>(model.apiTurleri.at(-1) ?? 'chat_completions');
  const [hatalar, setHatalar] = useState<{ kod?: string; adres?: string }>({});
  const gonderim = useGonderim();
  const ozel = secim === OZEL;
  const adresGerekli =
    ozel || model.eklenebilir.find((s) => s.kod === secim)?.adresGerekli === true;

  async function gonder(): Promise<boolean> {
    const temizKod = kod.trim();
    const temizAdres = adres.trim();
    const bulunan = {
      kod: ozel && !KOD_KALIBI.test(temizKod) ? t('yapay-zeka:form.kodGecersiz') : undefined,
      adres: adresGerekli && temizAdres === '' ? t('yapay-zeka:form.adresBos') : undefined,
    };
    setHatalar(bulunan);
    if (bulunan.kod || bulunan.adres) return false;
    return gonderim.calistir(() =>
      model.saglayiciEkle({
        kod: ozel ? temizKod : secim,
        ...(adresGerekli ? { taban_adres: temizAdres } : {}),
        ...(ozel ? { api } : {}),
      }),
    );
  }

  return (
    <Kabuk
      aciklama={t('yapay-zeka:form.saglayiciEkleAciklama')}
      gonderEtiketi={t('yapay-zeka:form.saglayiciEkleKaydet')}
      gonder={gonder}
      bekliyor={gonderim.bekliyor}
      baskaIsSuruyor={model.bekleyen !== null && !gonderim.bekliyor}
      hata={gonderim.hata}
    >
      <div className={stiller.alan}>
        <MarkaliSecim
          id={`${kok}-secim`}
          etiket={t('yapay-zeka:form.hangiSaglayici')}
          value={secim}
          onChange={(deger) => setSecim(deger)}
          options={[
            ...model.eklenebilir.map((s) => ({ value: s.kod, label: s.ad })),
            { value: OZEL, label: t('yapay-zeka:form.ozel') },
          ]}
        />
      </div>
      {ozel ? (
        <>
          <Alan
            kimlik={`${kok}-kod`}
            etiket={t('yapay-zeka:form.kod')}
            yardim={t('yapay-zeka:form.kodYardim')}
            hata={hatalar.kod}
          >
            {(aciklayanlar) => (
              <Input
                id={`${kok}-kod`}
                value={kod}
                maxLength={64}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-required="true"
                aria-invalid={hatalar.kod ? true : undefined}
                aria-describedby={aciklayanlar}
                className={stiller.kontrol}
                onChange={(olay) => setKod(olay.target.value)}
              />
            )}
          </Alan>
          <div className={stiller.alan}>
            <MarkaliSecim
              id={`${kok}-api`}
              etiket={t('yapay-zeka:form.apiTuru')}
              value={api}
              onChange={(deger) => {
                const secilen = model.apiTurleri.find((tur) => tur === deger);
                if (secilen) setApi(secilen);
              }}
              options={model.apiTurleri.map((tur) => ({ value: tur, label: apiTuruAdi(t, tur) }))}
            />
          </div>
        </>
      ) : null}
      {adresGerekli ? (
        <Alan
          kimlik={`${kok}-adres`}
          etiket={t('yapay-zeka:form.adres')}
          yardim={t('yapay-zeka:form.adresYardim')}
          hata={hatalar.adres}
        >
          {(aciklayanlar) => (
            <Input
              id={`${kok}-adres`}
              type="url"
              inputMode="url"
              value={adres}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-required="true"
              aria-invalid={hatalar.adres ? true : undefined}
              aria-describedby={aciklayanlar}
              className={stiller.kontrol}
              onChange={(olay) => setAdres(olay.target.value)}
            />
          )}
        </Alan>
      ) : null}
    </Kabuk>
  );
}

export interface ModellerOzellikleri {
  /** Modelleri değişecek sağlayıcı. `null` ise çekmece kapalıdır. */
  saglayici: SaglayiciGorunumu | null;
  kapat: () => void;
  model: YapayZekaModeli;
}

/** Kademe modellerini değiştirme çekmecesi. Her kademenin bir model adı vardır. */
export function ModellerCekmecesi({ saglayici, kapat, model }: ModellerOzellikleri) {
  const { t } = useTranslation();
  // Çekmece kapanırken başlık boş kalmasın diye son sağlayıcı hatırlanır.
  const [son, setSon] = useState(saglayici);
  if (saglayici !== null && saglayici.kod !== son?.kod) setSon(saglayici);
  return (
    <Cekmece
      acik={saglayici !== null}
      kapat={kapat}
      baslik={t('yapay-zeka:form.modellerBaslik', { ad: son?.ad ?? '' })}
    >
      {son ? (
        <ModellerFormu key={(saglayici ?? son).kod} saglayici={saglayici ?? son} model={model} />
      ) : null}
    </Cekmece>
  );
}

function ModellerFormu({
  saglayici,
  model,
}: {
  saglayici: SaglayiciGorunumu;
  model: YapayZekaModeli;
}) {
  const { t } = useTranslation();
  const kok = useId();
  const [degerler, setDegerler] = useState<Record<string, string>>(() =>
    Object.fromEntries(saglayici.modeller.map((m) => [m.kod, m.model ?? ''])),
  );
  const gonderim = useGonderim();

  async function gonder(): Promise<boolean> {
    const oku = (kademe: string) => degerler[kademe]?.trim() || null;
    const modeller: ModelDegerleri = {
      hizli: oku('hizli'),
      dengeli: oku('dengeli'),
      guclu: oku('guclu'),
    };
    return gonderim.calistir(() => model.modelleriKaydet(saglayici.kod, modeller));
  }

  return (
    <Kabuk
      aciklama={t('yapay-zeka:form.modellerAciklama')}
      gonderEtiketi={t('yapay-zeka:form.modellerKaydet')}
      gonder={gonder}
      bekliyor={gonderim.bekliyor}
      baskaIsSuruyor={model.bekleyen !== null && !gonderim.bekliyor}
      hata={gonderim.hata}
    >
      {saglayici.modeller.map((kademe) => (
        <Alan
          key={kademe.kod}
          kimlik={`${kok}-${kademe.kod}`}
          etiket={t('yapay-zeka:form.modelEtiketi', { kademe: kademe.ad })}
        >
          {(aciklayanlar) => (
            <Input
              id={`${kok}-${kademe.kod}`}
              value={degerler[kademe.kod] ?? ''}
              maxLength={120}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-describedby={aciklayanlar || undefined}
              className={stiller.kontrol}
              onChange={(olay) =>
                setDegerler((onceki) => ({ ...onceki, [kademe.kod]: olay.target.value }))
              }
            />
          )}
        </Alan>
      ))}
    </Kabuk>
  );
}

/** Frappe ekranından alınamayan sağlayıcılar. Liste boşsa hiçbir şey çizilmez. */
export function FrappeNotu({ model }: { model: YapayZekaModeli }) {
  const { t } = useTranslation();
  if (model.frappeEslenemeyenler.length === 0) return null;
  return (
    <BilgiKutusu baslik={t('yapay-zeka:frappe.baslik')}>
      {model.frappeEslenemeyenler.map((satir) => (
        <p key={satir.kod} className={ortak.cumle}>
          {t('yapay-zeka:frappe.satir', { kod: satir.kod, neden: satir.neden })}
        </p>
      ))}
    </BilgiKutusu>
  );
}
