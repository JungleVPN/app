import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBroadcastButtons1808000000000 implements MigrationInterface {
  name = 'AddBroadcastButtons1808000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "broadcasts" ADD "buttons" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "broadcasts" DROP COLUMN "buttons"`);
  }
}
