/**
 * E-posta gönderim sayfasının ViewModel kancası.
 *
 * Alıcıyı, metni, eki ve teklif belgesini sunucu hazırlar. Bu kanca önizlemeyi ister ve gönderir.
 * Kullanıcı önce önizlemeyi görür, sonra gönderir. Aynı sayfa aynı e-postayı iki kez göndermez.
 */
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { gecerliKodMu, hataMesaji, type SayfaDurumu } from '../ortak/model';
import {
  useEpostaGonder,
  useEpostaImzaKaydet,
  useEpostaImzaSorgusu,
  useEpostaOnizlemeSorgusu,
  useEpostaSecenekleriSorgusu,
  useTeklifSorgusu,
  type EpostaIstegi,
  type EpostaOnizleme,
  type FormAdi,
  type FormVerisi,
} from '../sorgular';

export interface EpostaHedefi {
  tur: 'tanitim' | 'teklif';
  kayitTuru: 'aday' | 'firsat';
  kayitKodu: string;
  teklifKodu?: string;
}

/** Boş metni, boş listeyi ve tanımsız değeri atar. Sunucu boş alanı hazır metinle doldurur. */
function sade(alanlar: FormVerisi): FormVerisi {
  return Object.fromEntries(
    Object.entries(alanlar).filter(([, deger]) => {
      if (deger === undefined || deger === null) return false;
      if (typeof deger === 'string') return deger.trim() !== '';
      return !Array.isArray(deger) || deger.length > 0;
    }),
  );
}

function anahtarUret(): string {
  return globalThis.crypto.randomUUID();
}

/**
 * @param hedef E-postanın bağlı olduğu kayıt. Henüz bilinmiyorsa `null`.
 * @param gecerli Adresteki kod geçerli biçimdeyse doğrudur.
 */
export function useEpostaGonderimi(hedef: EpostaHedefi | null, gecerli: boolean) {
  const { t } = useTranslation();
  const secenekler = useEpostaSecenekleriSorgusu();
  const gonderme = useEpostaGonder();
  const imzaSorgusu = useEpostaImzaSorgusu();
  const imzaKaydetme = useEpostaImzaKaydet();
  const [imzaSonucu, setImzaSonucu] = useState<string | null>(null);
  const [canli, setCanli] = useState<FormVerisi>({});
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const anahtar = useRef<string | null>(null);

  const ilkKitle = secenekler.data?.kitleler[0]?.kod;
  // Projenin hazır metni yoksa kitle listesi boş gelir. İstek yine gider ve sunucu nedenini söyler.
  const seceneklerGeldi = secenekler.data !== undefined;
  const istek = useMemo<EpostaIstegi | null>(() => {
    if (!hedef || !gecerli) return null;
    if (hedef.tur === 'tanitim' && !seceneklerGeldi) return null;
    return {
      tur: hedef.tur,
      kayit_turu: hedef.kayitTuru,
      kayit_kodu: hedef.kayitKodu,
      ...(hedef.teklifKodu ? { teklif_kodu: hedef.teklifKodu } : {}),
      alanlar: sade(hedef.tur === 'tanitim' && ilkKitle ? { kitle: ilkKitle, ...canli } : canli),
    };
  }, [hedef, gecerli, ilkKitle, seceneklerGeldi, canli]);
  const onizlemeSorgusu = useEpostaOnizlemeSorgusu(istek);
  const sorguHatasi = onizlemeSorgusu.error instanceof ApiHatasi ? onizlemeSorgusu.error : null;
  // Sunucu bir alanı reddederse son önizleme kalır. Kaybolsaydı form da kaybolurdu ve alan düzeltilemezdi.
  const [onizleme, setOnizleme] = useState<EpostaOnizleme | null>(null);
  const yeniOnizleme = onizlemeSorgusu.isError ? null : (onizlemeSorgusu.data ?? null);
  if (yeniOnizleme && yeniOnizleme !== onizleme) setOnizleme(yeniOnizleme);

  let durum: SayfaDurumu = 'yukleniyor';
  if (!gecerli || sorguHatasi?.durum === 404) durum = 'bulunamadi';
  else if (sorguHatasi?.durum === 403) durum = 'yasak';
  else if (onizleme || sorguHatasi) durum = 'hazir';
  else if (onizlemeSorgusu.isError || secenekler.isError) durum = 'hata';

  async function gonder() {
    if (!istek || gonderme.isPending || sonuc !== null) return;
    setHata(null);
    anahtar.current ??= anahtarUret();
    try {
      const gonderim = await gonderme.mutateAsync({ istek, anahtar: anahtar.current });
      setSonuc(gonderim.cumle);
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    }
  }

  // Sunucunun önizlemeyi reddettiği durumda sunucunun cümlesi. Örneğin adres yoksa.
  const onizlemeHatasi = onizlemeSorgusu.isError
    ? (hataMesaji(sorguHatasi) ?? t('crm:eposta.onizlemeHatasi'))
    : null;
  const form: FormAdi = hedef?.tur === 'teklif' ? 'eposta-teklif' : 'eposta';
  return {
    durum,
    hataMesaji: hataMesaji(onizlemeSorgusu.error),
    tekrarDene: () => void onizlemeSorgusu.refetch(),
    form,
    /** Formun ilk değeri. Tanıtım e-postasında ilk kitle seçilidir. */
    baslangic: hedef?.tur === 'tanitim' && ilkKitle ? { kitle: ilkKitle } : {},
    hazir: secenekler.data?.gonderim_hazir ?? true,
    hazirCumlesi: secenekler.data?.gonderim_cumlesi ?? '',
    onizleme,
    onizlemeHatasi,
    aliciCumlesi: onizleme
      ? t('crm:eposta.alici', { ad: onizleme.alici_adi, adres: onizleme.alici_adresi })
      : '',
    gonderenCumlesi: onizleme ? t('crm:eposta.gonderen', { gonderen: onizleme.gonderen }) : '',
    yanitCumlesi: onizleme ? t('crm:eposta.yanit', { adres: onizleme.yanit_adresi }) : '',
    /** Kullanıcının kendi imzası. Unvanı ve telefonu kullanıcı yazar. */
    imza: {
      baslangic: {
        unvan: imzaSorgusu.data?.unvan ?? '',
        telefon: imzaSorgusu.data?.telefon ?? '',
      } as FormVerisi,
      kaydet: async (alanlar: FormVerisi) => {
        setImzaSonucu(null);
        await imzaKaydetme.mutateAsync(alanlar);
        setImzaSonucu(t('crm:eposta.imza.kaydedildi'));
      },
      sonuc: imzaSonucu,
    },
    degis: (alanlar: FormVerisi) => {
      setHata(null);
      setCanli(alanlar);
    },
    gonder,
    bekliyor: gonderme.isPending,
    gonderildi: sonuc !== null,
    sonuc,
    // Önizleme aynı cümleyi zaten gösteriyorsa ikinci kez yazılmaz.
    hata: hata === onizlemeHatasi ? null : hata,
  };
}

export type EpostaGonderimModeli = ReturnType<typeof useEpostaGonderimi>;

/**
 * E-posta sayfasının adresinden hedefi çıkarır ve gönderim modelini kurar.
 * Teklif adresinde önce teklif okunur. Çünkü e-posta teklifin fırsatına bağlanır.
 */
export function useEpostaSayfasi(adresKimligi: string, kod: string) {
  const gecerli = gecerliKodMu(kod);
  const teklifMi = adresKimligi === 'crm-eposta-teklif';
  const adayMi = adresKimligi === 'crm-eposta-aday';
  const teklif = useTeklifSorgusu(teklifMi && gecerli ? kod : '');
  const firsatKodu = teklif.data?.firsat_kodu;
  const hedef = useMemo<EpostaHedefi | null>(() => {
    if (!gecerli) return null;
    if (!teklifMi) {
      return { tur: 'tanitim', kayitTuru: adayMi ? 'aday' : 'firsat', kayitKodu: kod };
    }
    return firsatKodu
      ? { tur: 'teklif', kayitTuru: 'firsat', kayitKodu: firsatKodu, teklifKodu: kod }
      : null;
  }, [gecerli, teklifMi, adayMi, kod, firsatKodu]);
  const model = useEpostaGonderimi(hedef, gecerli && !(teklifMi && teklif.isError));
  let geriTuru: 'aday' | 'firsat' | 'teklif' = 'firsat';
  if (teklifMi) geriTuru = 'teklif';
  else if (adayMi) geriTuru = 'aday';
  const geriAdresleri = {
    aday: `/crm/adaylar/${kod}`,
    firsat: `/crm/firsatlar/${kod}`,
    teklif: `/crm/teklifler/${kod}`,
  };
  return { ...model, geriTuru, geriAdresi: geriAdresleri[geriTuru] };
}
