/**
 * İkinci projenin (Segika) küçük CRM örneği: bir kurum, bir kişi ve bir fırsat.
 * Bütün ad, telefon ve e-posta uydurmadır.
 *
 * Bu kayıtlar Segika'nın satış ortağına aittir. İstoç kullanıcısı bu kayıtları görmez.
 * Segika paketleriyle teklif hazırlamak için en az bir Segika fırsatı gerekir.
 * Segika'nın örnek kodları 5001'den başlar. Böylece iki projenin kodları karışmaz.
 */
import type { FirsatKaydi, KisiKaydi, KurumKaydi } from './crmVeri';

/** Segika'nın örnek satış ortağı. Örnek oturumdaki "ortak" rolü bu ortaktır. */
const SEGIKA_ORTAGI = 'segika-cozum-05';

export const SEGIKA_KURUMLARI: readonly KurumKaydi[] = [
  {
    kod: 'KRM-5001',
    ad: 'Marmara Bordro Hizmetleri',
    sektor: 'Muhasebe',
    sehir: 'İstanbul',
    sahip_kodu: SEGIKA_ORTAGI,
  },
];

export const SEGIKA_KISILERI: readonly KisiKaydi[] = [
  {
    kod: 'KSI-5001',
    ad: 'Defne Aydın',
    unvan: 'İnsan kaynakları müdürü',
    kurum_kodu: 'KRM-5001',
    telefon: '+90 555 000 05 01',
    eposta: 'kisi5001@ornek.test',
    sahip_kodu: SEGIKA_ORTAGI,
  },
];

export const SEGIKA_FIRSATLARI: readonly FirsatKaydi[] = [
  {
    kod: 'FRS-5001',
    ad: 'Marmara Bordro paket alımı',
    kurum_kodu: 'KRM-5001',
    kisi_kodu: 'KSI-5001',
    tutar: 80000,
    asama: 'gorusme',
    beklenen_kapanis: '2026-12-10',
    sahip_kodu: SEGIKA_ORTAGI,
    kayit_tarihi: '2026-11-10',
    ihtiyac: 'Teşvik hesabını ve SGK işlerini tek panelde istiyor.',
    kayip_nedeni: null,
    surum: '1',
  },
];
