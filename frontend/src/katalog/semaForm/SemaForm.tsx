import { DatePicker, Form, Input, InputNumber, Select, Switch } from 'antd';
import type { SelectProps, SwitchProps } from 'antd';
import trTR from 'antd/es/date-picker/locale/tr_TR';
import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/tr';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { alanHatasi, antdKurallari, bosMu, type Ceviri } from './dogrulama';
import { alanTuruBelirle, type AlanTuru } from './eslestirme';
import {
  KalkanBaglami,
  OneriBaglami,
  OneriliMetin,
  uymayanDegerler,
  type KalkanDegerler,
  type SemaFormOnerileri,
} from './OneriliMetin';
import {
  nesneMi,
  secenekEtiketi,
  siraliAlanlar,
  yardimMetni,
  type FormVerisi,
  type JsonSema,
} from './sema';
import { TAKVIM } from '../takvim';
import { IKINCI_GONDER_OZNITELIGI } from './ikinciGonder';
import stiller from './SemaForm.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { secenekSayisiniSay, useAcilirYerlesimi } from '@/katalog/MarkaliSecim/acilirYerlesimi';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TelefonGirisi } from '@/katalog/TelefonGirisi';
import {
  ALAN_KURALLARI,
  kararVer,
  SECIM_KURALLARI,
  type AlanDurumu,
} from '@/tasarim/sistem/kurallar';
import { sayiyiOku } from '@/uygulama/bicim';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { tanim } from './tanim';
import { useListeAdi } from './useListeAdi';

type EnAzBiri = NonNullable<JsonSema['x-en-az-biri']>;

const ONERI_YOK: SemaFormOnerileri = {};

/** Türkçede nokta binleri ayırır. `50.000` yazan kullanıcı elli bin demek ister. */
const TURKCE_SAYI = { decimalSeparator: ',', parser: sayiyiOku };

/** Formun bir başlığı ve başlığın altındaki alan adları. */
export interface SemaFormGrubu {
  baslik: string;
  alanlar: readonly string[];
}

export interface SemaFormOzellikleri {
  /** Sunucudan gelen nesne şeması. Alanlar `properties` içindedir. */
  sema: JsonSema;
  /** Formun ilk değerleri. Şemadaki `default` değerlerinin önüne geçer. */
  baslangic?: FormVerisi;
  /** Form geçerliyse çağrılır. Boş alanlar veriye konmaz. Tarih `YYYY-MM-DD` olur. */
  onGonder: (veri: FormVerisi) => void;
  /**
   * Her değişiklikte formun canlı değerini verir. Boş alanlar veriye konmaz.
   * Örneğin önizleme bu değeri kullanır. Değer doğrulanmamıştır.
   */
  onDegis?: (veri: FormVerisi) => void;
  /** Gönder düğmesinin metni. Fiille biter, örneğin "Ayarları kaydedin". */
  gonderEtiketi: string;
  devreDisi?: boolean;
  /**
   * Kayıt sürüyor. Düğme bekleme gösterir ve ikinci gönderim olmaz. `devreDisi` gibi düğmeyi kapatmaz.
   * Klavye odağı bu yüzden düğmede kalır.
   */
  gonderiliyor?: boolean;
  /** Gönder düğmesinin hemen üstünde duran sonuç. `gonderYeri` "form" iken çizilir. */
  sonuc?: ReactNode;
  /** Sayfada birden çok form varsa alan kimliklerini ayırır. Form öğesinin `id` değeri de budur. */
  formKimligi?: string;
  /**
   * Gönder düğmesinin yeri. Varsayılan "form": düğme formun sonundadır.
   * "disari" verilirse form düğme çizmez. Düğmeyi formu saran katman kendi sabit alt alanında çizer:
   * `<button type="submit" form={formKimligi}>`. Böylece uzun formda ana düğme hep görünür.
   */
  gonderYeri?: 'form' | 'disari';
  /**
   * Uzun formu başlıklara ayırır. Alanın kendisi yine şemadan gelir, burada yalnız yeri seçilir.
   * Şemada olmayan alan adı atlanır. Hiçbir grupta olmayan alan `digerBasligi` altında çizilir.
   */
  gruplar?: readonly SemaFormGrubu[];
  /** `x-oneri` taşıyan alanların önerileri. Verilmezse alan düz metin kutusu gibi çalışır. */
  oneriler?: SemaFormOnerileri;
  /**
   * İkinci gönder düğmesi. Aynı formu gönderir, ama başka bir işi başlatır.
   * Örneğin "Kaydedin ve yeni aday ekleyin". Enter tuşu her zaman ana düğmeyi çalıştırır.
   * `gonderYeri` "disari" ise bu düğmeyi de saran katman çizer ve ona `IKINCI_GONDER_OZNITELIGI` verir.
   */
  ikinciGonder?: { etiket: string; onGonder: (veri: FormVerisi) => void };
  /** Gruplara girmeyen alanların başlığı. `gruplar` verilirse kullanılır. */
  digerBasligi?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

type AlanYolu = (string | number)[];

const TARIH_VERI_BICIMI = 'YYYY-MM-DD';
/** İlk biçim ekranda görünür: "30 Kasım 2026 Pazartesi". Ötekiler yazarak girişi kolaylaştırır. */
const TARIH_GORUNUM_BICIMLERI = ['D MMMM YYYY dddd', 'D MMMM YYYY', TARIH_VERI_BICIMI];

/** Şemadaki `default` ve `const` değerlerini ilk değerlerle birleştirir. */
function ilkDegerleriKur(sema: JsonSema, verilen: unknown): unknown {
  if (alanTuruBelirle(sema) === 'nesne') {
    const kaynak = nesneMi(verilen) ? verilen : nesneMi(sema.default) ? sema.default : {};
    const sonuc: FormVerisi = { ...kaynak };
    for (const [ad, alt] of siraliAlanlar(sema)) {
      const deger = ilkDegerleriKur(alt, kaynak[ad]);
      if (deger !== undefined) {
        sonuc[ad] = deger;
      }
    }
    return sonuc;
  }
  if (sema.const !== undefined) {
    return sema.const;
  }
  return verilen !== undefined ? verilen : sema.default;
}

/** Boş metni ve tanımsız değeri gönderilen veriden çıkarır. */
function bosDegerleriAt(deger: unknown): unknown {
  if (Array.isArray(deger)) {
    return deger.map(bosDegerleriAt);
  }
  if (nesneMi(deger)) {
    const sonuc: FormVerisi = {};
    for (const [ad, alt] of Object.entries(deger)) {
      const temiz = bosDegerleriAt(alt);
      if (temiz !== undefined && temiz !== null && temiz !== '') {
        sonuc[ad] = temiz;
      }
    }
    return sonuc;
  }
  return deger;
}

/** Formda görünmeyen değeri taşır. Gizli ve bilinmeyen alanlar için kullanılır. */
function GizliDeger(ozellikler: { value?: unknown }) {
  // Form.Item değeri bu bileşene verir. Değer ekranda çizilmez.
  void ozellikler;
  return null;
}

function EvetHayirAlani({ checked, ...ozellikler }: SwitchProps) {
  const { t } = useTranslation();
  return (
    <span className={stiller.evetHayir}>
      <Switch {...ozellikler} checked={checked} className={stiller.anahtar} />
      <span aria-hidden="true">{checked ? t('form:evet') : t('form:hayir')}</span>
    </span>
  );
}

function BilinmeyenAlan({ ad, sema }: { ad: string; sema: JsonSema }) {
  const { t } = useTranslation();
  useEffect(() => {
    console.warn(`SemaForm: "${ad}" alanının türü desteklenmiyor.`, sema);
  }, [ad, sema]);
  return (
    <div className={stiller.uyari} role="status">
      <strong className={stiller.uyariBasligi}>{t('form:bilinmeyen.baslik')}</strong>
      <p className={stiller.uyariMetni}>{t('form:bilinmeyen.metin', { alan: sema.title ?? ad })}</p>
    </div>
  );
}

interface AlanOzellikleri {
  ad: string;
  sema: JsonSema;
  /** Form içindeki yol. Liste satırında satıra göre yazılır. */
  yol: AlanYolu;
  zorunlu: boolean;
  t: Ceviri;
  /** Bu alan ya da `alanlar` içindeki bir alan dolu olmalı. Hata bu alanın altında görünür. */
  enAzBiri?: EnAzBiri;
}

/**
 * Seçim kutusu. Açılan liste alanın başlığıyla adlandırılır. Form.Item kimliği ve değeri bu bileşene verir.
 */
function SecimAlani({ baslik, onOpenChange, ...ozellikler }: SelectProps & { baslik?: string }) {
  const [acik, setAcik] = useState(false);
  const kimlik = ozellikler.id;
  // Liste açılmadan önce boş yer ölçülür. Liste ekrandan taşmaz ve kendi kutusunu örtmez.
  const secenekSayisi = secenekSayisiniSay(ozellikler.options);
  const { yerlesim, olc } = useAcilirYerlesimi(kimlik, acik, secenekSayisi);
  const aramali = kararVer(SECIM_KURALLARI, { secenekSayisi }) === 'aramali';
  useListeAdi(kimlik, baslik, acik);
  return (
    <Select
      {...ozellikler}
      {...(aramali ? { showSearch: true, optionFilterProp: 'label' } : {})}
      placement={yerlesim.placement}
      listHeight={yerlesim.listHeight}
      onOpenChange={(durum) => {
        if (durum) olc();
        setAcik(durum);
        onOpenChange?.(durum);
      }}
    />
  );
}

function secenekler(sema: JsonSema) {
  return (sema.enum ?? []).map((deger) => ({ value: deger, label: secenekEtiketi(sema, deger) }));
}

/**
 * Alan türüne göre onaylı antd kontrolünü kurar.
 * Bileşen değil, işlevdir. Form.Item değer ve kimlik bilgisini doğrudan bu kontrole verir.
 */
function kontrolKur(ad: string, sema: JsonSema, t: Ceviri): ReactElement {
  switch (alanTuruBelirle(sema)) {
    case 'eposta':
      return (
        <Input type="email" inputMode="email" autoComplete="email" className={stiller.kontrol} />
      );
    case 'adres':
      return <Input type="url" inputMode="url" className={stiller.kontrol} />;
    case 'sayi':
      return <InputNumber {...TURKCE_SAYI} className={stiller.kontrol} />;
    case 'tamSayi':
      return <InputNumber {...TURKCE_SAYI} precision={0} className={stiller.kontrol} />;
    case 'secim':
      return (
        <SecimAlani
          baslik={sema.title}
          options={secenekler(sema)}
          placeholder={sema['x-arama'] ? t('form:aramaliSecimYerTutucu') : t('form:secimYerTutucu')}
          className={stiller.kontrol}
          showSearch={sema['x-arama'] === true}
          optionFilterProp="label"
          notFoundContent={t('form:secimBulunamadi')}
        />
      );
    case 'cokluSecim':
      return (
        <SecimAlani
          baslik={sema.title}
          mode="multiple"
          options={secenekler(sema.items ?? {})}
          placeholder={t('form:secimYerTutucu')}
          className={stiller.kontrol}
        />
      );
    case 'tarih':
      return (
        <DatePicker
          locale={trTR}
          format={TARIH_GORUNUM_BICIMLERI}
          placeholder={t('form:tarihYerTutucu')}
          className={stiller.kontrol}
          {...TAKVIM}
        />
      );
    case 'evetHayir':
      return <EvetHayirAlani />;
    case 'parola':
      return <Input.Password autoComplete="off" className={stiller.kontrol} />;
    case 'telefon':
      return <TelefonGirisi />;
    case 'cokSatir':
      return <Input.TextArea autoSize={{ minRows: 3, maxRows: 10 }} className={stiller.kontrol} />;
    default:
      if (sema['x-oneri'])
        return <OneriliMetin ad={ad} kaynak={sema['x-oneri']} baslik={sema.title} />;
      return <Input className={stiller.kontrol} />;
  }
}

function tarihDegeri(deger: unknown) {
  if (typeof deger !== 'string' || deger === '') {
    return { value: undefined };
  }
  const tarih = dayjs(deger, TARIH_VERI_BICIMI);
  return { value: tarih.isValid() ? tarih : undefined };
}

function tarihiYaz(deger: Dayjs | null | undefined): string | undefined {
  return deger ? deger.format(TARIH_VERI_BICIMI) : undefined;
}

function Liste({ ad, sema, yol, zorunlu, t }: AlanOzellikleri) {
  const satirSemasi = sema.items ?? {};
  const satirNesneMi = alanTuruBelirle(satirSemasi) === 'nesne';
  const yardim = yardimMetni(sema);
  const yardimKimligi = useId();
  const enCok = sema.maxItems ?? Number.POSITIVE_INFINITY;
  const paketAdi = sema['x-paket-adi'];
  const komsu: unknown = Form.useWatch(
    paketAdi ? [...yol.slice(0, -1), paketAdi.alan] : [],
    Form.useFormInstance(),
  );
  const paketli = paketAdi !== undefined && komsu === paketAdi.deger;
  return (
    <fieldset className={stiller.alanGrubu} aria-describedby={yardim ? yardimKimligi : undefined}>
      <legend className={stiller.grupBasligi}>
        {paketli ? paketAdi.baslik : (sema.title ?? ad)}
        {zorunlu ? (
          <>
            {' '}
            <span className={stiller.zorunlu}>{t('form:zorunlu')}</span>
          </>
        ) : null}
      </legend>
      {yardim ? (
        <p id={yardimKimligi} className={stiller.grupAciklama}>
          {yardim}
        </p>
      ) : null}
      <Form.List
        name={yol}
        rules={[
          {
            validator: (_kural, satirlar: unknown) => {
              const hata = alanHatasi(sema, satirlar ?? [], zorunlu, t);
              return hata ? Promise.reject(new Error(hata)) : Promise.resolve();
            },
          },
        ]}
      >
        {(satirlar, { add, remove }, { errors }) => (
          <>
            {satirlar.length === 0 ? (
              <p className={stiller.grupAciklama}>
                {paketli ? t('form:paket.bos') : t('form:liste.bos')}
              </p>
            ) : (
              <ol className={stiller.satirlar}>
                {satirlar.map((satir, sira) => (
                  <li key={satir.key} className={stiller.satir}>
                    <fieldset className={stiller.alanGrubu}>
                      <legend className={stiller.satirBasligi}>
                        {paketli
                          ? t('form:paket.baslik', { sira: sira + 1 })
                          : t('form:liste.satirBasligi', { sira: sira + 1 })}
                      </legend>
                      {satirNesneMi ? (
                        <NesneAlanlari sema={satirSemasi} yol={[satir.name]} t={t} />
                      ) : (
                        <Alan
                          ad={satirSemasi.title ?? ad}
                          sema={satirSemasi}
                          yol={[satir.name]}
                          zorunlu
                          t={t}
                        />
                      )}
                      <IkincilDugme
                        onClick={() => remove(satir.name)}
                        aria-label={
                          paketli
                            ? t('form:paket.silinErisim', { sira: sira + 1 })
                            : t('form:liste.satiriSilinErisim', { sira: sira + 1 })
                        }
                      >
                        {paketli ? t('form:paket.silin') : t('form:liste.satiriSilin')}
                      </IkincilDugme>
                    </fieldset>
                  </li>
                ))}
              </ol>
            )}
            <Form.ErrorList errors={errors} />
            <IkincilDugme
              onClick={() => add(ilkDegerleriKur(satirSemasi, undefined))}
              disabled={satirlar.length >= enCok}
            >
              {paketli ? t('form:paket.ekleyin') : t('form:liste.satirEkleyin')}
            </IkincilDugme>
          </>
        )}
      </Form.List>
    </fieldset>
  );
}

/** Genişlik kuralının gördüğü alan türü. */
function alanBoyu(tur: AlanTuru): AlanDurumu['tur'] {
  if (tur === 'sayi' || tur === 'tamSayi') return 'sayi';
  if (tur === 'tarih') return 'tarih';
  return tur === 'cokSatir' ? 'uzun' : 'metin';
}

function Alan(ozellikler: AlanOzellikleri) {
  const { ad, sema, yol, zorunlu, t, enAzBiri } = ozellikler;
  const tur = alanTuruBelirle(sema);
  const form = Form.useFormInstance();
  const telefonda = useYerlesim() === 'telefon';

  if (sema['x-gizli'] === true || sema.const !== undefined) {
    return (
      <Form.Item name={yol} hidden noStyle>
        <GizliDeger />
      </Form.Item>
    );
  }
  if (tur === 'bilinmeyen') {
    return (
      <>
        <BilinmeyenAlan ad={ad} sema={sema} />
        <Form.Item name={yol} hidden noStyle>
          <GizliDeger />
        </Form.Item>
      </>
    );
  }
  if (tur === 'nesne') {
    const yardim = yardimMetni(sema);
    return (
      <fieldset className={stiller.alanGrubu}>
        <legend className={stiller.grupBasligi}>{sema.title ?? ad}</legend>
        {yardim ? <p className={stiller.grupAciklama}>{yardim}</p> : null}
        <NesneAlanlari sema={sema} yol={yol} t={t} />
      </fieldset>
    );
  }
  if (tur === 'liste') {
    return <Liste {...ozellikler} />;
  }

  const tarihMi = tur === 'tarih';
  // Eski kayıttaki numara eksik olabilir. Kullanıcı numaraya dokunmadıysa öteki alanları kaydedebilir.
  const kuralSemasi = () =>
    tur === 'telefon' && !form.isFieldTouched(yol) ? { ...sema, format: undefined } : sema;
  return (
    <Form.Item
      name={yol}
      label={sema.title ?? ad}
      extra={yardimMetni(sema)}
      dependencies={enAzBiri?.alanlar.map((kardes) => [...yol.slice(0, -1), kardes])}
      rules={[
        ...antdKurallari(sema, zorunlu, t, kuralSemasi),
        ...(enAzBiri
          ? [
              {
                validator: () =>
                  enAzBiri.alanlar.every((kardes) =>
                    bosMu(form.getFieldValue([...yol.slice(0, -1), kardes])),
                  )
                    ? Promise.reject(new Error(enAzBiri.mesaj))
                    : Promise.resolve(),
              },
            ]
          : []),
      ]}
      className={stiller[kararVer(ALAN_KURALLARI, { telefonda, tur: alanBoyu(tur) })]}
      valuePropName={tur === 'evetHayir' ? 'checked' : 'value'}
      getValueProps={tarihMi ? tarihDegeri : undefined}
      normalize={tarihMi ? tarihiYaz : undefined}
    >
      {kontrolKur(ad, sema, t)}
    </Form.Item>
  );
}

function NesneAlanlari({
  sema,
  yol,
  t,
  yalniz,
}: {
  sema: JsonSema;
  yol: AlanYolu;
  t: Ceviri;
  /** Verilirse yalnız bu alanlar çizilir. */
  yalniz?: readonly string[];
}) {
  const zorunlular = sema.required ?? [];
  const enAzBiri = sema['x-en-az-biri'];
  const alanlar = siraliAlanlar(sema).filter(([ad]) => !yalniz || yalniz.includes(ad));
  return (
    <>
      {alanlar.map(([ad, alt]) => (
        <Alan
          key={ad}
          ad={ad}
          sema={alt}
          yol={[...yol, ad]}
          zorunlu={zorunlular.includes(ad)}
          t={t}
          enAzBiri={enAzBiri?.alanlar[0] === ad ? enAzBiri : undefined}
        />
      ))}
    </>
  );
}

/** Başlıklara ayrılan form. Yer varsa her başlığın alanları iki sütunda durur. */
function GrupluAlanlar({
  sema,
  gruplar,
  digerBasligi,
  t,
}: {
  sema: JsonSema;
  gruplar: readonly SemaFormGrubu[];
  digerBasligi: string;
  t: Ceviri;
}) {
  const adlar = siraliAlanlar(sema).map(([ad]) => ad);
  const gruplanan = new Set(gruplar.flatMap((grup) => grup.alanlar));
  const hepsi = [
    ...gruplar,
    { baslik: digerBasligi, alanlar: adlar.filter((ad) => !gruplanan.has(ad)) },
  ].filter((grup) => grup.alanlar.some((ad) => adlar.includes(ad)));
  return (
    <>
      {hepsi.map((grup) => (
        <fieldset key={grup.baslik} className={stiller.alanGrubu}>
          <legend className={stiller.grupBasligi}>{grup.baslik}</legend>
          <div className={stiller.grupIzgarasi}>
            <NesneAlanlari sema={sema} yol={[]} t={t} yalniz={grup.alanlar} />
          </div>
        </fieldset>
      ))}
    </>
  );
}

/**
 * Sunucudan gelen JSON Schema ile form çizer.
 *
 * Yeni tür alanı ya da yeni kural bloğu ayarı için ön yüz kodu yazılmaz.
 * Alan türleri `eslestirme.ts` içindeki onaylı antd kontrollerine eşlenir.
 * İstemci denetimi yalnız yardımcıdır. Asıl doğrulamayı sunucu yapar.
 */
export function SemaForm({
  sema,
  baslangic,
  onGonder,
  onDegis,
  gonderEtiketi,
  devreDisi = false,
  gonderiliyor = false,
  sonuc,
  formKimligi,
  gonderYeri = 'form',
  gruplar,
  digerBasligi,
  oneriler = ONERI_YOK,
  ikinciGonder,
  ai,
}: SemaFormOzellikleri) {
  const { t: cevir } = useTranslation();
  const t = useCallback<Ceviri>((anahtar, secenek) => cevir(anahtar, secenek), [cevir]);
  const uretilenKimlik = useId().replace(/[^a-zA-Z0-9]/g, '');
  const kimlik = formKimligi ?? `sema-form-${uretilenKimlik}`;
  const ilkDegerler = useMemo(() => {
    const deger = ilkDegerleriKur(sema, baslangic);
    return nesneMi(deger) ? deger : {};
  }, [sema, baslangic]);

  // Formu hangi düğme gönderdi? Tarayıcı söyler. İkinci düğme formun dışında da durabilir.
  const ikinciMi = useRef(false);
  const gonder = (degerler: FormVerisi) => {
    if (gonderiliyor) return;
    const temiz = bosDegerleriAt(degerler);
    const alici = ikinciMi.current && ikinciGonder ? ikinciGonder.onGonder : onGonder;
    ikinciMi.current = false;
    alici(nesneMi(temiz) ? temiz : {});
  };

  /*
   * Gönderilmeyen formun özeti. Yalnız ekran okuyucu duyar: hatalar alanların altında zaten yazar.
   * Gönder düğmesi çekmecenin sabit alt alanında olabilir. Hatalı alan o zaman ekranın dışında kalır.
   * Form ilk hatalı alanı görünen yere getirir ve odağı o alana taşır (`scrollToFirstError`).
   */
  const [hataOzeti, setHataOzeti] = useState('');
  const [form] = Form.useForm<FormVerisi>();
  const [kalkan, setKalkan] = useState<KalkanDegerler | null>(null);

  const degisti = useCallback(
    (degisen: FormVerisi, degerler: FormVerisi) => {
      setHataOzeti('');
      const [ad = ''] = Object.keys(degisen);
      let yeni = degerler;
      if (sema.properties?.[ad]?.['x-oneri']) {
        const uymayan = uymayanDegerler(sema, oneriler, degerler, ad);
        setKalkan(uymayan);
        if (uymayan) {
          const bos = Object.fromEntries(uymayan.alanlar.map((alan) => [alan, '']));
          form.setFieldsValue(bos);
          yeni = { ...degerler, ...bos };
        }
      }
      if (!onDegis) return;
      const temiz = bosDegerleriAt(yeni);
      onDegis(nesneMi(temiz) ? temiz : {});
    },
    [form, oneriler, onDegis, sema],
  );

  return (
    <Form
      form={form}
      name={kimlik}
      {...aiOznitelikleri('sema-form', ai, tanim.ai.eylemler)}
      layout="vertical"
      className={stiller.form}
      initialValues={ilkDegerler}
      onSubmitCapture={(olay) => {
        const { submitter } = olay.nativeEvent as SubmitEvent;
        ikinciMi.current = submitter?.hasAttribute(IKINCI_GONDER_OZNITELIGI) ?? false;
      }}
      onFinish={(degerler: FormVerisi) => {
        setHataOzeti('');
        gonder(degerler);
      }}
      onFinishFailed={({ errorFields }) => {
        ikinciMi.current = false;
        setHataOzeti(t('form:dogrulama.ozet', { sayi: errorFields.length }));
      }}
      scrollToFirstError={{ focus: true, block: 'center' }}
      onValuesChange={degisti}
      disabled={devreDisi}
      requiredMark={(etiket, { required }) => (
        <>
          {etiket}
          {required ? (
            <>
              {' '}
              <span className={stiller.zorunlu}>{t('form:zorunlu')}</span>
            </>
          ) : null}
        </>
      )}
    >
      {hataOzeti ? (
        <p role="alert" className={stiller.gorunmez}>
          {hataOzeti}
        </p>
      ) : null}
      <OneriBaglami.Provider value={oneriler}>
        <KalkanBaglami.Provider value={kalkan}>
          {gruplar ? (
            <GrupluAlanlar sema={sema} gruplar={gruplar} digerBasligi={digerBasligi ?? ''} t={t} />
          ) : (
            <div className={stiller.grupIzgarasi}>
              <NesneAlanlari sema={sema} yol={[]} t={t} />
            </div>
          )}
        </KalkanBaglami.Provider>
      </OneriBaglami.Provider>
      {gonderYeri === 'form' ? (
        <Form.Item className={stiller.gonderAlani}>
          {sonuc}
          <EylemSatiri>
            <AnaDugme htmlType="submit" loading={gonderiliyor}>
              {gonderEtiketi}
            </AnaDugme>
            {ikinciGonder ? (
              <IkincilDugme htmlType="submit" {...{ [IKINCI_GONDER_OZNITELIGI]: '' }}>
                {ikinciGonder.etiket}
              </IkincilDugme>
            ) : null}
          </EylemSatiri>
        </Form.Item>
      ) : null}
    </Form>
  );
}
