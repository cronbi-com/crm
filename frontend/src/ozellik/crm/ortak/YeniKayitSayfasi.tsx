import { useNavigate } from '@tanstack/react-router';
import { BenzerKayitlar } from '../adaylar/BenzerKayitlar';
import { useBenzerOnayi } from '../adaylar/useBenzerOnayi';
import type { FormVerisi } from '../sorgular';
import { FormSayfasi, type FormSayfasiOzellikleri } from './FormSayfasi';

export interface YeniKayitSayfasiOzellikleri extends Pick<
  FormSayfasiOzellikleri,
  'baslik' | 'soru' | 'geri' | 'gonderEtiketi'
> {
  /** Eklenen kaydın türü. Formun adı da budur. */
  tur: 'kisi' | 'kurum';
  /** Benzer kayıt uyarısının açıklaması. */
  benzerAciklama: string;
  /** Benzer kayıt varken yine de ekleyen düğmenin adı. */
  yineDeEkle: string;
  /** Kaydı ekler ve yeni kaydın adresini döner. */
  ekle: (istek: { alanlar: FormVerisi; mukerrer_onayi: boolean }) => Promise<string>;
}

/**
 * Benzer kayıt soran yeni kişi ve yeni kurum sayfası. Form sunucunun şemasından çizilir.
 * Benzer kayıt varsa kayıt eklenmez ve benzerleri listelenir.
 * Kullanıcı kayıtlara bakar. İsterse bilgileri var olan kayda işler ya da yine de ekler. Yazdıkları kaybolmaz.
 * Form değişirse onay kalkar ve son bilgiler yeniden denetlenir.
 */
export function YeniKayitSayfasi({
  tur,
  benzerAciklama,
  yineDeEkle,
  ekle,
  ...form
}: YeniKayitSayfasiOzellikleri) {
  const gezin = useNavigate();
  const onay = useBenzerOnayi({ tur });

  async function kaydet(alanlar: FormVerisi, mukerrer_onayi: boolean) {
    await gezin({ to: await ekle({ alanlar, mukerrer_onayi }) });
  }

  return (
    <FormSayfasi
      {...form}
      form={tur}
      gonder={(alanlar) => onay.denetleyipKaydet(alanlar, kaydet)}
      onDegis={onay.formDegisti}
      mesgul={onay.bekliyor}
    >
      <BenzerKayitlar onay={onay} aciklama={benzerAciklama} eylem={yineDeEkle} />
    </FormSayfasi>
  );
}
