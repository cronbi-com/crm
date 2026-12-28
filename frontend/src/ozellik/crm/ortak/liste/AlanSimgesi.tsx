import type { AlanTuru, ListeAdi, ListeAlani } from '@/baglanti/api/crmListeIslemleri';
import {
  BuildingsIcon,
  CalendarBlankIcon,
  CalendarCheckIcon,
  CalendarPlusIcon,
  ChatCircleIcon,
  ChatTextIcon,
  CheckSquareIcon,
  CircleHalfIcon,
  CreditCardIcon,
  HeartIcon,
  PresentationChartIcon,
  ClockIcon,
  CoinsIcon,
  EnvelopeIcon,
  FactoryIcon,
  FlagCheckeredIcon,
  FlagIcon,
  HandshakeIcon,
  HashIcon,
  HourglassMediumIcon,
  IdentificationBadgeIcon,
  LinkIcon,
  ListChecksIcon,
  MapPinIcon,
  MapTrifoldIcon,
  MegaphoneIcon,
  MoneyIcon,
  NoteIcon,
  PhoneIcon,
  StorefrontIcon,
  TagIcon,
  TextTIcon,
  TimerIcon,
  ToggleLeftIcon,
  UserCircleIcon,
  UserIcon,
  UsersIcon,
  XCircleIcon,
  type Simge,
} from '@/tasarim/simge';

/** Kaydın kendi adı. Simge kaydın türünü gösterir. */
const KAYITLAR: Partial<Record<ListeAdi, Simge>> = {
  aday: UserIcon,
  firsat: HandshakeIcon,
  kisi: UserIcon,
  kurum: BuildingsIcon,
};
const ALANLAR: Partial<Record<string, Simge>> = {
  abonelik: CreditCardIcon,
  acik_firsat_sayisi: HandshakeIcon,
  acik_firsat_tutari: MoneyIcon,
  acilis_zamani: CalendarPlusIcon,
  adim: CircleHalfIcon,
  arama: PhoneIcon,
  asama: FlagIcon,
  baslik: CheckSquareIcon,
  beklenen_kapanis: FlagCheckeredIcon,
  beklenen_tutar: CoinsIcon,
  bekleyen: HourglassMediumIcon,
  durum: CircleHalfIcon,
  eposta: EnvelopeIcon,
  eposta_durumu: EnvelopeIcon,
  ihtiyac: NoteIcon,
  ilce: MapTrifoldIcon,
  ilgi: HeartIcon,
  is_merkezi: StorefrontIcon,
  kategori: TagIcon,
  kayip_nedeni: XCircleIcon,
  kayit_adi: LinkIcon,
  kayit_tarihi: CalendarPlusIcon,
  kayit_turu: TagIcon,
  kaynak: MegaphoneIcon,
  kisi_adi: UserIcon,
  kisi_sayisi: UsersIcon,
  konu: ChatTextIcon,
  kurum_adi: BuildingsIcon,
  musteri_adi: UserIcon,
  neden: XCircleIcon,
  oncelik: FlagIcon,
  sahip_adi: UserCircleIcon,
  sehir: MapPinIcon,
  sektor: FactoryIcon,
  siradaki_is_tarihi: CalendarCheckIcon,
  sla_durumu: TimerIcon,
  son_gorusme_tarihi: ChatCircleIcon,
  son_hareket_zamani: ChatCircleIcon,
  son_temas_tarihi: ChatCircleIcon,
  sorumlu_adi: UserCircleIcon,
  tanisma: PresentationChartIcon,
  telefon: PhoneIcon,
  unvan: IdentificationBadgeIcon,
  ust_kurum_adi: BuildingsIcon,
  zaman: ClockIcon,
};
/** Şirketin eklediği alanlar türünün simgesini taşır. */
const TURLER: Record<AlanTuru, Simge> = {
  metin: TextTIcon,
  sayi: HashIcon,
  tutar: MoneyIcon,
  tarih: CalendarBlankIcon,
  secim: ListChecksIcon,
  'evet-hayir': ToggleLeftIcon,
};

/** Alanın simgesi. Aynı alan bütün liste araçlarında aynı simgeyi taşır. Adını yanındaki yazı söyler. */
export function AlanSimgesi({
  liste,
  alan,
  dolu = false,
}: {
  liste: ListeAdi;
  alan: Pick<ListeAlani, 'alan' | 'tur'>;
  /** Alan filtredeyse simgenin içi doludur. */
  dolu?: boolean;
}) {
  const Cizim = (alan.alan === 'ad' ? KAYITLAR[liste] : ALANLAR[alan.alan]) ?? TURLER[alan.tur];
  return <Cizim aria-hidden size="1.25em" weight={dolu ? 'fill' : 'regular'} />;
}
