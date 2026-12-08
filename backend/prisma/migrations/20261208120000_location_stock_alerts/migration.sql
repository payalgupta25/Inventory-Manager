-- Allow a manager to override an item's default reorder point for one location.
CREATE TABLE "ItemLocationThreshold" (
    "itemId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "reorderLevel" DECIMAL(12,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ItemLocationThreshold_pkey" PRIMARY KEY ("itemId", "locationId"),
    CONSTRAINT "ItemLocationThreshold_reorderLevel_nonnegative" CHECK ("reorderLevel" >= 0)
);

CREATE INDEX "ItemLocationThreshold_locationId_idx" ON "ItemLocationThreshold"("locationId");

ALTER TABLE "ItemLocationThreshold"
  ADD CONSTRAINT "ItemLocationThreshold_itemId_fkey"
  FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ItemLocationThreshold"
  ADD CONSTRAINT "ItemLocationThreshold_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry any existing item-wide dismissal to each current location.
ALTER TABLE "LowStockAlertState" RENAME TO "LowStockAlertState_old";
CREATE TABLE "LowStockAlertState" (
    "itemId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "dismissedAt" TIMESTAMP(3),
    "dismissedById" TEXT,
    CONSTRAINT "LowStockAlertState_new_pkey" PRIMARY KEY ("itemId", "locationId")
);

INSERT INTO "LowStockAlertState" ("itemId", "locationId", "dismissedAt", "dismissedById")
SELECT old."itemId", location."id", old."dismissedAt", old."dismissedById"
FROM "LowStockAlertState_old" AS old
CROSS JOIN "Location" AS location;

DROP TABLE "LowStockAlertState_old";
ALTER TABLE "LowStockAlertState" RENAME CONSTRAINT "LowStockAlertState_new_pkey" TO "LowStockAlertState_pkey";

ALTER TABLE "LowStockAlertState"
  ADD CONSTRAINT "LowStockAlertState_itemId_fkey"
  FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LowStockAlertState"
  ADD CONSTRAINT "LowStockAlertState_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LowStockAlertState"
  ADD CONSTRAINT "LowStockAlertState_dismissedById_fkey"
  FOREIGN KEY ("dismissedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
