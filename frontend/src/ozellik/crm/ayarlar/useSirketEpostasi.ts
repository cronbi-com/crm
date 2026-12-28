/**
 * "Şirket e-postanız" ve "Ortak e-posta" bölümlerinin ViewModel kancası.
 *
 * Kullanıcı yalnız adresini ve parolasını yazar. Posta sunucusunu yönetici seçer, ekran onu bilmez.
 * Durum cümlesini ve hata cümlesini sunucu yazar. Bu kanca parolayı saklamaz.
 * Ortak kutunun satırı yalnız ayarları yönetebilen kullanıcıya gelir.
 */
import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sorguAnahtari } from '@/baglanti/api';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { useIzinler } from '../ortak/useIzinler';
import {
  usePostaKutulariSorgusu,
  usePostaKutusuIsi,
  type PostaKutusuIsi,
  type PostaKutusuTuru,
} from '../sorgular';
import { BEKLEME_SINIRI, DURUM_ETIKETI, durumAdi, SORMA_ARALIGI } from './baglantiModeli';

/** İşin sonucu yalnız işin yapıldığı kutunun altında görünür. */
interface Bildirim {
  tur: PostaKutusuTuru;
  sonuc: string | null;
  hata: string | null;
}

function kutuMetni(t: TFunction, tur: PostaKutusuTuru) {
  return tur === 'ortak'
    ? {
        baslik: t('crm:sirketEpostasi.ortak.baslik'),
        ne: t('crm:sirketEpostasi.ortak.ne'),
        gizlilik: t('crm:sirketEpostasi.ortak.gizlilik'),
      }
    : {
        baslik: t('crm:sirketEpostasi.kisisel.baslik'),
        ne: t('crm:sirketEpostasi.kisisel.ne'),
        gizlilik: t('crm:sirketEpostasi.kisisel.gizlilik'),
      };
}

export function useSirketEpostasi() {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const { ayarYonetebilir } = useIzinler();
  /** Süren denetim. Son okuma zamanı değişince iş bitmiştir. */
  const [suren, setSuren] = useState<{ tur: PostaKutusuTuru; onceki: string | null } | null>(null);
  const [sorulan, setSorulan] = useState<PostaKutusuTuru | null>(null);
  const [bildirim, setBildirim] = useState<Bildirim | null>(null);
  const sorgu = usePostaKutulariSorgusu(suren ? SORMA_ARALIGI : false);
  const islem = usePostaKutusuIsi();
  const kutular = sorgu.data?.kutular ?? [];

  const surenKutu = suren ? kutular.find((k) => k.tur === suren.tur) : undefined;
  if (
    suren &&
    surenKutu &&
    (surenKutu.durum !== 'bagli' || surenKutu.son_esitleme !== suren.onceki)
  ) {
    setSuren(null);
    // Kutu hata durumuna geçtiyse nedenini kutunun kendi cümlesi yazar.
    if (surenKutu.durum === 'bagli')
      setBildirim({ tur: suren.tur, sonuc: t('crm:sirketEpostasi.denetlendi'), hata: null });
  }

  useEffect(() => {
    if (!suren) return undefined;
    const { tur } = suren;
    const sayac = window.setTimeout(() => {
      setSuren(null);
      setBildirim({ tur, sonuc: null, hata: t('crm:sirketEpostasi.denetimUzadi') });
    }, BEKLEME_SINIRI);
    return () => {
      window.clearTimeout(sayac);
      // Denetim bitti. Kayıtların geçmişi yeni e-postaları okur.
      void istemci.invalidateQueries({ queryKey: sorguAnahtari.crm() });
    };
  }, [suren, istemci, t]);

  async function yap(istek: PostaKutusuIsi, basari: string | null): Promise<boolean> {
    if (islem.isPending) return false;
    const { tur } = istek;
    setBildirim(null);
    try {
      await islem.mutateAsync(istek);
      if (basari) setBildirim({ tur, sonuc: basari, hata: null });
      return true;
    } catch (h) {
      const mesaj = hataMesaji(h) ?? t('crm:durum.islemHatasi');
      // Bağlama denemesinden sonra parola alanı boşalır. Kişi bunu hata cümlesinden öğrenir.
      const hata =
        istek.is === 'bagla' ? `${mesaj} ${t('crm:sirketEpostasi.parolaYeniden')}` : mesaj;
      setBildirim({ tur, sonuc: null, hata });
      return false;
    } finally {
      // Yazılan parola bellekte kalmaz.
      islem.reset();
    }
  }

  const buKutu = (tur: PostaKutusuTuru) =>
    islem.isPending && islem.variables.tur === tur ? islem.variables.is : null;

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Ayar ekranının bağlantısı yalnız o ekranı açabilen kullanıcıya çizilir. */
    ayarYonetebilir,
    alanAdlari: sorgu.data?.alan_adlari ?? [],
    kutular: kutular.map((k) => ({
      tur: k.tur,
      metin: kutuMetni(t, k.tur),
      durum: k.durum,
      durumAdi: durumAdi(t, k.durum),
      etiketDurumu: DURUM_ETIKETI[k.durum],
      // "Bağlı değil" etiketi durumu zaten söyler. Aynı bilgi ikinci kez yazılmaz.
      cumle: k.durum === 'bagli-degil' ? null : k.cumle,
      adres: k.adres,
      esitlemeCumlesi:
        suren?.tur === k.tur ? t('crm:sirketEpostasi.denetleniyor') : k.esitleme_cumlesi,
      /** Bağlı olmayan ya da çalışmayan kutu adres ve parola ister. */
      formVar: k.durum === 'bagli-degil' || k.durum === 'hata',
      /** Formda hazır gelen adres. */
      ilkAdres: k.adres ?? k.onerilen_adres ?? '',
      baglaniyor: buKutu(k.tur) === 'bagla',
      denetleniyor: buKutu(k.tur) === 'esitle' || suren?.tur === k.tur,
      kaldiriliyor: buKutu(k.tur) === 'kaldir',
      soruluyor: sorulan === k.tur,
      sonuc: bildirim?.tur === k.tur ? bildirim.sonuc : null,
      hata: bildirim?.tur === k.tur ? bildirim.hata : null,
    })),
    mesgul: islem.isPending,
    /** Başarıda `true` döner. Ekran parola alanını iki durumda da boşaltır. */
    bagla: (tur: PostaKutusuTuru, adres: string, parola: string) =>
      yap({ is: 'bagla', tur, adres: adres.trim(), parola }, t('crm:sirketEpostasi.baglandi')),
    async denetle(tur: PostaKutusuTuru) {
      const onceki = kutular.find((k) => k.tur === tur)?.son_esitleme ?? null;
      if (await yap({ is: 'esitle', tur }, null)) setSuren({ tur, onceki });
    },
    kaldirmayiSor(tur: PostaKutusuTuru) {
      setBildirim(null);
      setSorulan(tur);
    },
    vazgec: () => setSorulan(null),
    async kaldir() {
      if (sorulan === null) return;
      setSuren(null);
      await yap({ is: 'kaldir', tur: sorulan }, t('crm:sirketEpostasi.kaldirildi'));
      setSorulan(null);
    },
  };
}

export type SirketEpostasiModeli = ReturnType<typeof useSirketEpostasi>;
export type PostaKutusuKarti = SirketEpostasiModeli['kutular'][number];
