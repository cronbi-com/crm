/**
 * Bütün örnek API işleyicileri.
 *
 * Her alanın kendi dosyası vardır. Yeni bir alan eklenince buraya da eklenir.
 */
import type { HttpHandler } from 'msw';
import { aciklamaIsleyicileri } from './aciklama';
import { agIsleyicileri } from './ag';
import { asistanIsleyicileri } from './asistan';
import { baglantilarIsleyicileri } from './baglantilar';
import { bugunIsleyicileri } from './bugun';
import { dashboardIsleyicileri } from './dashboard';
import { crmIsleyicileri } from './crm';
import { crmGorunumIsleyicileri } from './crmGorunum';
import { crmIsCizelgesiIsleyicileri } from './crmIsCizelgesi';
import { crmListeHunisiIsleyicileri } from './crmListeHunisi';
import { crmAbonelikIsleyicileri } from './crmAbonelik';
import { crmAktarimIsleyicileri } from './crmAktarim';
import { crmAktarimIsiIsleyicileri } from './crmAktarimIsi';
import { crmAramaIsleyicileri } from './crmArama';
import { crmKayitliGorunumIsleyicileri } from './crmKayitliGorunum';
import { crmBenzerBirlestirmeIsleyicileri } from './crmBenzerBirlestirme';
import { crmBirlestirmeIsleyicileri } from './crmBirlestirme';
import { crmTopluIslemIsleyicileri } from './crmTopluIslem';
import { crmKayitEklemeIsleyicileri } from './crmKayitEkleme';
import { crmAnlikBildirimIsleyicileri } from './crmAnlikBildirim';
import { crmBaglantiIsleyicileri } from './crmBaglanti';
import { crmRehberIsleyicileri } from './crmRehber';
import { crmBildirimIsleyicileri } from './crmBildirim';
import { crmSilmeIsleyicileri } from './crmSilme';
import { crmIzinIsleyicileri } from './crmIzin';
import { crmDestekIsleyicileri } from './crmDestek';
import { crmEkIsleyicileri } from './crmEkler';
import { crmOzelAlanIsleyicileri } from './crmOzelAlan';
import { crmEpostaIsleyicileri } from './crmEposta';
import { crmEpostaGonderimIsleyicileri } from './crmEpostaGonderimleri';
import { crmTeklifIsleyicileri } from './crmTeklif';
import { crmFirsatSirasiIsleyicileri } from './crmFirsatSirasi';
import { crmGorusmeSonucuIsleyicileri } from './crmGorusmeSonucu';
import { crmPostaKutusuIsleyicileri } from './crmPostaKutusu';
import { crmRandevuBaglantisiIsleyicileri } from './crmRandevuBaglantisi';
import { crmTeklifBaglantisiIsleyicileri } from './crmTeklifBaglantisi';
import { crmTeklifIslemiIsleyicileri } from './crmTeklifIslemleri';
import { crmTeklifKarariIsleyicileri } from './crmTeklifKarari';
import { crmHizliKayitIsleyicileri } from './crmHizliKayit';
import { crmKayitKisisiIsleyicileri } from './crmKayitKisileri';
import { crmKuralIsleyicileri } from './crmKural';
import { crmMenuTercihiIsleyicileri } from './crmMenuTercihi';
import { crmTemsilciRaporuIsleyicileri } from './crmTemsilciRaporu';
import { crmUrunIsleyicileri } from './crmUrun';
import { crmYonetimIsleyicileri } from './crmYonetim';
import { belgelerIsleyicileri } from './belgeler';
import { hakedisIsleyicileri } from './hakedis';
import { hakedisKapisiIsleyicileri } from './hakedisKapisi';
import { hareketlerIsleyicileri } from './hareketler';
import { hesabimIsleyicileri } from './hesabim';
import { karlilikIsleyicileri } from './karlilik';
import { kurallarIsleyicileri } from './kurallar';
import { musteriEslesmeIsleyicileri } from './musteriEslesme';
import { musterilerIsleyicileri } from './musteriler';
import { odemelerIsleyicileri } from './odemeler';
import { ortaklarIsleyicileri } from './ortaklar';
import { oturumIsleyicileri } from './oturum';
import { ozetIsleyicileri } from './ozet';
import { profilIsleyicileri } from './profil';
import { raporIsleyicileri } from './rapor';
import { semaIsleyicileri } from './sema';
import { senaryolarIsleyicileri } from './senaryolar';
import { suzgecIsleyicileri } from './suzgec';
import { takvimIsleyicileri } from './takvim';
import { taslaklarIsleyicileri } from './taslaklar';
import { turlerIsleyicileri } from './turler';
import { vergiIsleyicileri } from './vergi';
import { yetkilerIsleyicileri } from './yetkiler';
import { kartvizitIsleyicileri } from './kartvizit';
import { yapayZekaIsleyicileri } from './yapayZeka';
import { yardimIsleyicileri } from './yardim';
import { yonetimIsleyicileri } from './yonetim';

/** Kurallar dosyası `/turler/:tur/kurallar/:surum` yolunu tutar. Türlerden önce gelmesi gerekmez. */
export const isleyiciler: HttpHandler[] = [
  // Kapı en başta durur. Hakedişi göremeyen rolün isteği asıl işleyiciye hiç ulaşmaz.
  ...hakedisKapisiIsleyicileri,
  ...oturumIsleyicileri,
  ...ozetIsleyicileri,
  ...bugunIsleyicileri,
  ...dashboardIsleyicileri,
  ...yetkilerIsleyicileri,
  ...hakedisIsleyicileri,
  ...aciklamaIsleyicileri,
  ...raporIsleyicileri,
  ...agIsleyicileri,
  ...musterilerIsleyicileri,
  ...musteriEslesmeIsleyicileri,
  ...baglantilarIsleyicileri,
  ...odemelerIsleyicileri,
  ...belgelerIsleyicileri,
  ...hareketlerIsleyicileri,
  ...hesabimIsleyicileri,
  ...profilIsleyicileri,
  ...yardimIsleyicileri,
  ...yonetimIsleyicileri,
  ...ortaklarIsleyicileri,
  ...turlerIsleyicileri,
  ...kurallarIsleyicileri,
  ...senaryolarIsleyicileri,
  ...karlilikIsleyicileri,
  ...vergiIsleyicileri,
  ...asistanIsleyicileri,
  ...semaIsleyicileri,
  ...suzgecIsleyicileri,
  ...takvimIsleyicileri,
  ...taslaklarIsleyicileri,
  ...crmEpostaGonderimIsleyicileri,
  ...crmIsleyicileri,
  ...crmGorunumIsleyicileri,
  ...crmMenuTercihiIsleyicileri,
  ...crmHizliKayitIsleyicileri,
  ...crmKayitKisisiIsleyicileri,
  ...crmKuralIsleyicileri,
  ...crmTemsilciRaporuIsleyicileri,
  ...crmIsCizelgesiIsleyicileri,
  ...crmListeHunisiIsleyicileri,
  ...crmTeklifIsleyicileri,
  ...crmUrunIsleyicileri,
  ...crmTeklifBaglantisiIsleyicileri,
  ...crmFirsatSirasiIsleyicileri,
  ...crmGorusmeSonucuIsleyicileri,
  ...crmTeklifIslemiIsleyicileri,
  ...crmTeklifKarariIsleyicileri,
  ...crmRandevuBaglantisiIsleyicileri,
  ...crmEpostaIsleyicileri,
  ...crmAktarimIsleyicileri,
  ...crmAktarimIsiIsleyicileri,
  ...crmAramaIsleyicileri,
  ...crmKayitEklemeIsleyicileri,
  ...crmKayitliGorunumIsleyicileri,
  ...crmBenzerBirlestirmeIsleyicileri,
  ...crmBirlestirmeIsleyicileri,
  ...crmTopluIslemIsleyicileri,
  ...crmEkIsleyicileri,
  ...crmDestekIsleyicileri,
  ...crmAbonelikIsleyicileri,
  ...crmYonetimIsleyicileri,
  ...crmBildirimIsleyicileri,
  ...crmIzinIsleyicileri,
  ...crmSilmeIsleyicileri,
  ...crmOzelAlanIsleyicileri,
  ...crmAnlikBildirimIsleyicileri,
  ...crmBaglantiIsleyicileri,
  ...crmPostaKutusuIsleyicileri,
  ...crmRehberIsleyicileri,
  ...kartvizitIsleyicileri,
  ...yapayZekaIsleyicileri,
];
