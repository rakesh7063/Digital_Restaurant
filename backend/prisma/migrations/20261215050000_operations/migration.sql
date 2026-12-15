-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'UPI');

-- CreateEnum
CREATE TYPE "RequestKind" AS ENUM ('WAITER', 'WATER', 'BILL');

-- AlterTable
ALTER TABLE "TableSession" ADD COLUMN     "unsettled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Order" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "sessionId" UUID NOT NULL,
    "number" VARCHAR(12) NOT NULL,
    "requestId" UUID NOT NULL,
    "quote" CHAR(64) NOT NULL,
    "tableName" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "total" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "orderId" UUID NOT NULL,
    "menuItemId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "lineTotal" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitchenTicket" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "orderId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3),
    "readyAt" TIMESTAMPTZ(3),

    CONSTRAINT "KitchenTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitchenTicketItem" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "ticketId" UUID NOT NULL,
    "orderItemId" UUID NOT NULL,

    CONSTRAINT "KitchenTicketItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bill" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "sessionId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "tableName" TEXT NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "paidAt" TIMESTAMPTZ(3),

    CONSTRAINT "Bill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillItem" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "billId" UUID NOT NULL,
    "orderItemId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "lineTotal" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "BillItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "billId" UUID NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "recordedBy" UUID NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceRequest" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "sessionId" UUID NOT NULL,
    "kind" "RequestKind" NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ServiceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "sessionId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "resourceId" UUID NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "resourceId" UUID NOT NULL,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Order_restaurantId_status_createdAt_idx" ON "Order"("restaurantId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_restaurantId_id_key" ON "Order"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Order_restaurantId_number_key" ON "Order"("restaurantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Order_restaurantId_sessionId_requestId_key" ON "Order"("restaurantId", "sessionId", "requestId");

-- CreateIndex
CREATE INDEX "OrderItem_restaurantId_menuItemId_idx" ON "OrderItem"("restaurantId", "menuItemId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_restaurantId_id_key" ON "OrderItem"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_restaurantId_orderId_menuItemId_key" ON "OrderItem"("restaurantId", "orderId", "menuItemId");

-- CreateIndex
CREATE UNIQUE INDEX "KitchenTicket_restaurantId_id_key" ON "KitchenTicket"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "KitchenTicket_restaurantId_orderId_key" ON "KitchenTicket"("restaurantId", "orderId");

-- CreateIndex
CREATE INDEX "KitchenTicketItem_restaurantId_ticketId_idx" ON "KitchenTicketItem"("restaurantId", "ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "KitchenTicketItem_restaurantId_id_key" ON "KitchenTicketItem"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "KitchenTicketItem_restaurantId_orderItemId_key" ON "KitchenTicketItem"("restaurantId", "orderItemId");

-- CreateIndex
CREATE INDEX "Bill_restaurantId_createdAt_idx" ON "Bill"("restaurantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Bill_restaurantId_id_key" ON "Bill"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Bill_restaurantId_sessionId_key" ON "Bill"("restaurantId", "sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Bill_restaurantId_number_key" ON "Bill"("restaurantId", "number");

-- CreateIndex
CREATE INDEX "BillItem_restaurantId_billId_idx" ON "BillItem"("restaurantId", "billId");

-- CreateIndex
CREATE UNIQUE INDEX "BillItem_restaurantId_id_key" ON "BillItem"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BillItem_restaurantId_orderItemId_key" ON "BillItem"("restaurantId", "orderItemId");

-- CreateIndex
CREATE INDEX "Payment_restaurantId_createdAt_idx" ON "Payment"("restaurantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_restaurantId_id_key" ON "Payment"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_restaurantId_billId_key" ON "Payment"("restaurantId", "billId");

-- CreateIndex
CREATE INDEX "ServiceRequest_restaurantId_resolvedAt_createdAt_idx" ON "ServiceRequest"("restaurantId", "resolvedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceRequest_restaurantId_id_key" ON "ServiceRequest"("restaurantId", "id");

-- CreateIndex
CREATE INDEX "Notification_restaurantId_createdAt_idx" ON "Notification"("restaurantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_restaurantId_id_key" ON "Notification"("restaurantId", "id");

-- CreateIndex
CREATE INDEX "AuditLog_restaurantId_createdAt_idx" ON "AuditLog"("restaurantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuditLog_restaurantId_id_key" ON "AuditLog"("restaurantId", "id");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_restaurantId_sessionId_fkey" FOREIGN KEY ("restaurantId", "sessionId") REFERENCES "TableSession"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_restaurantId_orderId_fkey" FOREIGN KEY ("restaurantId", "orderId") REFERENCES "Order"("restaurantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_restaurantId_menuItemId_fkey" FOREIGN KEY ("restaurantId", "menuItemId") REFERENCES "MenuItem"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenTicket" ADD CONSTRAINT "KitchenTicket_restaurantId_orderId_fkey" FOREIGN KEY ("restaurantId", "orderId") REFERENCES "Order"("restaurantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenTicketItem" ADD CONSTRAINT "KitchenTicketItem_restaurantId_ticketId_fkey" FOREIGN KEY ("restaurantId", "ticketId") REFERENCES "KitchenTicket"("restaurantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenTicketItem" ADD CONSTRAINT "KitchenTicketItem_restaurantId_orderItemId_fkey" FOREIGN KEY ("restaurantId", "orderItemId") REFERENCES "OrderItem"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_restaurantId_sessionId_fkey" FOREIGN KEY ("restaurantId", "sessionId") REFERENCES "TableSession"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillItem" ADD CONSTRAINT "BillItem_restaurantId_billId_fkey" FOREIGN KEY ("restaurantId", "billId") REFERENCES "Bill"("restaurantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillItem" ADD CONSTRAINT "BillItem_restaurantId_orderItemId_fkey" FOREIGN KEY ("restaurantId", "orderItemId") REFERENCES "OrderItem"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_restaurantId_billId_fkey" FOREIGN KEY ("restaurantId", "billId") REFERENCES "Bill"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_restaurantId_recordedBy_fkey" FOREIGN KEY ("restaurantId", "recordedBy") REFERENCES "User"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_restaurantId_sessionId_fkey" FOREIGN KEY ("restaurantId", "sessionId") REFERENCES "TableSession"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_restaurantId_sessionId_fkey" FOREIGN KEY ("restaurantId", "sessionId") REFERENCES "TableSession"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_restaurantId_actorId_fkey" FOREIGN KEY ("restaurantId", "actorId") REFERENCES "User"("restaurantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "one_pending_request" ON "ServiceRequest" ("restaurantId","sessionId",kind) WHERE "resolvedAt" IS NULL;
ALTER TABLE "OrderItem" ADD CHECK (quantity BETWEEN 1 AND 99 AND "unitPrice" > 0 AND "lineTotal" = quantity * "unitPrice");
ALTER TABLE "BillItem" ADD CHECK (quantity BETWEEN 1 AND 99 AND "unitPrice" > 0 AND "lineTotal" = quantity * "unitPrice");
ALTER TABLE "Payment" ADD CHECK (amount > 0);
