import { RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Input, Tag } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { ozetAi, yalnizBaglam } from '../ai';
import { MusterilerAkilliSuzgec } from '../parcalar/MusterilerAkilliSuzgec';
import type { SecimDegeri } from '../useMusteriler';
import {
  useMusteriListesi,
  type MusteriKarti as Kart,
  type MusteriListesiModeli,
} from '../useMusteriListesi';
import { BasHarf, DURUM_ETIKETLERI } from './parcalar';
import stiller from './telefon.module.css';

function Suzgec({ model }: { model: MusteriListesiModeli }) {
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
        {t('musteriler:telefon.suzgecBasligi')}
      </h2>
      <form
        className={stiller.arama}
        role="search"
        aria-labelledby={baslikKimligi}
        onSubmit={gonder}
      >
        <label htmlFor={araKimligi} className={stiller.etiket}>
          {t('musteriler:telefon.araEtiketi')}
        </label>
        <div className={stiller.aramaSatiri}>
          <Input
            id={araKimligi}
            type="search"
            enterKeyHint="search"
            className={stiller.aramaKutusu}
            value={ara}
            placeholder={t('musteriler:telefon.araIpucu')}
            autoComplete="off"
            onChange={(olay) => setAra(olay.target.value)}
          />
          <IkincilDugme htmlType="submit">{t('musteriler:telefon.araDugmesi')}</IkincilDugme>
        </div>
      </form>
      <div className={stiller.secimAlani}>
        <span id={durumKimligi} className={stiller.etiket}>
          {t('musteriler:secim.etiket')}
        </span>
        <SekmeGrubu<string>
          aria-labelledby={durumKimligi}
          className={stiller.secenekler}
          blok
          value={model.secimDegeri}
          onChange={(deger) => model.durumSec(deger as SecimDegeri)}
          options={[
            { value: 'hepsi', label: t('musteriler:secim.hepsi') },
            { value: 'aktif', label: t('musteriler:secim.aktif') },
            { value: 'ayrildi', label: t('musteriler:secim.ayrildi') },
            { value: 'iade', label: t('musteriler:telefon.iadeKisa') },
          ]}
        />
      </div>
      {model.suzgec.durum || model.suzgec.ara ? (
        <div className={stiller.eylemler}>
          <IkincilDugme onClick={model.temizle}>{t('musteriler:telefon.temizle')}</IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Müşteri kartı. Müşterinin adı bağlantıdır. Bağlantının görünmez alanı bütün kartı kaplar.
 * Böylece kartın her yerine dokunulur. AI düğmesi kartın sağ üstünde, okun üstünde durur.
 * Düğme bağlantının içinde değildir. Durum ve tutar kaydı yalnız bağlam olarak taşır.
 */
function MusteriKarti({ kart }: { kart: Kart }) {
  const icerik = yalnizBaglam(kart.ai);
  return (
    <li
      className={stiller.kart}
      {...aiOznitelikleri('satir-listesi-satiri', kart.ai, SATIR_AI_EYLEMLERI)}
    >
      <BasHarf ad={kart.ad} />
      <div className={stiller.kartGovdesi}>
        <h3 className={stiller.kartAdi} tabIndex={-1}>
          <Link to={`/musteriler/${kart.kod}`} className={stiller.kartBaglantisi}>
            {kart.ad}
          </Link>
        </h3>
        <div className={stiller.etiketler}>
          <DurumEtiketi durum={DURUM_ETIKETLERI[kart.durum]} metin={kart.durumMetni} ai={icerik} />
          <Tag variant="filled" className={stiller.turEtiketi}>
            {kart.paket}
          </Tag>
        </div>
        <p className={stiller.cumle}>
          {kart.kazancKalibi ? (
            <TutarCumlesi deger={kart.kazanc} kalip={kart.kazancKalibi} ai={icerik} />
          ) : (
            kart.kazancYok
          )}
        </p>
        <p className={stiller.ikincilCumle}>{kart.getiren}</p>
      </div>
      <div className={stiller.kartSag}>
        <AiDugmesi ai={kart.ai} yer="baslik" className={stiller.aiDugmesi} />
        <RightOutlined aria-hidden="true" className={stiller.kartOku} />
      </div>
    </li>
  );
}

function Liste({ model }: { model: MusteriListesiModeli }) {
  const { t } = useTranslation();
  const listeRef = useRef<HTMLUListElement>(null);
  const oncekiSayi = useRef(model.gosterilen);

  // "Daha fazla" basılınca odak yeni açılan ilk müşteriye taşınır.
  useEffect(() => {
    const onceki = oncekiSayi.current;
    oncekiSayi.current = model.gosterilen;
    if (model.gosterilen <= onceki) return;
    listeRef.current?.children.item(onceki)?.querySelector<HTMLElement>('h3')?.focus();
  }, [model.gosterilen]);

  if (model.aramadaYok) {
    return (
      <BosDurum
        baslik={t('musteriler:telefon.aramadaYok')}
        aciklama={t('musteriler:telefon.aramadaYokAciklama')}
        eylem={
          <IkincilDugme onClick={model.temizle}>{t('musteriler:telefon.temizle')}</IkincilDugme>
        }
      />
    );
  }

  return (
    <section className={stiller.bolum} aria-label={t('musteriler:liste.baslik')}>
      {model.aramaSonucu ? (
        <p className={stiller.cumle} aria-live="polite">
          {model.aramaSonucu}
        </p>
      ) : null}
      <ul ref={listeRef} className={stiller.liste} role="list">
        {model.kartlar.map((kart) => (
          <MusteriKarti key={kart.kod} kart={kart} />
        ))}
      </ul>
      {model.dahaFazlaVar ? (
        <div className={stiller.sayfaSatiri}>
          <p className={stiller.ikincilCumle}>{model.sayfaMetni}</p>
          <IkincilDugme onClick={model.dahaFazlaGoster}>
            {t('musteriler:liste.dahaFazla')}
          </IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}

/** Telefonda müşteri listesi. Karta dokununca müşterinin sayfası açılır. */
export default function MusteriListesi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useMusteriListesi();

  let govde;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu metin={t('musteriler:durum.yukleniyor')} />;
  } else if (model.yetkiYok) {
    govde = <BilgiKutusu>{t('musteriler:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.hata) {
    govde = <HataDurumu baslik={t('musteriler:durum.hataBaslik')} tekrarDene={model.tekrarDene} />;
  } else if (model.bos) {
    const { bos } = model;
    govde = (
      <BosDurum
        baslik={bos.baslik}
        aciklama={bos.aciklama}
        eylem={
          bos.hepsiniGoster ? (
            <IkincilDugme onClick={() => model.durumSec('hepsi')}>{bos.hepsiniGoster}</IkincilDugme>
          ) : undefined
        }
      />
    );
  } else {
    govde = <Liste model={model} />;
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`musteriler:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`musteriler:rotalar.${adresKimligi}.soru`)}
      />
      {model.ozet.length > 0 ? (
        <CevapBolumu baslik={model.ozetBasligi} ai={ozetAi(model.ozetBasligi, model.personel)}>
          {model.ozet.map((cumle) => (
            <p key={cumle}>{cumle}</p>
          ))}
        </CevapBolumu>
      ) : null}
      {model.yetkiYok || model.hata ? null : <MusterilerAkilliSuzgec model={model} />}
      {model.yetkiYok || model.hata ? null : <Suzgec key={model.suzgec.ara ?? ''} model={model} />}
      {govde}
      {model.kartlar.length > 0 ? (
        <BilgiKutusu baslik={t('musteriler:bilgi.baslik')}>
          <p className={stiller.cumle}>{t('musteriler:bilgi.kapatan')}</p>
          <p className={stiller.cumle}>{t('musteriler:bilgi.tanistirma')}</p>
        </BilgiKutusu>
      ) : null}
    </div>
  );
}
