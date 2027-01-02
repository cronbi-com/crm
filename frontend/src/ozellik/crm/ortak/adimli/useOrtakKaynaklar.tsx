/**
 * Her kaydın "Gerekirse bakın" satırlarındaki ortak konular: geçmiş, notlar, görevler, kişiler, destek, dosyalar ve öneriler.
 * Satırın cümlesi kaydın gerçek verisinden kurulur. Kayda özel satırları ve sırayı sayfa belirler.
 */
import { useTranslation } from 'react-i18next';
import { adresEtkinMi, CRM_KIPI } from '@/baglanti/kip';
import {
  ChatCircleIcon,
  ClockIcon,
  FileTextIcon,
  InfoIcon,
  ListChecksIcon,
  NoteIcon,
  UsersIcon,
} from '@/tasarim/simge';
import { tarih } from '@/uygulama/bicim';
import {
  useEklerSorgusu,
  type Aday,
  type Talep,
  type Gorev,
  type Hareket,
  type Not,
  type Oneri,
} from '../../sorgular';
import { DestekTalepleri } from '../DestekTalepleri';
import { Dosyalar } from '../Dosyalar';
import { Gecmis, Oneriler } from '../KayitSayfasi';
import { kartlariDagit } from '../kisiler/kisiKartlari';
import { KayitKisileri, type KisiEklemeIstegi } from '../kisiler/KayitKisileri';
import { isZamaniCumlesi, kisalt } from '../model';
import { NotGunlugu } from '../NotGunlugu';
import type { GorevIslemi, NotIslemi } from '../useGorevIslemi';
import { GorevBolumu } from './GorevBolumu';
import type { Kaynak } from './KaynakAkordeonu';

/** Özet cümlesindeki yazının en uzun hâli. Tamamı satırın içindedir. */
export const OZET_BOYU = 70;

const listele = (sozler: readonly string[]) =>
  new Intl.ListFormat('tr', { type: 'conjunction' }).format(sozler);

export interface OrtakKaynakGirdisi {
  tur: 'aday' | 'firsat';
  kayit: { kod: string; ad: string; kartvizitler?: Aday['kartvizitler'] };
  model: {
    gorevler: readonly Gorev[];
    notlar: readonly Not[];
    hareketler: readonly Hareket[];
    kisiler: Parameters<typeof KayitKisileri>[0]['kisiler'];
    destekTalepleri: readonly Talep[] | undefined;
    gorevIslemi: GorevIslemi;
    notIslemi: NotIslemi;
  };
  /** Kişi kayda not, görev ve dosya yazabiliyor mu? */
  yazar: boolean;
  /** "Not" adımı çiziliyor mu? Çizilmiyorsa özet kişiyi o adıma göndermez. */
  notAdimiVar: boolean;
  /** Kapanan kayda yeni kişi eklenmez. */
  kapali: boolean;
  oneriler: readonly Oneri[];
  aramaBasladi?: (() => void) | undefined;
  kisiEkleme?: KisiEklemeIstegi;
}

export function useOrtakKaynaklar({
  tur,
  kayit,
  model,
  yazar,
  notAdimiVar,
  kapali,
  oneriler,
  aramaBasladi,
  kisiEkleme,
}: OrtakKaynakGirdisi) {
  const { t } = useTranslation();
  const ekler = useEklerSorgusu(tur, CRM_KIPI ? '' : kayit.kod).data?.ekler;
  const [sonKayit] = model.hareketler;
  const sonNot = model.notlar.at(-1);
  const acikGorevler = model.gorevler.filter((g) => g.durum === 'acik');
  const [ilkGorev] = acikGorevler;
  const kontrolEdilecek = kartlariDagit(model.kisiler, kayit.kartvizitler ?? []).kisisiz.length > 0;
  const talepler = model.destekTalepleri;
  const acikTalepler = talepler?.filter((x) => x.durum !== 'cozuldu' && x.durum !== 'kapali') ?? [];

  const gecmis: Kaynak = {
    kod: 'gecmis',
    simge: ClockIcon,
    baslik: t('crm:gecmis.baslik'),
    sayi: model.hareketler.length,
    ozet: sonKayit
      ? t('crm:akis.ozet.gecmis', {
          tarih: tarih(sonKayit.tarih),
          cumle: kisalt(sonKayit.cumle, OZET_BOYU),
        })
      : t('crm:gecmis.bos'),
    icerik: <Gecmis hareketler={model.hareketler} />,
  };

  let notOzeti = notAdimiVar ? t('crm:akis.ozet.notYok') : t('crm:notlar.bos');
  if (sonNot) notOzeti = t('crm:akis.ozet.not', { metin: kisalt(sonNot.metin, OZET_BOYU) });
  const notlar: Kaynak = {
    kod: 'notlar',
    simge: NoteIcon,
    baslik: t('crm:notlar.baslik'),
    sayi: model.notlar.length,
    ozet: notOzeti,
    icerik: <NotGunlugu notlar={model.notlar} islem={model.notIslemi} yazmaAlani={false} />,
  };

  const gorevler: Kaynak = {
    kod: 'gorevler',
    simge: ListChecksIcon,
    baslik: t('crm:gorevler.baslik'),
    sayi: acikGorevler.length,
    dikkat: acikGorevler.some((g) => g.zaman === 'gecikti') ? t('crm:zaman.gecikti') : null,
    ozet: ilkGorev
      ? `${kisalt(ilkGorev.baslik, OZET_BOYU)} ${isZamaniCumlesi(t, ilkGorev.zaman, ilkGorev.bitis_tarihi)}`
      : t('crm:akis.ozet.gorevYok'),
    icerik: <GorevBolumu model={model} aramaBasladi={aramaBasladi} />,
  };

  let kisiOzeti = yazar && !kapali ? t('crm:akis.ozet.kisiYok') : t('kayitkisileri:bos');
  if (model.kisiler.length > 0) {
    kisiOzeti = kisalt(listele(model.kisiler.map((k) => k.ad)), OZET_BOYU);
  }
  const kisiler: Kaynak | null = CRM_KIPI
    ? null
    : {
        kod: 'kisiler',
        simge: UsersIcon,
        baslik: t('crm:akis.kisiler'),
        sayi: model.kisiler.length,
        dikkat: kontrolEdilecek ? t('crm:akis.kontrolEdin') : null,
        ozet: kisiOzeti,
        icerik: (
          <KayitKisileri
            tur={tur}
            kod={kayit.kod}
            ad={kayit.ad}
            kisiler={model.kisiler}
            kartlar={kayit.kartvizitler}
            kapali={kapali}
            ekleme={kisiEkleme}
          />
        ),
      };

  let destek: Kaynak | null = null;
  if (talepler !== undefined && adresEtkinMi('crm-destek')) {
    const gosterilen = acikTalepler[0] ?? talepler[0];
    destek = {
      kod: 'destek',
      simge: ChatCircleIcon,
      baslik: t('crm:destek.bolum.baslik'),
      sayi: talepler.length,
      dikkat: acikTalepler.length > 0 ? t('crm:akis.acikTalep') : null,
      ozet: gosterilen
        ? kisalt(gosterilen.konu, OZET_BOYU)
        : t(yazar ? 'crm:akis.ozet.destekYok' : 'crm:destek.bolum.bos'),
      icerik: <DestekTalepleri talepler={talepler} kayitTuru={tur} kayitKodu={kayit.kod} />,
    };
  }

  let dosyaOzeti = t('crm:akis.ozet.dosyalar');
  if (ekler?.length) dosyaOzeti = kisalt(listele(ekler.map((ek) => ek.ad)), OZET_BOYU);
  else if (ekler) dosyaOzeti = t(yazar ? 'crm:akis.ozet.dosyaYok' : 'crm:dosyalar.bos');
  const dosyalar: Kaynak | null = CRM_KIPI
    ? null
    : {
        kod: 'dosyalar',
        simge: FileTextIcon,
        baslik: t('crm:dosyalar.baslik'),
        ...(ekler ? { sayi: ekler.length } : {}),
        ozet: dosyaOzeti,
        icerik: <Dosyalar kayitTuru={tur} kayitKodu={kayit.kod} />,
      };

  const onerilerSatiri: Kaynak | null = oneriler[0]
    ? {
        kod: 'oneriler',
        simge: InfoIcon,
        baslik: t('crm:akis.oneriler'),
        sayi: oneriler.length,
        ozet: kisalt(oneriler[0].metin, OZET_BOYU),
        icerik: (
          <Oneriler
            oneriler={oneriler}
            baslik={t('crm:akis.oneriBasligi')}
            kaynak={t('crm:akis.onerininKaynagi')}
          />
        ),
      }
    : null;

  return { gecmis, notlar, gorevler, kisiler, destek, dosyalar, oneriler: onerilerSatiri };
}
