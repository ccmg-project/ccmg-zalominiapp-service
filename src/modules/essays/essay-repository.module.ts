import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EssayRepository } from './repositories/essay.repository';
import { Essay, EssaySchema } from './schemas/essay.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Essay.name, schema: EssaySchema }]),
  ],
  providers: [EssayRepository],
  exports: [EssayRepository],
})
export class EssayRepositoryModule {}
