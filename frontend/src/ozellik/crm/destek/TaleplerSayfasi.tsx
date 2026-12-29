import { useNavigate } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { AyarSayfasi } from '../ayarlar/AyarSayfasi';
import { Bolunmus } from '../ortak/Bolunmus';
import { IsCizelgesi } from '../ortak/IsCizelgesi';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import stiller from '../ortak/crm.module.css';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { FiltreBos, FiltreHatasi } from '../ortak/liste/FiltreDurumlari';
import { KayitTablosu, type Hucreler } from '../ortak/liste/KayitTablosu';
import { ListeEkleri, listeIsleri } from '../ortak/liste/ListeEkleri';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { Pano } from '../ortak/Pano';
import { KartListesi, Sayfali } from '../ortak/Sayfali';
import { TopluAraclar, topluIsi } from '../ortak/toplu/TopluAraclar';
import { useTopluSecim, type TopluSecim } from '../ortak/toplu/useTopluSecim';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import type { Talep } from '../sorgular';
import { oncelikAdi, ONCELIKLER, TALEP_ETIKETI, type TalepKarti } from './model';
import { TalepHunisi } from './TalepHunisi';
import { TalepIcerigi } from './TalepIcerigi';
import { TalepKartiGorunumu } from './TalepKartiGorunumu';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import { useTalep } from './useTalep';
import { useTalepler, type TaleplerModeli } from './useTalepler';

const HEPSI = 'hepsi';

function Tablo({
  model,
  kartlar,
  secim,
}: {
  model: TaleplerModeli;
  kartlar: readonly TalepKarti[];
  secim: TopluSecim;
}) {
  const { t } = useTranslation();
  const hucreler: Hucreler<Talep> = {
    durum: (talep) => <DurumEtiketi durum={TALEP_ETIKETI[talep.durum]} metin={talep.durum_adi} />,
    sorumlu_adi: (talep) => talep.sorumlu_adi ?? t('crm:destek.tablo.sorumluYok'),
    sla_durumu: (talep) => talep.sla_cumlesi,
  };
  return (
    <KayitTablosu
      denetim={model.denetim}
      baslik={t('crm:destek.tablo.baslik')}
      satirlar={kartlar}
      hucreler={hucreler}
      bekliyor={model.yenileniyor}
      secim={secim.tabloSecimi(kartlar)}
      islemler={({ kod, kayit }) => ({
        kayit: { tur: 'destek/talepler', kod, ad: kayit.konu, surum: kayit.surum },
      })}
    />
  );
}

function Ayrinti({ kod }: { kod: string }) {
  const model = useTalep(kod);
  return (
    <KayitSayfasiGovdesi
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.talep ? <TalepIcerigi model={model} talep={model.talep} /> : null}
    </KayitSayfasiGovdesi>
  );
}

function Gorunum({ model, secim }: { model: TaleplerModeli; secim: TopluSecim }) {
  const { t } = useTranslation();
  // Huni, özet tablo ve zaman çizelgesi görebildiğiniz bütün talepleri kapsar. Sayıları sunucu verir.
  if (model.gorunum === 'huni') return <TalepHunisi />;
  if (model.gorunum === 'pivot') {
    return (
      <SayimGorunumu
        liste="talep"
        metinler={{
          bolge: t('crm:destek.sayim.bolge'),
          altBaslik: t('crm:destek.sayim.altBaslik'),
          ozet: (adet) => t('crm:destek.sayim.ozet', { sayi: adet }),
          bos: t('crm:destek.sayim.bos'),
        }}
      />
    );
  }
  if (model.gorunum === 'zaman') {
    return (
      <IsCizelgesi
        liste="talep"
        adres="/crm/destek"
        metinler={{
          bolge: t('crm:destek.cizelge.bolge'),
          tablo: t('crm:destek.cizelge.tablo'),
          satir: t('crm:destek.cizelge.satir'),
          liste: t('crm:destek.cizelge.liste'),
          bilgi: t('crm:destek.cizelge.bilgi'),
        }}
      />
    );
  }
  if (model.bos && model.denetim.kosul && model.gorunum !== 'takvim') {
    return <FiltreBos denetim={model.denetim} />;
  }
  if (model.bos && model.gorunum !== 'takvim') {
    return <BosDurum baslik={t('crm:destek.bos.baslik')} aciklama={t('crm:destek.bos.aciklama')} />;
  }
  if (model.gorunum === 'pano') {
    return (
      <Pano
        etiket={t('crm:destek.pano.etiket')}
        tur="talep"
        sutunlar={model.sutunlar.map((sutun) => ({
          kod: sutun.kod,
          ad: sutun.ad,
          kartlar: sutun.kartlar,
          cumleler: <p className={stiller.cumle}>{sutun.sayiCumlesi}</p>,
        }))}
        kartCiz={(kart, suruklenir, degistir) => (
          <TalepKartiGorunumu
            key={kart.kod}
            kart={kart}
            seviye={4}
            suruklenir={suruklenir}
            degistir={degistir}
            durum={false}
          />
        )}
        tasima={model.tasinabilir ? model.tasima : undefined}
      />
    );
  }
  if (model.gorunum === 'bolunmus') {
    return (
      <Bolunmus
        adres="/crm/destek"
        tur="talep"
        ogeler={model.kartlar.map((kart) => ({
          kod: kart.kod,
          ad: kart.konu,
          alt: kart.musteriAdi,
          etiket: <DurumEtiketi durum={kart.etiket} metin={kart.durumAdi} />,
        }))}
        ayrinti={(kod) => <Ayrinti key={kod} kod={kod} />}
        telefonListesi={
          <KartListesi kartlar={model.kartlar} tur="talep" etiket={t('crm:destek.bolunmus.liste')}>
            {(kart) => <TalepKartiGorunumu key={kart.kod} kart={kart} />}
          </KartListesi>
        }
        metinler={{
          liste: t('crm:destek.bolunmus.liste'),
          ayrinti: t('crm:destek.bolunmus.ayrinti'),
          telefon: t('crm:destek.bolunmus.telefon'),
          secin: t('crm:destek.bolunmus.secin'),
        }}
      />
    );
  }
  if (model.gorunum === 'takvim') {
    // Takvimi sunucu kurar: her açık talep, çözüm süresinin bittiği günde durur.
    return <TakvimGorunumu adres="/crm/destek" kayitTuru="talep" />;
  }
  return (
    <Sayfali satirlar={model.kartlar} boyut={SAYFA_BOYUTU.tablo} tur="talep">
      {(gorunen) => <Tablo model={model} kartlar={gorunen} secim={secim} />}
    </Sayfali>
  );
}

/** Etkin süzgeçlerin kısa metni. Telefonda seçimler kapalıyken bunu okur. */
function etkinSecimler(t: TFunction, model: TaleplerModeli): string[] {
  const { durum, kapsam, oncelik } = model.suzgec;
  const secilen: string[] = [];
  const ekle = (ad: string, deger: string | undefined) => {
    if (deger) secilen.push(t('crm:duzen.etkinSecim', { ad, deger }));
  };
  if (durum !== HEPSI) {
    ekle(
      t('crm:destek.suzgec.durum'),
      model.durumSecenekleri.find((s) => s.value === durum)?.label,
    );
  }
  if (kapsam === 'benim') ekle(t('crm:destek.suzgec.kapsam'), t('crm:destek.kapsam.benim'));
  if (kapsam === 'atanmamis') {
    ekle(t('crm:destek.suzgec.kapsam'), t('crm:destek.kapsam.atanmamis'));
  }
  const secilenOncelik = ONCELIKLER.find((o) => o === oncelik);
  if (secilenOncelik) ekle(t('crm:destek.suzgec.oncelik'), oncelikAdi(t, secilenOncelik));
  return secilen;
}

/**
 * "Destek talepleri" sayfası. Satış öncesi sorular ve satış sonrası destek aynı listededir.
 * Aynı talepler yedi görünümle açılır: tablo, pano, liste ve ayrıntı, takvim, huni, özet tablo
 * ve zaman çizelgesi.
 * Süzgeç ve görünüm adreste durur. Takvim açık talepleri çözüm süresinin bittiği günde gösterir.
 * Yanıt bekleyen ve süresi geçen talep en üsttedir. Sırayı sunucu verir.
 */
export default function TaleplerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useTalepler();
  const gezin = useNavigate();
  const yerlesim = useYerlesim();
  const secim = useTopluSecim({
    tur: 'talep',
    denetim: model.denetim,
    gorunum: model.gorunum,
    kartlar: model.kartlar,
    toplam: model.toplam,
    etkin: model.sorumlular.length > 0,
  });
  const baslik = t(`crm:rotalar.${adresKimligi}.baslik`);
  const soru = t(`crm:rotalar.${adresKimligi}.soru`);
  if (model.filtreHatasi && model.durum !== 'hazir') {
    return (
      <ListeDuzeni baslik={baslik} soru={soru}>
        <FiltreHatasi denetim={model.denetim} mesaj={model.hataMesaji} />
      </ListeDuzeni>
    );
  }
  if (model.durum !== 'hazir') {
    return (
      <AyarSayfasi
        baslik={baslik}
        soru={soru}
        durum={model.durum}
        hataMesaji={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      >
        {null}
      </AyarSayfasi>
    );
  }
  // Liste ve ayrıntı görünümünde seçili talebin kendi ana düğmesi vardır.
  const eylemIkincil = model.gorunum === 'bolunmus' && yerlesim === 'masaustu';
  return (
    <ListeDuzeni
      baslik={baslik}
      soru={soru}
      ozet={{ baslik: t('crm:destek.ozetBasligi'), cumleler: model.ozet }}
      // Yazamayan kullanıcı talep açamaz. Düğmenin yerine tek cümle okur. İzni sunucu verir.
      anaEylem={
        model.izin.yazabilir
          ? {
              etiket: t('crm:destek.yeni'),
              tikla: () => void gezin({ to: '/crm/destek/yeni' }),
              ikincil: eylemIkincil,
            }
          : null
      }
      bilgi={<IzinBilgisi izin={model.izin} tur="liste" />}
      suzgec={{
        baslik: t('crm:destek.suzgec.baslik'),
        araEtiketi: t('crm:destek.suzgec.araEtiketi'),
        ara: model.suzgec.ara,
        aramaYap: model.aramaYap,
        secili: model.suzgecVar,
        temizle: model.temizle,
        etkinSecimler: etkinSecimler(t, model),
        secimler: [
          {
            kod: 'durum',
            etiket: t('crm:destek.suzgec.durum'),
            kisaEtiket: t('crm:duzen.durum'),
            deger: model.suzgec.durum,
            sec: model.durumSec,
            secenekler: [
              { value: HEPSI, label: t('crm:destek.suzgec.butunDurumlar') },
              ...model.durumSecenekleri,
            ],
          },
          {
            kod: 'kapsam',
            etiket: t('crm:destek.suzgec.kapsam'),
            kisaEtiket: t('crm:duzen.sorumlu'),
            deger: model.suzgec.kapsam,
            sec: model.kapsamSec,
            secenekler: [
              { value: 'hepsi', label: t('crm:destek.kapsam.hepsi') },
              { value: 'benim', label: t('crm:destek.kapsam.benim') },
              { value: 'atanmamis', label: t('crm:destek.kapsam.atanmamis') },
            ],
          },
          {
            kod: 'oncelik',
            etiket: t('crm:destek.suzgec.oncelik'),
            kisaEtiket: t('crm:duzen.oncelik'),
            deger: model.suzgec.oncelik,
            sec: model.oncelikSec,
            secenekler: [
              { value: HEPSI, label: t('crm:destek.suzgec.butunOncelikler') },
              ...ONCELIKLER.map((oncelik) => ({ value: oncelik, label: oncelikAdi(t, oncelik) })),
            ],
          },
        ],
      }}
      sonuc={
        // Özet cümlesi açık talepleri zaten sayar. Sonuç yalnız liste süzülünce gözle görünür.
        <p role="status" className={model.suzgecVar ? stiller.ikincilCumle : stiller.gizli}>
          {model.sonucCumlesi}
        </p>
      }
      isler={[...listeIsleri(t, model.denetim, model.gorunum), ...topluIsi(t, secim)]}
      etkinFiltre={
        <>
          <ListeEkleri denetim={model.denetim} gorunum={model.gorunum} toplam={model.toplam} />
          <TopluAraclar secim={secim} denetim={model.denetim} sorumlular={model.sorumlular} />
        </>
      }
      gorunum={{
        etiket: t('crm:destek.gorunum.etiket'),
        secenekler: [
          { kod: 'tablo', ad: t('crm:gorunum.ad.tablo') },
          { kod: 'pano', ad: t('crm:gorunum.ad.pano'), aciklama: t('crm:destek.gorunum.pano') },
          {
            kod: 'bolunmus',
            ad: t('crm:gorunum.ad.bolunmus'),
            aciklama: t('crm:destek.gorunum.bolunmus'),
          },
          {
            kod: 'takvim',
            ad: t('crm:gorunum.ad.takvim'),
            aciklama: t('crm:destek.gorunum.takvim'),
          },
          { kod: 'huni', ad: t('crm:gorunum.ad.huni'), aciklama: t('crm:destek.gorunum.huni') },
          { kod: 'pivot', ad: t('crm:gorunum.ad.pivot'), aciklama: t('crm:destek.gorunum.pivot') },
          { kod: 'zaman', ad: t('crm:gorunum.ad.zaman'), aciklama: t('crm:destek.gorunum.zaman') },
        ],
        secili: model.gorunum,
        sec: model.gorunumSec,
      }}
    >
      <Gorunum model={model} secim={secim} />
    </ListeDuzeni>
  );
}
