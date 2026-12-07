-- CreateEnum
CREATE TYPE "MovementKind" AS ENUM ('RECEIPT', 'ISSUE', 'TRANSFER', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "AdjustmentDirection" AS ENUM ('INCREASE', 'DECREASE');

-- CreateEnum
CREATE TYPE "ItemHistoryKind" AS ENUM ('CREATED', 'FIELD_CHANGE', 'NOTE');

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Item" (
    "id" TEXT NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "unitOfMeasure" VARCHAR(24) NOT NULL,
    "reorderLevel" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "categoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Item_reorderLevel_nonnegative" CHECK ("reorderLevel" >= 0)
);

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffLocation" (
    "userId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StaffLocation_pkey" PRIMARY KEY ("userId", "locationId")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "kind" "MovementKind" NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "adjustmentDirection" "AdjustmentDirection",
    "reason" VARCHAR(500),
    "locationId" TEXT,
    "sourceLocationId" TEXT,
    "destinationLocationId" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StockMovement_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "StockMovement_location_shape" CHECK (
      ("kind" = 'TRANSFER' AND "locationId" IS NULL AND "sourceLocationId" IS NOT NULL AND "destinationLocationId" IS NOT NULL AND "sourceLocationId" <> "destinationLocationId")
      OR
      ("kind" <> 'TRANSFER' AND "locationId" IS NOT NULL AND "sourceLocationId" IS NULL AND "destinationLocationId" IS NULL)
    ),
    CONSTRAINT "StockMovement_adjustment_shape" CHECK (
      ("kind" = 'ADJUSTMENT' AND "adjustmentDirection" IS NOT NULL AND "reason" IS NOT NULL AND length(trim("reason")) > 0)
      OR
      ("kind" <> 'ADJUSTMENT' AND "adjustmentDirection" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "ItemHistory" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "kind" "ItemHistoryKind" NOT NULL,
    "fieldName" VARCHAR(60),
    "oldValue" TEXT,
    "newValue" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ItemHistory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ItemHistory_content_shape" CHECK (
      ("kind" = 'CREATED' AND "fieldName" IS NULL AND "note" IS NULL AND "oldValue" IS NULL AND "newValue" IS NULL)
      OR
      ("kind" = 'FIELD_CHANGE' AND "fieldName" IS NOT NULL AND "note" IS NULL)
      OR
      ("kind" = 'NOTE' AND "note" IS NOT NULL AND "fieldName" IS NULL AND "oldValue" IS NULL AND "newValue" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "LowStockAlertState" (
    "itemId" TEXT NOT NULL,
    "dismissedAt" TIMESTAMP(3),
    "dismissedById" TEXT,
    CONSTRAINT "LowStockAlertState_pkey" PRIMARY KEY ("itemId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");
CREATE UNIQUE INDEX "Item_sku_key" ON "Item"("sku");
CREATE INDEX "Item_categoryId_archivedAt_idx" ON "Item"("categoryId", "archivedAt");
CREATE INDEX "Item_name_idx" ON "Item"("name");
CREATE UNIQUE INDEX "Location_name_key" ON "Location"("name");
CREATE INDEX "StaffLocation_locationId_idx" ON "StaffLocation"("locationId");
CREATE INDEX "StockMovement_itemId_createdAt_idx" ON "StockMovement"("itemId", "createdAt");
CREATE INDEX "StockMovement_locationId_createdAt_idx" ON "StockMovement"("locationId", "createdAt");
CREATE INDEX "StockMovement_sourceLocationId_createdAt_idx" ON "StockMovement"("sourceLocationId", "createdAt");
CREATE INDEX "StockMovement_destinationLocationId_createdAt_idx" ON "StockMovement"("destinationLocationId", "createdAt");
CREATE INDEX "StockMovement_recordedById_createdAt_idx" ON "StockMovement"("recordedById", "createdAt");
CREATE INDEX "ItemHistory_itemId_createdAt_idx" ON "ItemHistory"("itemId", "createdAt");

-- AddForeignKey
ALTER TABLE "Item" ADD CONSTRAINT "Item_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffLocation" ADD CONSTRAINT "StaffLocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffLocation" ADD CONSTRAINT "StaffLocation_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_sourceLocationId_fkey" FOREIGN KEY ("sourceLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_destinationLocationId_fkey" FOREIGN KEY ("destinationLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ItemHistory" ADD CONSTRAINT "ItemHistory_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ItemHistory" ADD CONSTRAINT "ItemHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LowStockAlertState" ADD CONSTRAINT "LowStockAlertState_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LowStockAlertState" ADD CONSTRAINT "LowStockAlertState_dismissedById_fkey" FOREIGN KEY ("dismissedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Keep the ledger and item history append-only, even if a future API path is written incorrectly.
CREATE FUNCTION prevent_append_only_record_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Rows in % are append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "StockMovement_append_only"
BEFORE UPDATE OR DELETE ON "StockMovement"
FOR EACH ROW EXECUTE FUNCTION prevent_append_only_record_change();

CREATE TRIGGER "ItemHistory_append_only"
BEFORE UPDATE OR DELETE ON "ItemHistory"
FOR EACH ROW EXECUTE FUNCTION prevent_append_only_record_change();
