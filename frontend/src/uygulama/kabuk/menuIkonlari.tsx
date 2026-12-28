import {
  ApartmentOutlined,
  ApiOutlined,
  AuditOutlined,
  BankOutlined,
  BellOutlined,
  CalendarOutlined,
  CheckSquareOutlined,
  ClusterOutlined,
  ContactsOutlined,
  CustomerServiceOutlined,
  CreditCardOutlined,
  ExperimentOutlined,
  FileDoneOutlined,
  FundProjectionScreenOutlined,
  FileTextOutlined,
  CarryOutOutlined,
  DashboardOutlined,
  LineChartOutlined,
  MessageOutlined,
  SearchOutlined,
  LinkOutlined,
  QuestionCircleOutlined,
  ScheduleOutlined,
  SettingOutlined,
  ShopOutlined,
  RobotOutlined,
  TeamOutlined,
  UserAddOutlined,
  UserOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';

/**
 * Her menü sayfasının ikonu. İkon yazıyı tamamlar, yerine geçmez.
 * Okumakta zorlanan kişi sayfayı ikondan da tanır.
 */
export const MENU_IKONLARI: Record<string, ReactNode> = {
  dashboard: <DashboardOutlined aria-hidden />,
  bugun: <CarryOutOutlined aria-hidden />,
  'hakedis-aylar': <WalletOutlined aria-hidden />,
  ag: <ApartmentOutlined aria-hidden />,
  musteriler: <TeamOutlined aria-hidden />,
  baglantilar: <LinkOutlined aria-hidden />,
  odemeler: <CreditCardOutlined aria-hidden />,
  belgeler: <FileTextOutlined aria-hidden />,
  'crm-adaylar': <UserAddOutlined aria-hidden />,
  'crm-firsatlar': <FundProjectionScreenOutlined aria-hidden />,
  'crm-kisiler': <ContactsOutlined aria-hidden />,
  'crm-kurumlar': <ShopOutlined aria-hidden />,
  'crm-gorevler': <ScheduleOutlined aria-hidden />,
  'crm-bildirimler': <BellOutlined aria-hidden />,
  'crm-destek': <CustomerServiceOutlined aria-hidden />,
  'crm-destek-rapor': <FileDoneOutlined aria-hidden />,
  'crm-raporlar': <LineChartOutlined aria-hidden />,
  'crm-ara': <SearchOutlined aria-hidden />,
  'crm-ayarlar': <SettingOutlined aria-hidden />,
  'crm-baglantilar': <ApiOutlined aria-hidden />,
  'yonetim-kararlar': <CheckSquareOutlined aria-hidden />,
  'yonetim-ay-kapanisi': <CalendarOutlined aria-hidden />,
  'yonetim-odemeler': <BankOutlined aria-hidden />,
  'yonetim-vergi': <AuditOutlined aria-hidden />,
  'yonetim-ortaklar': <TeamOutlined aria-hidden />,
  'yonetim-turler': <ClusterOutlined aria-hidden />,
  'yonetim-senaryolar': <ExperimentOutlined aria-hidden />,
  'yonetim-karlilik': <LineChartOutlined aria-hidden />,
  asistan: <RobotOutlined aria-hidden />,
  sohbet: <MessageOutlined aria-hidden />,
  yardim: <QuestionCircleOutlined aria-hidden />,
  profil: <UserOutlined aria-hidden />,
};

/**
 * Açık sayfanın bağlı olduğu menü yolu. Ayrıntı sayfasında listenin yoludur.
 * Örneğin "/crm/adaylar/ADY-0001" sayfasında "/crm/adaylar" döner. Karşılığı yoksa `null` döner.
 */
export function etkinMenuYolu(yol: string, menuYollari: readonly string[]): string | null {
  const uyanlar = menuYollari.filter((m) => yol === m || (m !== '/' && yol.startsWith(`${m}/`)));
  return uyanlar.sort((a, b) => b.length - a.length)[0] ?? null;
}
