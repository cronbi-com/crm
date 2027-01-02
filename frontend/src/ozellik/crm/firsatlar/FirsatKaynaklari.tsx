/** Fırsat sayfasının "Gerekirse bakın" satırları. Açık adımda duran işlem burada yinelenmez. */
import { useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { adresEtkinMi } from '@/baglanti/kip';
import { FileTextIcon, IdentificationCardIcon, WrenchIcon } from '@/tasarim/simge';
import { KaynakAkordeonu, type Kaynak } from '../ortak/adimli/KaynakAkordeonu';
import { useOrtakKaynaklar } from '../ortak/adimli/useOrtakKaynaklar';
import { KayitIslemleri, type EkIslem } from '../ortak/KayitIslemleri';
import type { Firsat } from '../sorgular';
import { Teklifler } from '../teklifler/Teklifler';
import { FirsatBilgileri } from './FirsatBilgileri';
import type { FirsatModeli } from './useFirsat';

export function FirsatKaynaklari({
  firsat,
  model,
  temsilciGoster,
  teklifAdimiVar,
  islemlerAdimda,
  epostaHazirla,
  aramaBasladi,
}: {
  firsat: Firsat;
  model: FirsatModeli;
  temsilciGoster: boolean;
  teklifAdimiVar: boolean;
  /** Görüşme ve görev ekleme açık adımın içindeyse doğrudur. */
  islemlerAdimda: boolean;
  /** E-posta sayfası bu sitede yoksa boştur. */
  epostaHazirla: (() => void) | null;
  aramaBasladi: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const capa = useLocation({ select: (konum) => konum.hash });
  const yazar = model.notIslemi.yazabilir;
  const ortak = useOrtakKaynaklar({
    tur: 'firsat',
    kayit: firsat,
    model,
    yazar,
    notAdimiVar: yazar,
    kapali: !firsat.acik,
    oneriler: model.oneriler,
    aramaBasladi,
  });
  const ekIslemler: EkIslem[] = epostaHazirla
    ? [{ kimlik: 'eposta', etiket: t('crm:eposta.hazirla'), ac: epostaHazirla }]
    : [];
  const gunluk = firsat.acik && !islemlerAdimda;
  const islemAdlari = [
    ...(gunluk ? [t('crm:islem.gorusme'), t('crm:islem.gorev')] : []),
    ...ekIslemler.map((islem) => islem.etiket),
  ];
  const kaynaklar: (Kaynak | null)[] = [
    ortak.gecmis,
    ortak.notlar,
    ortak.gorevler,
    ortak.kisiler,
    {
      kod: 'bilgiler',
      simge: IdentificationCardIcon,
      baslik: t('crm:firsatAkisi.bilgiler'),
      ozet: t('crm:firsatAkisi.bilgilerOzeti', { ad: firsat.sahip_adi }),
      icerik: <FirsatBilgileri model={model} firsat={firsat} temsilciGoster={temsilciGoster} />,
    },
    adresEtkinMi('crm-teklif') && !teklifAdimiVar
      ? {
          kod: 'teklifler',
          simge: FileTextIcon,
          baslik: t('crm:teklif.listeBasligi'),
          ozet: t('crm:firsatAkisi.tekliflerOzeti'),
          icerik: <Teklifler firsatKodu={firsat.kod} acik={firsat.acik} />,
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
              kayitTuru="firsat"
              kayitKodu={firsat.kod}
              kapali={!gunluk}
              ekIslemler={ekIslemler}
            />
          ),
        }
      : null,
  ];
  return (
    <KaynakAkordeonu
      baslik={t('crm:akis.kaynaklar')}
      aciklama={t('crm:akis.kaynaklarAciklama')}
      kaynaklar={kaynaklar.filter((k): k is Kaynak => k !== null)}
      acikBaslar={capa.startsWith('kartvizit-') ? 'kisiler' : null}
    />
  );
}
