CREATE TABLE "shared_records" (
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"record_id" uuid NOT NULL,
	CONSTRAINT "shared_records_record" UNIQUE("user_id","key","record_id")
);
--> statement-breakpoint
ALTER TABLE "shared_records" ADD CONSTRAINT "shared_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shared_records_group" ON "shared_records" USING btree ("group_id");