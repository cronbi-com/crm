import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { Sekmeler } from '@/katalog/Sekmeler';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { jsonSemaMi, SemaForm, type JsonSema } from '@/katalog/semaForm';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import ortak from '../ortak/crm.module.css';
import { useFormSemasiSorgusu } from '../sorgular';
import type { YanitModeli } from './useYanit';
import stiller from './yanit.module.css';

const HAZIR_YOK = 'yok';
const YANIT_FORMU = 'crm-destek-yanit';
const NOT_FORMU = 'crm-destek-ic-not';

/** Metin alanının şeması sunucudan gelir. Türü sekme söyler, bu yüzden tür alanı formda çizilmez. */
function metinSemasi(sema: JsonSema): JsonSema {
  const metin = sema.properties?.metin;
  return { ...sema, required: ['metin'], properties: metin ? { metin } : {} };
}

/** Yanıtla gidecek dosyalar. Dosya, yanıt gönderilirken yüklenir. */
function YanitDosyalari({ model }: { model: YanitModeli }) {
  const { t } = useTranslation();
  const girdi = useRef<HTMLInputElement>(null);
  if (!model.dosyaEklenebilir) return null;
  return (
    <div className={stiller.dosyalar}>
      {model.dosyalar.length > 0 ? (
        <ul className={stiller.dosyaListesi} aria-label={t('crm:destek.talep.yanitDosyalari')}>
          {model.dosyalar.map((dosya) => (
            <li key={dosya.anahtar} className={stiller.dosya}>
              <span className={stiller.dosyaAdi}>{dosya.ad}</span>
              <IkincilDugme
                disabled={model.gidiyor}
                aria-label={t('crm:destek.talep.dosyaCikarEtiketi', { ad: dosya.ad })}
                onClick={() => model.dosyaCikar(dosya.anahtar)}
              >
                {t('crm:destek.talep.dosyaCikar')}
              </IkincilDugme>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        ref={girdi}
        type="file"
        multiple
        accept={model.dosyaKabul}
        aria-label={t('crm:destek.talep.dosyaGirdisi')}
        tabIndex={-1}
        className={ortak.gorselGizli}
        onChange={(olay) => {
          model.dosyaSec([...(olay.target.files ?? [])]);
          olay.target.value = '';
        }}
      />
      <EylemSatiri>
        <IkincilDugme
          disabled={model.gidiyor || model.dosyaSiniri}
          onClick={() => girdi.current?.click()}
        >
          {t('crm:destek.talep.dosyaEkle')}
        </IkincilDugme>
      </EylemSatiri>
      <p className={ortak.ikincilCumle}>{t('crm:destek.talep.dosyaAciklama')}</p>
    </div>
  );
}

/** Kutuda yazı varken hazır yanıt seçildi. Yazının ne olacağına kullanıcı karar verir. */
function HazirYanitSorusu({ model }: { model: YanitModeli }) {
  const { t } = useTranslation();
  const soruluyor = model.hazirSoruluyor;
  const soruldu = useRef(false);
  // Karar verilince soru kaybolur. Odak, kullanıcının işine dönmesi için yazı kutusuna gider.
  useEffect(() => {
    if (soruldu.current && !soruluyor) document.getElementById(`${YANIT_FORMU}_metin`)?.focus();
    soruldu.current = soruluyor;
  }, [soruluyor]);
  if (!soruluyor) return null;
  return (
    <UyariKutusu
      baslik={t('crm:destek.talep.hazirSoru.baslik')}
      yuzey="yok"
      aiDugmesi={false}
      eylem={
        <EylemSatiri>
          <IkincilDugme onClick={model.hazirSonunaEkle}>
            {t('crm:destek.talep.hazirSoru.ekle')}
          </IkincilDugme>
          <IkincilDugme onClick={model.hazirDegistir}>
            {t('crm:destek.talep.hazirSoru.degistir')}
          </IkincilDugme>
          <IkincilDugme onClick={model.hazirVazgec}>
            {t('crm:destek.talep.hazirSoru.vazgec')}
          </IkincilDugme>
        </EylemSatiri>
      }
    >
      <p className={ortak.cumle}>{t('crm:destek.talep.hazirSoru.aciklama')}</p>
    </UyariKutusu>
  );
}

function MusteriyeYanit({ model, sema }: { model: YanitModeli; sema: JsonSema }) {
  const { t } = useTranslation();
  const form = model.formlar.yanit;
  // Formun iki gönder düğmesi vardır. Hangisine basıldığı burada tutulur.
  const coz = useRef(false);
  return (
    <div className={stiller.yanitYuzeyi}>
      <p className={ortak.cumle}>{t('crm:destek.talep.yanitAciklama')}</p>
      {model.hazirYanitlar.length > 0 ? (
        <MarkaliSecim
          // Seçim hep başa döner. Böylece aynı yanıt yeniden seçilebilir.
          etiket={t('crm:destek.talep.hazirYanit')}
          value={HAZIR_YOK}
          // Hazır yanıt gelirken kutu kapanmaz. Kapanan kutu açılır listeyi açık bırakır.
          disabled={model.gidiyor}
          onChange={(deger) => {
            if (deger !== HAZIR_YOK) void model.hazirYanitSec(deger);
          }}
          options={[
            { value: HAZIR_YOK, label: t('crm:destek.talep.hazirYanitYok') },
            ...model.hazirYanitlar,
          ]}
        />
      ) : null}
      <HazirYanitSorusu model={model} />
      <SemaForm
        key={form.anahtar}
        sema={sema}
        baslangic={form.baslangic}
        onDegis={(alanlar) => model.yazildi('yanit', alanlar)}
        onGonder={(alanlar) => void model.gonder('yanit', alanlar, coz.current)}
        gonderEtiketi={t('crm:destek.talep.yanitGonder')}
        gonderYeri="disari"
        devreDisi={model.gidiyor}
        formKimligi={YANIT_FORMU}
      />
      <YanitDosyalari model={model} />
      <EylemSatiri>
        <AnaDugme
          htmlType="submit"
          form={YANIT_FORMU}
          loading={model.gidiyor}
          disabled={model.hazirGeliyor}
          onClick={() => {
            coz.current = false;
          }}
        >
          {t('crm:destek.talep.yanitGonder')}
        </AnaDugme>
        {model.cozulebilir ? (
          <IkincilDugme
            htmlType="submit"
            form={YANIT_FORMU}
            disabled={model.gidiyor || model.hazirGeliyor}
            onClick={() => {
              coz.current = true;
            }}
          >
            {t('crm:destek.talep.yanitVeCoz')}
          </IkincilDugme>
        ) : null}
      </EylemSatiri>
    </div>
  );
}

function IcNot({ model, sema }: { model: YanitModeli; sema: JsonSema }) {
  const { t } = useTranslation();
  const form = model.formlar['ic-not'];
  return (
    <div className={stiller.notYuzeyi}>
      <p className={stiller.notUyarisi}>{t('crm:destek.talep.notAciklama')}</p>
      <SemaForm
        key={form.anahtar}
        sema={sema}
        baslangic={form.baslangic}
        onGonder={(alanlar) => void model.gonder('ic-not', alanlar)}
        gonderEtiketi={t('crm:destek.talep.notKaydet')}
        gonderYeri="disari"
        devreDisi={model.gidiyor}
        formKimligi={NOT_FORMU}
      />
      <EylemSatiri>
        <AnaDugme htmlType="submit" form={NOT_FORMU} loading={model.gidiyor}>
          {t('crm:destek.talep.notKaydet')}
        </AnaDugme>
      </EylemSatiri>
    </div>
  );
}

/**
 * Yanıt kutusu. "Müşteriye yanıt" ve "İç not" iki ayrı sekmedir.
 * İç notun zemini, uyarısı ve düğmesi farklıdır. Kullanıcı neyi nereye yazdığını görür.
 * Gizli sekmenin formu yerinde kalır. Bu yüzden yazılan metin kaybolmaz.
 */
export function YanitBolumu({ model }: { model: YanitModeli }) {
  const { t } = useTranslation();
  const sorgu = useFormSemasiSorgusu('destek-yanit');
  const sema = useMemo(
    () => (jsonSemaMi(sorgu.data) ? metinSemasi(sorgu.data) : null),
    [sorgu.data],
  );
  if (sorgu.isPending) return <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  if (!sema) {
    return (
      <HataDurumu
        baslik={t('crm:islem.semaHatasi')}
        tekrarDene={() => void sorgu.refetch()}
        yuzey="yok"
      />
    );
  }
  return (
    <Sekmeler
      activeKey={model.tur}
      onChange={model.turSec}
      aria-label={t('crm:destek.talep.yanitBasligi')}
      items={[
        {
          key: 'yanit',
          label: t('crm:destek.talep.sekmeYanit'),
          children: <MusteriyeYanit model={model} sema={sema} />,
        },
        {
          key: 'ic-not',
          label: t('crm:destek.talep.sekmeNot'),
          children: <IcNot model={model} sema={sema} />,
        },
      ]}
    />
  );
}
