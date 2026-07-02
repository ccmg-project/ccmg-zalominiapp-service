export enum RankingEventType {
  DAILY_LOGIN = 'daily_login',
  VIDEO_LESSON_COMPLETE = 'video_lesson_complete',
  INTERACTIVE_LESSON_COMPLETE = 'interactive_lesson_complete',
  CORRECT_QUESTION = 'correct_question',
  PRACTICE_COMPLETE = 'practice_complete',
  MOCK_EXAM_SUBMIT = 'mock_exam_submit',
  MINI_GAME_COMPLETE = 'mini_game_complete',
  DAILY_MISSION_COMPLETE = 'daily_mission_complete',
  WEEKLY_MISSION_COMPLETE = 'weekly_mission_complete',
  LEARNING_STREAK = 'learning_streak',
}

export interface TierDefinition {
  code: string;
  name: string;
  threshold: number;
  order: number;
}

export interface RankingPointRules {
  dailyLogin: number;
  videoLessonComplete: number;
  interactiveLessonComplete: number;
  correctQuestion: number;
  practiceComplete: number;
  practiceScore90Bonus: number;
  practiceScore100Bonus: number;
  mockExamSubmit: number;
  mockExamPassedBonus: number;
  miniGameComplete: number;
  miniGameFirstCompletionBonus: number;
  miniGamePerfectBonus: number;
  dailyMissionComplete: number;
  weeklyMissionComplete: number;
  learningStreak: Record<string, number>;
}

export interface AwardPointInput {
  userId: string;
  eventType: RankingEventType | string;
  sourceId: string;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
  occurredAt?: Date;
}

export interface AwardPointResult {
  requestedPoints: number;
  awardedPoints: number;
  totalPoints: number;
  tier: TierDefinition;
  previousTier?: TierDefinition;
  tierChanged: boolean;
  dailyCapReached: boolean;
  dailyCapApplied: boolean;
}
