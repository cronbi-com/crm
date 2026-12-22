// Spectral 6.17 OpenAPI 3.1 şemasında yol öğesinin `$ref` alanı eksik.
// Bu yüzden `oas3-schema` kuralı ayrı dosyaya bağlanan yol öğelerini hatalı sayar.
// Bu işlev aynı doğrulayıcıyı çözülmüş belgeye uygular. Böylece yol dosyalarının içi de denetlenir.
import { oas } from '@stoplight/spectral-rulesets';

export default oas.rules['oas3-schema'].then.function;
