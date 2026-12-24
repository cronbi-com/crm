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
} from './parcalar/blokDuzenleyici';
import baglanti from './parcalar/surumListesi/baglanti.module.css';
import { surumAdresi } from './parcalar/surumListesi';
import { useKuralSurumu, type KuralSurumuGorunumu } from './useKuralSurumu';
import stiller from './KuralSurumuSayfasi.module.css';

type Onay = { tur: 'yayinla' } | { tur: 'cikar'; yer: number } | null;

const BLOK_EKLE_KIMLIGI = 'blok-ekle-secim';

/** `data-odak` değeri ya da öğe kimliğiyle odağı taşır. */
function odakla(hedef: string) {
  const oge =
    document.querySelector<HTMLElement>(`[data-odak="${hedef}"]`) ?? document.getElementById(hedef);
  oge?.focus();
}

function YayinaHazirlik({ vm, onYayinla }: { vm: KuralSurumuGorunumu; onYayinla: () => void }) {
  const { t } = useTranslation();
  if (!vm.hazirlik) return null;
  return (
    <section className={stiller.bolum} aria-label={t('yonetim-turler:surum.hazirlikBaslik')}>
      <NumaraliAdimlar baslik={t('yonetim-turler:surum.hazirlikBaslik')} adimlar={vm.hazirlik} />
      <p className={stiller.ikincil}>{t('yonetim-turler:surum.senaryoAciklama')}</p>
      {vm.yayinEngeli ? <UyariKutusu>{vm.yayinEngeli}</UyariKutusu> : null}
      {vm.yayinHatasi ? <UyariKutusu>{vm.yayinHatasi}</UyariKutusu> : null}
      <div className={stiller.eylem}>
        {vm.anaEylem === 'senaryo' ? (
          <AnaDugme
            className={stiller.dugme}
            loading={vm.yayinIslemde}
            onClick={() => void vm.senaryoyuCalistir()}
          >
            {t('yonetim-turler:surum.senaryoyuCalistirin')}
          </AnaDugme>
        ) : null}
        {vm.anaEylem === 'yayinla' ? (
          <AnaDugme className={stiller.dugme} loading={vm.yayinIslemde} onClick={onYayinla}>
            {t('yonetim-turler:surum.taslagiYayinlayin')}
          </AnaDugme>
        ) : null}
        {vm.sonSenaryoNo ? (
          <Link to={`/yonetim/senaryolar/${vm.sonSenaryoNo}`} className={baglanti.baglanti}>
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

  // Taşımadan sonra odak taşınan bloğun aynı düğmesinde kalır.
  // Liste yeni sırayla çizildikten sonra odak taşınır.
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
    // Sonraki blok çıkarılanın yerine gelir. Sonraki blok yoksa blok ekleme alanına gidilir.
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
          <Link to={vm.turAdresi} className={baglanti.baglanti}>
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
      <section className={stiller.bolum} aria-labelledby="surum-basligi">
        <div className={stiller.surumBasligi}>
          <h2 id="surum-basligi" className={stiller.baslik2}>
            {surum.ad}
          </h2>
          <DurumEtiketi durum={surum.etiket.durum} metin={surum.etiket.metin} />
        </div>
        <p className={stiller.paragraf}>{surum.yururlukCumlesi}</p>
        <p className={stiller.ikincil}>{surum.aciklama}</p>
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
            <p className={stiller.ikincil}>{t('yonetim-turler:surum.acikTaslakBilgi')}</p>
            <Link to={surumAdresi(tur, vm.acikTaslak)} className={baglanti.baglanti}>
              {t('yonetim-turler:surum.acikTaslak')}
            </Link>
          </div>
        ) : null}
        {vm.anaEylem === 'yeniTaslak' ? (
          <div className={stiller.eylem}>
            <AnaDugme
              className={stiller.dugme}
              loading={vm.yayinIslemde}
              onClick={() => void vm.yeniTaslakAc()}
            >
              {t('yonetim-turler:surum.yeniTaslakAcin')}
            </AnaDugme>
            {vm.yayinHatasi ? <UyariKutusu>{vm.yayinHatasi}</UyariKutusu> : null}
          </div>
        ) : null}
      </section>

      <YayinaHazirlik vm={vm} onYayinla={() => onayAc({ tur: 'yayinla' })} />

      <section className={stiller.bolum} aria-labelledby="surum-degisiklikleri">
        <h2 id="surum-degisiklikleri" className={stiller.baslik2}>
          {t('yonetim-turler:surum.degisikliklerBaslik')}
        </h2>
        {surum.degisiklikler.length === 0 ? (
          <p className={stiller.paragraf}>{t('yonetim-turler:surum.degisiklikYok')}</p>
        ) : (
          <ul className={stiller.degisiklikler}>
            {surum.degisiklikler.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
      </section>

      {vm.duzenlenebilir ? (
        <section className={stiller.bolum} aria-labelledby="surum-tarihi">
          <h2 id="surum-tarihi" className={stiller.baslik2}>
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

      <section className={stiller.bolum} aria-labelledby="surum-bloklari">
        <h2 id="surum-bloklari" className={stiller.baslik2}>
          {bloklarBasligi}
        </h2>
        <p className={stiller.ikincil}>{t('yonetim-turler:blok.bloklarAciklama')}</p>
        {vm.blokHatasi ? <UyariKutusu>{vm.blokHatasi}</UyariKutusu> : null}
        {vm.bloklar.length === 0 ? (
          <p className={stiller.paragraf}>{t('yonetim-turler:blok.blokYok')}</p>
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
        <section className={stiller.bolum} aria-labelledby="blok-ekle">
          <h2 id="blok-ekle" className={stiller.baslik2}>
            {t('yonetim-turler:blok.ekleBaslik')}
          </h2>
          <p className={stiller.ikincil}>{t('yonetim-turler:blok.ekleAciklama')}</p>
          <BlokEkle
            kimlik={BLOK_EKLE_KIMLIGI}
            bloklar={vm.eklenebilirBloklar}
            islemde={vm.kaydediliyor}
            onEkle={vm.bloguEkle}
          />
        </section>
      ) : null}

      <AyarCekmecesi
        blok={cekmeceBlogu}
        onKapat={() => setCekmece(null)}
        onKaydet={(ayarlar) => {
          // Sıra çekmece açıkken değişmiş olabilir. Yer kayıt anında anahtardan bulunur.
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
        rootClassName={stiller.onayKoku}
      >
        <div className={stiller.onayGovdesi}>
          {onay?.tur === 'cikar' ? (
            <p className={stiller.paragraf}>{t('yonetim-turler:blok.cikarOnayMetni')}</p>
          ) : (
            <>
              <p className={stiller.paragraf}>
                {surum.yururlukTarihi
                  ? t('yonetim-turler:surum.yayinOnayTarihli', {
                      tarih: tarihGunu(surum.yururlukTarihi),
                    })
                  : t('yonetim-turler:surum.yayinOnayTarihsiz')}
              </p>
              <p className={stiller.paragraf}>{t('yonetim-turler:surum.yayinOnayDegismez')}</p>
            </>
          )}
          <div className={stiller.onayEylemleri}>
            <IkincilDugme
              className={stiller.dugme}
              onClick={() => {
                if (onay?.tur === 'cikar') kapanistaOdak.current = `${onay.yer}:cikar`;
                setOnay(null);
              }}
            >
              {t('yonetim-turler:surum.vazgecin')}
            </IkincilDugme>
            {onay?.tur === 'cikar' ? (
              <AnaDugme
                className={stiller.dugme}
                danger
                loading={vm.kaydediliyor}
                onClick={() => void cikar(onay.yer)}
              >
                {t('yonetim-turler:blok.cikarin')}
              </AnaDugme>
            ) : (
              <AnaDugme
                className={stiller.dugme}
                loading={vm.yayinIslemde}
                onClick={() => void vm.yayinla().then(() => setOnay(null))}
              >
                {t('yonetim-turler:surum.taslagiYayinlayin')}
              </AnaDugme>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}

/** `/yonetim/turler/:tur/kurallar/:surum`: bir kural sürümü ve sıralı blokları. */
export default function KuralSurumuSayfasi({ adresKimligi }: { adresKimligi: string }) {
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
          <Link to={vm.turAdresi} className={baglanti.baglanti}>
            <ArrowLeftOutlined aria-hidden="true" />
            {t('yonetim-turler:surum.geri')}
          </Link>
        }
      />
      <Icerik vm={vm} tur={tur} />
    </div>
  );
}
