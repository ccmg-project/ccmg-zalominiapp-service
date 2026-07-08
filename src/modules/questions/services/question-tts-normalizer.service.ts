import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeQuestionContent } from '../../../common/utils/text-sanitizer.util';
import {
  TtsAbbreviationService,
  TtsReplacementTargetType,
} from '../../tts-abbreviations/services/tts-abbreviation.service';

const VI_DIGIT_WORDS = [
  'không',
  'một',
  'hai',
  'ba',
  'bốn',
  'năm',
  'sáu',
  'bảy',
  'tám',
  'chín',
];

@Injectable()
export class QuestionTtsNormalizerService {
  constructor(
    private readonly ttsAbbreviationService: TtsAbbreviationService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Chuẩn hóa text trước khi gửi TTS: bỏ markup, thay viết tắt, xử lý số/ngày/khoảng trống.
   */
  async normalizeForSpeech(
    text: string, 
    targetType: TtsReplacementTargetType,
    language: string = 'vi'
  ) {
    const normalizedSource = this.stripHtmlLikeMarkup(
      normalizeQuestionContent(text),
    );
    const abbreviationResult =
      await this.ttsAbbreviationService.replaceAbbreviationsInText(
        normalizedSource,
        { targetType },
      );

    const expandedText = this.normalizeSpeechTokens(
      abbreviationResult.expandedText,
      language
    );

    return {
      originalText: normalizedSource,
      expandedText,
      appliedAbbreviations: abbreviationResult.appliedAbbreviations,
    };
  }

  private normalizeSpeechTokens(text: string, language: string): string {
    let result = this.normalizeBlankPlaceholders(text);
    
    // Chỉ áp dụng các quy tắc đọc số/kí tự tiếng Việt nếu ngôn ngữ là tiếng Việt
    if (language === 'vi') {
      result = this.normalizeSlashAsOr(result);
      result = this.normalizeLegalReference(result);
      result = this.normalizeDateForSpeech(result);
      result = this.normalizeGroupedInteger(result);
      result = this.normalizeDecimalNumber(result);
      result = this.normalizePercent(result);
    }
    
    return this.normalizeWhitespace(result);
  }

  private normalizeBlankPlaceholders(text: string): string {
    const pauseText = this.getBlankPauseText();
    return text
      .replace(/_{3,}|…{1,}|\.{3,}/gu, ` ${pauseText} `)
      .replace(/\[\[PAUSE_1500MS\]\]/g, pauseText);
  }

  private normalizeLegalReference(text: string): string {
    return text.replace(
      /\b(\d{1,4})\s*\/\s*((?:19|20|21)\d{2})\s*\/\s*([\p{L}\d-]+)\b/giu,
      (_match, docNumber, year, code) =>
        `số ${docNumber}, năm ${this.toVietnameseYear(year)} ${String(code)
          .replace(/-/g, ' ')
          .trim()}`,
    );
  }

  private normalizeDateForSpeech(text: string): string {
    return text.replace(
      /(?<!\d)(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})(?!\d)/g,
      (match, rawDay, rawMonth, year) => {
        const day = Number(rawDay);
        const month = Number(rawMonth);
        if (day < 1 || day > 31 || month < 1 || month > 12) return match;
        return `ngày ${this.toVietnameseInteger(day)} tháng ${this.toVietnameseInteger(month)} năm ${this.toVietnameseYear(year)}`;
      },
    );
  }

  private normalizeSlashAsOr(text: string): string {
    return text.replace(
      /([\p{L}][\p{L}\p{N}_-]*)\s*\/\s*([\p{L}][\p{L}\p{N}_-]*)/gu,
      '$1 hoặc $2',
    );
  }

  private normalizeGroupedInteger(text: string): string {
    return text.replace(
      /(?<![\p{L}\d])\d{1,3}(?:[.,\s]\d{3})+(?![\p{L}\d])/gu,
      (match) => this.toVietnameseInteger(Number(match.replace(/[.,\s]/g, ''))),
    );
  }

  private normalizeDecimalNumber(text: string): string {
    return text.replace(
      /(?<![\p{L}\d])(\d+)[,.](\d+)(?![\p{L}\d])/gu,
      (_match, integerPart, decimalPart) =>
        `${this.toVietnameseInteger(Number(integerPart))} phẩy ${String(
          decimalPart,
        )
          .split('')
          .map((digit) => VI_DIGIT_WORDS[Number(digit)] || digit)
          .join(' ')}`,
    );
  }

  private normalizePercent(text: string): string {
    return text.replace(
      /(?<![\p{L}\d])(\d+(?:[,.]\d+)?)\s*%/gu,
      (_match, value) => `${String(value).replace(',', '.')} phần trăm`,
    );
  }

  private normalizeWhitespace(text: string): string {
    return String(text || '')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  private stripHtmlLikeMarkup(text: string): string {
    return text.replace(/<[^>]+>/g, ' ');
  }

  private getBlankPauseText(): string {
    const configured =
      this.configService.get<string>('tts.everAi.blankPauseText') ||
      '\\n\\n\\n';
    const normalized = configured
      .replace(/\\r\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t');
    return /^\s+$/u.test(normalized) ? normalized : '\n\n\n';
  }

  private toVietnameseYear(value: string | number): string {
    const year = Number(value);
    if (!Number.isInteger(year) || year < 1000 || year > 2999) {
      return String(value);
    }

    const thousands = Math.floor(year / 1000);
    const hundreds = Math.floor((year % 1000) / 100);
    const tail = year % 100;
    const parts = [`${VI_DIGIT_WORDS[thousands]} nghìn`];

    if (hundreds > 0) parts.push(`${VI_DIGIT_WORDS[hundreds]} trăm`);
    if (hundreds === 0 && tail > 0) parts.push('không trăm');
    if (tail > 0)
      parts.push(this.toVietnameseTwoDigits(tail, parts.length > 1));
    return parts.join(' ');
  }

  private toVietnameseInteger(value: number): string {
    if (!Number.isInteger(value) || value < 0) return String(value);
    if (value === 0) return 'không';
    if (value < 100) return this.toVietnameseTwoDigits(value, false);

    const unitLabels = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
    const groups: number[] = [];
    let cursor = value;
    while (cursor > 0) {
      groups.unshift(cursor % 1000);
      cursor = Math.floor(cursor / 1000);
    }

    return groups
      .map((group, index) => {
        if (group === 0) return '';
        const unitIndex = groups.length - 1 - index;
        const groupText = this.toVietnameseThreeDigits(group, index > 0);
        return [groupText, unitLabels[unitIndex]].filter(Boolean).join(' ');
      })
      .filter(Boolean)
      .join(' ');
  }

  private toVietnameseThreeDigits(
    value: number,
    forceHundreds: boolean,
  ): string {
    const hundreds = Math.floor(value / 100);
    const tail = value % 100;
    const parts: string[] = [];

    if (hundreds > 0) parts.push(`${VI_DIGIT_WORDS[hundreds]} trăm`);
    if (hundreds === 0 && forceHundreds && tail > 0) parts.push('không trăm');
    if (tail > 0)
      parts.push(this.toVietnameseTwoDigits(tail, parts.length > 0));
    return parts.join(' ');
  }

  private toVietnameseTwoDigits(
    value: number,
    hasHundredsPrefix: boolean,
  ): string {
    const tens = Math.floor(value / 10);
    const units = value % 10;

    if (tens === 0) {
      return hasHundredsPrefix
        ? `linh ${VI_DIGIT_WORDS[units]}`
        : VI_DIGIT_WORDS[units];
    }
    if (tens === 1) {
      if (units === 0) return 'mười';
      if (units === 5) return 'mười lăm';
      return `mười ${VI_DIGIT_WORDS[units]}`;
    }
    if (units === 0) return `${VI_DIGIT_WORDS[tens]} mươi`;
    if (units === 1) return `${VI_DIGIT_WORDS[tens]} mươi mốt`;
    if (units === 4) return `${VI_DIGIT_WORDS[tens]} mươi tư`;
    if (units === 5) return `${VI_DIGIT_WORDS[tens]} mươi lăm`;
    return `${VI_DIGIT_WORDS[tens]} mươi ${VI_DIGIT_WORDS[units]}`;
  }
}
