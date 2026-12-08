import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPromoMetadata1807000000000 implements MigrationInterface {
  name = 'AddPromoMetadata1807000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "promos" ADD "metadata" jsonb`);
    await queryRunner.query(
      `UPDATE "promos" SET "metadata" = '{"type":"welcome"}'::jsonb WHERE "code" LIKE 'WELCOME\\_%' OR "code" LIKE 'WELLCOME\\_%'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "promos" DROP COLUMN "metadata"`);
  }
}
