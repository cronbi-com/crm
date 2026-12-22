import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { ay, sayi } from '@/uygulama/bicim';
import { useAgOrtagiSorgusu } from './sorgular';
import { agAiBaglamlari, basHarfleri, type AgAiBaglamlari, type TutarliCumle } from './useAgEkrani';

export interface AyCumlesi extends TutarliCumle {
  ay: string;
}

/** Bakan kişiden bu ortağa giden yoldaki tek halka. */
export interface ZincirHalkasi {
  kod: string;
  /** Bakan kişinin kendisiyse "Siz" yazar. */
  ad: string;
  basHarfler: string;
  kendisi: boolean;
}

export interface AgOrtagiEkrani extends Partial<AgAiBaglamlari> {
  yukleniyor: boolean;
  /** Yetki ve bulunamadı dışındaki hata. */
  hata: boolean;
  yetkiYok: boolean;
  bulunamadi: boolean;
  tekrarDene: () => void;
  ad: string | null;
  turMetni: string | null;
  /** Yönetim ekibinde seviye cümlesi yoktur. */
  seviyeMetni: string | null;
  /** İlki toplam, ikincisi bu ay. */
  tutarlar: TutarliCumle[];
  tutarGizliMetni: string | null;
  aylar: AyCumlesi[];
  /** Ay listesi boşsa ya da gizliyse tek cümle. */
  aylarMetni: string | null;
  musterilerBasligi: string;
  /** Müşteri sayısı cümlesi ya da gizli bilgi cümlesi. */
  musteriMetni: string | null;
  musteriler: string[];
  /** Avatarda gösterilen baş harfler. */
  basHarfler: string;
  /** Türün kısa adı. Etikette gösterilir. */
  turAdi: string | null;
  /** "Siz" ya da "2. seviye" gibi kısa söz. Yönetimde boştur. */
  seviyeEtiketi: string | null;
  kendisi: boolean;
  /** En üstten bu kişinin doğrudan üstüne kadar olan halkalar. Sunucudan gelir. */
  zincir: ZincirHalkasi[];
  /** Bu kişinin kimin altında olduğunu söyleyen cümle. */
  ustMetni: string | null;
}

export function useAgOrtagiEkrani(ortakKodu: string): AgOrtagiEkrani {
  const { t } = useTranslation();
  const sorgu = useAgOrtagiSorgusu(ortakKodu);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;

  const durum = sorgu.error instanceof ApiHatasi ? sorgu.error.durum : null;
  const yetkiYok = durum === 403;
  const bulunamadi = durum === 404;
  const veri = sorgu.data;
  const dugum = veri?.dugum;
  const kendisi = Boolean(dugum && !personel && dugum.ortak_kodu === oturum?.ortakKodu);
  const yer = { tutar: '{{tutar}}' };

  const tutarlar: TutarliCumle[] = [];
  if (dugum && dugum.toplam_hakedis !== null) {
    tutarlar.push({
      kalip: kendisi ? t('ag:liste.toplamSiz', yer) : t('ag:liste.toplam', yer),
      deger: dugum.toplam_hakedis,
    });
  }
  if (dugum && dugum.bu_ay_hakedis !== null) {
    tutarlar.push({
      kalip: kendisi ? t('ag:liste.buAySiz', yer) : t('ag:liste.buAy', yer),
      deger: dugum.bu_ay_hakedis,
    });
  }
  const hakedisGizli = Boolean(
    dugum && (dugum.toplam_hakedis === null || dugum.bu_ay_hakedis === null),
  );

  const aylar: AyCumlesi[] = (veri?.aylar ?? []).map((a) => ({
    ay: a.ay,
    kalip: kendisi
      ? t('ag:ortak.aySiz', { ay: ay(a.ay), ...yer })
      : t('ag:ortak.ay', { ay: ay(a.ay), ...yer }),
    deger: a.hakedis,
  }));
  let aylarMetni: string | null = null;
  if (dugum && aylar.length === 0) {
    aylarMetni = hakedisGizli ? t('ag:ortak.gizli') : t('ag:ortak.aylarYok');
  }

  let seviyeMetni: string | null = null;
  if (dugum && !personel) {
    seviyeMetni = kendisi ? t('ag:ortak.kendisi') : t('ag:ortak.seviye', { seviye: dugum.seviye });
  }

  let musteriMetni: string | null = null;
  if (dugum) {
    if (dugum.musteri_sayisi === null || veri?.musteriler === null) {
      musteriMetni = t('ag:ortak.gizli');
    } else if (dugum.musteri_sayisi === 0) {
      musteriMetni = kendisi ? t('ag:liste.musteriYokSiz') : t('ag:liste.musteriYok');
    } else {
      const adet = { sayi: sayi(dugum.musteri_sayisi) };
      musteriMetni = kendisi ? t('ag:liste.musteriSiz', adet) : t('ag:liste.musteri', adet);
    }
  }

  const zincir: ZincirHalkasi[] = (veri?.ust_zincir ?? []).map((h) => ({
    kod: h.ortak_kodu,
    ad: h.kendisi ? t('ag:liste.siz') : h.ad,
    basHarfler: basHarfleri(h.ad),
    kendisi: h.kendisi,
  }));
  const dogrudanUst = veri?.ust_zincir.at(-1) ?? null;
  let ustMetni: string | null = null;
  if (dugum && !kendisi) {
    if (!dogrudanUst) ustMetni = t('ag:agac.enUstte');
    else if (dogrudanUst.kendisi) ustMetni = t('ag:agac.sizinAltinizda');
    else ustMetni = t('ag:agac.altinda', { ad: dogrudanUst.ad });
  }

  const veriZamani =
    sorgu.dataUpdatedAt > 0 ? new Date(sorgu.dataUpdatedAt).toISOString() : undefined;
  const aiBaglamlari = dugum
    ? agAiBaglamlari(
        dugum,
        kendisi ? t('ag:ai.konuSiz') : t('ag:ai.konu', { ad: dugum.ad }),
        veriZamani,
        kendisi ? t('ag:ai.aylarKonusuSiz') : t('ag:ai.aylarKonusu', { ad: dugum.ad }),
      )
    : {};

  return {
    ...aiBaglamlari,
    basHarfler: dugum ? basHarfleri(dugum.ad) : '',
    turAdi: dugum?.tur_adi ?? null,
    seviyeEtiketi:
      dugum && !personel
        ? kendisi
          ? t('ag:liste.siz')
          : t('ag:liste.seviye', { seviye: dugum.seviye })
        : null,
    kendisi,
    zincir,
    ustMetni,
    yukleniyor: sorgu.isPending || oturumYukleniyor,
    hata: sorgu.isError && !yetkiYok && !bulunamadi,
    yetkiYok,
    bulunamadi,
    tekrarDene: () => void sorgu.refetch(),
    ad: dugum?.ad ?? null,
    turMetni: dugum ? t('ag:ortak.tur', { tur: dugum.tur_adi }) : null,
    seviyeMetni,
    tutarlar,
    tutarGizliMetni: hakedisGizli ? t('ag:ortak.gizliHakedis') : null,
    aylar,
    aylarMetni,
    musterilerBasligi: kendisi ? t('ag:ortak.musterilerBaslikSiz') : t('ag:ortak.musterilerBaslik'),
    musteriMetni,
    musteriler: veri?.musteriler ?? [],
  };
}
