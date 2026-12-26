import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, sayi, tarih, tarihGunu, tutar } from '@/uygulama/bicim';
import type { OrtakAyrintisi, OrtakMusterisi } from './sorgular';
import { useOrtakSayfasi, type AlanDegeri, type OrtakSayfasiModeli } from './useOrtakSayfasi';
import stiller from './Ortaklar.module.css';

const LISTE_ADRESI = '/yonetim/ortaklar';
const TUTAR = '{{tutar}}';

/** Bütün ayların görünüp görünmediği adreste `aylar=hepsi` olarak durur. */
function useAyAdresi(kod: string): [boolean, (butun: boolean) => void] {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const butun = arama.aylar === 'hepsi';
  function degistir(yeni: boolean) {
    void gezin({
      to: `${LISTE_ADRESI}/${kod}`,
      search: yeni ? { aylar: 'hepsi' } : {},
      replace: false,
    });
  }
  return [butun, degistir];
}

function Bolum({ baslik, children }: { baslik: string; children: ReactNode }) {
  const kimlik = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <h2 id={kimlik} className={stiller.bolumBasligi}>
        {baslik}
      </h2>
      {children}
    </section>
  );
}

function Bilgi({ ad, children }: { ad: string; children: ReactNode }) {
  return (
    <div className={stiller.bilgi}>
      <dt className={stiller.bilgiAdi}>{ad}</dt>
      <dd className={stiller.bilgiDegeri}>{children}</dd>
    </div>
  );
}

function AlanDegeriMetni({ deger }: { deger: AlanDegeri }) {
  const { t } = useTranslation();
  switch (deger.tur) {
    case 'metin':
      return <>{deger.metin}</>;
    case 'evetHayir':
      return (
        <>
          {deger.deger ? t('yonetim-ortaklar:ayrinti.evet') : t('yonetim-ortaklar:ayrinti.hayir')}
        </>
      );
    case 'tarih':
      return <time dateTime={deger.deger}>{tarih(deger.deger)}</time>;
    case 'sayi':
      return <>{sayi(deger.deger)}</>;
  }
}

function Bilgiler({ model, ayrinti }: { model: OrtakSayfasiModeli; ayrinti: OrtakAyrintisi }) {
  const { t } = useTranslation();
  const { ortak } = ayrinti;
  return (
    <Bolum baslik={t('yonetim-ortaklar:ayrinti.bilgiBasligi')}>
      <p className={stiller.cumle}>
        {t('yonetim-ortaklar:ayrinti.baslangicCumlesi', {
          ad: ortak.ad,
          tarih: tarihGunu(ortak.baslangic_tarihi),
        })}
      </p>
      <dl className={stiller.bilgiler}>
        <Bilgi ad={t('yonetim-ortaklar:ayrinti.tur')}>
          <Link to={`/yonetim/turler/${ortak.tur}`} className={stiller.baglanti}>
            {ortak.tur_adi}
          </Link>
        </Bilgi>
        <Bilgi ad={t('yonetim-ortaklar:ayrinti.durum')}>
          {ortak.durum === 'etkin'
            ? t('yonetim-ortaklar:durum.etkin')
            : t('yonetim-ortaklar:durum.pasif')}
        </Bilgi>
        <Bilgi ad={t('yonetim-ortaklar:ayrinti.vergiProfili')}>{model.vergiProfili}</Bilgi>
        <Bilgi ad={t('yonetim-ortaklar:ayrinti.eposta')}>{ortak.eposta}</Bilgi>
        {model.alanlar.map((alan) => (
          <Bilgi key={alan.anahtar} ad={alan.etiket}>
            <AlanDegeriMetni deger={alan.deger} />
          </Bilgi>
        ))}
      </dl>
    </Bolum>
  );
}

function Performans({ cumleler }: { cumleler: string[] }) {
  const { t } = useTranslation();
  const kimlik = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <h2 id={kimlik} className={stiller.bolumBasligi}>
        {t('yonetim-ortaklar:ayrinti.performansBasligi')}
      </h2>
      {cumleler.length > 0 ? (
        <ul className={stiller.cumleListesi} aria-labelledby={kimlik}>
          {cumleler.map((cumle) => (
            <li key={cumle}>{cumle}</li>
          ))}
        </ul>
      ) : (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:ayrinti.performansBos')}</p>
      )}
    </section>
  );
}

function Musteriler({ musteriler }: { musteriler: OrtakMusterisi[] }) {
  const { t } = useTranslation();
  const veri: VeriModeli<OrtakMusterisi> = {
    satirlar: musteriler,
    satirAnahtari: (m) => m.kod,
    sutunlar: [
      {
        anahtar: 'musteri',
        baslik: t('yonetim-ortaklar:ayrinti.musteriSutun.musteri'),
        birincil: true,
        deger: (m) => m.ad,
      },
      {
        anahtar: 'katki',
        baslik: t('yonetim-ortaklar:ayrinti.musteriSutun.katki'),
        deger: (m) =>
          m.katki === 'tanistir'
            ? t('yonetim-ortaklar:ayrinti.katki.tanistir')
            : t('yonetim-ortaklar:ayrinti.katki.kapatir'),
      },
      {
        anahtar: 'satisTarihi',
        baslik: t('yonetim-ortaklar:ayrinti.musteriSutun.satisTarihi'),
        tur: 'tarih',
        deger: (m) =>
          m.satis_tarihi ? (
            <time dateTime={m.satis_tarihi}>{tarih(m.satis_tarihi)}</time>
          ) : (
            t('yonetim-ortaklar:ayrinti.satisYok')
          ),
      },
      {
        anahtar: 'durum',
        baslik: t('yonetim-ortaklar:ayrinti.musteriSutun.durum'),
        tur: 'durum',
        deger: (m) => {
          switch (m.durum) {
            case 'aktif':
              return t('yonetim-ortaklar:ayrinti.musteriDurumu.aktif');
            case 'ayrildi':
              return t('yonetim-ortaklar:ayrinti.musteriDurumu.ayrildi');
            case 'iade':
              return t('yonetim-ortaklar:ayrinti.musteriDurumu.iade');
          }
        },
      },
      {
        anahtar: 'hakedis',
        baslik: t('yonetim-ortaklar:ayrinti.musteriSutun.hakedis'),
        tur: 'tutar',
        deger: (m) => tutar(m.toplam_hakedis),
      },
    ],
  };
  return (
    <Bolum baslik={t('yonetim-ortaklar:ayrinti.musterilerBasligi')}>
      {musteriler.length > 0 ? (
        <>
          <p className={stiller.cumle}>
            {t('yonetim-ortaklar:ayrinti.musterilerSayi', { sayi: musteriler.length })}
          </p>
          <VeriGorunumu model={veri} baslik={t('yonetim-ortaklar:ayrinti.musterilerTablosu')} />
        </>
      ) : (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:ayrinti.musterilerBos')}</p>
      )}
    </Bolum>
  );
}

function Aylar({ model }: { model: OrtakSayfasiModeli }) {
  const { t } = useTranslation();
  const kimlik = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <h2 id={kimlik} className={stiller.bolumBasligi}>
        {t('yonetim-ortaklar:ayrinti.aylarBasligi')}
      </h2>
      {model.toplamAySayisi === 0 ? (
        <p className={stiller.ikincilCumle}>{t('yonetim-ortaklar:ayrinti.aylarBos')}</p>
      ) : (
        <>
          {model.dahaFazlaAyVar ? (
            <p className={stiller.ikincilCumle}>
              {model.butunAylar
                ? t('yonetim-ortaklar:ayrinti.butunAylarCumlesi', { sayi: model.toplamAySayisi })
                : t('yonetim-ortaklar:ayrinti.sonAylarCumlesi', {
                    sayi: model.gorunenAylar.length,
                    toplam: model.toplamAySayisi,
                  })}
            </p>
          ) : null}
          <ul className={stiller.aylar} aria-labelledby={kimlik}>
            {model.gorunenAylar.map((a) => (
              <li key={a.ay} className={stiller.ay}>
                <TutarCumlesi
                  deger={a.hakedis}
                  vurgu={false}
                  kalip={t('yonetim-ortaklar:ayrinti.aySatiri', { ay: ay(a.ay), tutar: TUTAR })}
                />
              </li>
            ))}
          </ul>
          {model.dahaFazlaAyVar ? (
            <EylemSatiri>
              <IkincilDugme onClick={model.aylariDegistir}>
                {model.butunAylar
                  ? t('yonetim-ortaklar:ayrinti.sonAylariGorun')
                  : t('yonetim-ortaklar:ayrinti.butunAylariGorun')}
              </IkincilDugme>
            </EylemSatiri>
          ) : null}
        </>
      )}
    </section>
  );
}

function Icerik({ model }: { model: OrtakSayfasiModeli }) {
  const { t } = useTranslation();
  const { ayrinti } = model;

  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'yasak') {
    return (
      <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
    );
  }
  if (model.durum === 'bulunamadi') {
    return (
      <BosDurum
        baslik={t('yonetim-ortaklar:hata.bulunamadiBaslik')}
        aciklama={t('yonetim-ortaklar:hata.bulunamadiAciklama')}
      />
    );
  }
  if (model.durum === 'hata' || !ayrinti) {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }

  const { ortak } = ayrinti;
  return (
    <>
      <CevapBolumu baslik={ortak.ad}>
        <p>
          <TutarCumlesi
            deger={ayrinti.toplam_hakedis}
            kalip={t('yonetim-ortaklar:ayrinti.toplamCumlesi', { ad: ortak.ad, tutar: TUTAR })}
          />
        </p>
        <p>
          <TutarCumlesi
            deger={ayrinti.bu_ay_hakedis}
            kalip={t('yonetim-ortaklar:ayrinti.buAyCumlesi', { tutar: TUTAR })}
          />
        </p>
      </CevapBolumu>
      <Bilgiler model={model} ayrinti={ayrinti} />
      <Performans cumleler={ayrinti.performans} />
      <Musteriler musteriler={ayrinti.musteriler} />
      <Aylar model={model} />
    </>
  );
}

/** Bir ortağın sayfası. "Bu ortak nasıl çalışıyor?" sorusunu cevaplar. */
export default function OrtakSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.ortakKodu ?? '';
  const [butunAylar, aylariDegistir] = useAyAdresi(kod);
  const model = useOrtakSayfasi(kod, butunAylar, aylariDegistir);

  return (
    <>
      <SayfaBasligi
        baslik={t(`yonetim-ortaklar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-ortaklar:rotalar.${adresKimligi}.soru`)}
        ust={
          <Link to={LISTE_ADRESI} className={stiller.baglanti}>
            <ArrowLeftOutlined aria-hidden="true" />
            {t('yonetim-ortaklar:ayrinti.geri')}
          </Link>
        }
      />
      <Icerik model={model} />
    </>
  );
}
