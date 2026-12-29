ALTER TABLE "expense_categories" ADD COLUMN "split" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "paid_both" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "split" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "expense_categories" SET "split" = true WHERE "name" = 'Casa';--> statement-breakpoint
UPDATE "expenses" SET "split" = true WHERE "category_id" IN (SELECT "id" FROM "expense_categories" WHERE "name" = 'Casa');
