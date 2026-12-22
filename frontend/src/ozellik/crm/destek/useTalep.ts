/**
 * "Destek talebi" sayfasının ViewModel kancası.
 *
 * Kullanıcı müşteriye yanıt ya da iç not yazar, durumu, önceliği ve sorumluyu değiştirir.
 * Hangi geçişin yapılabildiğini, kimin atanabildiğini ve yanıt yazılıp yazılamadığını sunucu söyler.
 * Hazır yanıtın yer tutucularını da sunucu doldurur.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { kayitAdresi } from '../ortak/GorevListesi';
import { gecerliKodMu, hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  hazirYanitDoldur,
  useHazirYanitlarSorgusu,
  useTalepGuncelle,
  useTalepSorgusu,
  useTalepYanitla,
  type FormVerisi,
  type KayitTuru,
  type Talep,
  type TalepDurumu,
  type TalepMesaji,
} from '../sorgular';
import { oncelikAdi, ONCELIKLER, talepKarti, zamanCumlesi } from './model';

const SORUMLU_YOK = 'yok';

export function useTalep(kod: string) {
  const { t } = useTranslation();
  const gecerli = gecerliKodMu(kod);
  const sorgu = useTalepSorgusu(gecerli ? kod : '');
  const guncelleme = useTalepGuncelle();
  const yanitlama = useTalepYanitla(kod);
  const veri = sorgu.data;
  const hazirSorgusu = useHazirYanitlarSorgusu(veri?.yanitlanabilir === true);
  const [yanit, setYanit] = useState<{ anahtar: number; baslangic: FormVerisi }>({
    anahtar: 0,
    baslangic: {},
  });
  const [yanitTuru, setYanitTuru] = useState<unknown>(undefined);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const talep = veri?.talep;

  function basla() {
    setSonuc(null);
    setHata(null);
  }
  const basarisiz = (h: unknown) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));

  /** Formu yeni ilk değerle yeniden kurar. Seçili tür korunur. */
  function yanitiKur(metin?: string) {
    setYanit((onceki) => ({
      anahtar: onceki.anahtar + 1,
      baslangic: {
        ...(yanitTuru === undefined ? {} : { tur: yanitTuru }),
        ...(metin === undefined ? {} : { metin }),
      },
    }));
  }

  function degistir(
    istek: { durum?: TalepDurumu; oncelik?: Talep['oncelik']; sorumlu_kodu?: string | null },
    basari: (yeni: Talep) => string,
  ) {
    if (!talep || guncelleme.isPending) return;
    basla();
    guncelleme.mutate(
      { kod: talep.kod, istek: { ...istek, surum: talep.surum } },
      { onSuccess: (yeni) => setSonuc(basari(yeni.talep)), onError: basarisiz },
    );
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
    })),
    gecisler: (veri?.sonraki_durumlar ?? []).map((durum) => ({
      kod: durum,
      etiket: gecisEtiketi(durum),
    })),
    durumDegistir: (durum: TalepDurumu) =>
      degistir({ durum }, (yeni) => t('crm:destek.talep.durumDegisti', { durum: yeni.durum_adi })),
    oncelikSecenekleri: ONCELIKLER.map((oncelik) => ({
      value: oncelik,
      label: oncelikAdi(t, oncelik),
    })),
    oncelikDegistir: (deger: string) => {
      const oncelik = ONCELIKLER.find((o) => o === deger);
      if (oncelik && oncelik !== talep?.oncelik) {
        degistir({ oncelik }, () => t('crm:destek.talep.oncelikDegisti'));
      }
    },
    /** Atanabilecek kişiler. Kullanıcı atama yapamıyorsa liste boştur. */
    sorumluSecenekleri:
      veri && veri.sorumlular.length > 0
        ? [
            { value: SORUMLU_YOK, label: t('crm:destek.talep.sorumluYok') },
            ...veri.sorumlular.map((s) => ({ value: s.kod, label: s.ad })),
          ]
        : [],
    seciliSorumlu: talep?.sorumlu_kodu ?? SORUMLU_YOK,
    sorumluDegistir: (deger: string) =>
      degistir({ sorumlu_kodu: deger === SORUMLU_YOK ? null : deger }, () =>
        t('crm:destek.talep.sorumluDegisti'),
      ),
    degisiyor: guncelleme.isPending,
    yanitlanabilir: veri?.yanitlanabilir ?? false,
    /** Yanıt formunun anahtarı ve ilk değeri. Anahtar değişince form yeniden kurulur. */
    yanitAnahtari: yanit.anahtar,
    yanitBaslangici: yanit.baslangic,
    yanitDegis: (alanlar: FormVerisi) => setYanitTuru(alanlar.tur),
    yanitGonder: async (alanlar: FormVerisi) => {
      if (yanitlama.isPending) return;
      basla();
      try {
        const tur = alanlar.tur === 'ic-not' ? 'ic-not' : 'yanit';
        await yanitlama.mutateAsync({ tur, metin: String(alanlar.metin ?? '') });
        setSonuc(
          tur === 'yanit' ? t('crm:destek.talep.yanitGitti') : t('crm:destek.talep.notEklendi'),
        );
        yanitiKur();
      } catch (h) {
        basarisiz(h);
      }
    },
    yanitGidiyor: yanitlama.isPending,
    hazirYanitlar: (hazirSorgusu.data ?? []).map((y) => ({ value: y.kod, label: y.baslik })),
    hazirYanitSec: async (hazirKod: string) => {
      if (!talep) return;
      basla();
      try {
        yanitiKur(await hazirYanitDoldur(hazirKod, talep.kod));
        setSonuc(t('crm:destek.talep.hazirYanitDoldu'));
      } catch (h) {
        basarisiz(h);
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
