/**
 * Ülke aramasının sözleri. Her satır bir ülkedir:
 * iki harfli kod, üç harfli kod, para birimi, araç plakasındaki ülke kodu, bilinen şehirler, kendi dilindeki ad.
 * Kodlar, para birimleri ve yerel adlar Unicode CLDR verisinden gelir. Ekranda gösterilmezler, yalnız aranırlar.
 */
const SATIRLAR = `
AD|AND|EUR|AND|Andorra la Vella|Andorra
AE|ARE|AED|UAE|Abu Dabi,Dubai,Şarika|الإمارات العربية المتحدة
AF|AFG|AFN|AFG|Kabil|افغانستان
AG|ATG|XCD|AG||Antigua & Barbuda
AI|AIA|XCD|||Anguilla
AL|ALB|ALL|AL|Tiran|Shqipëri
AM|ARM|AMD|AM|Erivan|Հայաստան
AO|AGO|AOA|ANG|Luanda|Angola
AR|ARG|ARS|RA|Buenos Aires|Argentina
AS|ASM|USD|||American Samoa
AT|AUT|EUR|A|Viyana,Wien|Österreich
AU|AUS|AUD|AUS|Kanberra,Sidney,Melbourne|Australia
AW|ABW|AWG|||Aruba
AX|ALA|EUR|AX||Åland
AZ|AZE|AZN|AZ|Bakü|Azərbaycan,Азәрбајҹан
BA|BIH|BAM|BIH|Saraybosna|Босна и Херцеговина,Bosna i Hercegovina
BB|BRB|BBD|BDS|Bridgetown|Barbados
BD|BGD|BDT|BD|Dakka|বাংলাদেশ
BE|BEL|EUR|B|Brüksel,Anvers|België,Belgique,Belgien
BF|BFA|XOF|BF|Vagadugu|Burkina Faso
BG|BGR|EUR BGN|BG|Sofya,Filibe|България
BH|BHR|BHD|BRN|Manama|البحرين
BI|BDI|BIF|RU|Gitega,Bujumbura|Uburundi,Burundi
BJ|BEN|XOF|BJ DY|Porto Novo,Cotonou|Bénin
BL|BLM|EUR|||Saint-Barthélemy
BM|BMU|BMD|||Bermuda
BN|BRN|BND|BRU|Bandar Seri Begavan|Brunei,بروني
BO|BOL|BOB|BOL|La Paz,Sucre|Bolivia
BQ|BES|USD|||Caribisch Nederland
BR|BRA|BRL|BR|Brasilia,Sao Paulo,Rio|Brasil
BS|BHS|BSD|BS|Nassau|Bahamas
BT|BTN|INR BTN||Thimphu|འབྲུག
BW|BWA|BWP|BW RB|Gaborone|Botswana
BY|BLR|BYN|BY|Minsk|Беларусь
BZ|BLZ|BZD|BH BZ|Belmopan|Belize
CA|CAN|CAD|CDN|Ottawa,Toronto|Canada
CC|CCK|AUD|||Cocos (Keeling) Islands
CD|COD|CDF|CGO|Kinşasa|Congo-Kinshasa
CF|CAF|XAF|RCA|Bangui|Ködörösêse tî Bêafrîka,République centrafricaine
CG|COG|XAF|RCB|Brazavil|Congo-Brazzaville
CH|CHE|CHF|CH|Bern,Zürih,Cenevre|Schweiz,Schwiiz,Suisse
CI|CIV|XOF|CI|Yamusukro,Abidjan|Côte d’Ivoire
CK|COK|NZD|||Cook Islands
CL|CHL|CLP|RCH|Santiago|Chile
CM|CMR|XAF|CAM CMR|Yaounde,Douala|Cameroun,Cameroon
CN|CHN|CNY|CHN|Pekin,Şanghay,Guangzhou|中国
CO|COL|COP|CO|Bogota|Colombia
CR|CRI|CRC|CR|San Jose|Costa Rica
CU|CUB|CUP|C|Havana|Cuba
CV|CPV|CVE||Praia|Cabo Verde
CW|CUW|XCG|||Kòrsou,Curaçao
CX|CXR|AUD|||Christmas Island
CY|CYP|EUR|CY|Lefkoşa,Limasol|Κύπρος,Kıbrıs
CZ|CZE|CZK|CZ|Prag|Česko
DE|DEU|EUR|D|Berlin,Münih,Frankfurt,Hamburg,Köln|Deutschland
DJ|DJI|DJF|DJI|Cibuti|Djibouti,جيبوتي
DK|DNK|DKK|DK|Kopenhag|Danmark
DM|DMA|XCD|WD|Roseau|Dominica
DO|DOM|DOP|DOM|Santo Domingo|República Dominicana
DZ|DZA|DZD|DZ|Cezayir,Oran|الجزائر,Algérie
EC|ECU|USD|EC|Kito|Ecuador
EE|EST|EUR|EST|Tallinn|Eesti
EG|EGY|EGP|ET|Kahire,İskenderiye|مصر
EH|ESH|MAD|||الصحراء الغربية
ER|ERI|ERN|ER|Asmara|ኤርትራ,Eritrea,إريتريا
ES|ESP|EUR|E|Madrid,Barselona|España
ET|ETH|ETB|ETH|Addis Ababa|ኢትዮጵያ
FI|FIN|EUR|FIN|Helsinki|Suomi,Finland
FJ|FJI|FJD|FJI|Suva|Fiji
FK|FLK|FKP|||Falkland Islands
FM|FSM|USD|FSM|Palikir|Micronesia
FO|FRO|DKK|FO||Føroyar
FR|FRA|EUR|F|Paris,Lyon,Marsilya|France
GA|GAB|XAF|G|Libreville|Gabon
GB|GBR|GBP|UK GB|Londra,London|United Kingdom
GD|GRD|XCD|WG|Saint Georges|Grenada
GE|GEO|GEL|GE|Tiflis,Batum|საქართველო
GF|GUF|EUR|||Guyane française
GG|GGY|GBP|GBG||Guernsey
GH|GHA|GHS|GH|Akra|Ghana
GI|GIB|GIP|GBZ||Gibraltar
GL|GRL|DKK|||Kalaallit Nunaat
GM|GMB|GMD|WAG|Banjul|Gambia
GN|GIN|GNF|RG|Konakri|Guinée
GP|GLP|EUR|||Guadeloupe
GQ|GNQ|XAF|GQ|Malabo|Guinea Ecuatorial,Guinée équatoriale,Guiné Equatorial
GR|GRC|EUR|GR|Atina,Selanik|Ελλάδα
GT|GTM|GTQ|GCA|Guatemala|Guatemala
GU|GUM|USD|||Guam
GW|GNB|XOF||Bissau|Guiné-Bissau
GY|GUY|GYD|GUY|Georgetown|Guyana
HK|HKG|HKD|HK||中國香港特別行政區,Hong Kong SAR China
HN|HND|HNL|HN|Tegucigalpa|Honduras
HR|HRV|EUR|HR|Zagreb|Hrvatska
HT|HTI|HTG USD|RH|Port au Prince|Haïti
HU|HUN|HUF|H|Budapeşte|Magyarország
ID|IDN|IDR|RI|Cakarta|Indonesia
IE|IRL|EUR|IRL|Dublin|Ireland,Éire
IL|ISR|ILS|IL|Kudüs,Tel Aviv|ישראל,إسرائيل
IM|IMN|GBP|GBM||Isle of Man,Ellan Vannin
IN|IND|INR|IND|Yeni Delhi,Mumbai|भारत,India
IO|IOT|USD|||British Indian Ocean Territory
IQ|IRQ|IQD|IRQ|Bağdat,Erbil,Musul,Basra|العراق
IR|IRN|IRR|IR|Tahran,Tebriz|ایران
IS|ISL|ISK|IS|Reykjavik|Ísland
IT|ITA|EUR|I|Roma,Milano|Italia
JE|JEY|GBP|GBJ||Jersey
JM|JAM|JMD|JA|Kingston|Jamaica
JO|JOR|JOD|HKJ|Amman|الأردن
JP|JPN|JPY|J|Tokyo|日本
KE|KEN|KES|EAK|Nairobi|Kenya
KG|KGZ|KGS|KG KS|Bişkek|Кыргызстан,Киргизия
KH|KHM|KHR|K|Phnom Penh|កម្ពុជា
KI|KIR|AUD||Tarawa|Kiribati
KM|COM|KMF||Moroni|جزر القمر
KN|KNA|XCD||Basseterre|St. Kitts & Nevis
KP|PRK|KPW|KP|Pyongyang|북한
KR|KOR|KRW|ROK|Seul|대한민국
KW|KWT|KWD|KWT|Kuveyt|الكويت
KY|CYM|KYD|||Cayman Islands
KZ|KAZ|KZT|KZ|Astana,Almatı|Казахстан,Қазақстан
LA|LAO|LAK|LAO|Vientiane|ລາວ
LB|LBN|LBP|RL|Beyrut|لبنان
LC|LCA|XCD|WL|Castries|St. Lucia
LI|LIE|CHF|FL|Vaduz|Liechtenstein,Liächteschtäi
LK|LKA|LKR|CL|Kolombo|ශ්‍රී ලංකාව,இலங்கை
LR|LBR|LRD|LB|Monrovia|Liberia
LS|LSO|ZAR LSL|LS|Maseru|Lesotho
LT|LTU|EUR|LT|Vilnius|Lietuva
LU|LUX|EUR|L|Lüksemburg|Luxembourg,Lëtzebuerg,Luxemburg
LV|LVA|EUR|LV|Riga|Latvija
LY|LBY|LYD|LAR|Trablus,Bingazi|ليبيا
MA|MAR|MAD|MA|Rabat,Kazablanka|المغرب,Maroc,Meṛṛuk
MC|MCO|EUR|MC|Monako|Monaco
MD|MDA|MDL|MD|Kişinev|Republica Moldova
ME|MNE|EUR|MNE|Podgorica|Crna Gora
MF|MAF|EUR|||Saint-Martin
MG|MDG|MGA|RM|Antananarivo|Madagasikara,Madagascar
MH|MHL|USD||Majuro|Marshall Islands
MK|MKD|MKD|NMK MK|Üsküp|Северна Македонија
ML|MLI|XOF|RMM|Bamako|Mali
MM|MMR|MMK|MYA BUR|Naypyidaw,Yangon|မြန်မာ
MN|MNG|MNT|MGL|Ulan Batur|Монгол
MO|MAC|MOP|||中國澳門特別行政區,Macau, RAE da China
MP|MNP|USD|||Northern Mariana Islands
MQ|MTQ|EUR|||Martinique
MR|MRT|MRU|RIM|Nuakşot|موريتانيا
MS|MSR|XCD|||Montserrat
MT|MLT|EUR|M|Valletta|Malta
MU|MUS|MUR|MS|Port Louis|Maurice,Mauritius
MV|MDV|MVR|MV|Male|ދިވެހި ރާއްޖެ
MW|MWI|MWK|MW|Lilongve|Malawi
MX|MEX|MXN|MEX|Meksiko|México
MY|MYS|MYR|MAL|Kuala Lumpur|Malaysia
MZ|MOZ|MZN|MOC|Maputo|Moçambique
NA|NAM|ZAR NAD|NAM|Windhoek|Namibia
NC|NCL|XPF|||Nouvelle-Calédonie
NE|NER|XOF|RN|Niamey|Niger
NF|NFK|AUD|||Norfolk Island
NG|NGA|NGN|WAN NGR|Abuja,Lagos|Nigeria,Nàìjíríà
NI|NIC|NIO|NIC|Managua|Nicaragua
NL|NLD|EUR|NL|Amsterdam,Rotterdam,Lahey|Nederland
NO|NOR|NOK|N|Oslo|Norge,Noreg
NP|NPL|NPR|NEP|Katmandu|नेपाल
NR|NRU|AUD|NAU|Yaren|Nauru
NU|NIU|NZD|||Niue
NZ|NZL|NZD|NZ|Wellington,Auckland|New Zealand,Aotearoa
OM|OMN|OMR|OM|Maskat|عُمان
PA|PAN|PAB USD|PA|Panama|Panamá
PE|PER|PEN|PE|Lima|Perú
PF|PYF|XPF|||Polynésie française
PG|PNG|PGK|PNG|Port Moresby|Papua Niugini,Papua New Guinea
PH|PHL|PHP|RP|Manila|Philippines,Pilipinas
PK|PAK|PKR|PK|İslamabad,Karaçi,Lahor|پاکستان,Pakistan
PL|POL|PLN|PL|Varşova|Polska
PM|SPM|EUR|||Saint-Pierre-et-Miquelon
PR|PRI|USD|||Puerto Rico
PS|PSE|ILS JOD|PS|Ramallah,Gazze|الأراضي الفلسطينية
PT|PRT|EUR|P|Lizbon,Porto|Portugal
PW|PLW|USD||Ngerulmud|Palau
PY|PRY|PYG|PY|Asuncion|Paraguai,Paraguay
QA|QAT|QAR|Q|Doha|قطر
RE|REU|EUR|||La Réunion
RO|ROU|RON|RO|Bükreş,Köstence|România
RS|SRB|RSD|SRB|Belgrad|Srbija,Србија
RU|RUS|RUB|RUS|Moskova|Россия
RW|RWA|RWF|RWA|Kigali|U Rwanda,Rwanda
SA|SAU|SAR|KSA SA|Riyad,Cidde,Mekke,Medine|المملكة العربية السعودية
SB|SLB|SBD||Honiara|Solomon Islands
SC|SYC|SCR|SY|Victoria|Seychelles
SD|SDN|SDG|SUD|Hartum|Sudan,السودان
SE|SWE|SEK|S|Stockholm|Sverige
SG|SGP|SGD|SGP|Singapur|Singapore,新加坡,Singapura
SH|SHN|SHP|||St. Helena
SI|SVN|EUR|SLO|Ljubljana|Slovenija
SJ|SJM|NOK|||Svalbard og Jan Mayen
SK|SVK|EUR|SK|Bratislava|Slovensko
SL|SLE|SLE|WAL|Freetown|Sierra Leone
SM|SMR|EUR|RSM|San Marino|San Marino
SN|SEN|XOF|SN|Dakar|Senegaal,Sénégal
SO|SOM|SOS|SO|Mogadişu|Soomaaliya,الصومال
SR|SUR|SRD|SME|Paramaribo|Suriname
SS|SSD|SSP|SSD|Cuba|South Sudan
ST|STP|STN||Sao Tome|São Tomé e Príncipe
SV|SLV|USD|ES|San Salvador|El Salvador
SX|SXM|XCG|||Sint Maarten,Sint-Maarten
SY|SYR|SYP|SYR|Şam,Halep|سوريا
SZ|SWZ|SZL|SD|Mbabane|Eswatini,eSwatini
TC|TCA|USD|||Turks & Caicos Islands
TD|TCD|XAF|TCH|Encemine|تشاد,Tchad
TG|TGO|XOF|TG|Lome|Togo
TH|THA|THB|T|Bangkok|ไทย
TJ|TJK|TJS|TJ|Duşanbe|Тоҷикистон
TK|TKL|NZD|||Tokelau
TL|TLS|USD|TL|Dili|Timor-Leste
TM|TKM|TMT|TM|Aşkabat|Türkmenistan
TN|TUN|TND|TN|Tunus|تونس,Tunisie
TO|TON|TOP||Nukualofa|Tonga
TR|TUR|TRY|TR|Ankara,İstanbul,İzmir|Türkiye
TT|TTO|TTD|TT|Port of Spain|Trinidad & Tobago
TV|TUV|AUD||Funafuti|Tuvalu
TW|TWN|TWD|RC|Taipei|台灣
TZ|TZA|TZS|EAT|Dodoma,Darüsselam|Tanzania
UA|UKR|UAH|UA|Kiev,Odessa|Україна,Украина
UG|UGA|UGX|EAU|Kampala|Uganda
US|USA|USD|USA|Washington,New York,Los Angeles|United States
UY|URY|UYU|ROU UY|Montevideo|Uruguay
UZ|UZB|UZS|UZ|Taşkent,Semerkant|Oʻzbekiston,Ўзбекистон
VA|VAT|EUR|V|Vatikan|Città del Vaticano
VC|VCT|XCD|WV|Kingstown|St. Vincent & Grenadines
VE|VEN|VES|YV|Karakas|Venezuela
VG|VGB|USD|||British Virgin Islands
VI|VIR|USD|||U.S. Virgin Islands
VN|VNM|VND|VN|Hanoi|Việt Nam
VU|VUT|VUV||Port Vila|Vanuatu
WF|WLF|XPF|||Wallis-et-Futuna
WS|WSM|WST||Apia|Samoa
XK|XKK|EUR|RKS|Priştine|Kosovë,Kosovo,Косово
YE|YEM|YER|YEM YAR|Sana,Aden|اليمن
YT|MYT|EUR|||Mayotte
ZA|ZAF|ZAR|ZA|Pretoria,Cape Town,Johannesburg|South Africa
ZM|ZMB|ZMW|RNR Z|Lusaka|Zambia
ZW|ZWE|USD ZWG|ZW|Harare|Zimbabwe
`;

export interface UlkeSozleri {
  uclu: string;
  paralar: readonly string[];
  plakalar: readonly string[];
  sehirler: readonly string[];
  yerelAdlar: readonly string[];
}

const bol = (metin: string | undefined, ayrac: string): string[] =>
  (metin ?? '').split(ayrac).filter(Boolean);

export const ULKE_SOZLERI: ReadonlyMap<string, UlkeSozleri> = new Map(
  SATIRLAR.trim()
    .split('\n')
    .map((satir) => {
      const [iso = '', uclu = '', paralar, plakalar, sehirler, yerelAdlar] = satir.split('|');
      return [
        iso,
        {
          uclu,
          paralar: bol(paralar, ' '),
          plakalar: bol(plakalar, ' '),
          sehirler: bol(sehirler, ','),
          yerelAdlar: bol(yerelAdlar, ','),
        },
      ];
    }),
);
