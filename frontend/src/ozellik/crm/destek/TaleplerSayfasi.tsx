import { useNavigate } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { AyarSayfasi } from '../ayarlar/AyarSayfasi';
import { Bolunmus } from '../ortak/Bolunmus';
import { IsCizelgesi } from '../ortak/IsCizelgesi';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import stiller from '../ortak/crm.module.css';
import { ListeDuzeni } from '../ortak/ListeDuzeni';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { Pano } from '../ortak/Pano';
import { KartListesi, Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { oncelikAdi, ONCELIKLER, type TalepKarti } from './model';
import { TalepHunisi } from './TalepHunisi';
import { TalepIcerigi } from './TalepIcerigi';
import { TalepKartiGorunumu } from './TalepKartiGorunumu';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import { useTalep } from './useTalep';
import { useTalepler, type TaleplerModeli } from './useTalepler';

const HEPSI = 'hepsi';

function Tablo({ kartlar }: { kartlar: readonly TalepKarti[] }) {
  const { t } = useTranslation();
  const model = useMemo<VeriModeli<TalepKarti>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'konu',
          baslik: t('crm:destek.tablo.konu'),
          deger: (s) => s.konu,
          tur: 'metin',
          birincil: true,
        },
        { anahtar: 'musteri', baslik: t('crm:destek.tablo.musteri'), deger: (s) => s.musteriAdi },
        {
          anahtar: 'durum',
          baslik: t('crm:destek.tablo.durum'),
          deger: (s) => <DurumEtiketi durum={s.etiket} metin={s.durumAdi} />,
          tur: 'durum',
        },
        { anahtar: 'oncelik', baslik: t('crm:destek.tablo.oncelik'), deger: (s) => s.oncelikAdi },
        {
          anahtar: 'sorumlu',
          baslik: t('crm:destek.tablo.sorumlu'),
          deger: (s) => s.sorumluAdi ?? t('crm:destek.tablo.sorumluYok'),
        },
        {
          anahtar: 'sure',
          baslik: t('crm:destek.tablo.sure'),
          deger: (s) => s.slaCumlesi,
          tur: 'aciklama',
        },
      ],
      satirlar: [...kartlar],
      satirAnahtari: (s) => s.kod,
      satirBaglantisi: (s) => s.adres,
    }),
    [kartlar, t],
  );
  return <VeriGorunumu model={model} baslik={t('crm:destek.tablo.baslik')} aiDugmesi={false} />;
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

function Gorunum({ model }: { model: TaleplerModeli }) {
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
        kartCiz={(kart, suruklenir) => (
          <TalepKartiGorunumu
            key={kart.kod}
            kart={kart}
            seviye={4}
            suruklenir={suruklenir}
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
      {(gorunen) => <Tablo kartlar={gorunen} />}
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
  const baslik = t(`crm:rotalar.${adresKimligi}.baslik`);
  const soru = t(`crm:rotalar.${adresKimligi}.soru`);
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
  const Dugme = model.gorunum === 'bolunmus' && yerlesim === 'masaustu' ? IkincilDugme : AnaDugme;
  return (
    <ListeDuzeni
      baslik={baslik}
      soru={soru}
      ozet={{ baslik: t('crm:destek.ozetBasligi'), cumleler: model.ozet }}
      // Yazamayan kullanıcı talep açamaz. Düğmenin yerine tek cümle okur. İzni sunucu verir.
      anaEylem={
        model.izin.yazabilir ? (
          <Dugme onClick={() => void gezin({ to: '/crm/destek/yeni' })}>
            {t('crm:destek.yeni')}
          </Dugme>
        ) : null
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
          <MarkaliSecim
            key="durum"
            etiket={t('crm:destek.suzgec.durum')}
            value={model.suzgec.durum}
            onChange={model.durumSec}
            options={[
              { value: HEPSI, label: t('crm:destek.suzgec.butunDurumlar') },
              ...model.durumSecenekleri,
            ]}
          />,
          <MarkaliSecim
            key="kapsam"
            etiket={t('crm:destek.suzgec.kapsam')}
            value={model.suzgec.kapsam}
            onChange={model.kapsamSec}
            options={[
              { value: 'hepsi', label: t('crm:destek.kapsam.hepsi') },
              { value: 'benim', label: t('crm:destek.kapsam.benim') },
              { value: 'atanmamis', label: t('crm:destek.kapsam.atanmamis') },
            ]}
          />,
          <MarkaliSecim
            key="oncelik"
            etiket={t('crm:destek.suzgec.oncelik')}
            value={model.suzgec.oncelik}
            onChange={model.oncelikSec}
            options={[
              { value: HEPSI, label: t('crm:destek.suzgec.butunOncelikler') },
              ...ONCELIKLER.map((oncelik) => ({ value: oncelik, label: oncelikAdi(t, oncelik) })),
            ]}
          />,
        ],
      }}
      sonuc={
        <p role="status" className={stiller.ikincilCumle}>
          {model.sonucCumlesi}
        </p>
      }
      gorunum={{
        etiket: t('crm:destek.gorunum.etiket'),
        secenekler: [
          { kod: 'tablo', ad: t('crm:gorunum.ad.tablo'), aciklama: t('crm:destek.gorunum.tablo') },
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
      <Gorunum model={model} />
    </ListeDuzeni>
  );
}
