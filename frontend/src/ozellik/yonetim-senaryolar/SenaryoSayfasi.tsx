import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { VeriGorunumu, type VeriModeli } from '@/katalog/VeriGorunumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tutar } from '@/uygulama/bicim';
import type { SenaryoAyi, SenaryoSatiri } from './sorgular';
import stiller from './Senaryolar.module.css';
import { useSenaryoSayfasi, type SenaryoGorunumu } from './useSenaryoSayfasi';

type Hazir = Extract<SenaryoGorunumu, { durum: 'hazir' }>;

/** Bir senaryonun sonucu. "Bu kural bana kaça mal olur?" sorusunu cevaplar. */
export default function SenaryoSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: { no?: unknown } = useParams({ strict: false });
  const arama: { aylar?: unknown } = useSearch({ strict: false });
  const no = typeof parametreler.no === 'string' ? parametreler.no.trim() : '';
  const g = useSenaryoSayfasi({ no, tumAylar: arama.aylar === 'hepsi' });

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        ust={
          <Link to="/yonetim/senaryolar" className={stiller.geriBaglantisi}>
            {t('yonetim-senaryolar:sonuc.listeyeDonun')}
          </Link>
        }
        baslik={t(`yonetim-senaryolar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-senaryolar:rotalar.${adresKimligi}.soru`)}
      />
      {g.durum === 'yukleniyor' ? <YukleniyorDurumu /> : null}
      {g.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-senaryolar:hata.yasakBaslik')} aciklama={g.mesaj} />
      ) : null}
      {g.durum === 'bulunamadi' ? (
        <HataDurumu
          baslik={t('yonetim-senaryolar:hata.bulunamadiBaslik')}
          aciklama={t('yonetim-senaryolar:hata.bulunamadiAciklama')}
        />
      ) : null}
      {g.durum === 'hata' ? <HataDurumu tekrarDene={g.tekrarDene} /> : null}
      {g.durum === 'hazir' ? <Sonuc g={g} /> : null}
    </div>
  );
}

function Sonuc({ g }: { g: Hazir }) {
  const { t } = useTranslation();
  const s = g.senaryo;
  return (
    <>
      <section className={stiller.bolum} aria-labelledby="senaryo-basligi">
        <h2 id="senaryo-basligi" className={stiller.bolumBasligi}>
          {s.baslik}
        </h2>
        <p className={stiller.metin}>
          {t('yonetim-senaryolar:sonuc.donem', {
            baslangic: g.donem.baslangic,
            bitis: g.donem.bitis,
          })}
        </p>
        <p className={stiller.ikincilMetin}>{s.aciklama}</p>
      </section>

      {g.sonucHazir ? <Bulgular g={g} /> : <Bekleyen durum={s.durum} />}
    </>
  );
}

function Bekleyen({ durum }: { durum: Hazir['senaryo']['durum'] }) {
  const { t } = useTranslation();
  const metin =
    durum === 'sirada'
      ? t('yonetim-senaryolar:sonuc.siradaMetni')
      : durum === 'calisiyor'
        ? t('yonetim-senaryolar:sonuc.calisiyorMetni')
        : t('yonetim-senaryolar:sonuc.hataMetni');
  return <BilgiKutusu>{metin}</BilgiKutusu>;
}

function Bulgular({ g }: { g: Hazir }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const s = g.senaryo;
  const taslak = g.taslakAdresi;

  return (
    <>
      <CevapBolumu baslik={t('yonetim-senaryolar:sonuc.cevapBasligi')}>
        <p>{s.ozet_cumlesi}</p>
        <p>
          <TutarCumlesi
            deger={s.toplam.eski_tutar}
            kalip={t('yonetim-senaryolar:sonuc.eskiToplam')}
          />
        </p>
        <p>
          <TutarCumlesi
            deger={s.toplam.yeni_tutar}
            kalip={t('yonetim-senaryolar:sonuc.taslakToplam')}
          />
        </p>
        <p>
          {g.toplamYonu === 'ayni' ? (
            t('yonetim-senaryolar:sonuc.farkAyni')
          ) : (
            <TutarCumlesi
              deger={Math.abs(s.toplam.fark)}
              kalip={
                g.toplamYonu === 'az'
                  ? t('yonetim-senaryolar:sonuc.farkAz')
                  : t('yonetim-senaryolar:sonuc.farkFazla')
              }
            />
          )}
        </p>
      </CevapBolumu>

      {taslak ? (
        <div className={stiller.eylem}>
          <p className={stiller.ikincilMetin}>{t('yonetim-senaryolar:sonuc.taslakAciklamasi')}</p>
          <AnaDugme
            onClick={() =>
              void navigate({
                to: '/yonetim/turler/$tur/kurallar/$surum',
                params: { tur: taslak.tur, surum: taslak.surum },
              })
            }
          >
            {t('yonetim-senaryolar:sonuc.taslagaDonun')}
          </AnaDugme>
        </div>
      ) : null}

      {s.notlar.length > 0 ? (
        <section className={stiller.bolum} aria-label={t('yonetim-senaryolar:notlar.baslik')}>
          {s.notlar.map((not) => (
            <BilgiKutusu key={not}>{not}</BilgiKutusu>
          ))}
        </section>
      ) : null}

      <section className={stiller.bolum} aria-labelledby="senaryo-kurallar">
        <h2 id="senaryo-kurallar" className={stiller.bolumBasligi}>
          {t('yonetim-senaryolar:kurallar.baslik')}
        </h2>
        <div className={stiller.kurallar}>
          <div className={stiller.kural}>
            <h3 className={stiller.altBaslik}>{t('yonetim-senaryolar:kurallar.eski')}</h3>
            <p className={stiller.metin}>{s.eski_kural}</p>
          </div>
          <div className={stiller.kural}>
            <h3 className={stiller.altBaslik}>{t('yonetim-senaryolar:kurallar.taslak')}</h3>
            <p className={stiller.metin}>{s.yeni_kural}</p>
          </div>
        </div>
      </section>

      <section className={stiller.bolum} aria-labelledby="senaryo-turler">
        <h2 id="senaryo-turler" className={stiller.bolumBasligi}>
          {t('yonetim-senaryolar:turler.baslik')}
        </h2>
        <ul className={`${stiller.cumleListesi} ${stiller.duzListe}`}>
          {g.turSatirlari.map((satir) => (
            <li key={satir.anahtar}>
              {satir.yon === 'ayni'
                ? t('yonetim-senaryolar:turler.degismez', { etiket: satir.etiket })
                : t('yonetim-senaryolar:turler.degisir', {
                    etiket: satir.etiket,
                    eski: tutar(satir.eski),
                    yeni: tutar(satir.yeni),
                  })}
            </li>
          ))}
        </ul>
        <p className={stiller.metin}>
          {g.sirketYonu === 'ayni'
            ? t('yonetim-senaryolar:turler.sirketDegismez', {
                eski: tutar(s.sirket_toplami.eski_tutar),
              })
            : t('yonetim-senaryolar:turler.sirketDegisir', {
                eski: tutar(s.sirket_toplami.eski_tutar),
                yeni: tutar(s.sirket_toplami.yeni_tutar),
              })}
        </p>
      </section>

      <section className={stiller.bolum} aria-labelledby="senaryo-degisiklikler">
        <h2 id="senaryo-degisiklikler" className={stiller.bolumBasligi}>
          {t('yonetim-senaryolar:degisiklikler.baslik')}
        </h2>
        {g.degisiklikler.length === 0 ? (
          <p className={stiller.metin}>{t('yonetim-senaryolar:degisiklikler.bos')}</p>
        ) : (
          <ol className={stiller.cumleListesi}>
            {g.degisiklikler.map((d) => (
              <li key={d.anahtar}>
                {d.yon === 'fazla'
                  ? t('yonetim-senaryolar:degisiklikler.fazla', {
                      etiket: d.etiket,
                      tutar: tutar(d.miktar),
                    })
                  : t('yonetim-senaryolar:degisiklikler.az', {
                      etiket: d.etiket,
                      tutar: tutar(d.miktar),
                    })}
              </li>
            ))}
          </ol>
        )}
      </section>

      <AylarBolumu g={g} />
      <OrtaklarBolumu satirlar={s.satirlar} />
    </>
  );
}

function AylarBolumu({ g }: { g: Hazir }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const model: VeriModeli<SenaryoAyi> = {
    satirAnahtari: (a) => a.ay,
    satirlar: g.aylar,
    sutunlar: [
      {
        anahtar: 'ay',
        baslik: t('yonetim-senaryolar:aylar.sutunAy'),
        birincil: true,
        deger: (a) => ay(a.ay),
      },
      {
        anahtar: 'eski',
        baslik: t('yonetim-senaryolar:aylar.sutunEski'),
        tur: 'tutar',
        deger: (a) => tutar(a.eski_tutar),
      },
      {
        anahtar: 'taslak',
        baslik: t('yonetim-senaryolar:aylar.sutunTaslak'),
        tur: 'tutar',
        deger: (a) => tutar(a.yeni_tutar),
      },
      {
        anahtar: 'fark',
        baslik: t('yonetim-senaryolar:aylar.sutunFark'),
        tur: 'tutar',
        deger: (a) => tutar(a.fark),
      },
    ],
  };
  const baslik = t('yonetim-senaryolar:aylar.baslik');
  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-aylar">
      <h2 id="senaryo-aylar" className={stiller.bolumBasligi}>
        {baslik}
      </h2>
      <p className={stiller.ikincilMetin}>
        {g.tumAylarGorunur
          ? t('yonetim-senaryolar:aylar.hepsi')
          : t('yonetim-senaryolar:aylar.sonOnIki')}
      </p>
      <VeriGorunumu model={model} baslik={baslik} />
      {g.ayDugmesiGorunur ? (
        <div className={stiller.eylem}>
          <IkincilDugme
            onClick={() =>
              void navigate({
                to: '.',
                search: (onceki: Record<string, unknown>) => ({ ...onceki, aylar: 'hepsi' }),
              })
            }
          >
            {t('yonetim-senaryolar:aylar.butunAylariGorun')}
          </IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}

function OrtaklarBolumu({ satirlar }: { satirlar: SenaryoSatiri[] }) {
  const { t } = useTranslation();
  const model: VeriModeli<SenaryoSatiri> = {
    satirAnahtari: (s) => s.kod ?? s.etiket,
    satirlar,
    sutunlar: [
      {
        anahtar: 'ortak',
        baslik: t('yonetim-senaryolar:ortaklar.sutunOrtak'),
        birincil: true,
        deger: (s) => s.etiket,
      },
      {
        anahtar: 'eski',
        baslik: t('yonetim-senaryolar:ortaklar.sutunEski'),
        tur: 'tutar',
        deger: (s) => tutar(s.eski_tutar),
      },
      {
        anahtar: 'taslak',
        baslik: t('yonetim-senaryolar:ortaklar.sutunTaslak'),
        tur: 'tutar',
        deger: (s) => tutar(s.yeni_tutar),
      },
      {
        anahtar: 'fark',
        baslik: t('yonetim-senaryolar:ortaklar.sutunFark'),
        tur: 'tutar',
        deger: (s) => tutar(s.fark),
      },
    ],
  };
  const baslik = t('yonetim-senaryolar:ortaklar.baslik');
  return (
    <section className={stiller.bolum} aria-labelledby="senaryo-ortaklar">
      <h2 id="senaryo-ortaklar" className={stiller.bolumBasligi}>
        {baslik}
      </h2>
      <VeriGorunumu model={model} baslik={baslik} />
    </section>
  );
}
