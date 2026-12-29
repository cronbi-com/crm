import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ListeDuzeni, type GorunumSecenegi } from '@/katalog/ListeDuzeni';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { FileArrowUpIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from './crm.module.css';
import { DisaAktar } from './DisaAktar';
import type { DisaAktarilanListe } from '../sorgular';
import { FiltreBos, FiltreHatasi } from './liste/FiltreDurumlari';
import { filtreUygulanirMi, ListeEkleri, listeIsleri } from './liste/ListeEkleri';
import type { ListeDenetimi } from './liste/useListeDenetimi';
import { TopluAraclar, topluIsi } from './toplu/TopluAraclar';
import type { TopluSecim } from './toplu/useTopluSecim';
import { useIzinler } from './useIzinler';

/** Listenin görünüm seçimi. `icerik` boşsa kart listesi çizilir. */
export interface ListeGorunumu {
  etiket: string;
  secenekler: readonly GorunumSecenegi[];
  secili: string;
  varsayilan: string;
  sec: (kod: string) => void;
  /** Seçili görünümün içeriği. Varsayılan liste görünümünde `null` verilir. */
  icerik: ReactNode | null;
}

export interface ListeModeli {
  yukleniyor: boolean;
  hata: boolean;
  yetkiYok: boolean;
  /** Sunucu filtreyi geri çevirdi mi? Kullanıcı o zaman filtreyi kaldırabilir. */
  filtreHatasi: boolean;
  hataMesaji: string | undefined;
  tekrarDene: () => void;
  ara: string | undefined;
  bos: boolean;
  aramaSonucu: string | null;
  aramadaYok: boolean;
  /** Filtreye uyan kayıt yok mu? */
  filtredeYok: boolean;
  /** Ekrandaki kayıt sayısı. */
  toplam: number | null;
  denetim: ListeDenetimi;
  aramaYap: (ara: string) => void;
  temizle: () => void;
}

export interface ListeMetinleri {
  baslik: string;
  soru: string;
  suzgecBasligi: string;
  araEtiketi: string;
  aramadaYok: string;
  aramadaYokAciklama: string;
  bosBaslik: string;
  bosAciklama: string;
}

/**
 * Aramalı kart listesinin sayfa iskeleti. Kişiler ve kurumlar bu iskeleti kullanır.
 * Dört veri durumunu çizer: yükleniyor, boş, hata ve yetkisiz.
 */
export function ListeSayfasi({
  model,
  metinler,
  eylem,
  bilgi,
  altBilgi,
  disaAktar,
  yeniKayit,
  iceAktar,
  gorunum,
  secim,
  children,
}: {
  model: ListeModeli;
  metinler: ListeMetinleri;
  /** Süzgecin altındaki ek eylem. Örneğin mükerrer kayıtlar bağlantısı. */
  eylem?: ReactNode;
  /** Listede ne durduğunu söyleyen kısa açıklama. Başlığın altında yazar. */
  bilgi?: ReactNode;
  /** Listenin sonundaki açıklama. */
  altBilgi?: ReactNode;
  /** Verilirse liste dışa aktarılabilir. */
  disaAktar?: DisaAktarilanListe;
  /** Verilirse kayda yazabilen kullanıcı yeni kayıt ekler. Sayfanın ana düğmesidir. */
  yeniKayit?: { adres: string; etiket: string };
  /** Verilirse kayda yazabilen kullanıcı listeye dosyadan kayıt ekler. Liste boşken de görünür. */
  iceAktar?: { adres: string; etiket: string };
  /** Verilirse liste birden çok görünümle açılır. Görünüm adreste durur. */
  gorunum?: ListeGorunumu;
  /** Çoklu seçim. Seçilen kayıtlar birlikte değişir. */
  secim: TopluSecim;
  /** Kart listesi. Liste sayfa sayfa açılır: `KartListesi` parçasıdır. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const gezin = useNavigate();
  const yerlesim = useYerlesim();
  // Yazamayan kullanıcı içe aktarma düğmesini görmez. İzni sunucu verir.
  const iceAktarDugmesi =
    iceAktar && izin.iceAktarabilir && !CRM_KIPI ? (
      <IkincilDugme onClick={() => void gezin({ to: iceAktar.adres })}>
        {iceAktar.etiket}
      </IkincilDugme>
    ) : null;
  const gorunumKodu = gorunum?.secili ?? 'liste';
  let govde: ReactNode;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />;
  } else if (model.yetkiYok) {
    govde = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.filtreHatasi) {
    govde = <FiltreHatasi denetim={model.denetim} mesaj={model.hataMesaji} />;
  } else if (model.hata) {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else if (model.bos) {
    govde = (
      <BosDurum
        baslik={metinler.bosBaslik}
        aciklama={metinler.bosAciklama}
        eylem={iceAktarDugmesi ?? undefined}
      />
    );
  } else if (model.filtredeYok && filtreUygulanirMi(gorunumKodu)) {
    govde = <FiltreBos denetim={model.denetim} />;
  } else if (model.aramadaYok) {
    govde = (
      <BosDurum
        baslik={metinler.aramadaYok}
        aciklama={metinler.aramadaYokAciklama}
        eylem={<IkincilDugme onClick={model.temizle}>{t('crm:suzgec.temizle')}</IkincilDugme>}
      />
    );
  } else {
    govde = gorunum?.icerik ?? children;
  }
  const suzgecGorunur = !model.yukleniyor && !model.yetkiYok && !model.hata && !model.bos;
  return (
    <ListeDuzeni
      baslik={metinler.baslik}
      soru={metinler.soru}
      anaEylem={
        yeniKayit && izin.yazabilir && !model.yukleniyor && !model.yetkiYok && !model.hata
          ? {
              etiket: yeniKayit.etiket,
              tikla: () => void gezin({ to: yeniKayit.adres }),
              // Liste ve ayrıntı görünümünde açık kaydın kendi ana düğmesi vardır.
              ikincil: gorunumKodu === 'bolunmus' && yerlesim === 'masaustu',
            }
          : null
      }
      bilgi={bilgi}
      altBilgi={altBilgi}
      suzgec={
        suzgecGorunur
          ? {
              baslik: metinler.suzgecBasligi,
              araEtiketi: metinler.araEtiketi,
              ara: model.ara,
              aramaYap: model.aramaYap,
              secili: Boolean(model.ara),
              temizle: model.temizle,
            }
          : null
      }
      isler={
        suzgecGorunur ? [...listeIsleri(t, model.denetim, gorunumKodu), ...topluIsi(t, secim)] : []
      }
      etkinFiltre={
        suzgecGorunur ? (
          <>
            <ListeEkleri denetim={model.denetim} gorunum={gorunumKodu} toplam={model.toplam} />
            <TopluAraclar secim={secim} denetim={model.denetim} />
          </>
        ) : null
      }
      gorunum={suzgecGorunur && !model.aramadaYok ? (gorunum ?? null) : null}
      baglanti={suzgecGorunur ? eylem : null}
      acilanlar={
        suzgecGorunur && (disaAktar || iceAktarDugmesi)
          ? [
              {
                kod: 'dosya',
                etiket: t('crm:duzen.dosyaAktar'),
                simge: <FileArrowUpIcon aria-hidden size="1.25em" />,
                icerik: (
                  <div className={stiller.dosyaIsleri}>
                    {iceAktarDugmesi}
                    {disaAktar ? (
                      <DisaAktar
                        tur={disaAktar}
                        ekrandaki={{
                          ...model.denetim.sorgu,
                          ...(model.ara ? { ara: model.ara } : {}),
                        }}
                      />
                    ) : null}
                  </div>
                ),
              },
            ]
          : []
      }
      sonuc={
        suzgecGorunur && !model.aramadaYok && model.aramaSonucu ? (
          <p className={stiller.cumle} aria-live="polite">
            {model.aramaSonucu}
          </p>
        ) : null
      }
    >
      {govde}
    </ListeDuzeni>
  );
}
