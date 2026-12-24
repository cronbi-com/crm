import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { Modal } from 'antd';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { NumaraliAdimlar } from '@/katalog/NumaraliAdimlar';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { tarihGunu } from '@/uygulama/bicim';
import {
  AyarCekmecesi,
  BlokEkle,
  BlokListesi,
  YururlukTarihi,
  type TasimaYonu,
} from '../parcalar/blokDuzenleyici';
import { KuralTaslagiBolumu } from '../parcalar/kuralTaslagi';
import { surumAdresi } from '../parcalar/surumListesi';
import { useKuralSurumu, type KuralSurumuGorunumu } from '../useKuralSurumu';
import { KademeTablosu } from './parcalar';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { bolumAi, yalnizBaglam } from '../ai';
import stiller from './masaustu.module.css';

type Onay = { tur: 'yayinla' } | { tur: 'cikar'; yer: number } | null;

const BLOK_EKLE_KIMLIGI = 'blok-ekle-secim';

/** `data-odak` değeri ya da öğe kimliğiyle odağı taşır. */
function odakla(hedef: string) {
  const oge =
    document.querySelector<HTMLElement>(`[data-odak="${hedef}"]`) ?? document.getElementById(hedef);
  oge?.focus();
}

/**
 * Bir kural sürümünün masaüstü görünümü.
 * Solda bloklar ve blok ekleme durur. Sağ sütunda sürüm, yayın adımları ve kota seviyeleri durur.
 */
export default function KuralSurumuMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: { tur?: string; surum?: string } = useParams({ strict: false });
  const navigate = useNavigate();
  const tur = parametreler.tur ?? '';
  const vm = useKuralSurumu({
    tur,
    surum: parametreler.surum ?? '',
    git: (adres) => void navigate({ to: adres }),
  });
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-turler:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-turler:rotalar.${adresKimligi}.soru`)}
        ust={
          <Link to={vm.turAdresi} className={stiller.baglanti}>
            <ArrowLeftOutlined aria-hidden="true" />
            {t('yonetim-turler:surum.geri')}
          </Link>
        }
      />
      <Icerik vm={vm} tur={tur} />
    </div>
  );
}

/** Başlık ve sağında alanın AI düğmesi. Bağlam verilmezse yalnız başlık çizilir. */
function AiBaslik({
  kimlik,
  baslik,
  ai,
  sinif,
  duzey = 2,
}: {
  kimlik?: string;
  baslik: string;
  ai: AiBaglami | undefined;
  sinif: string | undefined;
  duzey?: 2 | 3 | 4;
}) {
  const Baslik = duzey === 2 ? 'h2' : duzey === 3 ? 'h3' : 'h4';
  return (
    <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
      <Baslik id={kimlik} className={sinif}>
        {baslik}
      </Baslik>
    </AiBaslikSatiri>
  );
}

function YayinaHazirlik({ vm, onYayinla }: { vm: KuralSurumuGorunumu; onYayinla: () => void }) {
  const { t } = useTranslation();
  if (!vm.hazirlik) return null;
  const baslik = t('yonetim-turler:surum.hazirlikBaslik');
  return (
    <section className={stiller.kart} aria-label={baslik}>
      <NumaraliAdimlar
        baslik={baslik}
        adimlar={vm.hazirlik}
        ai={vm.surum?.ai ? bolumAi(t, vm.surum.ai, baslik) : undefined}
      />
      <p className={stiller.ikincilMetin}>{t('yonetim-turler:surum.senaryoAciklama')}</p>
      {vm.yayinEngeli ? <UyariKutusu yuzey="yok">{vm.yayinEngeli}</UyariKutusu> : null}
      {vm.yayinHatasi ? <UyariKutusu yuzey="yok">{vm.yayinHatasi}</UyariKutusu> : null}
      <div className={stiller.eylem}>
        {vm.anaEylem === 'senaryo' ? (
          <AnaDugme block loading={vm.yayinIslemde} onClick={() => void vm.senaryoyuCalistir()}>
            {t('yonetim-turler:surum.senaryoyuCalistirin')}
          </AnaDugme>
        ) : null}
        {vm.anaEylem === 'yayinla' ? (
          <AnaDugme block loading={vm.yayinIslemde} onClick={onYayinla}>
            {t('yonetim-turler:surum.taslagiYayinlayin')}
          </AnaDugme>
        ) : null}
        {vm.sonSenaryoNo ? (
          <Link to={`/yonetim/senaryolar/${vm.sonSenaryoNo}`} className={stiller.baglanti}>
            {t('yonetim-turler:surum.sonSenaryo')}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function Icerik({ vm, tur }: { vm: KuralSurumuGorunumu; tur: string }) {
  const { t } = useTranslation();
  const [cekmece, setCekmece] = useState<string | null>(null);
  const [onay, setOnay] = useState<Onay>(null);
  const kapanistaOdak = useRef<string | null>(null);
  const [sonOnayTuru, setSonOnayTuru] = useState<'yayinla' | 'cikar' | null>(null);
  const { durum, surum } = vm;

  function onayAc(yeni: Exclude<Onay, null>) {
    setSonOnayTuru(yeni.tur);
    setOnay(yeni);
  }

  async function tasi(yer: number, yon: TasimaYonu) {
    const tamam = await vm.bloguTasi(yer, yon);
    if (tamam) {
      const hedef = `${yon === 'yukari' ? yer - 1 : yer + 1}:${yon}`;
      requestAnimationFrame(() => odakla(hedef));
    }
  }

  async function cikar(yer: number) {
    const kalan = vm.bloklar.length - 1;
    const tamam = await vm.bloguCikar(yer);
    kapanistaOdak.current = tamam ? (yer < kalan ? `${yer}:ayarla` : BLOK_EKLE_KIMLIGI) : null;
    setOnay(null);
  }

  if (durum.tur === 'yukleniyor') return <YukleniyorDurumu />;
  if (durum.tur === 'yasak') {
    return <HataDurumu baslik={t('yonetim-turler:surum.yasakBaslik')} aciklama={durum.mesaj} />;
  }
  if (durum.tur === 'bulunamadi') {
    return (
      <BosDurum
        baslik={t('yonetim-turler:surum.bulunamadiBaslik')}
        aciklama={t('yonetim-turler:surum.bulunamadiAciklama')}
        eylem={
          <Link to={vm.turAdresi} className={stiller.baglanti}>
            {t('yonetim-turler:surum.geri')}
          </Link>
        }
      />
    );
  }
  if (durum.tur === 'hata') return <HataDurumu tekrarDene={durum.tekrarDene} />;
  if (!surum) return null;

  const cekmeceBlogu = vm.bloklar.find((b) => b.anahtar === cekmece) ?? null;
  const cikarilacak = onay?.tur === 'cikar' ? vm.bloklar[onay.yer] : undefined;
  const bloklarBasligi = t('yonetim-turler:blok.bloklarBaslik');

  return (
    <>
      <div className={stiller.anaVeYan}>
        <aside className={stiller.yanSutun} aria-labelledby="surum-basligi">
          <section className={stiller.kart}>
            <AiBaslikSatiri ai={surum.ai} varsayilanEylemler={UCLU_EYLEMLER}>
              <div className={stiller.kartUst}>
                <h2 id="surum-basligi" className={stiller.kartBasligi}>
                  {surum.ad}
                </h2>
                <DurumEtiketi
                  durum={surum.etiket.durum}
                  metin={surum.etiket.metin}
                  ai={yalnizBaglam(surum.ai)}
                />
              </div>
            </AiBaslikSatiri>
            <p className={stiller.metin}>{surum.yururlukCumlesi}</p>
            <p className={stiller.ikincilMetin}>{surum.aciklama}</p>
          </section>

          {vm.yayinlandi ? (
            <BilgiKutusu>
              {t('yonetim-turler:surum.yayinlandi', { surum: vm.yayinlandi })}
            </BilgiKutusu>
          ) : null}
          {vm.saltOkunurNedeni === 'rol' ? (
            <BilgiKutusu>{t('yonetim-turler:tur.rolBilgisi')}</BilgiKutusu>
          ) : null}
          {vm.saltOkunurNedeni === 'onayli' ? (
            <BilgiKutusu>{t('yonetim-turler:surum.onayliBilgi')}</BilgiKutusu>
          ) : null}
          {vm.acikTaslak ? (
            <div className={stiller.eylem}>
              <p className={stiller.ikincilMetin}>{t('yonetim-turler:surum.acikTaslakBilgi')}</p>
              <Link to={surumAdresi(tur, vm.acikTaslak)} className={stiller.baglanti}>
                {t('yonetim-turler:surum.acikTaslak')}
              </Link>
            </div>
          ) : null}
          {vm.anaEylem === 'yeniTaslak' ? (
            <div className={stiller.kart}>
              <AnaDugme block loading={vm.yayinIslemde} onClick={() => void vm.yeniTaslakAc()}>
                {t('yonetim-turler:surum.yeniTaslakAcin')}
              </AnaDugme>
              {vm.yayinHatasi ? <UyariKutusu yuzey="yok">{vm.yayinHatasi}</UyariKutusu> : null}
            </div>
          ) : null}

          <YayinaHazirlik vm={vm} onYayinla={() => onayAc({ tur: 'yayinla' })} />

          {vm.duzenlenebilir ? (
            <KuralTaslagiBolumu
              tur={tur}
              surum={surum.surum}
              surumAdi={surum.ad}
              blokTurleri={vm.bloklar.map((b) => b.tur)}
              yerlesim="masaustu"
              className={stiller.kart}
              baslikSinifi={stiller.kartBasligi}
              metinSinifi={stiller.ikincilMetin}
            />
          ) : null}

          {vm.duzenlenebilir ? (
            <section className={stiller.kart} aria-labelledby="surum-tarihi">
              <h2 id="surum-tarihi" className={stiller.kartBasligi}>
                {t('yonetim-turler:surum.tarihBaslik')}
              </h2>
              <YururlukTarihi
                key={surum.yururlukTarihi ?? 'bos'}
                deger={surum.yururlukTarihi}
                islemde={vm.kaydediliyor}
                onKaydet={vm.tarihiKaydet}
              />
            </section>
          ) : null}

          <section className={stiller.kart} aria-labelledby="surum-degisiklikleri">
            <AiBaslik
              kimlik="surum-degisiklikleri"
              baslik={t('yonetim-turler:surum.degisikliklerBaslik')}
              ai={bolumAi(t, surum.ai, t('yonetim-turler:surum.degisikliklerBaslik'))}
              sinif={stiller.kartBasligi}
            />
            {surum.degisiklikler.length === 0 ? (
              <p className={stiller.metin}>{t('yonetim-turler:surum.degisiklikYok')}</p>
            ) : (
              <ul className={stiller.liste}>
                {surum.degisiklikler.map((d) => (
                  <li key={d} className={`${stiller.satir} ${stiller.metin}`}>
                    {d}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
        <div className={`${stiller.sayfa} ${stiller.anaSutun}`}>
          <section className={stiller.kart} aria-labelledby="surum-bloklari">
            <AiBaslik
              kimlik="surum-bloklari"
              baslik={bloklarBasligi}
              ai={bolumAi(t, surum.ai, bloklarBasligi)}
              sinif={stiller.kartBasligi}
            />
            <p className={stiller.ikincilMetin}>{t('yonetim-turler:blok.bloklarAciklama')}</p>
            {vm.blokHatasi ? <UyariKutusu yuzey="yok">{vm.blokHatasi}</UyariKutusu> : null}
            {vm.bloklar.length === 0 ? (
              <p className={stiller.metin}>{t('yonetim-turler:blok.blokYok')}</p>
            ) : (
              <BlokListesi
                bloklar={vm.bloklar}
                baslik={bloklarBasligi}
                duzenlenebilir={vm.duzenlenebilir}
                islemde={vm.kaydediliyor}
                onAyarla={setCekmece}
                onTasi={(yer, yon) => void tasi(yer, yon)}
                onCikar={(yer) => onayAc({ tur: 'cikar', yer })}
              />
            )}
          </section>

          {vm.duzenlenebilir ? (
            <section className={stiller.kart} aria-labelledby="blok-ekle">
              <h2 id="blok-ekle" className={stiller.kartBasligi}>
                {t('yonetim-turler:blok.ekleBaslik')}
              </h2>
              <p className={stiller.ikincilMetin}>{t('yonetim-turler:blok.ekleAciklama')}</p>
              <BlokEkle
                kimlik={BLOK_EKLE_KIMLIGI}
                bloklar={vm.eklenebilirBloklar}
                islemde={vm.kaydediliyor}
                onEkle={vm.bloguEkle}
              />
            </section>
          ) : null}

          {vm.kademeler.length > 0 ? (
            <section className={stiller.kart} aria-labelledby="surum-kademeler">
              <AiBaslik
                kimlik="surum-kademeler"
                baslik={t('yonetim-turler:kademe.baslik')}
                ai={bolumAi(t, surum.ai, t('yonetim-turler:kademe.baslik'))}
                sinif={stiller.kartBasligi}
              />
              <div className={stiller.kademeIzgarasi}>
                {vm.kademeler.map((tablo) => (
                  <KademeTablosu key={tablo.katki} tablo={tablo} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      <AyarCekmecesi
        blok={cekmeceBlogu}
        onKapat={() => setCekmece(null)}
        onKaydet={(ayarlar) => {
          const yer = vm.bloklar.findIndex((b) => b.anahtar === cekmece);
          return yer < 0 ? Promise.resolve(null) : vm.ayarlariKaydet(yer, ayarlar);
        }}
        kaydediliyor={vm.kaydediliyor}
      />

      <Modal
        open={onay !== null}
        onCancel={() => {
          if (onay?.tur === 'cikar') kapanistaOdak.current = `${onay.yer}:cikar`;
          setOnay(null);
        }}
        focusable={{ focusTriggerAfterClose: sonOnayTuru !== 'cikar' }}
        afterClose={() => {
          if (kapanistaOdak.current) odakla(kapanistaOdak.current);
          kapanistaOdak.current = null;
        }}
        title={
          onay?.tur === 'cikar' && cikarilacak
            ? t('yonetim-turler:blok.cikarOnayBaslik', { ad: cikarilacak.ad })
            : t('yonetim-turler:surum.yayinOnayBaslik')
        }
        footer={null}
        destroyOnHidden
      >
        <div className={stiller.bolum}>
          {onay?.tur === 'cikar' ? (
            <p className={stiller.metin}>{t('yonetim-turler:blok.cikarOnayMetni')}</p>
          ) : (
            <>
              <p className={stiller.metin}>
                {surum.yururlukTarihi
                  ? t('yonetim-turler:surum.yayinOnayTarihli', {
                      tarih: tarihGunu(surum.yururlukTarihi),
                    })
                  : t('yonetim-turler:surum.yayinOnayTarihsiz')}
              </p>
              <p className={stiller.metin}>{t('yonetim-turler:surum.yayinOnayDegismez')}</p>
            </>
          )}
          <div className={stiller.onayEylemi}>
            {onay?.tur === 'cikar' ? (
              <AnaDugme block danger loading={vm.kaydediliyor} onClick={() => void cikar(onay.yer)}>
                {t('yonetim-turler:blok.cikarin')}
              </AnaDugme>
            ) : (
              <AnaDugme
                block
                loading={vm.yayinIslemde}
                onClick={() => void vm.yayinla().then(() => setOnay(null))}
              >
                {t('yonetim-turler:surum.taslagiYayinlayin')}
              </AnaDugme>
            )}
            <IkincilDugme
              block
              onClick={() => {
                if (onay?.tur === 'cikar') kapanistaOdak.current = `${onay.yer}:cikar`;
                setOnay(null);
              }}
            >
              {t('yonetim-turler:surum.vazgecin')}
            </IkincilDugme>
          </div>
        </div>
      </Modal>
    </>
  );
}
