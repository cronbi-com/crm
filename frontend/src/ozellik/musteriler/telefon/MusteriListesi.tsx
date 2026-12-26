import { RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Tag } from 'antd';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { yalnizBaglam } from '../ai';
import { KurumFarki } from '../parcalar/MusterininKurumu';
import { useMusteriUstAlani } from '../parcalar/useMusteriUstAlani';
import {
  useMusteriListesi,
  type MusteriKarti as Kart,
  type MusteriListesiModeli,
} from '../useMusteriListesi';
import { BasHarf, DURUM_ETIKETLERI } from './parcalar';
import stiller from './telefon.module.css';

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
  const ustAlan = useMusteriUstAlani(model);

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
    <ListeDuzeni
      baslik={t(`musteriler:rotalar.${adresKimligi}.baslik`)}
      soru={t(`musteriler:rotalar.${adresKimligi}.soru`)}
      {...ustAlan}
      altBilgi={
        <>
          {model.kartlar.length > 0 ? (
            <BilgiKutusu baslik={t('musteriler:bilgi.baslik')}>
              <p className={stiller.cumle}>{t('musteriler:bilgi.kapatan')}</p>
              <p className={stiller.cumle}>{t('musteriler:bilgi.tanistirma')}</p>
            </BilgiKutusu>
          ) : null}
          {model.yetkiYok || model.hata ? null : <KurumFarki />}
        </>
      }
    >
      {govde}
    </ListeDuzeni>
  );
}
