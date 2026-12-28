// Teklif belgesinin hazır metinlerini ve şablonların eşlik verisini ön yüzün örnek API'sinden yeniden üretir.
//
// Kullanım: node eslik_uret.mjs <sales-partner-web deposunun yolu>
// Node 24 gerekir. Node bu sürümde TypeScript dosyasını doğrudan çalıştırır.
//
// Betik iki dosya yazar:
// - teklif_sablonu.json: belgenin hazır metinleri. Kaynak `TEKLIF_SABLONU` değeridir.
// - sablon_eslik.json: girdi ve örnek API'nin o girdiyle ürettiği çıktı. Girdi bu dosyadaki `girdi` alanından okunur.
// Python testi (`test_sablon_cikti_ornek_api_ile_birebir_aynidir`) kendi çıktısını bu dosyayla karşılaştırır.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const onYuz = process.argv[2];
if (!onYuz) throw new Error('Ön yüz deposunun yolunu yazın.');
const KAYNAK = join(onYuz, 'src/baglanti/api/mock');
const DOSYALAR = ['crmEpostaSablonu', 'crmEpostaVeri', 'crmTeklifBelgesi', 'crmTeklifVarliklari'];
const BURASI = import.meta.dirname;

// Node, içe aktarılan dosyanın uzantısını ister. Dosyalar geçici klasöre uzantılı adlarla kopyalanır.
const gecici = mkdtempSync(join(tmpdir(), 'sp-eslik-'));
for (const ad of DOSYALAR) {
  const kaynak = readFileSync(join(KAYNAK, `${ad}.ts`), 'utf8');
  writeFileSync(join(gecici, `${ad}.ts`), kaynak.replace(/from '\.\/(crm[A-Za-z]+)'/g, "from './$1.ts'"));
}
const yukle = (ad) => import(pathToFileURL(join(gecici, `${ad}.ts`)).href);
const { epostaHtml, epostaMetni } = await yukle('crmEpostaSablonu');
const { onayEkli, teklifBelgesi, TEKLIF_SABLONU } = await yukle('crmTeklifBelgesi');
const { TEKLIF_LOGO_VERISI, TEKLIF_YAZI_TIPI_CSS } = await yukle('crmTeklifVarliklari');
rmSync(gecici, { recursive: true });

// Python alan adlarını alt çizgiyle yazar. TypeScript'e verilirken alan adları çevrilir.
const sablonCevir = (s) => ({
  baslik: s.baslik,
  vurgu: s.vurgu,
  slogan: s.slogan,
  giris: s.giris,
  istatistikler: s.istatistikler,
  istatistikKaynagi: s.istatistik_kaynagi,
  ozellikBasligi: s.ozellik_basligi,
  ozellikler: s.ozellikler,
  adimlar: s.adimlar,
  kapanis: s.kapanis,
});
const belgeCevir = ({ gecerlilik_suresi, gecerlilik_gunu, iskonto_var, sablon, ...kalan }) => ({
  ...kalan,
  gecerlilikSuresi: gecerlilik_suresi,
  gecerlilikGunu: gecerlilik_gunu,
  // Girdide alan yoksa örnek API iskontoyu var sayar.
  ...(iskonto_var === undefined ? {} : { iskontoVar: iskonto_var }),
  ...(sablon ? { sablon: sablonCevir(sablon) } : {}),
});

const hazirMetinler = {
  baslik: TEKLIF_SABLONU.baslik,
  vurgu: TEKLIF_SABLONU.vurgu,
  slogan: TEKLIF_SABLONU.slogan,
  giris: TEKLIF_SABLONU.giris,
  istatistikler: TEKLIF_SABLONU.istatistikler,
  istatistik_kaynagi: TEKLIF_SABLONU.istatistikKaynagi,
  ozellik_basligi: TEKLIF_SABLONU.ozellikBasligi,
  ozellikler: TEKLIF_SABLONU.ozellikler,
  adimlar: TEKLIF_SABLONU.adimlar,
  kapanis: TEKLIF_SABLONU.kapanis,
};
if (Object.keys(hazirMetinler).length !== Object.keys(TEKLIF_SABLONU).length) {
  throw new Error('Şablonun alanları değişti. Bu betiği ve teklif_belgesi.py dosyasını güncelleyin.');
}
writeFileSync(join(BURASI, 'teklif_sablonu.json'), `${JSON.stringify(hazirMetinler, null, 2)}\n`);

// Gömülü yazı tipi ve logo büyüktür. Eşlik dosyasında yerlerine işaret yazılır.
// Tam çıktının ve gömülü varlıkların SHA-256 özeti ayrıca saklanır. Böylece karşılaştırma yine bayt bayt yapılır.
const YAZI_TIPI_ISARETI = '@@YAZI_TIPI_CSS@@';
const LOGO_ISARETI = '@@LOGO_VERISI@@';
const ozet = (metin) => createHash('sha256').update(metin, 'utf8').digest('hex');
const kisalt = (html) =>
  html.split(TEKLIF_YAZI_TIPI_CSS).join(YAZI_TIPI_ISARETI).split(TEKLIF_LOGO_VERISI).join(LOGO_ISARETI);

const eslikYolu = join(BURASI, 'sablon_eslik.json');
const { epostalar, belgeler, onaylar, girdi } = JSON.parse(readFileSync(eslikYolu, 'utf8'));
const beklenen = {};
const ozetler = { yazi_tipi_css: ozet(TEKLIF_YAZI_TIPI_CSS), logo_verisi: ozet(TEKLIF_LOGO_VERISI) };
for (const ad of epostalar) {
  beklenen[`${ad}.html`] = epostaHtml(girdi[ad]);
  beklenen[`${ad}.metin`] = epostaMetni(girdi[ad]);
}
for (const ad of belgeler) {
  if (JSON.stringify(girdi[ad]).includes('@@')) throw new Error(`Girdide işaret var: ${ad}`);
  const html = teklifBelgesi(belgeCevir(girdi[ad]));
  beklenen[ad] = kisalt(html);
  if (beklenen[ad].includes('base64,')) throw new Error(`Gömülü veri kaldı: ${ad}`);
  ozetler[ad] = ozet(html);
}
// Kabul edilen teklifin çıktısı: belgenin sonuna onay sayfası eklenir. Girdi bir belgenin adını ve iki cümleyi taşır.
for (const ad of onaylar) {
  const { belge, onay } = girdi[ad];
  const html = onayEkli(teklifBelgesi(belgeCevir(girdi[belge])), onay);
  beklenen[ad] = kisalt(html);
  ozetler[ad] = ozet(html);
}
const eslik = {
  aciklama:
    'E-posta ve teklif belgesi şablonlarının eşlik verisi. Beklenen çıktıyı ön yüzün örnek API şablonları üretti: crmEpostaSablonu.ts ve crmTeklifBelgesi.ts. Belgedeki gömülü yazı tipi ve logo yerine işaret yazılır. Tam çıktının SHA-256 özeti `ozetler` alanındadır. Bu dosyayı eslik_uret.mjs betiği üretir. `girdi` alanı elle değiştirilebilir, öteki alanlar değiştirilmez.',
  epostalar,
  belgeler,
  onaylar,
  isaretler: { yazi_tipi_css: YAZI_TIPI_ISARETI, logo_verisi: LOGO_ISARETI },
  ozetler,
  girdi,
  beklenen,
};
writeFileSync(eslikYolu, `${JSON.stringify(eslik)}\n`);
console.log(`Yazıldı: ${epostalar.length} e-posta girdisi, ${belgeler.length} belge girdisi.`);
