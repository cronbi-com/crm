/**
 * Katalog parçalarının AI genetiği.
 *
 * Her katalog parçası bu sözleşmeyi taşır. Sözleşmenin iki yüzü vardır:
 * 1. Tanım yüzü (`AiTanimi`): parçanın asistan için anlamı, asistanın parçayı çizebilmesi için
 *    veri şeması, parçanın sunduğu AI eylemleri, akış desteği.
 * 2. Çalışma yüzü (`AiBaglami`): ekranda çizilen parçanın hangi kayda ait olduğu, kimin ürettiği,
 *    verinin zamanı ve izin verilen AI eylemleri.
 *
 * Kabuktaki AI katmanı bu bilgileri DOM özniteliklerinden okur. Böylece her parça,
 * kendi kodunu değiştirmeden, aynı AI davranışını kalıtır: açıklama, asistana sorma,
 * rapor oluşturma, ekran bağlamına girme.
 */

/**
 * Bir parçanın sunabileceği AI eylemleri.
 * AI düğmesinin üçlü çubuğu yalnız `acikla`, `sor` ve `rapor` gösterir.
 * `taslak` ve `ozetle` eski kayıtlarla uyum için tipte kalır.
 */
export type AiEylemTuru = 'acikla' | 'sor' | 'taslak' | 'ozetle' | 'rapor';

/** AI düğmesine basınca açılan üçlü çubuğun eylemleri. Sıra ekrandaki sıradır. */
export const UCLU_EYLEMLER = ['acikla', 'sor', 'rapor'] as const satisfies readonly AiEylemTuru[];

/**
 * İzin verilmeyen bir AI eylemi. Eylem çubuğu bu eylemi kapalı gösterir.
 * Sunucu nedeni yalın bir cümleyle verir. Örneğin "Kararı yalnız Sahip verir."
 */
export interface AiYasakEylem {
  eylem: AiEylemTuru;
  neden: string;
}

/** Gösterilen bilginin kaynağı. Yapay zekâ tutar ya da açıklama üretmez. */
export type AiUretim = 'kural' | 'yapay-zeka' | 'ornek';

/** Parçanın ait olduğu kayıt. Sunucu yetkiyi her istekte yeniden denetler. */
export interface AiNesne {
  /** Kayıt türü, örneğin `hakedis-ayi`, `karar`, `ortak`. */
  tur: string;
  /** Kaydın kimliği. Tutar ya da gizli alan değildir. */
  kimlik: string;
}

/** Ekranda çizilen bir parçanın AI bağlamı. Parça bunu `ai` özelliğiyle alır. */
export interface AiBaglami {
  nesne?: AiNesne;
  /** Kaydın yalın adı, örneğin "Kasım 2026 hakedişi". Asistan bu adı kullanır. */
  konu?: string;
  uretim?: AiUretim;
  /** ISO tarih saat. Verinin hangi ana ait olduğunu söyler. */
  veriZamani?: string;
  /** Bu kayıtta izin verilen AI eylemleri. Verilmezse parçanın tanımındaki eylemler geçerlidir. */
  eylemler?: readonly AiEylemTuru[];
  /** İzin verilmeyen eylemler ve nedenleri. Çubuk bunları kapalı düğme olarak gösterir. */
  yasakEylemler?: readonly AiYasakEylem[];
  /** Doğruysa parça AI eylemi sunmaz. Örneğin gizli veri içeren bir kopya. */
  kapali?: boolean;
}

/** JSON Schema parçası. Asistan parçayı çizerken veriyi buna göre doğrular. */
export type JsonSemasi = Readonly<Record<string, unknown>>;

/**
 * Parçanın AI düğmesini nereye koyduğu. Her alanda tek bir AI düğmesi olur.
 * - `alan`: parça bir alandır. Örneğin kart, cevap bölümü, grafik. Kayıt varsa düğmeyi
 *   başlık satırının sağına kendisi koyar. Başlık yoksa düğme ilk satırın sağında durur.
 * - `satir`: parça satırlardan oluşur. Her satırın düğmesi satırın sonundadır.
 * - `aktar`: parça kendi öğesini çizmez. Düğme kararını gösterdiği parçaya aktarır.
 * - `satirIci`: parça bir cümlenin ya da satırın içindedir. Örneğin tutar ve durum etiketi.
 *   Düğme çizmez. İçinde durduğu alanın düğmesi onu da kapsar.
 * - `yok`: parça bir kayıt göstermez ya da yapay zekâ yüzeyinin kendisidir.
 */
export type AiDugmesiYeri = 'alan' | 'satir' | 'aktar' | 'satirIci' | 'yok';

/** Katalog tanımındaki AI yüzü. Her `tanim.ts` bunu taşımak zorundadır. */
export interface AiTanimi {
  /** Parçanın asistan için anlamı. Bir yalın cümle. */
  anlam: string;
  /** Parçanın varsayılan AI eylemleri. Boş dizi: parça AI eylemi sunmaz (örneğin düğme). */
  eylemler: readonly AiEylemTuru[];
  /** Doğruysa asistan bu parçayı onaylı kart olarak çizebilir. */
  uretilebilir: boolean;
  /** Asistan çizerken parçanın alacağı veri şeması. Üretilemeyen parçada boş nesnedir. */
  veriSemasi: JsonSemasi;
  /** Doğruysa parça akış hâlindeki (yarım) veriyi gösterebilir. */
  akis: boolean;
  /** AI düğmesinin yeri. `npm run denetim:katalog` parçanın kodunu buna göre denetler. */
  dugme: AiDugmesiYeri;
}
