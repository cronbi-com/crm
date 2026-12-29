/**
 * "Destek talebi" sayfasının ViewModel kancası.
 *
 * Kullanıcı müşteriye yanıt ya da iç not yazar, durumu, önceliği ve sorumluyu değiştirir.
 * Hangi geçişin yapılabildiğini, kimin atanabildiğini ve yanıt yazılıp yazılamadığını sunucu söyler.
 * Yanıt kutusunun durumu `useYanit` kancasındadır.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { kayitAdresi } from '../ortak/GorevListesi';
import { gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useTalepGuncelle,
  useTalepSorgusu,
  useTalepUstlen,
  type FormVerisi,
  type KayitTuru,
  type Talep,
  type TalepDurumu,
  type TalepMesaji,
} from '../sorgular';
import { talepKarti, zamanCumlesi } from './model';
import { useYanit } from './useYanit';

const SORUMLU_YOK = 'yok';

export function useTalep(kod: string) {
  const { t } = useTranslation();
  const gecerli = gecerliKodMu(kod);
  const sorgu = useTalepSorgusu(gecerli ? kod : '');
  const guncelleme = useTalepGuncelle();
  const ustlenme = useTalepUstlen(kod);
  const veri = sorgu.data;
  const [ustlenmeSonucu, setUstlenmeSonucu] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const talep = veri?.talep;

  const [duzenlemeSonucu, setDuzenlemeSonucu] = useState<string | null>(null);

  function basla() {
    setDuzenlemeSonucu(null);
    setSonuc(null);
    setHata(null);
  }
  const basarisiz = (h: unknown) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
  const yanit = useYanit(kod, veri, { basla, sonuc: setSonuc, hata: basarisiz });

  function degistir(istek: { durum?: TalepDurumu }, basari: (yeni: Talep) => string) {
    if (!talep || guncelleme.isPending) return;
    basla();
    guncelleme.mutate(
      { kod: talep.kod, istek: { ...istek, surum: talep.surum } },
      { onSuccess: (yeni) => setSonuc(basari(yeni.talep)), onError: basarisiz },
    );
  }

  /**
   * Formdaki bilgileri ve sorumluyu tek istekte kaydeder. Hata olursa pencere açık kalır ve nedeni yazar.
   * Kullanıcı sorumluya dokunmadıysa istek sorumluyu taşımaz. Yoksa başkasının seçimi geri dönerdi.
   */
  async function duzenle(
    alanlar: FormVerisi,
    sorumlu: string | null,
    surum: string,
  ): Promise<void> {
    if (!talep) throw new Error('Talep yok.');
    basla();
    setUstlenmeSonucu(null);
    // Tür istekte hep yazar, boşsa `null` gider ve sunucu türü kaldırır. Anahtar yoksa tür yerinde kalır.
    // Kapatılmış tür formda görünmez. Kullanıcı görmediği türü silmesin diye o zaman anahtar gitmez.
    const { tur, ...oteki } = alanlar;
    const gizliTur = !tur && talep.tur_adi !== null && !veri?.form_degerleri?.tur;
    await guncelleme.mutateAsync({
      kod: talep.kod,
      istek: {
        alanlar: gizliTur ? oteki : { ...oteki, tur: tur || null },
        ...(sorumlu === null ? {} : { sorumlu_kodu: sorumlu === SORUMLU_YOK ? null : sorumlu }),
        surum,
      },
    });
    setDuzenlemeSonucu(t('crm:destek.talep.duzenlendi'));
  }

  /** Geçiş düğmesinin metni. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function gecisEtiketi(durum: TalepDurumu): string {
    switch (durum) {
      case 'acik':
        return t('crm:destek.talep.gecis.acik');
      case 'beklemede':
        return t('crm:destek.talep.gecis.beklemede');
      case 'cozuldu':
        return t('crm:destek.talep.gecis.cozuldu');
      case 'kapali':
        return t('crm:destek.talep.gecis.kapali');
      case 'yanitlandi':
        return '';
    }
  }

  /** Çözüldü ile kapandı farkı ve sıradaki adım. Cümle talebin şimdiki durumuna göredir. */
  function durumAciklamasi(): string {
    switch (talep?.durum) {
      case 'cozuldu':
        return t('crm:destek.talep.fark.cozuldu');
      case 'kapali':
        return t('crm:destek.talep.fark.kapali');
      default:
        return t('crm:destek.talep.fark.acik');
    }
  }

  function akisBasligi(mesaj: TalepMesaji): string {
    switch (mesaj.tur) {
      case 'musteri':
        return t('crm:destek.talep.musteri', { ad: mesaj.yazan_adi });
      case 'yanit':
        return mesaj.siz ? t('crm:destek.talep.siz') : mesaj.yazan_adi;
      case 'ic-not':
        return mesaj.siz
          ? t('crm:destek.talep.icNotSiz')
          : t('crm:destek.talep.icNot', { ad: mesaj.yazan_adi });
      case 'olay':
        return t('crm:destek.talep.olay');
    }
  }

  function bagMetni(tur: KayitTuru): string {
    switch (tur) {
      case 'kisi':
        return t('crm:destek.talep.bag.kisi');
      case 'kurum':
        return t('crm:destek.talep.bag.kurum', { ad: talep?.kurum_adi ?? '' });
      case 'firsat':
        return t('crm:destek.talep.bag.firsat');
      case 'aday':
        return t('crm:destek.talep.bag.aday');
      case 'talep':
        // Talep başka bir talebe bağlanmaz. Bu dal yalnız tür denetimi içindir.
        return '';
    }
  }

  const bagKodlari: [KayitTuru, string | null | undefined][] = [
    ['kisi', talep?.kisi_kodu],
    ['kurum', talep?.kurum_kodu],
    ['firsat', talep?.firsat_kodu],
    ['aday', talep?.aday_kodu],
  ];

  return {
    durum: sayfaDurumu(gecerli, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    talep: talep ? talepKarti(t, talep) : null,
    bilgiler: talep
      ? [
          { etiket: t('crm:destek.talep.kategori'), deger: talep.kategori_adi },
          { etiket: t('crm:destek.talep.oncelikAlani'), deger: talep.oncelik_adi },
          { etiket: t('crm:destek.talep.tur'), deger: talep.tur_adi ?? t('crm:destek.talep.yok') },
          {
            etiket: t('crm:destek.talep.eposta'),
            deger: talep.musteri_eposta ?? t('crm:destek.talep.yok'),
          },
          { etiket: t('crm:destek.talep.acilis'), deger: zamanCumlesi(t, talep.acilis_zamani) },
          // Çözüm süresinin bittiği anı sunucu hesaplar. Çözülen talepte bu satır yoktur.
          ...(talep.cozum_bitis_zamani
            ? [
                {
                  etiket: t('crm:destek.talep.cozumBitisi'),
                  deger: zamanCumlesi(t, talep.cozum_bitis_zamani),
                },
              ]
            : []),
        ]
      : [],
    akis: (veri?.akis ?? []).map((mesaj) => ({
      kod: mesaj.kod,
      tur: mesaj.tur,
      siz: mesaj.siz,
      baslik: akisBasligi(mesaj),
      zamanCumlesi: zamanCumlesi(t, mesaj.zaman),
      metin: mesaj.metin,
      eklerCumlesi:
        mesaj.ekler.length > 0
          ? t('crm:destek.talep.ekler', {
              count: mesaj.ekler.length,
              adlar: mesaj.ekler.join(', '),
            })
          : null,
      /** Yanıtın e-postasının gerçek sonucu. Öteki satırlarda boştur. */
      gonderim: mesaj.gonderim,
    })),
    gecisler: (veri?.sonraki_durumlar ?? []).map((durum) => ({
      kod: durum,
      etiket: gecisEtiketi(durum),
    })),
    durumAciklamasi: durumAciklamasi(),
    durumDegistir: (durum: TalepDurumu) =>
      degistir({ durum }, (yeni) => t('crm:destek.talep.durumDegisti', { durum: yeni.durum_adi })),
    duzenle,
    /** Düzenleme formunun ilk değerleri. Sunucu hazırlar. */
    duzenlemeDegerleri: veri?.form_degerleri,
    surum: talep?.surum ?? '',
    duzenlemeSonucu,
    duzenlemeBasla: () => setDuzenlemeSonucu(null),
    /** Atanabilecek kişiler. Kullanıcı atama yapamıyorsa liste boştur. */
    sorumluSecenekleri:
      veri && veri.sorumlular.length > 0
        ? [
            { value: SORUMLU_YOK, label: t('crm:destek.talep.sorumluYok') },
            ...veri.sorumlular.map((s) => ({ value: s.kod, label: s.ad })),
          ]
        : [],
    seciliSorumlu: talep?.sorumlu_kodu ?? SORUMLU_YOK,
    degisiyor: guncelleme.isPending,
    yanitlanabilir: veri?.yanitlanabilir ?? false,
    /** "Yanıt yazın" bölümü: iki sekme, dosyalar ve gönderme. */
    yanit,
    ustlenilebilir: veri?.ustlenilebilir ?? false,
    ustleniliyor: ustlenme.isPending,
    ustlenmeSonucu,
    ustlenmeHatasi: ustlenme.isError
      ? (hataMesaji(ustlenme.error) ?? t('crm:durum.islemHatasi'))
      : null,
    ustlen: async () => {
      if (ustlenme.isPending) return;
      setUstlenmeSonucu(null);
      try {
        await ustlenme.mutateAsync();
        setUstlenmeSonucu(t('crm:destek.talep.ustlenildi'));
      } catch {
        // Hata cümlesi `ustlenmeHatasi` alanındadır. Başkası aldıysa talep yeniden okunur.
      }
    },
    baglar: bagKodlari.flatMap(([tur, bagKodu]) =>
      bagKodu ? [{ tur, adres: kayitAdresi(tur, bagKodu), metin: bagMetni(tur) }] : [],
    ),
    sonuc,
    hata,
  };
}

export type TalepModeli = ReturnType<typeof useTalep>;
