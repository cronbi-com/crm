import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { CRM_KIPI, UZAK_KIP } from '@/baglanti/kip';
import {
  OTURUM_SORGU_ANAHTARI,
  useCikisDurumu,
  useCikisYap,
  useCikisYapildi,
  useGirisYap,
  useOturum,
  useOturumPortu,
  type CikisDurumu,
  type GirisBilgisi,
  type Oturum,
  type Rol,
} from '@/baglanti/oturum';
import {
  donusAdresiniAl,
  donusAdresiniKaydet,
  donusAdresiniOku,
  guvenliDonusAdresi,
  oturumGorulduMu,
} from '@/baglanti/oturum/donusAdresi';
import { cikisHataMetni, hataMetni, hedefAdresiSec, tamamlamaHataMetni } from './girisModeli';

/** Giriş başka bir sitenin sayfasında mı yapılıyor (Keycloak ya da Frappe)? Parola burada sorulmaz. */
const KEYCLOAK_MODU: boolean = UZAK_KIP || import.meta.env.VITE_OTURUM_UYARLAYICI === 'keycloak';

/**
 * Örnek kişi listesi yalnız geliştirmede ve örnek veriyle görünür.
 * Yayın derlemesinde `import.meta.env.DEV` yanlıştır. Liste hiç çizilmez.
 * Derleme denetimi örnek kişilerin yayın paketinde olmadığını gösterir.
 */
export const ORNEK_KISI_LISTESI: boolean =
  import.meta.env.DEV && ORNEK_VERI_ETKIN && !KEYCLOAK_MODU;

export interface OrnekKisiSecenegi {
  kimlik: string;
  etiket: string;
  aciklama: string;
  eposta: string;
}

export interface GirisModeli {
  oturum: Oturum | null;
  /** Oturum bilgisi daha gelmedi. */
  yukleniyor: boolean;
  rolAdi: string;
  gonderiliyor: boolean;
  /** Kullanıcının ne yapacağını söyleyen hata metni. Hata yoksa `null`. */
  hataMetni: string | null;
  /** Kullanıcı bir sayfadan oturumu kapandığı için geldi. */
  oturumKapandi: boolean;
  cikisYapildi: boolean;
  cikiliyor: boolean;
  cikisHatasi: string | null;
  /** Sunucudaki çıkışın sonucu. `tamam` dışındaki durumlarda sunucuda bir hesap açıktır. */
  cikisDurumu: CikisDurumu | null;
  cikisTamamlaniyor: boolean;
  cikisiTamamla(): Promise<void>;
  /** Yarım kalan çıkış neden tamamlanamadı? Hata yoksa `null`. */
  tamamlamaHatasi: string | null;
  keycloakModu: boolean;
  gonder(bilgi: GirisBilgisi): Promise<void>;
  keycloakIleGir(): void;
  devamEt(): void;
  cikisYap(): Promise<void>;
  /** Geliştirmedeki örnek kişiler. Yayında ve liste gelmeden `null`. */
  ornekKisiler: OrnekKisiSecenegi[] | null;
  ornekKisiyleGir(kimlik: string): Promise<void>;
}

type OrnekVeri = { kisiler: OrnekKisiSecenegi[]; parola: string };

type Arama = { donus?: unknown; code?: unknown; error?: unknown };

export function useGirisModeli(): GirisModeli {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const istemci = useQueryClient();
  const { oturum, yukleniyor, hata: oturumHatasi } = useOturum();
  const girisYap = useGirisYap();
  const cikis = useCikisYap();
  const port = useOturumPortu();
  const cikisDurumu = useCikisDurumu();
  const [cikisTamamlaniyor, cikisTamamlaniyorAyarla] = useState(false);
  const [tamamlamaHatasi, tamamlamaHatasiAyarla] = useState<unknown>(null);
  const arama = useRouterState({ select: (s) => s.location.search as Arama });

  // İlk çizimdeki durum saklanır. Keycloak dönüşünde adres hemen temizlenir.
  const [baslangic] = useState(() => ({
    // İlk ziyarette "oturumunuz kapandı" yazılmaz. Önce açık bir oturum görülmüş olmalıdır.
    oturumKapandi:
      guvenliDonusAdresi(arama.donus) !== null ||
      (donusAdresiniOku() !== null && oturumGorulduMu()),
    keycloakDonusu: typeof arama.code === 'string' || typeof arama.error === 'string',
  }));
  const cikisYapildi = useCikisYapildi();
  const [ornek, ornekAyarla] = useState<OrnekVeri | null>(null);

  const hedefeGit = useCallback(() => {
    const hedef = hedefAdresiSec(arama.donus, donusAdresiniAl());
    void navigate({ href: hedef, replace: true });
  }, [arama.donus, navigate]);

  // Keycloak dönüşünde oturumu uyarlayıcı açar. Sonra kullanıcı kendiliğinden döner.
  // Dönüş başarısızsa kod ve durum yönlendiricinin adresinden de silinir.
  useEffect(() => {
    if (!baslangic.keycloakDonusu || yukleniyor) return;
    if (oturum) hedefeGit();
    else void navigate({ href: '/giris', replace: true });
  }, [baslangic.keycloakDonusu, yukleniyor, oturum, hedefeGit, navigate]);

  // Kullanıcı Keycloak sayfasından geri tuşuyla dönerse düğme beklemede kalmasın.
  const { reset: girisiSifirla } = girisYap;
  useEffect(() => {
    function sayfaGorundu(olay: PageTransitionEvent) {
      if (!olay.persisted) return;
      girisiSifirla();
      cikisTamamlaniyorAyarla(false);
    }
    window.addEventListener('pageshow', sayfaGorundu);
    return () => window.removeEventListener('pageshow', sayfaGorundu);
  }, [girisiSifirla]);

  useEffect(() => {
    if (!ORNEK_KISI_LISTESI) return;
    let gecerli = true;
    void import('@/baglanti/api/mock/oturum').then((mod) => {
      if (!gecerli) return;
      ornekAyarla({
        parola: mod.ORNEK_PAROLA,
        kisiler: mod.ornekKisiler().map((kisi) => ({
          kimlik: kisi.kimlik,
          eposta: kisi.eposta,
          etiket: t('giris:ornek.olarakGirin', {
            ad: kisi.rol === 'ortak' && kisi.turAdi ? kisi.turAdi : rolAdi(kisi.rol, t),
          }),
          aciklama: t('giris:ornek.kisi', { ad: kisi.ad }),
        })),
      });
    });
    return () => {
      gecerli = false;
    };
  }, [t]);

  async function gonder(bilgi: GirisBilgisi): Promise<void> {
    try {
      await girisYap.mutateAsync(bilgi);
    } catch {
      return;
    }
    // Önceki kişinin önbellekteki verisi yeni kişiye gösterilmez.
    istemci.removeQueries({ predicate: (s) => s.queryKey[0] !== OTURUM_SORGU_ANAHTARI[0] });
    hedefeGit();
  }

  function keycloakIleGir(): void {
    // Keycloak sayfasından dönünce aynı hedefe gidilsin diye hedef saklanır.
    donusAdresiniKaydet(hedefAdresiSec(arama.donus, donusAdresiniAl()));
    girisYap.mutate({ eposta: '', parola: '' });
  }

  async function cikisYap(): Promise<void> {
    try {
      await cikis.mutateAsync();
    } catch {
      return;
    }
    girisYap.reset();
  }

  async function cikisiTamamla(): Promise<void> {
    if (cikisTamamlaniyor) return;
    tamamlamaHatasiAyarla(null);
    cikisTamamlaniyorAyarla(true);
    try {
      // Başarılıysa tarayıcı sayfadan ayrılır. Düğme o âna kadar beklemede kalır.
      await port.cikisiTamamla?.();
    } catch (h) {
      tamamlamaHatasiAyarla(h);
      cikisTamamlaniyorAyarla(false);
    }
  }

  async function ornekKisiyleGir(kimlik: string): Promise<void> {
    const kisi = ornek?.kisiler.find((k) => k.kimlik === kimlik);
    if (!kisi || !ornek) return;
    await gonder({ eposta: kisi.eposta, parola: ornek.parola });
  }

  return {
    oturum,
    yukleniyor,
    rolAdi: oturum ? rolAdi(oturum.aktifRol, t) : '',
    gonderiliyor: girisYap.isPending,
    hataMetni: hataMetni(girisYap.error ?? oturumHatasi, t),
    oturumKapandi: baslangic.oturumKapandi && !oturum && !cikisDurumu && !cikisYapildi,
    cikisYapildi: cikisYapildi && !cikisDurumu,
    cikiliyor: cikis.isPending,
    cikisHatasi: cikisHataMetni(cikis.error, t),
    cikisDurumu,
    cikisTamamlaniyor,
    cikisiTamamla,
    tamamlamaHatasi: tamamlamaHataMetni(tamamlamaHatasi, t),
    keycloakModu: KEYCLOAK_MODU,
    gonder,
    keycloakIleGir,
    devamEt: hedefeGit,
    cikisYap,
    ornekKisiler: ornek?.kisiler ?? null,
    ornekKisiyleGir,
  };
}

function rolAdi(rol: Rol, t: (anahtar: string) => string): string {
  if (CRM_KIPI) return rol === 'sahip' ? t('ortak:roller.yonetici') : t('ortak:roller.satisEkibi');
  switch (rol) {
    case 'sahip':
      return t('giris:roller.sahip');
    case 'muhasebe':
      return t('giris:roller.muhasebe');
    case 'operasyon':
      return t('giris:roller.operasyon');
    case 'destek':
      return t('giris:roller.destek');
    case 'ag-lideri':
      return t('giris:roller.agLideri');
    case 'ortak':
      return t('giris:roller.ortak');
  }
}
