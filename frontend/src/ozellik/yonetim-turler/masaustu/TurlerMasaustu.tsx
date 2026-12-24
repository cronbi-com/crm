import { Tag } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useTurlerSayfasi, type TurSatiri } from '../useTurlerSayfasi';
import {
  useTurMatrisi,
  type Karsilastirma,
  type TurKarti,
  type TurMatrisiGorunumu,
} from '../useTurMatrisi';
import { useYeniTur } from '../useYeniTur';
import { YeniTurCekmecesi } from '../YeniTurCekmecesi';
import { BlokIsareti, KademeTablosu } from './parcalar';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { bolumAi, karsilastirmaAi, matrisAi, turAi, yalnizBaglam } from '../ai';
import stiller from './masaustu.module.css';

const ACMA_DUGMESI = 'yeni-tur-ac';

/** Liste ekranının iki görünümü. Adreste `?gorunum=` ile durur. Telefonla aynıdır. */
type ListeGorunumu = 'turler' | 'karsilastirma';

type Arama = { gorunum?: unknown; sol?: unknown; sag?: unknown };

function metin(deger: unknown): string | undefined {
  return typeof deger === 'string' && deger.length > 0 ? deger : undefined;
}

/**
 * "Ortak türleri" masaüstü görünümü.
 * Blok ve tür matrisi gerçek bir tablodur. İki tür iki sütunda karşılaştırılır.
 */
export default function TurlerMasaustu({ adresKimligi }: { adresKimligi: string }) {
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
          ) : gorunum === 'turler' ? (
            <>
              <MatrisTablosu matris={matris} />
              <TurTablosu kartlar={matris.kartlar} satirlar={liste.satirlar} />
              <KademeBolumu kartlar={matris.kartlar} />
            </>
          ) : matris.karsilastirma && matris.secili ? (
            <KarsilastirmaBolumu
              k={matris.karsilastirma}
              secili={matris.secili}
              secenekler={matris.secenekler}
              sec={(taraf, kod) => aramayiDegistir({ [taraf]: kod })}
            />
          ) : null}

          {liste.duzenleyebilir ? (
            <YeniTurCekmecesi
              acik={liste.cekmeceAcik}
              genis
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

/** Satırlar kural bloklarıdır. Sütunlar ortak türleridir. Hücre onay ya da çarpıdır. */
function MatrisTablosu({ matris }: { matris: TurMatrisiGorunumu }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-labelledby="tur-matrisi">
      <AiBaslik
        kimlik="tur-matrisi"
        baslik={t('yonetim-turler:matris.baslik')}
        ai={matrisAi(t)}
        sinif={stiller.bolumBasligi}
      />
      <p className={stiller.ikincilMetin}>{t('yonetim-turler:masaustu.matrisAciklama')}</p>
      <div className={stiller.tabloKutusu} role="region" aria-labelledby="tur-matrisi" tabIndex={0}>
        <table className={`${stiller.tablo} ${stiller.matris}`}>
          <thead>
            <tr>
              <th scope="col">{t('yonetim-turler:masaustu.sutunBlok')}</th>
              {matris.kartlar.map((k) => (
                <th key={k.kod} scope="col" className={stiller.turSutunu}>
                  <Link
                    to="/yonetim/turler/$tur"
                    params={{ tur: k.kod }}
                    className={stiller.baglanti}
                  >
                    {k.ad}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matris.matrisBloklari.map((blok, i) => (
              <tr key={blok.tur}>
                <th scope="row">
                  {blok.ad}
                  <span className={stiller.blokGorevi}>{blok.gorev}</span>
                </th>
                {matris.kartlar.map((k) => (
                  <td key={k.kod}>
                    <BlokIsareti ad={blok.ad} uygulanir={k.bloklar[i]?.uygulanir === true} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('yonetim-turler:masaustu.surumSatiri')}</th>
              {matris.kartlar.map((k) => (
                <td key={k.kod}>
                  {k.surumAdresi && k.surumAdi ? (
                    <Link to={k.surumAdresi} className={stiller.baglanti}>
                      {k.surumAdi}
                    </Link>
                  ) : (
                    t('yonetim-turler:telefon.kuralYok')
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function TurTablosu({ kartlar, satirlar }: { kartlar: TurKarti[]; satirlar: TurSatiri[] }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-labelledby="tur-tablosu">
      <h2 id="tur-tablosu" className={stiller.bolumBasligi}>
        {t('yonetim-turler:masaustu.turTablosuBaslik')}
      </h2>
      <div className={stiller.tabloKutusu} role="region" aria-labelledby="tur-tablosu" tabIndex={0}>
        <table className={stiller.tablo}>
          <thead>
            <tr>
              <th scope="col">{t('yonetim-turler:liste.sutun.ad')}</th>
              <th scope="col">{t('yonetim-turler:liste.sutun.katkilar')}</th>
              <th scope="col">{t('yonetim-turler:liste.sutun.odeme')}</th>
              <th scope="col">{t('yonetim-turler:liste.sutun.ortaklar')}</th>
              <th scope="col">{t('yonetim-turler:liste.sutun.kural')}</th>
              <th scope="col" className={stiller.aiHucresi}>
                <span className={stiller.gizli}>{t('yonetim-turler:masaustu.aiSutunu')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {kartlar.map((k) => {
              const satir = satirlar.find((s) => s.kod === k.kod);
              const ai = turAi(t, k.kod, k.ad);
              return (
                <tr key={k.kod}>
                  <th scope="row">
                    <Link
                      to="/yonetim/turler/$tur"
                      params={{ tur: k.kod }}
                      className={stiller.baglanti}
                    >
                      {k.ad}
                    </Link>
                  </th>
                  <td>{satir?.katkilar}</td>
                  <td>{satir?.odemeBicimi}</td>
                  <td>{satir?.ortakCumlesi}</td>
                  <td>
                    <div className={stiller.ickume}>
                      {k.surumEtiketi ? (
                        <span>
                          <DurumEtiketi
                            durum={k.surumEtiketi.durum}
                            metin={k.surumEtiketi.metin}
                            ai={yalnizBaglam(ai)}
                          />
                        </span>
                      ) : null}
                      <span>{satir?.kuralCumlesi ?? k.blokCumlesi}</span>
                    </div>
                  </td>
                  <td className={stiller.aiHucresi}>
                    <AiDugmesi ai={ai} yer="satir" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function KademeBolumu({ kartlar }: { kartlar: TurKarti[] }) {
  const { t } = useTranslation();
  const kotali = kartlar.filter((k) => k.kademeler.length > 0);
  if (kotali.length === 0) return null;
  return (
    <section className={stiller.bolum} aria-labelledby="tur-kademeler">
      <h2 id="tur-kademeler" className={stiller.bolumBasligi}>
        {t('yonetim-turler:kademe.baslik')}
      </h2>
      <p className={stiller.ikincilMetin}>{t('yonetim-turler:kademe.aciklama')}</p>
      <div className={stiller.kademeListesi}>
        {kotali.map((k) => (
          <section key={k.kod} className={stiller.kart} aria-label={k.ad}>
            <AiBaslik
              baslik={k.ad}
              ai={bolumAi(t, turAi(t, k.kod, k.ad), t('yonetim-turler:kademe.baslik'))}
              sinif={stiller.kartBasligi}
              duzey={3}
            />
            <div className={stiller.kademeIzgarasi}>
              {k.kademeler.map((tablo) => (
                <KademeTablosu key={tablo.katki} tablo={tablo} />
              ))}
            </div>
          </section>
        ))}
      </div>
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
  return (
    <section className={stiller.bolum} aria-labelledby="tur-karsilastirma">
      {/* Satırlar blokları karşılaştırır. Kendi kayıtları yoktur. Bölümün düğmesi ikisini açar. */}
      <AiBaslik
        kimlik="tur-karsilastirma"
        baslik={t('yonetim-turler:karsilastirma.baslik')}
        ai={karsilastirmaAi(t, k.sol, k.sag)}
        sinif={stiller.bolumBasligi}
      />
      <p className={stiller.ikincilMetin}>{t('yonetim-turler:masaustu.karsilastirmaAciklama')}</p>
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
      <div
        className={stiller.tabloKutusu}
        role="region"
        aria-labelledby="tur-karsilastirma"
        tabIndex={0}
      >
        <table className={stiller.tablo}>
          <thead>
            <tr>
              <th scope="col">{t('yonetim-turler:masaustu.sutunBlok')}</th>
              <th scope="col">{k.sol.ad}</th>
              <th scope="col">{k.sag.ad}</th>
              <th scope="col">{t('yonetim-turler:masaustu.sutunDurum')}</th>
            </tr>
          </thead>
          <tbody>
            {k.satirlar.map((s) => (
              <tr key={s.tur}>
                <th scope="row">
                  {s.ad}
                  <span className={stiller.blokGorevi}>{s.gorev}</span>
                </th>
                <td>
                  <TarafHucresi blokAdi={s.ad} taraf={s.sol} />
                </td>
                <td>
                  <TarafHucresi blokAdi={s.ad} taraf={s.sag} />
                </td>
                <td>
                  <Tag
                    className={stiller.etiket}
                    data-yon={s.ayni ? 'ayni' : 'fazla'}
                    variant="filled"
                  >
                    {s.ayni
                      ? t('yonetim-turler:karsilastirma.ayni')
                      : t('yonetim-turler:karsilastirma.farkli')}
                  </Tag>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {k.ikisindeYokCumlesi ? <p className={stiller.ikincilMetin}>{k.ikisindeYokCumlesi}</p> : null}
      {k.sol.kademeler.length > 0 || k.sag.kademeler.length > 0 ? (
        <section className={stiller.bolum} aria-labelledby="karsilastirma-seviyeler">
          <h3 id="karsilastirma-seviyeler" className={stiller.bolumBasligi}>
            {t('yonetim-turler:karsilastirma.seviyeler')}
          </h3>
          <div className={stiller.ikiSutun}>
            {[k.sol, k.sag].map((kart, i) => (
              <div key={`${kart.kod}-${i}`} className={stiller.kart}>
                <AiBaslik
                  baslik={kart.ad}
                  ai={bolumAi(
                    t,
                    turAi(t, kart.kod, kart.ad),
                    t('yonetim-turler:karsilastirma.seviyeler'),
                  )}
                  sinif={stiller.kartBasligi}
                  duzey={4}
                />
                {kart.kademeler.length === 0 ? (
                  <p className={stiller.metin}>{t('yonetim-turler:karsilastirma.kotaYok')}</p>
                ) : (
                  kart.kademeler.map((tablo) => <KademeTablosu key={tablo.katki} tablo={tablo} />)
                )}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </section>
  );
}

function TarafHucresi({
  blokAdi,
  taraf,
}: {
  blokAdi: string;
  taraf: { uygulanir: boolean; aciklama: string | null };
}) {
  const { t } = useTranslation();
  return (
    <div className={stiller.karsilastirmaHucresi}>
      <BlokIsareti ad={blokAdi} uygulanir={taraf.uygulanir} />
      <span>
        {taraf.uygulanir && taraf.aciklama
          ? taraf.aciklama
          : t('yonetim-turler:karsilastirma.blokYok')}
      </span>
    </div>
  );
}
