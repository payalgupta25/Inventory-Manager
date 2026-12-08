ALTER TABLE "StockMovement" ADD COLUMN "importKey" VARCHAR(120);

CREATE UNIQUE INDEX "StockMovement_importKey_key" ON "StockMovement"("importKey");
