import { InputNumber, Radio } from 'antd';
import type { TFunction } from 'i18next';
import { useId, useRef, useState, type JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { sayiyiOku } from '@/uygulama/bicim';
import {
  TUM_ISLECLER,
  islecleriSec,
  jsonLogictenModel,
  kosuluDene,
  modelHatalari,
  modeldenJsonLogic,
  type Islec,
  type KosulDegiskeni,
  type KosulModeli,
  type KosulSatiri,
} from './model';
import { kosulOnizleme, kuralOnizleme } from './onizleme';
import stiller from './KosulKurucu.module.css';

export interface KosulKurucuOzellikleri {
  degiskenler: KosulDegiskeni[];
  /** Kayıtlı JSONLogic değeri. Boşsa kurucu boş başlar. */
  deger: unknown;
  /** Her değişiklikte yeni JSONLogic ile çağrılır. Hatalı koşulda da çağrılır. */
  onDegis: (jsonLogic: Record<string, unknown>) => void;
  devreDisi?: boolean;
  sonuc?: Record<string, unknown>;
  sonucSemasi?: unknown;
}

type AnahtarliSatir = KosulSatiri & { anahtar: number };

interface Durum {
  /** Son görülen `deger` özelliğinin JSON metni. */
  gorulen: string;
  /** Kurucunun en son bildirdiği JSONLogic metni. */
  bildirilen: string | null;
  baglac: KosulModeli['baglac'];
  satirlar: AnahtarliSatir[];
}

function bosMu(deger: unknown): boolean {
  return (
    deger === null ||
    deger === undefined ||
    (typeof deger === 'object' && !Array.isArray(deger) && Object.keys(deger).length === 0)
  );
}

function modelOku(deger: unknown): KosulModeli | null {
  return bosMu(deger) ? { baglac: 'and', satirlar: [] } : jsonLogictenModel(deger);
}

function jsonMetni(deger: unknown): string {
  return JSON.stringify(deger ?? null);
}

function islecEtiketi(islec: Islec, t: TFunction): string {
  switch (islec) {
    case '==':
      return t('yonetim-turler:kosul.islec.esit');
    case '!=':
      return t('yonetim-turler:kosul.islec.esitDegil');
    case '<':
      return t('yonetim-turler:kosul.islec.kucuk');
    case '<=':
      return t('yonetim-turler:kosul.islec.enCok');
    case '>':
      return t('yonetim-turler:kosul.islec.buyuk');
    case '>=':
      return t('yonetim-turler:kosul.islec.enAz');
  }
}

function secimSecenekleri(degisken: KosulDegiskeni) {
  return Object.entries(degisken.secenekler ?? {}).map(([value, label]) => ({ value, label }));
}

/**
 * "Eğer … ise … olsun" koşulunu adım adım kurar.
 * Koşulu JSONLogic olarak bildirir ve düz Türkçe önizleme gösterir.
 */
export function KosulKurucu({
  degiskenler,
  deger,
  onDegis,
  devreDisi = false,
  sonuc,
  sonucSemasi,
}: KosulKurucuOzellikleri): JSX.Element {
  const { t } = useTranslation();
  const sayac = useRef(0);
  const yeniAnahtar = () => {
    sayac.current += 1;
    return sayac.current;
  };

  const ilkDurum = (): Durum => {
    const model = modelOku(deger);
    return {
      gorulen: jsonMetni(deger),
      bildirilen: null,
      baglac: model?.baglac ?? 'and',
      satirlar: (model?.satirlar ?? []).map((s, i) => ({ ...s, anahtar: -(i + 1) })),
    };
  };
  const [durum, setDurum] = useState<Durum>(ilkDurum);

  // Dışarıdan yeni değer gelirse modeli yeniden okur. Kendi bildirdiği değeri yeniden okumaz.
  const gelen = jsonMetni(deger);
  let gecerliDurum = durum;
  if (gelen !== durum.gorulen) {
    gecerliDurum =
      gelen === durum.bildirilen ? { ...durum, gorulen: gelen } : { ...ilkDurum(), gorulen: gelen };
    setDurum(gecerliDurum);
  }

  const desteklenmiyor = !bosMu(deger) && gelen !== gecerliDurum.bildirilen && !modelOku(deger);
  const model: KosulModeli = {
    baglac: gecerliDurum.baglac,
    satirlar: gecerliDurum.satirlar.map(({ degisken, islec, deger: d }) => ({
      degisken,
      islec,
      deger: d,
    })),
  };

  const onizlemeCumlesi =
    sonuc !== undefined || sonucSemasi !== undefined
      ? kuralOnizleme(model, degiskenler, sonuc ?? {}, sonucSemasi, t)
      : model.satirlar.length === 0
        ? t('yonetim-turler:kosul.onizleme.kosulYok')
        : t('yonetim-turler:kosul.onizleme.yalnizKosul', {
            kosul: kosulOnizleme(model, degiskenler, t),
          });

  if (desteklenmiyor) {
    return (
      <div className={stiller.kok} data-parca="kosul-kurucu">
        <UyariKutusu>
          <p className={stiller.paragraf}>{t('yonetim-turler:kosul.duzenlenemez.metin')}</p>
          <p className={stiller.paragraf}>{t('yonetim-turler:kosul.duzenlenemez.aciklama')}</p>
        </UyariKutusu>
        <pre
          className={stiller.json}
          aria-label={t('yonetim-turler:kosul.duzenlenemez.jsonEtiketi')}
          tabIndex={0}
        >
          {JSON.stringify(deger, null, 2)}
        </pre>
      </div>
    );
  }

  const onizleme = (
    <BilgiKutusu baslik={t('yonetim-turler:kosul.onizleme.baslik')}>
      <p className={stiller.paragraf}>{onizlemeCumlesi}</p>
    </BilgiKutusu>
  );

  if (devreDisi) {
    return (
      <div className={stiller.kok} data-parca="kosul-kurucu">
        {onizleme}
      </div>
    );
  }

  function guncelle(baglac: KosulModeli['baglac'], satirlar: AnahtarliSatir[]) {
    const jsonLogic = modeldenJsonLogic({
      baglac,
      satirlar: satirlar.map(({ degisken, islec, deger: d }) => ({ degisken, islec, deger: d })),
    });
    setDurum({ ...gecerliDurum, baglac, satirlar, bildirilen: jsonMetni(jsonLogic) });
    onDegis(jsonLogic);
  }

  function satiriDegistir(anahtar: number, degisiklik: Partial<KosulSatiri>) {
    guncelle(
      gecerliDurum.baglac,
      gecerliDurum.satirlar.map((s) => (s.anahtar === anahtar ? { ...s, ...degisiklik } : s)),
    );
  }

  function satirEkle() {
    guncelle(gecerliDurum.baglac, [
      ...gecerliDurum.satirlar,
      { anahtar: yeniAnahtar(), degisken: degiskenler[0]?.ad ?? '', islec: '==', deger: null },
    ]);
  }

  function satirCikar(anahtar: number) {
    guncelle(
      gecerliDurum.baglac,
      gecerliDurum.satirlar.filter((s) => s.anahtar !== anahtar),
    );
  }

  const hatalar = modelHatalari(model, degiskenler);

  return (
    <div className={stiller.kok} data-parca="kosul-kurucu">
      {gecerliDurum.satirlar.length >= 2 ? (
        <BaglacSecimi
          baglac={gecerliDurum.baglac}
          onDegis={(baglac) => guncelle(baglac, gecerliDurum.satirlar)}
        />
      ) : null}

      {gecerliDurum.satirlar.map((satir, konum) => (
        <KosulSatirGrubu
          key={satir.anahtar}
          sira={konum + 1}
          satir={satir}
          degiskenler={degiskenler}
          onDegis={(degisiklik) => satiriDegistir(satir.anahtar, degisiklik)}
          onCikar={() => satirCikar(satir.anahtar)}
        />
      ))}

      <div role="status" className={stiller.hatalar}>
        {hatalar.map((hata) => (
          <p key={hata} className={stiller.paragraf}>
            {hata}
          </p>
        ))}
      </div>

      <EylemSatiri>
        <IkincilDugme onClick={satirEkle}>{t('yonetim-turler:kosul.eylem.ekle')}</IkincilDugme>
      </EylemSatiri>

      {onizleme}

      {gecerliDurum.satirlar.length > 0 ? (
        <KosulDenemesi model={model} degiskenler={degiskenler} />
      ) : null}
    </div>
  );
}

function BaglacSecimi({
  baglac,
  onDegis,
}: {
  baglac: KosulModeli['baglac'];
  onDegis: (baglac: KosulModeli['baglac']) => void;
}) {
  const { t } = useTranslation();
  const etiketKimligi = useId();
  return (
    <div className={stiller.alan}>
      <span id={etiketKimligi} className={stiller.etiket}>
        {t('yonetim-turler:kosul.alan.baglac')}
      </span>
      <Radio.Group
        aria-labelledby={etiketKimligi}
        optionType="button"
        className={stiller.baglac}
        value={baglac}
        onChange={(olay) => onDegis(olay.target.value as KosulModeli['baglac'])}
        options={[
          { value: 'and', label: t('yonetim-turler:kosul.alan.hepsi') },
          { value: 'or', label: t('yonetim-turler:kosul.alan.biri') },
        ]}
      />
    </div>
  );
}

function SayiAlani({
  etiket,
  deger,
  birim,
  onDegis,
}: {
  etiket: string;
  deger: number | null;
  birim?: string;
  onDegis: (deger: number | null) => void;
}) {
  const kimlik = useId();
  const birimKimligi = `${kimlik}-birim`;
  return (
    <div className={stiller.alan}>
      <label htmlFor={kimlik} className={stiller.etiket}>
        {etiket}
      </label>
      <div className={stiller.sayiSatiri}>
        <InputNumber<number>
          id={kimlik}
          decimalSeparator=","
          parser={(metin) => sayiyiOku(metin) as unknown as number}
          className={stiller.sayi}
          value={deger}
          aria-describedby={birim ? birimKimligi : undefined}
          onChange={(yeni) => onDegis(typeof yeni === 'number' ? yeni : null)}
        />
        {birim ? (
          <span id={birimKimligi} className={stiller.birim}>
            {birim}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function KosulSatirGrubu({
  sira,
  satir,
  degiskenler,
  onDegis,
  onCikar,
}: {
  sira: number;
  satir: KosulSatiri;
  degiskenler: KosulDegiskeni[];
  onDegis: (degisiklik: Partial<KosulSatiri>) => void;
  onCikar: () => void;
}) {
  const { t } = useTranslation();
  const degisken = degiskenler.find((d) => d.ad === satir.degisken);
  const islecler = degisken ? islecleriSec(degisken.tur) : [...TUM_ISLECLER];

  return (
    <fieldset className={stiller.satir}>
      <legend className={stiller.grupBasligi}>
        {t('yonetim-turler:kosul.alan.grup', { sira })}
      </legend>
      <div className={stiller.alanlar}>
        <MarkaliSecim
          etiket={t('yonetim-turler:kosul.alan.degisken')}
          options={degiskenler.map((d) => ({ value: d.ad, label: d.etiket }))}
          value={degisken ? satir.degisken : undefined}
          onChange={(ad) => {
            const yeni = degiskenler.find((d) => d.ad === ad);
            const islec = yeni && islecleriSec(yeni.tur).includes(satir.islec) ? satir.islec : '==';
            onDegis({ degisken: ad, islec, deger: null });
          }}
        />
        <MarkaliSecim
          etiket={t('yonetim-turler:kosul.alan.islec')}
          options={islecler.map((islec) => ({ value: islec, label: islecEtiketi(islec, t) }))}
          value={satir.islec}
          onChange={(islec) => onDegis({ islec: islec as Islec })}
        />
        {degisken?.tur === 'secim' || !degisken ? (
          <MarkaliSecim
            etiket={t('yonetim-turler:kosul.alan.deger')}
            placeholder={t('yonetim-turler:kosul.alan.degerSecin')}
            options={degisken ? secimSecenekleri(degisken) : []}
            value={satir.deger === null ? undefined : String(satir.deger)}
            onChange={(yeni) => onDegis({ deger: yeni })}
          />
        ) : (
          <SayiAlani
            etiket={t('yonetim-turler:kosul.alan.deger')}
            deger={typeof satir.deger === 'number' ? satir.deger : null}
            birim={degisken.birim}
            onDegis={(yeni) => onDegis({ deger: yeni })}
          />
        )}
      </div>
      <EylemSatiri>
        <IkincilDugme onClick={onCikar}>{t('yonetim-turler:kosul.eylem.cikar')}</IkincilDugme>
      </EylemSatiri>
    </fieldset>
  );
}

function KosulDenemesi({
  model,
  degiskenler,
}: {
  model: KosulModeli;
  degiskenler: KosulDegiskeni[];
}) {
  const { t } = useTranslation();
  const bolumKimligi = useId();
  const [acik, setAcik] = useState(false);
  const [ornek, setOrnek] = useState<Record<string, string | number | null>>({});

  const kullanilanlar = degiskenler.filter((d) => model.satirlar.some((s) => s.degisken === d.ad));
  const eksik = kullanilanlar.some((d) => ornek[d.ad] === undefined || ornek[d.ad] === null);
  const sonuc = eksik ? null : kosuluDene(modeldenJsonLogic(model), ornek);

  let sonucCumlesi = t('yonetim-turler:kosul.deneme.eksik');
  if (sonuc === true) sonucCumlesi = t('yonetim-turler:kosul.deneme.dogru');
  if (sonuc === false) sonucCumlesi = t('yonetim-turler:kosul.deneme.yanlis');

  const degeriYaz = (ad: string, yeni: string | number | null) =>
    setOrnek((onceki) => ({ ...onceki, [ad]: yeni }));

  return (
    <div className={stiller.deneme}>
      <EylemSatiri>
        <IkincilDugme
          aria-expanded={acik}
          aria-controls={acik ? bolumKimligi : undefined}
          onClick={() => setAcik((onceki) => !onceki)}
        >
          {t('yonetim-turler:kosul.deneme.baslik')}
        </IkincilDugme>
      </EylemSatiri>
      {acik ? (
        <section
          id={bolumKimligi}
          aria-label={t('yonetim-turler:kosul.deneme.baslik')}
          className={stiller.denemeBolumu}
        >
          <p className={stiller.paragraf}>{t('yonetim-turler:kosul.deneme.aciklama')}</p>
          {kullanilanlar.map((d) =>
            d.tur === 'secim' ? (
              <MarkaliSecim
                key={d.ad}
                etiket={d.etiket}
                placeholder={t('yonetim-turler:kosul.alan.degerSecin')}
                options={secimSecenekleri(d)}
                value={typeof ornek[d.ad] === 'string' ? (ornek[d.ad] as string) : undefined}
                onChange={(yeni) => degeriYaz(d.ad, yeni)}
              />
            ) : (
              <SayiAlani
                key={d.ad}
                etiket={d.etiket}
                birim={d.birim}
                deger={typeof ornek[d.ad] === 'number' ? (ornek[d.ad] as number) : null}
                onDegis={(yeni) => degeriYaz(d.ad, yeni)}
              />
            ),
          )}
          <p className={stiller.denemeSonucu} aria-live="polite">
            {sonucCumlesi}
          </p>
        </section>
      ) : null}
    </div>
  );
}
