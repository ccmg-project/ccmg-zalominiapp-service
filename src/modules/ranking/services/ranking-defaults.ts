import {
  RankingEventType,
  RankingPointRules,
  TierDefinition,
} from '../interfaces/ranking.interface';

export const DEFAULT_DAILY_POINT_CAP = 3000;

export const DEFAULT_TIER_DEFINITIONS: TierDefinition[] = [
  { code: 'bronze_i', name: 'Đồng I', threshold: 0, order: 1 },
  { code: 'bronze_ii', name: 'Đồng II', threshold: 500, order: 2 },
  { code: 'bronze_iii', name: 'Đồng III', threshold: 2000, order: 3 },
  { code: 'silver_i', name: 'Bạc I', threshold: 5000, order: 4 },
  { code: 'silver_ii', name: 'Bạc II', threshold: 10000, order: 5 },
  { code: 'silver_iii', name: 'Bạc III', threshold: 20000, order: 6 },
  { code: 'gold_i', name: 'Vàng I', threshold: 40000, order: 7 },
  { code: 'gold_ii', name: 'Vàng II', threshold: 70000, order: 8 },
  { code: 'gold_iii', name: 'Vàng III', threshold: 120000, order: 9 },
  { code: 'platinum_i', name: 'Bạch Kim I', threshold: 200000, order: 10 },
  { code: 'platinum_ii', name: 'Bạch Kim II', threshold: 350000, order: 11 },
  { code: 'platinum_iii', name: 'Bạch Kim III', threshold: 550000, order: 12 },
  { code: 'diamond_i', name: 'Kim Cương I', threshold: 850000, order: 13 },
  { code: 'diamond_ii', name: 'Kim Cương II', threshold: 1300000, order: 14 },
  { code: 'diamond_iii', name: 'Kim Cương III', threshold: 2000000, order: 15 },
  { code: 'master_i', name: 'Cao Thủ I', threshold: 3000000, order: 16 },
  { code: 'master_ii', name: 'Cao Thủ II', threshold: 4500000, order: 17 },
  { code: 'master_iii', name: 'Cao Thủ III', threshold: 6500000, order: 18 },
  { code: 'legend', name: 'Huyền Thoại', threshold: 10000000, order: 19 },
];

export const DEFAULT_POINT_RULES: RankingPointRules = {
  dailyLogin: 10,
  videoLessonComplete: 30,
  interactiveLessonComplete: 60,
  correctQuestion: 2,
  practiceComplete: 80,
  practiceScore90Bonus: 20,
  practiceScore100Bonus: 50,
  mockExamSubmit: 120,
  mockExamPassedBonus: 80,
  miniGameComplete: 40,
  miniGameFirstCompletionBonus: 20,
  miniGamePerfectBonus: 30,
  dailyMissionComplete: 100,
  weeklyMissionComplete: 500,
  learningStreak: {
    '3': 50,
    '7': 150,
    '15': 300,
    '30': 700,
  },
};

export const SINGLE_REWARD_EVENTS = new Set<string>([
  RankingEventType.DAILY_LOGIN,
  RankingEventType.VIDEO_LESSON_COMPLETE,
  RankingEventType.INTERACTIVE_LESSON_COMPLETE,
  RankingEventType.PRACTICE_COMPLETE,
  RankingEventType.MOCK_EXAM_SUBMIT,
  RankingEventType.MINI_GAME_COMPLETE,
  RankingEventType.DAILY_MISSION_COMPLETE,
  RankingEventType.WEEKLY_MISSION_COMPLETE,
  RankingEventType.LEARNING_STREAK,
]);
