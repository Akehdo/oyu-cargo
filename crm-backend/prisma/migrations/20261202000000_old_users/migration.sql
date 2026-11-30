-- Clients from the base kept before the cabinet existed, imported from Excel
-- in the CRM. Their codes are reserved: new clients never get them.
CREATE TABLE "old_users" (
    "id" UUID NOT NULL,
    "code" INTEGER,
    "phone" VARCHAR(20) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "city" VARCHAR(100),
    "registered_user_id" UUID,
    "registered_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "old_users_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "old_users_code_key" ON "old_users"("code");
CREATE UNIQUE INDEX "old_users_phone_key" ON "old_users"("phone");
CREATE UNIQUE INDEX "old_users_registered_user_id_key" ON "old_users"("registered_user_id");
CREATE INDEX "old_users_registered_at_idx" ON "old_users"("registered_at");

-- Deleting the account returns the client to "not registered".
ALTER TABLE "old_users" ADD CONSTRAINT "old_users_registered_user_id_fkey" FOREIGN KEY ("registered_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
