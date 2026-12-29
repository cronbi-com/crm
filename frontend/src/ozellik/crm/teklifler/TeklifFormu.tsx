import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from '../ortak/crm.module.css';
import { FormSayfasi } from '../ortak/FormSayfasi';
import { Bolum } from '../ortak/parcalar';
import type { FormVerisi } from '../sorgular';
import { hesapAciklamalari } from './hesapAciklamasi';
import { FiyatsizUyarisi } from './Paketler';
import { TeklifHesabi } from './TeklifHesabi';
import { TeklifToplami } from './TeklifToplami';
import type { TeklifHesabiModeli } from './useTeklifHesabi';

export interface TeklifFormuOzellikleri {
  baslik: string;
  soru: string;
  /** Teklifin müşterisi ve fırsatı. Başlığın altında yazar. */
  kurumAdi: string | null;
  firsatAdi: string;
  geri: { adres: string; metin: string };
  model: TeklifHesabiModeli & {
    baslangic?: FormVerisi;
    /** Artınca form yeni ilk değerlerle baştan kurulur. */
    formSirasi?: number;
    kaydet: (alanlar: FormVerisi) => Promise<void>;
  };
  gonderEtiketi: string;
  /** Formun üstünde duran bilgi. */
  bilgi?: ReactNode;
}

/** Teklif formu, canlı hesap ve en sonda kaydetme düğmesi. Toplam düğmeden önce okunur. Yeni teklif, düzenleme ve kopyalama bu formu kullanır. */
export function TeklifFormu({
  baslik,
  soru,
  kurumAdi,
  firsatAdi,
  geri,
  model,
  gonderEtiketi,
  bilgi,
}: TeklifFormuOzellikleri) {
  const { t } = useTranslation();
  return (
    <FormSayfasi
      baslik={baslik}
      soru={`${soru} ${
        kurumAdi
          ? t('crm:teklif.kime', { kurum: kurumAdi, firsat: firsatAdi })
          : t('crm:teklif.kimeKurumsuz', { firsat: firsatAdi })
      }`}
      geri={geri}
      form="teklif"
      baslangic={model.baslangic}
      formSirasi={model.formSirasi}
      gonderEtiketi={gonderEtiketi}
      gonder={model.kaydet}
      onDegis={model.degis}
      bilgi={bilgi}
      gonderOncesi={<TeklifToplami hesap={model.hesap} />}
    >
      <Bolum baslik={t('crm:teklif.onizlemeBasligi')}>
        {/* Ekran okuyucu yalnız toplam cümlesini duyar. Tablo her tuşta yeniden okunmaz. */}
        <p role="status" className={stiller.cumle}>
          {model.toplamCumlesi ?? (model.hesapHatasi ? '' : t('crm:teklif.onizlemeBos'))}
        </p>
        {model.hesapHatasi ? <UyariKutusu>{model.hesapHatasi}</UyariKutusu> : null}
        {model.hesap ? <FiyatsizUyarisi hesap={model.hesap} kayit="form" /> : null}
        {model.hesap ? <TeklifHesabi hesap={model.hesap} /> : null}
        {hesapAciklamalari(t, ORNEK_VERI_ETKIN).map((cumle) => (
          <p key={cumle} className={stiller.ikincilCumle}>
            {cumle}
          </p>
        ))}
      </Bolum>
    </FormSayfasi>
  );
}
