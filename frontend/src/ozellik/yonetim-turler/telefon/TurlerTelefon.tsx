import { Tag } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useTurlerSayfasi, type TurSatiri } from '../useTurlerSayfasi';
import { useTurMatrisi, type Karsilastirma, type TurKarti } from '../useTurMatrisi';
import { useYeniTur } from '../useYeniTur';
import { YeniTurCekmecesi } from '../YeniTurCekmecesi';
import { BlokEtiketi } from './BlokEtiketleri';
import { MatrisKarti } from './MatrisKarti';
import { KademeIzgarasi } from './KademeIzgarasi';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { bolumAi, karsilastirmaAi, turAi } from '../ai';
import stiller from './telefon.module.css';

const ACMA_DUGMESI = 'yeni-tur-ac';

/** Liste ekranının iki görünümü. Adreste `?gorunum=` ile durur. */
type ListeGorunumu = 'turler' | 'karsilastirma';

type Arama = { gorunum?: unknown; sol?: unknown; sag?: unknown };

function metin(deger: unknown): string | undefined {
  return typeof deger === 'string' && deger.length > 0 ? deger : undefined;
}

/** "Ortak türleri" telefon görünümü: tür kartları ve iki türün karşılaştırması. */
export default function TurlerTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const arama: Arama = useSearch({ strict: false });
  const gorunum: ListeGorunumu = arama.gorunum === 'karsilastirma' ? 'karsilastirma' : 'turler';
  const liste = useTurlerSayfasi();
  const matris = useTurMatrisi({ sol: metin(arama.sol), sag: metin(arama.sag) });
  const yeniTur = useYeniTur({
    eklendi: (kod) => {
      liste.cekmeceyiKapat();
      void navigate({ to: '/yonetim/turler/$tur', params: { tur: kod } });
    },
  });

  function aramayiDegistir(ek: Record<string, string>) {
    void navigate({
      to: '.',
      replace: true,
      search: (onceki: Record<string, unknown>) => ({ ...onceki, ...ek }),
    });
  }

  const durum = matris.durum;
  const hazir =
    !['yukleniyor', 'yasak', 'hata'].includes(liste.durum) &&
    !['yukleniyor', 'yasak', 'hata', 'bulunamadi'].includes(durum.tur);
  return (
    <ListeDuzeni
      baslik={t(`yonetim-turler:rotalar.${adresKimligi}.baslik`)}
      soru={t(`yonetim-turler:rotalar.${adresKimligi}.soru`)}
      ozet={
        hazir ? { baslik: t('yonetim-turler:telefon.ozet'), cumleler: [liste.sayiCumlesi] } : null
      }
      anaEylem={
        hazir && liste.duzenleyebilir
          ? {
              id: ACMA_DUGMESI,
              etiket: t('yonetim-turler:liste.yeniTurDugmesi'),
              tikla: liste.cekmeceyiAc,
            }
          : null
      }
      bilgi={
        hazir && !liste.duzenleyebilir ? (
          <BilgiKutusu>{t('yonetim-turler:liste.yalnizSahip')}</BilgiKutusu>
        ) : null
      }
      onSecim={
        hazir && matris.kartlar.length > 0 ? (
          <SekmeGrubu
            value={gorunum}
            aria-label={t('yonetim-turler:telefon.gorunumEtiketi')}
            options={[
              { value: 'turler', label: t('yonetim-turler:telefon.gorunumTurler') },
              {
                value: 'karsilastirma',
                label: t('yonetim-turler:telefon.gorunumKarsilastirma'),
              },
            ]}
            onChange={(deger) =>
              aramayiDegistir({
                gorunum: deger === 'karsilastirma' ? 'karsilastirma' : 'turler',
              })
            }
          />
        ) : null
      }
    >
      {liste.durum === 'yukleniyor' || durum.tur === 'yukleniyor' ? (
        <YukleniyorDurumu metin={t('yonetim-turler:liste.yukleniyor')} />
      ) : liste.durum === 'yasak' || durum.tur === 'yasak' ? (
        <HataDurumu
          baslik={t('yonetim-turler:liste.yasakBaslik')}
          aciklama={liste.hataMesaji ?? (durum.tur === 'yasak' ? durum.mesaj : undefined)}
        />
      ) : liste.durum === 'hata' || durum.tur === 'hata' || durum.tur === 'bulunamadi' ? (
        <HataDurumu
          baslik={t('yonetim-turler:liste.hataBaslik')}
          aciklama={liste.hataMesaji}
          tekrarDene={() => {
            liste.tekrarDene();
            if (durum.tur === 'hata') durum.tekrarDene();
          }}
        />
      ) : (
        <>
          {matris.kartlar.length === 0 ? (
            <BosDurum
              baslik={t('yonetim-turler:liste.bosBaslik')}
              aciklama={t('yonetim-turler:liste.bosAciklama')}
            />
          ) : (
            <>
              {gorunum === 'turler' ? (
                <TurKartlari kartlar={matris.kartlar} satirlar={liste.satirlar} />
              ) : matris.karsilastirma && matris.secili ? (
                <KarsilastirmaBolumu
                  k={matris.karsilastirma}
                  secili={matris.secili}
                  secenekler={matris.secenekler}
                  sec={(taraf, kod) => aramayiDegistir({ [taraf]: kod })}
                />
              ) : null}
            </>
          )}

          {liste.duzenleyebilir ? (
            <YeniTurCekmecesi
              acik={liste.cekmeceAcik}
              genis={false}
              model={yeniTur}
              kapat={liste.cekmeceyiKapat}
              kapandi={() => document.getElementById(ACMA_DUGMESI)?.focus()}
            />
          ) : null}
        </>
      )}
    </ListeDuzeni>
  );
}

function TurKartlari({ kartlar, satirlar }: { kartlar: TurKarti[]; satirlar: TurSatiri[] }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-labelledby="tur-kartlari">
      <h2 id="tur-kartlari" className={stiller.bolumBasligi}>
        {t('yonetim-turler:matris.baslik')}
      </h2>
      <p className={stiller.ikincilMetin}>{t('yonetim-turler:matris.aciklama')}</p>
      <ul className={stiller.liste}>
        {kartlar.map((kart) => (
          <MatrisKarti
            key={kart.kod}
            kart={kart}
            satir={satirlar.find((s) => s.kod === kart.kod)}
          />
        ))}
      </ul>
    </section>
  );
}

function KarsilastirmaBolumu({
  k,
  secili,
  secenekler,
  sec,
}: {
  k: Karsilastirma;
  secili: { sol: string; sag: string };
  secenekler: { value: string; label: string }[];
  sec: (taraf: 'sol' | 'sag', kod: string) => void;
}) {
  const { t } = useTranslation();
  const seviyeler = t('yonetim-turler:karsilastirma.seviyeler');
  // Satırlar blokları karşılaştırır. Kendi kayıtları yoktur. Bölümün düğmesi ikisini birlikte açar.
  return (
    <section className={stiller.bolum} aria-labelledby="tur-karsilastirma">
      <AiBaslikSatiri ai={karsilastirmaAi(t, k.sol, k.sag)} varsayilanEylemler={UCLU_EYLEMLER}>
        <h2 id="tur-karsilastirma" className={stiller.bolumBasligi}>
          {t('yonetim-turler:karsilastirma.baslik')}
        </h2>
      </AiBaslikSatiri>
      <p className={stiller.ikincilMetin}>{t('yonetim-turler:karsilastirma.aciklama')}</p>
      <div className={stiller.secimler}>
        <MarkaliSecim
          etiket={t('yonetim-turler:karsilastirma.birinci')}
          options={secenekler}
          value={secili.sol}
          onChange={(kod) => sec('sol', kod)}
        />
        <MarkaliSecim
          etiket={t('yonetim-turler:karsilastirma.ikinci')}
          options={secenekler}
          value={secili.sag}
          onChange={(kod) => sec('sag', kod)}
        />
      </div>
      {secili.sol === secili.sag ? (
        <BilgiKutusu>{t('yonetim-turler:karsilastirma.ayniTur')}</BilgiKutusu>
      ) : null}
      <p className={stiller.metin}>{k.ozetCumlesi}</p>
      <ul className={stiller.liste}>
        {k.satirlar.map((s) => (
          <li key={s.tur} className={stiller.kart}>
            <div className={stiller.kartUst}>
              <h3 className={stiller.kartBasligi}>{s.ad}</h3>
              <Tag className={stiller.etiket} data-yon={s.ayni ? 'ayni' : 'fazla'} variant="filled">
                {s.ayni
                  ? t('yonetim-turler:karsilastirma.ayni')
                  : t('yonetim-turler:karsilastirma.farkli')}
              </Tag>
            </div>
            <p className={stiller.ikincilMetin}>{s.gorev}</p>
            <div className={stiller.yanYana}>
              <TarafKumesi ad={k.sol.ad} blokAdi={s.ad} taraf={s.sol} />
              <TarafKumesi ad={k.sag.ad} blokAdi={s.ad} taraf={s.sag} />
            </div>
          </li>
        ))}
      </ul>
      {k.ikisindeYokCumlesi ? <p className={stiller.ikincilMetin}>{k.ikisindeYokCumlesi}</p> : null}
      {k.sol.kademeler.length > 0 || k.sag.kademeler.length > 0 ? (
        <section className={stiller.bolum} aria-labelledby="karsilastirma-seviyeler">
          <h3 id="karsilastirma-seviyeler" className={stiller.bolumBasligi}>
            {t('yonetim-turler:karsilastirma.seviyeler')}
          </h3>
          {[k.sol, k.sag].map((kart, i) => (
            <div key={`${kart.kod}-${i}`} className={stiller.kart}>
              <AiBaslikSatiri
                ai={bolumAi(t, turAi(t, kart.kod, kart.ad), seviyeler)}
                varsayilanEylemler={UCLU_EYLEMLER}
              >
                <h4 className={stiller.kartBasligi}>{kart.ad}</h4>
              </AiBaslikSatiri>
              {kart.kademeler.length === 0 ? (
                <p className={stiller.metin}>{t('yonetim-turler:karsilastirma.kotaYok')}</p>
              ) : (
                kart.kademeler.map((tablo) => <KademeIzgarasi key={tablo.katki} tablo={tablo} />)
              )}
            </div>
          ))}
        </section>
      ) : null}
    </section>
  );
}

function TarafKumesi({
  ad,
  blokAdi,
  taraf,
}: {
  ad: string;
  blokAdi: string;
  taraf: { uygulanir: boolean; aciklama: string | null };
}) {
  const { t } = useTranslation();
  return (
    <div className={stiller.ickume}>
      <p className={stiller.turAdi}>{ad}</p>
      <div className={stiller.etiketler}>
        <BlokEtiketi ad={blokAdi} uygulanir={taraf.uygulanir} />
      </div>
      <p className={stiller.metin}>
        {taraf.uygulanir && taraf.aciklama
          ? taraf.aciklama
          : t('yonetim-turler:karsilastirma.blokYok')}
      </p>
    </div>
  );
}
