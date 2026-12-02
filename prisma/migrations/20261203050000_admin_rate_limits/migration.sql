CREATE TABLE "admin_rate_limits" (
    "key" TEXT NOT NULL,
    "hits" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "admin_rate_limits_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "admin_rate_limits_expires_at_idx" ON "admin_rate_limits"("expires_at");
