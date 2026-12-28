import { Link } from '@tanstack/react-router';
import { Form, Input } from 'antd';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import epostaStilleri from './SirketEpostasi.module.css';
import {
  useSirketEpostasi,
  type PostaKutusuKarti,
  type SirketEpostasiModeli,
} from './useSirketEpostasi';

interface KutuOzellikleri {
  kutu: PostaKutusuKarti;
  model: SirketEpostasiModeli;
}

/** Adres ve parola. Sunucu adı sorulmaz, çünkü onu yönetici seçer. */
function BaglamaFormu({ kutu, model }: KutuOzellikleri) {
  const { t } = useTranslation();
  const [form] = Form.useForm<{ adres: string; parola: string }>();
  const kisisel = kutu.tur === 'kisisel';
  const Dugme = kisisel ? AnaDugme : IkincilDugme;
  let dugmeMetni = kisisel ? t('crm:sirketEpostasi.bagla') : t('crm:sirketEpostasi.ortakBagla');
  if (kutu.durum === 'hata') dugmeMetni = t('crm:sirketEpostasi.yenidenBagla');
  return (
    <Form
      form={form}
      name={`posta-kutusu-${kutu.tur}`}
      className={epostaStilleri.form}
      layout="vertical"
      requiredMark={false}
      initialValues={{ adres: kutu.ilkAdres, parola: '' }}
      onFinish={({ adres, parola }) => {
        // Parola sonuç ne olursa olsun ekranda kalmaz.
        void model.bagla(kutu.tur, adres, parola).then(() => form.setFieldsValue({ parola: '' }));
      }}
    >
      <Form.Item
        label={t('crm:sirketEpostasi.adres')}
        name="adres"
        extra={t('crm:sirketEpostasi.alanAdlari', {
          adlar: model.alanAdlari.map((ad) => `@${ad}`).join(', '),
        })}
        normalize={(deger: string) => deger.trim()}
        rules={[
          { required: true, message: t('crm:sirketEpostasi.adresGerekli') },
          { type: 'email', message: t('crm:sirketEpostasi.adresGecersiz') },
        ]}
      >
        <Input
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={epostaStilleri.kontrol}
        />
      </Form.Item>
      <Form.Item
        label={t('crm:sirketEpostasi.parola')}
        name="parola"
        extra={
          kisisel
            ? t('crm:sirketEpostasi.parolaYardimi')
            : t('crm:sirketEpostasi.ortakParolaYardimi')
        }
        rules={[{ required: true, message: t('crm:sirketEpostasi.parolaGerekli') }]}
      >
        {/* Tarayıcı CRM parolasını buraya kendiliğinden yazmasın. */}
        <Input.Password autoComplete="off" maxLength={256} className={epostaStilleri.kontrol} />
      </Form.Item>
      <Dugme
        htmlType="submit"
        loading={kutu.baglaniyor}
        disabled={model.mesgul && !kutu.baglaniyor}
      >
        {dugmeMetni}
      </Dugme>
    </Form>
  );
}

function KaldirmaSorusu({ kutu, model }: KutuOzellikleri) {
  const { t } = useTranslation();
  return (
    <UyariKutusu
      baslik={t('crm:sirketEpostasi.kaldirSoru')}
      yuzey="yok"
      eylem={
        <EylemSatiri>
          <IkincilDugme loading={kutu.kaldiriliyor} onClick={() => void model.kaldir()}>
            {t('crm:sirketEpostasi.kaldirOnayla')}
          </IkincilDugme>
          <IkincilDugme disabled={model.mesgul} onClick={model.vazgec}>
            {t('crm:sirketEpostasi.vazgec')}
          </IkincilDugme>
        </EylemSatiri>
      }
    >
      <p className={stiller.cumle}>{t('crm:sirketEpostasi.kaldirAciklama')}</p>
    </UyariKutusu>
  );
}

function BagliKutu({ kutu, model }: KutuOzellikleri) {
  const { t } = useTranslation();
  const bagli = kutu.durum === 'bagli';
  if (kutu.soruluyor) return <KaldirmaSorusu kutu={kutu} model={model} />;
  return (
    <EylemSatiri>
      {bagli ? (
        <IkincilDugme
          loading={kutu.denetleniyor}
          disabled={model.mesgul && !kutu.denetleniyor}
          onClick={() => void model.denetle(kutu.tur)}
        >
          {t('crm:sirketEpostasi.denetle')}
        </IkincilDugme>
      ) : null}
      <IkincilDugme disabled={model.mesgul} onClick={() => model.kaldirmayiSor(kutu.tur)}>
        {t('crm:sirketEpostasi.kaldir')}
      </IkincilDugme>
    </EylemSatiri>
  );
}

function Kutu({ kutu, model }: KutuOzellikleri) {
  const { t } = useTranslation();
  const alan = useRef<HTMLDivElement>(null);
  const gorunum = `${kutu.durum}|${kutu.soruluyor}`;
  const onceki = useRef(gorunum);
  // Bağlama ve kaldırma ekrandaki düğmeyi siler. Odak aynı bölümün ilk düğmesine geçer.
  // Odak başka bir yerdeyse taşınmaz.
  useEffect(() => {
    if (onceki.current === gorunum) return;
    onceki.current = gorunum;
    if (document.activeElement?.contains(alan.current))
      alan.current?.querySelector('button')?.focus();
  }, [gorunum]);
  return (
    <div ref={alan} className={epostaStilleri.govde} data-kutu={kutu.tur} data-durum={kutu.durum}>
      <div className={stiller.etiketler}>
        <DurumEtiketi durum={kutu.etiketDurumu} metin={kutu.durumAdi} />
      </div>
      {kutu.adres ? <p className={epostaStilleri.adres}>{kutu.adres}</p> : null}
      <div className={stiller.cumleler}>
        {kutu.cumle ? <p className={stiller.cumle}>{kutu.cumle}</p> : null}
        {kutu.esitlemeCumlesi ? (
          <p className={stiller.ikincilCumle}>{kutu.esitlemeCumlesi}</p>
        ) : null}
      </div>
      {kutu.durum === 'kurulmadi' && model.ayarYonetebilir ? (
        <Link to="/crm/ayarlar/eposta" className={stiller.kayitBaglantisi}>
          {t('crm:sirketEpostasi.ayarlar')}
        </Link>
      ) : null}
      {kutu.formVar && !kutu.soruluyor ? <BaglamaFormu kutu={kutu} model={model} /> : null}
      <IslemDurumu sonuc={kutu.sonuc} hata={kutu.hata} />
      {kutu.adres ? <BagliKutu kutu={kutu} model={model} /> : null}
    </div>
  );
}

/**
 * Şirket e-postası. Çalışan kendi kutusunu adresi ve parolasıyla bağlar.
 * Yönetici aynı yerde projenin ortak kutusunu da bağlar.
 */
export function SirketEpostasiBolumu() {
  const { t } = useTranslation();
  const model = useSirketEpostasi();
  if (model.durum !== 'hazir') {
    const govde: ReactNode =
      model.durum === 'yukleniyor' ? (
        <YukleniyorDurumu bicim="satirlar" metin={t('crm:durum.yukleniyor')} />
      ) : (
        <HataDurumu
          baslik={t('crm:durum.hataBaslik')}
          aciklama={model.hataMesaji}
          tekrarDene={model.tekrarDene}
        />
      );
    return <Bolum baslik={t('crm:sirketEpostasi.kisisel.baslik')}>{govde}</Bolum>;
  }
  return model.kutular
    .filter((kutu) => kutu.tur === 'kisisel' || kutu.durum !== 'kurulmadi')
    .map((kutu) => (
      <Bolum key={kutu.tur} baslik={kutu.metin.baslik}>
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>{kutu.metin.ne}</p>
          <p className={stiller.ikincilCumle}>{kutu.metin.gizlilik}</p>
        </div>
        <Kutu kutu={kutu} model={model} />
      </Bolum>
    ));
}
