import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { useGorevEkle } from '@/uygulama/hooks/useGorevYazma';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { useAramaSorgusu, type FormVerisi, type KayitTuru } from '../sorgular';

interface SecilenKayit {
  tur: Exclude<KayitTuru, 'talep'>;
  kod: string;
  ad: string;
}

/**
 * "Görevlerim" sayfasında yeni görev. Kullanıcı önce kaydı arar ve seçer. Sonra görevi yazar.
 * Kayıtları sunucu arar. Kullanıcı yalnız kendi görebildiği kayıtları bulur.
 * Kullanıcı kaydı değiştirince yazdığı görev silinmez.
 */
export function YeniGorevCekmecesi({
  acik,
  kapat,
  eklendi,
}: {
  acik: boolean;
  kapat: () => void;
  /** Görev eklenince kaydın adıyla çağrılır. */
  eklendi: (kayitAdi: string) => void;
}) {
  const { t } = useTranslation();
  const ekleme = useGorevEkle();
  const [aranan, setAranan] = useState('');
  const [kayit, setKayit] = useState<SecilenKayit | null>(null);
  const turAdlari: Record<Exclude<KayitTuru, 'talep'>, string> = {
    aday: t('crm:arama.tur.aday'),
    firsat: t('crm:arama.tur.firsat'),
    kisi: t('crm:arama.tur.kisi'),
    kurum: t('crm:arama.tur.kurum'),
  };
  const metin = useDeferredValue(aranan.trim());
  const sorgu = useAramaSorgusu(metin);
  // Teklife görev bağlanmaz.
  const sonuclar = sorgu.data?.pages.flatMap((sayfa) => sayfa.sonuclar) ?? [];
  const bulunan = (metin.length >= 2 ? sonuclar : []).flatMap((s) =>
    s.tur === 'teklif' ? [] : [{ tur: s.tur, kod: s.kod, ad: s.ad }],
  );
  const secenekler =
    kayit && !bulunan.some((k) => k.kod === kayit.kod) ? [kayit, ...bulunan] : bulunan;

  function kapatVeSil() {
    kapat();
    setKayit(null);
    setAranan('');
  }

  async function ekle(alanlar: FormVerisi) {
    if (!kayit) return;
    await ekleme.mutateAsync({ kayit_turu: kayit.tur, kayit_kodu: kayit.kod, alanlar });
    eklendi(kayit.ad);
  }

  let bosMetin = t('crm:arama.yok');
  if (metin.length < 2) bosMetin = t('crm:arama.kisa');
  else if (sorgu.isFetching) bosMetin = t('crm:durum.yukleniyor');

  return (
    <FormCekmecesi
      acik={acik}
      kapat={kapatVeSil}
      baslik={t('crm:gorevler.form.yeniBaslik')}
      aciklama={t('crm:gorevler.form.yeniAciklama')}
      form="gorev"
      gonderEtiketi={t('crm:gorevler.form.ekle')}
      gonder={ekle}
      hazir={kayit !== null}
      ustAlan={
        <MarkaliSecim
          etiket={t('crm:gorevler.form.kayit')}
          placeholder={t('crm:gorevler.form.kayitAra')}
          showSearch={{ filterOption: false, searchValue: aranan, onSearch: setAranan }}
          value={kayit?.kod}
          options={secenekler.map((k) => ({
            value: k.kod,
            label: `${k.ad} (${turAdlari[k.tur]})`,
          }))}
          notFoundContent={bosMetin}
          onChange={(kod) => setKayit(secenekler.find((k) => k.kod === kod) ?? null)}
        />
      }
    />
  );
}
