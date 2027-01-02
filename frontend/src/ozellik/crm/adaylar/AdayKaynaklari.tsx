/**
 * Aday sayfasının "Gerekirse bakın" satırları. Her satırın cümlesi adayın gerçek verisinden kurulur.
 * Açık adımın yan bilgisinde duran konu burada yinelenmez.
 */
import { useLocation } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarPlusIcon,
  IdentificationCardIcon,
  LockSimpleIcon,
  WrenchIcon,
} from '@/tasarim/simge';
import { tarih } from '@/uygulama/bicim';
import { KaynakAkordeonu, type Kaynak, type KaynakIstegi } from '../ortak/adimli/KaynakAkordeonu';
import type { KisiEklemeIstegi } from '../ortak/kisiler/KayitKisileri';
import { useOrtakKaynaklar } from '../ortak/adimli/useOrtakKaynaklar';
import { KayitIslemleri, type EkIslem } from '../ortak/KayitIslemleri';
import type { Aday, Oneri } from '../sorgular';
import { AdayBilgileri } from './AdayBilgileri';
import { KilitCumleleri } from './DurumSecici';
import { IlkAramaOnerisi } from './IlkAramaOnerisi';
import type { AdayModeli } from './useAday';

/**
 * Sayfanın söylemediği öneriler. Gecikme ilk adımda zaten yazar.
 * Aday daha önce arandıysa ya da sıradaki işi varsa "ilk arama" önerisi onunla çelişir.
 */
function yeniOneriler(oneriler: readonly Oneri[], aday: Aday): Oneri[] {
  return oneriler.filter(({ kimlik }) => {
    if (kimlik === 'geciken-gorev') return false;
    return kimlik !== 'ilk-arama' || (aday.arama === 'aranacak' && aday.siradaki_is === null);
  });
}

export function AdayKaynaklari({
  aday,
  model,
  gizli,
  kilitliAsamalar,
  sonucYazar,
  aramaBasladi,
  eposta,
  temsilciGoster,
  ekIslemler,
  istek,
  kisiEkleme,
  islemEki,
}: {
  aday: Aday;
  model: AdayModeli;
  /** Açık adımda başka yerde duran konular. */
  gizli: readonly string[];
  /** Kilitli aşamaların açma yolları. Yalnız sonuç adımında verilir. */
  kilitliAsamalar: readonly string[];
  /** Kişi görüşmenin sonucunu yazabiliyor mu? */
  sonucYazar: boolean;
  aramaBasladi: (() => void) | undefined;
  eposta: string | null;
  temsilciGoster: boolean;
  ekIslemler: readonly EkIslem[];
  istek: KaynakIstegi | null;
  /** Başka bir düğmeden istenen kişi ekleme formu. */
  kisiEkleme: KisiEklemeIstegi;
  /** Öteki işlemlerin altındaki ayrıntı. Örneğin randevu bağlantısının adresi. */
  islemEki: ReactNode;
}) {
  const { t } = useTranslation();
  const capa = useLocation({ select: (konum) => konum.hash });
  const yazar = model.izin.yazabilir;
  const ortak = useOrtakKaynaklar({
    tur: 'aday',
    kayit: aday,
    model,
    yazar,
    notAdimiVar: sonucYazar,
    kapali: !model.suruyor,
    oneriler: yeniOneriler(model.oneriler, aday),
    aramaBasladi,
    kisiEkleme,
  });
  const ilkArama = model.takipOnerileri?.ilk_arama ?? null;
  // Kaydedilince öneri biter. Satır kalır ve sonucu yazar, kişinin odağı kaybolmaz.
  const [ilkAramaYazilir, setIlkAramaYazilir] = useState(false);
  const islemAdlari = [
    ...(model.suruyor ? [t('crm:islem.gorev')] : []),
    ...ekIslemler.map((i) => i.etiket),
  ];

  const kaynaklar: (Kaynak | null)[] = [
    kilitliAsamalar.length > 0
      ? {
          kod: 'kilit',
          simge: LockSimpleIcon,
          baslik: t('crm:durumGrubu.kilitSorusu'),
          ozet: t('crm:akis.ozet.kilit', { sayi: kilitliAsamalar.length }),
          icerik: <KilitCumleleri cumleler={kilitliAsamalar} />,
        }
      : null,
    ortak.gecmis,
    ortak.notlar,
    ortak.gorevler,
    ortak.kisiler,
    {
      kod: 'bilgiler',
      simge: IdentificationCardIcon,
      baslik: t('crm:aday.bilgilerBasligi'),
      ozet: t('crm:akis.ozet.bilgiler', { tarih: tarih(aday.kayit_tarihi) }),
      icerik: (
        <AdayBilgileri
          aday={aday}
          telefon={model.aramayin ? null : model.telefon}
          eposta={eposta}
          temsilciGoster={temsilciGoster}
          aramaBasladi={aramaBasladi}
        />
      ),
    },
    sonucYazar && (ilkArama || ilkAramaYazilir)
      ? {
          kod: 'ilk-arama',
          simge: CalendarPlusIcon,
          baslik: t('crm:ilkArama.baslik'),
          ozet: ilkArama
            ? t('crm:akis.ozet.ilkArama', { tarih: tarih(ilkArama) })
            : t('crm:ilkArama.kaydedildi'),
          icerik: (
            <IlkAramaOnerisi
              kod={aday.kod}
              onerilen={ilkArama}
              yazabilir
              kaydederken={() => setIlkAramaYazilir(true)}
            />
          ),
        }
      : null,
    ortak.destek,
    ortak.dosyalar,
    ortak.oneriler,
    yazar && islemAdlari.length > 0
      ? {
          kod: 'islemler',
          simge: WrenchIcon,
          baslik: t('crm:akis.otekiIslemler'),
          ozet: `${islemAdlari.join(', ')}.`,
          icerik: (
            <KayitIslemleri
              kayitTuru="aday"
              kayitKodu={aday.kod}
              kapali={!model.suruyor}
              gorusmeDugmesi={!sonucYazar}
              ekIslemler={ekIslemler}
            >
              {islemEki}
            </KayitIslemleri>
          ),
        }
      : null,
  ];

  return (
    <KaynakAkordeonu
      baslik={t('crm:akis.kaynaklar')}
      aciklama={t('crm:akis.kaynaklarAciklama')}
      kaynaklar={kaynaklar.filter((k): k is Kaynak => k !== null && !gizli.includes(k.kod))}
      istek={istek}
      // Açık kart kişilerin içindedir. Adres kartı gösteriyorsa satır da açık gelir.
      acikBaslar={capa.startsWith('kartvizit-') ? 'kisiler' : null}
    />
  );
}
