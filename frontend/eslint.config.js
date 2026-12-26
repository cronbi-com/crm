import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const kok = path.dirname(fileURLToPath(import.meta.url));
const kaynak = path.join(kok, 'src');

/**
 * Katman sınırı kuralı (AGENTS.md §3).
 *
 * İzinler:
 * - ozellik/<ad>: kendi klasörü, katalog, tasarim, baglanti, uygulama/hooks,
 *   uygulama/bicim, uygulama/yuvalar, uygulama/adresler.
 * - katalog: tasarim, uygulama/bicim, uygulama/hooks, katalog.
 * - tasarim: yalnız tasarim.
 * - baglanti: yalnız baglanti.
 * - uygulama: her şey (kabuk özellikleri yükler).
 * - test: ortak test yardımcıları. Yalnız test dosyaları içe aktarır.
 *   Test dosyası adı `.test.` içerir ya da dosya bir `test/` klasöründedir.
 * Ekranlar uyarlayıcıyı doğrudan içe aktarmaz: `baglanti/oturum/uyarlayicilar/` yalnız
 * `baglanti/` içinden içe aktarılır.
 */
function hedefKatman(dosyaYolu) {
  const goreli = path.relative(kaynak, dosyaYolu).split(path.sep);
  if (goreli[0] === '..' || goreli.length === 0) {
    return null;
  }
  return goreli;
}

function cozumle(dosya, kaynakMetni) {
  if (kaynakMetni.startsWith('@/')) {
    return path.join(kaynak, kaynakMetni.slice(2));
  }
  if (kaynakMetni.startsWith('.')) {
    return path.resolve(path.dirname(dosya), kaynakMetni);
  }
  return null;
}

function testDosyasiMi(parcalar) {
  const ad = parcalar[parcalar.length - 1] ?? '';
  return /\.test\.[cm]?[jt]sx?$/.test(ad) || parcalar.slice(0, -1).includes('test');
}

function izinliMi(kimden, kime) {
  const [kKatman, kAlt] = kimden;
  const [hKatman, hAlt] = kime;
  if (kKatman === 'test' || kKatman === 'uygulama') {
    return true;
  }
  if (hKatman === 'test') {
    return testDosyasiMi(kimden);
  }
  if (hKatman === 'baglanti' && kime.includes('uyarlayicilar') && kKatman !== 'baglanti') {
    return false;
  }
  switch (kKatman) {
    case 'ozellik':
      if (hKatman === 'ozellik') {
        return hAlt === kAlt;
      }
      if (hKatman === 'uygulama') {
        return ['hooks', 'bicim', 'yuvalar.ts', 'yuvalar', 'adresler.ts', 'adresler'].includes(
          hAlt ?? '',
        );
      }
      return ['katalog', 'tasarim', 'baglanti'].includes(hKatman);
    case 'katalog':
      if (hKatman === 'uygulama') {
        return ['hooks', 'bicim'].includes(hAlt ?? '');
      }
      return ['katalog', 'tasarim'].includes(hKatman);
    case 'tasarim':
      return hKatman === 'tasarim';
    case 'baglanti':
      return hKatman === 'baglanti';
    default:
      return true;
  }
}

const sinirEklentisi = {
  rules: {
    'katman-siniri': {
      meta: {
        type: 'problem',
        messages: {
          yasak: '"{{kimden}}" katmanı "{{kime}}" yolunu içe aktaramaz (AGENTS.md §3).',
        },
        schema: [],
      },
      create(baglam) {
        const dosya = baglam.filename;
        const kimden = hedefKatman(dosya);
        if (!kimden) {
          return {};
        }
        function denetle(dugum, kaynakMetni) {
          if (typeof kaynakMetni !== 'string') {
            return;
          }
          const mutlak = cozumle(dosya, kaynakMetni);
          if (!mutlak) {
            return;
          }
          const kime = hedefKatman(mutlak);
          if (!kime) {
            return;
          }
          if (!izinliMi(kimden, kime)) {
            baglam.report({
              node: dugum,
              messageId: 'yasak',
              data: { kimden: kimden.slice(0, 2).join('/'), kime: kime.join('/') },
            });
          }
        }
        return {
          ImportDeclaration(dugum) {
            denetle(dugum, dugum.source.value);
          },
          ExportNamedDeclaration(dugum) {
            if (dugum.source) denetle(dugum, dugum.source.value);
          },
          ExportAllDeclaration(dugum) {
            denetle(dugum, dugum.source.value);
          },
          ImportExpression(dugum) {
            if (dugum.source.type === 'Literal') denetle(dugum, dugum.source.value);
          },
        };
      },
    },
  },
};

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dist-modul',
      'dist-modul-onizleme',
      'coverage',
      'playwright-report',
      'test-results',
      'node_modules',
      'public/mockServiceWorker.js',
      // Sohbet modülü başka bir depodan gelen durağan dosyadır. Kendi deposunda denetlenir.
      'public/sohbet-modul/**',
      'src/baglanti/api/tipler.ts',
      '.pane',
      // Öteki çalışanların çalışma kopyaları `.claude/worktrees/` altındadır. Bu depoya ait değildir.
      '.claude',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    // Anlık bildirimin servis çalışanı. Derlenmez, tarayıcı dosyayı olduğu gibi çalıştırır.
    files: ['public/anlik-servis.js'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser },
    },
    plugins: {
      'react-hooks': reactHooks,
      sinir: sinirEklentisi,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'sinir/katman-siniri': 'error',
    },
  },
  /*
   * Sekme ve seçim grupları yalnız katalogdaki ana parçalardan gelir: SekmeGrubu ve Sekmeler.
   * Böylece bütün sekmeler tek tasarımdan kalıtır. antd Segmented ve Tabs doğrudan kullanılmaz.
   */
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/katalog/SekmeGrubu/**', 'src/katalog/Sekmeler/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ImportDeclaration[source.value='antd'] > ImportSpecifier[imported.name=/^(Segmented|Tabs)$/]",
          message: 'Sekme için katalogdaki SekmeGrubu ya da Sekmeler parçasını kullanın.',
        },
      ],
    },
  },
  /*
   * Telefon kodu ile masaüstü kodu ayrı parçalardır.
   * Telefon kodu: `src/ozellik/<ad>/telefon.tsx` ve `src/ozellik/<ad>/telefon/`.
   * Masaüstü kodu: `src/ozellik/<ad>/masaustu.tsx` ve `src/ozellik/<ad>/masaustu/`.
   * Biri ötekini içe aktarırsa öteki yerleşimin kodu da indirilir. Bu kural bunu engeller.
   */
  {
    files: ['src/ozellik/*/telefon.tsx', 'src/ozellik/*/telefon/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)masaustu(\\.tsx?|/|$)|MasaustuKabugu',
              message: 'Telefon kodu masaüstü kodunu içe aktaramaz.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/ozellik/*/masaustu.tsx', 'src/ozellik/*/masaustu/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)telefon(\\.tsx?|/|$)|TelefonKabugu',
              message: 'Masaüstü kodu telefon kodunu içe aktaramaz.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs', '*.config.{js,ts}', 'eslint.config.js'],
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['testler/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
  },
);
