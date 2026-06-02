import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  UserFlashcardData,
  UserFlashcardDataDocument,
} from '../schemas/user-flashcard-data.schema';

@Injectable()
export class UserFlashcardDataRepository {
  constructor(
    @InjectModel(UserFlashcardData.name)
    private readonly model: Model<UserFlashcardDataDocument>,
  ) {}

  // ── Card Progress ─────────────────────────────────────────────────────

  async updateCardProgress(
    userId: string,
    cardId: string,
    data: { isMarked?: boolean; isCompleted?: boolean },
  ): Promise<{ cardId: string; isMarked: boolean; isCompleted: boolean }> {
    const setFields: Record<string, boolean> = {};
    if (data.isMarked !== undefined)
      setFields[`cardProgress.${cardId}.isMarked`] = data.isMarked;
    if (data.isCompleted !== undefined)
      setFields[`cardProgress.${cardId}.isCompleted`] = data.isCompleted;

    // Upsert: create doc if not exists, ensure card defaults
    await this.model.updateOne(
      {
        userId: new Types.ObjectId(userId),
        [`cardProgress.${cardId}`]: { $exists: false },
      },
      {
        $set: {
          [`cardProgress.${cardId}`]: { isMarked: false, isCompleted: false },
        },
      },
      { upsert: true },
    );

    const doc = await this.model
      .findOneAndUpdate(
        { userId: new Types.ObjectId(userId) },
        { $set: setFields },
        { new: true },
      )
      .exec();

    const progress = doc?.cardProgress?.get(cardId);
    return {
      cardId,
      isMarked: progress?.isMarked ?? false,
      isCompleted: progress?.isCompleted ?? false,
    };
  }

  async getCardProgress(
    userId: string,
    cardIds: string[],
  ): Promise<Map<string, { isMarked: boolean; isCompleted: boolean }>> {
    const doc = await this.model
      .findOne({ userId: new Types.ObjectId(userId) })
      .select('cardProgress')
      .exec();

    const result = new Map<
      string,
      { isMarked: boolean; isCompleted: boolean }
    >();
    if (doc?.cardProgress) {
      for (const cardId of cardIds) {
        const p = doc.cardProgress.get(cardId);
        if (p) result.set(cardId, p);
      }
    }
    return result;
  }

  // ── Saved Sets ────────────────────────────────────────────────────────

  async toggleSaveSet(
    userId: string,
    setId: string,
  ): Promise<{ saved: boolean }> {
    const oid = new Types.ObjectId(userId);
    const setOid = new Types.ObjectId(setId);

    // Ensure document exists
    await this.model.updateOne(
      { userId: oid },
      { $setOnInsert: { cardProgress: {}, savedSets: [] } },
      { upsert: true },
    );

    const doc = await this.model
      .findOne({ userId: oid })
      .select('savedSets')
      .exec();
    const alreadySaved = doc?.savedSets?.some((s) => s.toString() === setId);

    if (alreadySaved) {
      await this.model.updateOne(
        { userId: oid },
        { $pull: { savedSets: setOid } },
      );
      return { saved: false };
    } else {
      await this.model.updateOne(
        { userId: oid },
        { $addToSet: { savedSets: setOid } },
      );
      return { saved: true };
    }
  }

  async getSavedSets(userId: string): Promise<string[]> {
    const doc = await this.model
      .findOne({ userId: new Types.ObjectId(userId) })
      .select('savedSets')
      .exec();
    return doc?.savedSets?.map((s) => s.toString()) ?? [];
  }
}
