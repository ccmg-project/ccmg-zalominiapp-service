/**
 * Converts exported legacy question JSON into the multilingual question shape.
 *
 * Usage:
 *   npx ts-node scripts/convert-question-json-multilingual.ts --input=legacy.json --output=questions.multilingual.json
 *
 * Notes:
 * - Input can be a single question object or an array of question objects.
 * - MongoDB Extended JSON values such as { "$oid": "..." } and { "$date": "..." } are preserved.
 * - The script creates translations.vi from legacy content/options/explanation/audioKey/annotations.
 * - It does not machine-translate content into en/th/ko/zh.
 */
import * as fs from 'fs';
import * as path from 'path';

type LegacyOption = {
  key?: unknown;
  text?: unknown;
  isCorrect?: unknown;
  audioKey?: unknown;
};

type QuestionObject = Record<string, any>;

const LEGACY_FIELDS = new Set([
  'content',
  'options',
  'explanation',
  'audioKey',
  'annotations',
]);

function readArgument(name: string): string {
  const prefix = `--${name}=`;
  return (
    process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length) ||
    ''
  );
}

function cleanString(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .trim();
}

function normalizeAudioKey(value: unknown): string {
  return cleanString(value).replace(/^\/+/, '');
}

function normalizeOptionKey(value: unknown, index: number): string {
  return cleanString(value || String.fromCharCode(65 + index)).toUpperCase();
}

function resolveCorrectAnswerId(question: QuestionObject): string {
  const existing = cleanString(question.correctAnswerId).toUpperCase();
  if (existing) return existing;

  const options = Array.isArray(question.options)
    ? (question.options as LegacyOption[])
    : [];
  const correctOptions = options.filter((option) => option.isCorrect === true);
  if (correctOptions.length !== 1) {
    throw new Error(
      `Question ${readQuestionId(question)} must have exactly one correct option; found ${correctOptions.length}`,
    );
  }

  return cleanString(correctOptions[0].key).toUpperCase();
}

function buildViTranslation(question: QuestionObject) {
  const options = Array.isArray(question.options)
    ? (question.options as LegacyOption[])
    : [];

  const answers = options.map((option, index) => {
    const id = normalizeOptionKey(option.key, index);
    const text = cleanString(option.text);
    if (!id || !text) {
      throw new Error(
        `Question ${readQuestionId(question)} has an option missing key or text`,
      );
    }

    return {
      id,
      text,
      audioKey: normalizeAudioKey(option.audioKey),
    };
  });

  if (answers.length < 2) {
    throw new Error(`Question ${readQuestionId(question)} must have at least 2 answers`);
  }

  return {
    content: cleanString(question.content),
    answers,
    explanation: cleanString(question.explanation),
    audioKey: normalizeAudioKey(question.audioKey),
    annotations: Array.isArray(question.annotations) ? question.annotations : [],
  };
}

function convertQuestion(question: QuestionObject): QuestionObject {
  const correctAnswerId = resolveCorrectAnswerId(question);
  const existingTranslations =
    question.translations && typeof question.translations === 'object'
      ? question.translations
      : {};
  const converted: QuestionObject = {
    ...question,
    correctAnswerId,
    translations: {
      ...existingTranslations,
      vi: existingTranslations.vi || buildViTranslation(question),
    },
  };

  for (const field of LEGACY_FIELDS) {
    delete converted[field];
  }

  return converted;
}

function readQuestionId(question: QuestionObject): string {
  const rawId = question._id;
  if (rawId && typeof rawId === 'object' && '$oid' in rawId) {
    return String(rawId.$oid);
  }
  return cleanString(rawId) || '<unknown>';
}

function main(): void {
  const inputPath = readArgument('input');
  const outputPath = readArgument('output');

  if (!inputPath || !outputPath) {
    throw new Error(
      'Missing arguments. Usage: npx ts-node scripts/convert-question-json-multilingual.ts --input=legacy.json --output=questions.multilingual.json',
    );
  }

  const absoluteInputPath = path.resolve(inputPath);
  const absoluteOutputPath = path.resolve(outputPath);
  const raw = fs.readFileSync(absoluteInputPath, 'utf8');
  const parsed = JSON.parse(raw);
  const sourceQuestions = Array.isArray(parsed) ? parsed : [parsed];
  const convertedQuestions = sourceQuestions.map(convertQuestion);
  const output = Array.isArray(parsed) ? convertedQuestions : convertedQuestions[0];

  fs.mkdirSync(path.dirname(absoluteOutputPath), { recursive: true });
  fs.writeFileSync(absoluteOutputPath, `${JSON.stringify(output, null, 2)}\n`);

  console.log(
    `Converted ${convertedQuestions.length} question(s): ${absoluteOutputPath}`,
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
