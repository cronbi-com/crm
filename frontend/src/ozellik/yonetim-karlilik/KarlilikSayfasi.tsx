import { Link } from '@tanstack/react-router';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli, VeriSutunu } from '@/katalog/VeriGorunumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, sayi, tutar } from '@/uygulama/bicim';
import { CubukGrafigi } from './parcalar/CubukGrafigi';
import type { KarlilikSatiri, OrtakKarliligi } from './sorgular';
import {
  ILK_ORTAK_SAYISI,
  useKarlilikSayfasi,
  type KarlilikGorunumu,
  type KarlilikSayfasiModeli,
} from './useKarlilikSayfasi';
import { karlilikAi, ortakKarlilikAi } from './parcalar/ai';
import stiller from './KarlilikSayfasi.module.css';

const BUTUN_TURLER = 'butun-turler';
/** TutarCumlesi tutarın yerini bu yer tutucuyla bulur. */
const TUTAR_YERI = '{{tutar}}';

type Rakamli = {
  musteri_sayisi: number;
  ciro: number;
  ortak_maliyeti: number;
  sirkete_kalan: number;
};

function KatkiPayi({ deger }: { deger: number }) {
  return (
    <span className={stiller.katki} data-negatif={deger < 0 || undefined}>
      {tutar(deger)}
    </span>
  );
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

/** Tür ve ortak tablolarının ortak rakam sütunları. */
function useRakamSutunlari<T extends Rakamli>(musteriBasligi: string): VeriSutunu<T>[] {
  const { t } = useTranslation();
  return [
    {
      anahtar: 'musteri',
      baslik: musteriBasligi,
      deger: (s) => sayi(s.musteri_sayisi),
      tur: 'tutar',
      enAzGenislik: 8,
    },
    {
      anahtar: 'ciro',
      baslik: t('yonetim-karlilik:sutun.ciro'),
      deger: (s) => tutar(s.ciro),
      tur: 'tutar',
      enAzGenislik: 11,
    },
    {
      anahtar: 'maliyet',
      baslik: t('yonetim-karlilik:sutun.ortaklaraOdenen'),
      deger: (s) => tutar(s.ortak_maliyeti),
      tur: 'tutar',
      enAzGenislik: 11,
    },
    {
      anahtar: 'kalan',
      baslik: t('yonetim-karlilik:sutun.katkiPayi'),
      deger: (s) => <KatkiPayi deger={s.sirkete_kalan} />,
      tur: 'tutar',
      enAzGenislik: 11,
    },
  ];
}

function Cevap({ gorunum }: { gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const { ozet } = gorunum;
  const donem = t('yonetim-karlilik:cevap.donem', {
    baslangic: ay(ozet.donemBaslangic),
    bitis: ay(ozet.donemBitis),
  });
  return (
    <CevapBolumu baslik={t('yonetim-karlilik:cevap.baslik')} ai={karlilikAi(t, 'toplam', null)}>
      <p>
        <TutarCumlesi
          deger={ozet.ciro}
          kalip={t('yonetim-karlilik:cevap.ciro', {
            proje: ozet.projeAdi,
            donem,
            tutar: TUTAR_YERI,
          })}
        />
      </p>
      <p>
        <TutarCumlesi
          deger={ozet.ortakMaliyeti}
          kalip={t('yonetim-karlilik:cevap.maliyet', { tutar: TUTAR_YERI })}
        />
      </p>
      <p>
        <TutarCumlesi
          deger={ozet.sirketeKalan}
          kalip={t('yonetim-karlilik:cevap.kalan', { tutar: TUTAR_YERI })}
        />
      </p>
    </CevapBolumu>
  );
}

function Formul() {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('yonetim-karlilik:formul.baslik')}>
      <div className={stiller.metin}>
        <p>{t('yonetim-karlilik:formul.tanim')}</p>
        <p>{t('yonetim-karlilik:formul.cumle')}</p>
        <p>{t('yonetim-karlilik:formul.kapsamGiris')}</p>
        <ul className={stiller.kapsam}>
          <li>{t('yonetim-karlilik:formul.hakedis')}</li>
          <li>{t('yonetim-karlilik:formul.maas')}</li>
          <li>{t('yonetim-karlilik:formul.ucretsiz')}</li>
        </ul>
      </div>
    </Bolum>
  );
}

function TurlerBolumu({ gorunum }: { gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const rakamlar = useRakamSutunlari<KarlilikSatiri>(t('yonetim-karlilik:sutun.musteriSayisi'));
  const model: VeriModeli<KarlilikSatiri> = {
    sutunlar: [
      {
        anahtar: 'tur',
        baslik: t('yonetim-karlilik:sutun.tur'),
        deger: (s) => s.tur_adi,
        birincil: true,
        enAzGenislik: 11,
      },
      ...rakamlar,
    ],
    satirlar: gorunum.turSatirlari,
    satirAnahtari: (s) => s.tur,
  };
  return (
    <Bolum baslik={t('yonetim-karlilik:turler.baslik')}>
      {gorunum.turSatirlari.length === 0 ? (
        <BosDurum baslik={t('yonetim-karlilik:turler.bos')} />
      ) : (
        <>
          {gorunum.enCokKalanTur ? (
            <p className={stiller.cikarim}>
              {t('yonetim-karlilik:turler.cikarim', { tur: gorunum.enCokKalanTur.tur_adi })}
            </p>
          ) : null}
          <VeriGorunumu
            model={model}
            baslik={t('yonetim-karlilik:turler.tabloBasligi')}
            satirAi={(s) => karlilikAi(t, s.tur, s.tur_adi)}
          />
        </>
      )}
    </Bolum>
  );
}

function OrtaklarBolumu({ vm, gorunum }: { vm: KarlilikSayfasiModeli; gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const rakamlar = useRakamSutunlari<OrtakKarliligi>(t('yonetim-karlilik:sutun.musteri'));
  const model: VeriModeli<OrtakKarliligi> = {
    sutunlar: [
      {
        anahtar: 'ortak',
        baslik: t('yonetim-karlilik:sutun.ortak'),
        deger: (o) => (
          <Link
            to="/yonetim/ortaklar/$ortakKodu"
            params={{ ortakKodu: o.ortak_kodu }}
            className={stiller.ortakBaglantisi}
          >
            {o.ad}
          </Link>
        ),
        birincil: true,
        enAzGenislik: 12,
      },
      {
        anahtar: 'tur',
        baslik: t('yonetim-karlilik:sutun.tur'),
        deger: (o) => o.tur_adi,
        enAzGenislik: 10,
      },
      ...rakamlar,
    ],
    satirlar: gorunum.ortakSatirlari,
    satirAnahtari: (o) => o.ortak_kodu,
  };
  const secenekler = [
    { value: BUTUN_TURLER, label: t('yonetim-karlilik:ortaklar.butunTurler') },
    ...vm.turSecenekleri.map((s) => ({ value: s.tur, label: s.tur_adi })),
  ];
  const sayiCumlesi = gorunum.dahaFazlaOrtakVar
    ? t('yonetim-karlilik:ortaklar.ilkOn', {
        sayi: sayi(gorunum.ortakSayisi),
        gorunen: sayi(gorunum.ortakSatirlari.length),
      })
    : t('yonetim-karlilik:ortaklar.hepsi', { sayi: sayi(gorunum.ortakSayisi) });

  return (
    <Bolum baslik={t('yonetim-karlilik:ortaklar.baslik')}>
      <div className={stiller.secim}>
        <MarkaliSecim
          etiket={t('yonetim-karlilik:ortaklar.secimEtiketi')}
          options={secenekler}
          value={vm.seciliTur ?? BUTUN_TURLER}
          onChange={(deger) => vm.turSec(deger === BUTUN_TURLER ? null : deger)}
        />
      </div>
      {gorunum.ortakSayisi === 0 ? (
        <BosDurum
          baslik={t('yonetim-karlilik:ortaklar.bos')}
          aciklama={t('yonetim-karlilik:ortaklar.bosAciklama')}
        />
      ) : (
        <>
          <p className={stiller.metin} aria-live="polite">
            {sayiCumlesi}
          </p>
          <VeriGorunumu
            model={model}
            baslik={t('yonetim-karlilik:ortaklar.tabloBasligi')}
            satirAi={(o) => ortakKarlilikAi(t, o)}
          />
          {gorunum.dahaFazlaOrtakVar ? (
            <div className={stiller.eylem}>
              <IkincilDugme onClick={vm.hepsiniGoster}>
                {t('yonetim-karlilik:ortaklar.hepsiniGorun')}
              </IkincilDugme>
            </div>
          ) : vm.hepsiGorunuyor && gorunum.ortakSayisi > ILK_ORTAK_SAYISI ? (
            <div className={stiller.eylem}>
              <IkincilDugme onClick={vm.ilkOnuGoster}>
                {t('yonetim-karlilik:ortaklar.ilkOnuGorun')}
              </IkincilDugme>
            </div>
          ) : null}
        </>
      )}
    </Bolum>
  );
}

function Grafikler({ gorunum }: { gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const aylik = gorunum.aylikCubuklar.map((c) => ({ ...c, ad: ay(c.anahtar) }));
  const turler = gorunum.turCubuklari.map((c) => ({ ...c, ad: c.etiket }));
  const eksi = t('yonetim-karlilik:grafik.eksiAciklama');
  const aylikBaslik = t('yonetim-karlilik:grafik.aylikBaslik');
  const turBaslik = t('yonetim-karlilik:grafik.turBaslik');
  return (
    <>
      {aylik.length > 0 ? (
        <Bolum baslik={aylikBaslik}>
          <CubukGrafigi
            ad="aylik"
            aciklamalar={[
              t('yonetim-karlilik:grafik.aylikAciklama', { sayi: sayi(aylik.length) }),
              ...(aylik.some((c) => c.negatif) ? [eksi] : []),
            ]}
            cubuklar={aylik}
            adSutunu={t('yonetim-karlilik:sutun.ay')}
            degerSutunu={t('yonetim-karlilik:sutun.katkiPayi')}
            tabloAdi={aylikBaslik}
          />
        </Bolum>
      ) : null}
      {turler.length > 0 ? (
        <Bolum baslik={turBaslik}>
          <CubukGrafigi
            ad="turler"
            aciklamalar={[
              t('yonetim-karlilik:grafik.turAciklama'),
              ...(turler.some((c) => c.negatif) ? [eksi] : []),
            ]}
            cubuklar={turler}
            adSutunu={t('yonetim-karlilik:sutun.tur')}
            degerSutunu={t('yonetim-karlilik:sutun.katkiPayi')}
            tabloAdi={turBaslik}
          />
        </Bolum>
      ) : null}
    </>
  );
}

function Icerik({ vm }: { vm: KarlilikSayfasiModeli }) {
  const { t } = useTranslation();
  switch (vm.durum) {
    case 'yukleniyor':
      return <YukleniyorDurumu />;
    case 'yasak':
      return (
        <HataDurumu
          baslik={t('yonetim-karlilik:hata.yasakBaslik')}
          aciklama={vm.hataMesaji ?? undefined}
        />
      );
    case 'bulunamadi':
      return (
        <BosDurum
          baslik={t('yonetim-karlilik:hata.bulunamadiBaslik')}
          aciklama={vm.hataMesaji ?? undefined}
        />
      );
    case 'hata':
      return <HataDurumu baslik={t('yonetim-karlilik:hata.baslik')} tekrarDene={vm.tekrarDene} />;
    case 'hazir':
      if (!vm.gorunum) return null;
      return (
        <>
          <Cevap gorunum={vm.gorunum} />
          <Formul />
          <TurlerBolumu gorunum={vm.gorunum} />
          <OrtaklarBolumu vm={vm} gorunum={vm.gorunum} />
          <Grafikler gorunum={vm.gorunum} />
        </>
      );
  }
}

/** Karlılık ekranı. Yalnız çizer. Durum ve süzgeçler ViewModel kancasındadır. */
export default function KarlilikSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const vm = useKarlilikSayfasi();
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-karlilik:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-karlilik:rotalar.${adresKimligi}.soru`)}
      />
      <Icerik vm={vm} />
    </div>
  );
}
