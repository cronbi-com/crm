/**
 * Görüşme sonucunun ViewModel kancası.
 *
 * Temsilci telefonu kapatınca durumu, notu ve sonraki takip gününü tek alanda yazar.
 * Hepsi tek istekle kaydedilir. Yalnız not yazıldıysa da kayıt beklenir, olmazsa yazı alanda kalır.
 */
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { adayDurumMetni } from '../ortak/model';
import { takipGunleri } from '../saha/gunler';
import { useGorusmeSonucuYaz, type Aday } from '../sorgular';
import type { AdayModeli } from './useAday';
import { useDurumSecici } from './useDurumSecici';

export const GORUSME_SECIMLERI = ['yok', 'arama', 'eposta', 'toplanti', 'ziyaret'] as const;
export type GorusmeSecimi = (typeof GORUSME_SECIMLERI)[number];

/** Kaydın sonucu. Sayfa buna göre odağı taşır ya da sıradaki adaya geçer. */
export interface KayitSonucu {
  durumDegisti: boolean;
  /** Kaydedilen aday. */
  aday: Aday;
}

/** Bu durumları müşteriyle konuşan kişi seçer. Görüşme türü önce "telefonla" gelir. */
const KONUSULAN_DURUMLAR = new Set(['gorusuldu', 'tekrar-aranacak', 'aramayin']);

interface Taslak {
  takip: string | undefined;
  /** Kişinin seçtiği tür. Boşsa tür seçilen durumdan bulunur. */
  tur: GorusmeSecimi | null;
  /** Kişinin bitti dediği görevin kodu. Görev değişince işaret yeni göreve geçmez. */
  bitenGorev: string | null;
}
const BOS: Taslak = { takip: undefined, tur: null, bitenGorev: null };

export function useGorusmeSonucu(
  aday: Aday,
  {
    personel,
    gorevler,
    notIslemi,
    takipOnerileri,
    guncelSurum,
    kayit,
  }: Pick<
    AdayModeli,
    'personel' | 'gorevler' | 'notIslemi' | 'takipOnerileri' | 'guncelSurum' | 'kayit'
  >,
  /** Kullanıcı sonuç yazamıyorsa yanlıştır. O zaman durum listesi istenmez. */
  etkin = true,
) {
  const { t } = useTranslation();
  const durum = useDurumSecici(aday, personel, etkin);
  const kaydetme = useGorusmeSonucuYaz();
  // Aynı çizimde gelen ikinci basış `isPending` değerini eski görür. Ref o basışı da durdurur.
  const suren = useRef(false);
  const [taslak, setTaslak] = useState<Taslak>(BOS);
  /** Kaydedilecek ya da devam edilecek bir şey yoksa kişiye ne eksik, söylenir. */
  const [eksik, setEksik] = useState<'sonuc' | 'hepsi' | null>(null);

  const suruyor = aday.durum !== 'kayip' && aday.durum !== 'donustu' && aday.arama !== 'aramayin';
  const sorular = durum.secilen?.sorular ?? [];
  // Durum günü kendi soruyorsa ya da kaydı kapatıyorsa ayrıca takip günü sorulmaz.
  const takipAcik =
    !sorular.some((s) => s.alan === 'tarih') &&
    !durum.secilen?.kapatir &&
    (suruyor || durum.secim !== null);
  // "Açmadı" seçilince sonraki iş günü hazır gelir. Temsilcinin seçtiği gün önce gelir.
  const onerilenGun = (kod: string) => takipOnerileri?.durumlar.find((x) => x.durum === kod)?.tarih;
  const onerilen = durum.secilen ? onerilenGun(durum.secilen.kod) : undefined;
  const elleGun = takipAcik ? taslak.takip : undefined;
  const takipGunu = takipAcik ? (elleGun ?? onerilen) : undefined;
  // Bugünü ve sonraki iş gününü sunucu verir. Öneri gelmediyse hazır gün çizilmez.
  const bugun = onerilenGun('gelmedi');
  const sonrakiIsGunu = onerilenGun('acmadi');
  /** Kişi bir şey seçti ya da yazdı mı? Ana düğme ve ek alanlar buna bağlıdır. */
  const girisVar = durum.secim !== null || notIslemi.taslak.trim() !== '' || elleGun !== undefined;
  const konusuldu =
    durum.secim !== null &&
    (durum.secim.grup === 'ilgi' || KONUSULAN_DURUMLAR.has(durum.secim.durum));
  // Gizli alanın değeri kayda gitmez.
  const tur = girisVar ? (taslak.tur ?? (konusuldu ? 'arama' : 'yok')) : 'yok';
  // Günü gelen ilk açık görev. Temsilci çoğu zaman bu görev için aramıştır.
  const gorev = gorevler.find((g) => g.durum === 'acik' && g.zaman !== 'sonra') ?? null;

  const gorevBitti = girisVar && gorev !== null && taslak.bitenGorev === gorev.kod;

  /**
   * Kişinin her değişikliği buradan geçer. Kayıt sürerken hiçbir değişiklik alınmaz.
   * Böylece bekleyen istek sıfırlanmaz ve aynı not ikinci kez yazılmaz.
   */
  function degistir(yeni: Partial<Taslak>, sonra?: () => void) {
    if (suren.current) return;
    setTaslak((eski) => ({ ...eski, ...yeni }));
    setEksik(null);
    kayit.birak();
    sonra?.();
  }

  /**
   * `bitince` kaydın hâli yazıldıktan sonra çalışır. `olmayinca` kayıt reddedilince çalışır. Sonucun kendisi düzeltilecekse `true` alır.
   */
  function kaydet(
    bitince: (sonuc: KayitSonucu) => void,
    olmayinca?: (sonucDuzeltilir: boolean) => void,
  ) {
    if (suren.current) return;
    const not = notIslemi.taslak.trim();
    const takip = takipGunu;
    const { secim } = durum;
    if (!secim && !not && !takip && tur === 'yok') {
      kayit.birak();
      setEksik('hepsi');
      return;
    }
    setEksik(null);
    suren.current = true;
    const istek = kaydetme.mutateAsync(
      {
        kod: aday.kod,
        ...secim,
        ...(secim ? { surum: guncelSurum(secim.surum) } : {}),
        ...(not ? { not } : {}),
        ...(takip ? { takip_tarihi: takip } : {}),
        ...(tur === 'yok' ? {} : { gorusme_turu: tur }),
        ...(gorevBitti && gorev ? { tamamlanan_gorev: gorev.kod } : {}),
      },
      {
        onSuccess: () => {
          durum.sifirla();
          setTaslak(BOS);
          notIslemi.taslakDegistir('');
        },
        onError: (h) => {
          // Seçilen saat bu sırada doldu. Kullanıcı yenilenen listeden başka saat seçer.
          const saatDoldu = h instanceof ApiHatasi && h.kod === 'saat-dolu';
          if (saatDoldu) durum.cevapla({ saat: undefined });
          // Başkası kaydı değiştirdi. Not ve gün kalır, durum güncel hâline bakılarak yeniden seçilir.
          const eskidi = secim !== null && h instanceof ApiHatasi && h.kod === 'surum-eski';
          if (eskidi) durum.eskidi();
          const cevapsiz = sorular.some((s) => !secim?.cevaplar[s.alan]);
          olmayinca?.(saatDoldu || eskidi || cevapsiz);
        },
        onSettled: () => {
          suren.current = false;
        },
      },
    );
    kayit
      .izle(istek, {
        suruyor: t('crm:gorusmeSonucu.kaydediliyor'),
        oldu: (yeni) =>
          secim
            ? t('crm:aday.durumDegisti', { durum: adayDurumMetni(t, yeni.aday) })
            : t('crm:gorusmeSonucu.kaydedildi'),
        olmadi: secim ? t('crm:gorusmeSonucu.olmadi') : t('crm:gorusmeSonucu.yazilanOlmadi'),
        yazi: true,
      })
      .then(
        (yeni) => bitince({ durumDegisti: secim !== null, aday: yeni.aday }),
        () => undefined,
      );
  }

  return {
    durum: {
      ...durum,
      grupAc: (kod: Parameters<typeof durum.grupAc>[0]) => degistir({}, () => durum.grupAc(kod)),
      durumSec: (kod: string) => degistir({}, () => durum.durumSec(kod)),
      cevapla: (yeni: Parameters<typeof durum.cevapla>[0]) =>
        degistir({}, () => durum.cevapla(yeni)),
    },
    not: notIslemi.taslak,
    notYaz: (not: string) => degistir({}, () => notIslemi.taslakDegistir(not)),
    takipAcik,
    takip: takipGunu,
    takipYaz: (takip: string | undefined) => degistir({ takip }),
    hazirGunler: bugun && sonrakiIsGunu ? takipGunleri(bugun, sonrakiIsGunu) : [],
    /** Hazır güne yeniden basınca elle yapılan seçim kalkar. Sistemin önerdiği gün kalır. */
    hazirGunSec: (gun: string) => {
      if (gun === takipGunu && elleGun === undefined) return;
      degistir({ takip: gun === elleGun ? undefined : gun });
    },
    girisVar,
    /** Takip gününü kişi kendisi mi seçti? Önerilen gün seçim sayılmaz. */
    takipSecildi: elleGun !== undefined,
    /** Müşteriyle konuşulmayan arama sonucu seçildi. Çoğu zaman yazacak not yoktur. */
    konusulmadi: durum.secim?.grup === 'arama' && !konusuldu,
    /** Kişi sonuç seçmeden devam etmek istedi. Eksik olan söylenir. */
    sonucIste: () => degistir({}, () => setEksik('sonuc')),
    tur: tur as GorusmeSecimi,
    turSec: (secilen: GorusmeSecimi) => degistir({ tur: secilen }),
    /** Bu görüşmeyle bitebilecek görev. Yoksa boştur. */
    gorev,
    gorevBitti,
    gorevSec: (bitti: boolean) => degistir({ bitenGorev: bitti && gorev ? gorev.kod : null }),
    kaydet,
    bekliyor: kaydetme.isPending,
    /** Kaydın sonucu ve hatası. Kişi hangi adımda olursa olsun görür. */
    kayitDurumu: {
      sonuc: kayit.sonuc ?? notIslemi.sonuc,
      hata: kayit.hata ?? notIslemi.hata,
    },
    /** Kaydedilecek hiçbir şey yazılmadı. */
    eksik: eksik === 'hepsi' ? t('crm:gorusmeSonucu.eksik') : null,
    /** Sonuç seçilmeden devam edilmek istendi. Yalnız sonuç adımında yazar. */
    sonucEksik: eksik === 'sonuc' ? t('crm:gorusmeSonucu.eksikSonuc') : null,
  };
}

export type GorusmeSonucuModeli = ReturnType<typeof useGorusmeSonucu>;
