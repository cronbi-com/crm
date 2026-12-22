import { RightOutlined } from '@ant-design/icons';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Input, Tag } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { OrtaklarAkilliSuzgec } from '../parcalar/OrtaklarAkilliSuzgec';
import type { OrtakListeSatiri } from '../sorgular';
import {
  HEPSI,
  suzgeciOku,
  useOrtaklarSayfasi,
  type OrtaklarSayfasiModeli,
  type OrtaklarSuzgeci,
} from '../useOrtaklarSayfasi';
import { BasHarf, OrtakDurumRozeti } from './parcalar';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { ortakAi, yalnizBaglam } from '../ai';
import stiller from './telefon.module.css';

const LISTE_ADRESI = '/yonetim/ortaklar';
const TUTAR = '{{tutar}}';

/** Süzgeç adres sorgusunda durur. Geri düğmesi aynı süzgeçle listeye döner. */
function useAdresSuzgeci(): [OrtaklarSuzgeci, (yeni: OrtaklarSuzgeci) => void] {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  function degistir(yeni: OrtaklarSuzgeci) {
    void gezin({ to: LISTE_ADRESI, search: yeni });
  }
  return [suzgeciOku(arama), degistir];
}

function Suzgec({ model }: { model: OrtaklarSayfasiModeli }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const araKimligi = useId();
  const durumKimligi = useId();
  const [ara, setAra] = useState(model.suzgec.ara ?? '');

  function gonder(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    model.aramaYap(ara);
  }

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('yonetim-ortaklar:liste.suzgecBasligi')}
      </h2>
      <form
        className={stiller.arama}
        role="search"
        aria-labelledby={baslikKimligi}
        onSubmit={gonder}
      >
        <label htmlFor={araKimligi} className={stiller.etiket}>
          {t('yonetim-ortaklar:liste.araEtiketi')}
        </label>
        <div className={stiller.aramaSatiri}>
          <Input
            id={araKimligi}
            type="search"
            enterKeyHint="search"
            className={stiller.aramaKutusu}
            value={ara}
            placeholder={t('yonetim-ortaklar:liste.araIpucu')}
            autoComplete="off"
            onChange={(olay) => setAra(olay.target.value)}
          />
          <IkincilDugme htmlType="submit">{t('yonetim-ortaklar:liste.araDugmesi')}</IkincilDugme>
        </div>
      </form>
      <div className={stiller.secimAlani}>
        <span id={durumKimligi} className={stiller.etiket}>
          {t('yonetim-ortaklar:liste.durumEtiketi')}
        </span>
        <SekmeGrubu<string>
          aria-labelledby={durumKimligi}
          className={stiller.secenekler}
          blok
          value={model.suzgec.durum ?? HEPSI}
          onChange={model.durumSec}
          options={[
            { value: HEPSI, label: t('yonetim-ortaklar:telefon.hepsi') },
            { value: 'etkin', label: t('yonetim-ortaklar:durum.etkin') },
            { value: 'pasif', label: t('yonetim-ortaklar:durum.pasif') },
          ]}
        />
      </div>
      <MarkaliSecim
        etiket={t('yonetim-ortaklar:liste.turEtiketi')}
        value={model.suzgec.tur ?? HEPSI}
        onChange={model.turSec}
        options={[
          { value: HEPSI, label: t('yonetim-ortaklar:liste.butunTurler') },
          ...model.turSecenekleri.map((s) => ({ value: s.deger, label: s.ad })),
        ]}
      />
      {model.suzgecVar ? (
        <div className={stiller.eylemler}>
          <IkincilDugme onClick={model.suzgecleriTemizle}>
            {t('yonetim-ortaklar:liste.temizle')}
          </IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}

function SuzgecCumleleri({ model }: { model: OrtaklarSayfasiModeli }) {
  const { t } = useTranslation();
  const { suzgec } = model;
  return (
    <div className={stiller.cumleler} aria-live="polite">
      <p className={stiller.cumle}>{t('yonetim-ortaklar:liste.sayi', { sayi: model.sayi })}</p>
      {model.seciliTurAdi ? (
        <p className={stiller.ikincilCumle}>
          {t('yonetim-ortaklar:liste.turCumlesi', { tur: model.seciliTurAdi })}
        </p>
      ) : null}
      {suzgec.durum === 'etkin' ? (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:liste.etkinCumlesi')}</p>
      ) : null}
      {suzgec.durum === 'pasif' ? (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:liste.pasifCumlesi')}</p>
      ) : null}
      {suzgec.ara ? (
        <p className={stiller.ikincilCumle}>
          {t('yonetim-ortaklar:liste.araCumlesi', { ara: suzgec.ara })}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Ortak kartı. Ortağın adı bağlantıdır. Bağlantının görünmez alanı bütün kartı kaplar.
 * Böylece kartın her yerine dokunulur. AI düğmesi kartın sağ üstünde, okun üstünde durur.
 * Düğme bağlantının içinde değildir. Tutarlar kaydı yalnız bağlam olarak taşır.
 */
function OrtakKarti({ ortak }: { ortak: OrtakListeSatiri }) {
  const { t } = useTranslation();
  const ai = ortakAi(t, ortak.kod, ortak.ad);
  const icerik = yalnizBaglam(ai);
  return (
    <li
      className={stiller.kart}
      {...aiOznitelikleri('satir-listesi-satiri', ai, SATIR_AI_EYLEMLERI)}
    >
      <BasHarf ad={ortak.ad} />
      <div className={stiller.kartGovdesi}>
        <h2 className={stiller.kartAdi}>
          <Link to={`${LISTE_ADRESI}/${ortak.kod}`} className={stiller.kartBaglantisi}>
            {ortak.ad}
          </Link>
        </h2>
        <div className={stiller.etiketler}>
          <Tag variant="filled" className={stiller.turEtiketi}>
            {ortak.tur_adi}
          </Tag>
          <OrtakDurumRozeti durum={ortak.durum} />
        </div>
        <p className={stiller.cumle}>
          {ortak.bu_ay_hakedis > 0 ? (
            <TutarCumlesi
              deger={ortak.bu_ay_hakedis}
              kalip={t('yonetim-ortaklar:telefon.buAyKart', { tutar: TUTAR })}
              ai={icerik}
            />
          ) : (
            t('yonetim-ortaklar:telefon.buAyYok')
          )}
        </p>
        <p className={stiller.ikincilCumle}>
          <TutarCumlesi
            deger={ortak.toplam_hakedis}
            vurgu={false}
            kalip={t('yonetim-ortaklar:telefon.toplamKart', { tutar: TUTAR })}
            ai={icerik}
          />
        </p>
      </div>
      <div className={stiller.kartSag}>
        <AiDugmesi ai={ai} yer="baslik" className={stiller.aiDugmesi} />
        <RightOutlined aria-hidden="true" className={stiller.kartOku} />
      </div>
    </li>
  );
}

function Sonuclar({ model }: { model: OrtaklarSayfasiModeli }) {
  const { t } = useTranslation();
  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'hata') {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }
  if (model.sayi === 0) {
    return (
      <>
        <SuzgecCumleleri model={model} />
        <BosDurum
          baslik={t('yonetim-ortaklar:liste.bosBaslik')}
          aciklama={model.suzgecVar ? t('yonetim-ortaklar:liste.bosAciklama') : undefined}
          eylem={
            model.suzgecVar ? (
              <IkincilDugme onClick={model.suzgecleriTemizle}>
                {t('yonetim-ortaklar:liste.temizle')}
              </IkincilDugme>
            ) : undefined
          }
        />
      </>
    );
  }
  return (
    <section className={stiller.bolum} aria-label={t('yonetim-ortaklar:liste.tabloBasligi')}>
      <SuzgecCumleleri model={model} />
      <ul className={stiller.liste}>
        {model.satirlar.map((ortak) => (
          <OrtakKarti key={ortak.kod} ortak={ortak} />
        ))}
      </ul>
    </section>
  );
}

/** Telefonda ortaklar listesi. Karta dokununca ortağın sayfası açılır. */
export default function OrtaklarListesi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const [suzgec, degistir] = useAdresSuzgeci();
  const model = useOrtaklarSayfasi(suzgec, degistir);

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-ortaklar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-ortaklar:rotalar.${adresKimligi}.soru`)}
      />
      {model.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
      ) : (
        <>
          <OrtaklarAkilliSuzgec suzgec={suzgec} uygula={degistir} />
          <Suzgec key={suzgec.ara ?? ''} model={model} />
          <Sonuclar model={model} />
        </>
      )}
    </div>
  );
}
