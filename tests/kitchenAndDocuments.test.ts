import test from "node:test";
import assert from "node:assert/strict";
import { initEventSubscriptions } from "../src/app/eventRegistrar";
import { inventoryService } from "../src/services/inventoryService";
import { documentService } from "../src/services/documentService";

initEventSubscriptions();

test("Kitchen addItem, logConsumption, and logWaste update stock and trigger low stock status", async () => {
  const created = inventoryService.addItem({
    name: "Toor Dal",
    category: "Groceries",
    unit: "kg",
    currentStock: 10,
    minStock: 4,
    maxStock: 30,
    reorderLevel: 6,
    purchaseCost: 140,
    averageCost: 140,
    supplier: "Bangalore Wholesale Grocers",
  });

  assert.equal(created.status, "In Stock");

  await inventoryService.logConsumption({
    itemId: created.id,
    quantity: 5,
    loggedBy: "Kitchen Staff",
    notes: "Lunch batch",
  });

  let updated = inventoryService.getItems().find((i) => i.id === created.id)!;
  assert.equal(updated.currentStock, 5);

  await inventoryService.logWaste({
    itemId: created.id,
    quantity: 2,
    reason: "Spoiled",
    loggedBy: "Kitchen Staff",
    notes: "Moisture spoil",
  });

  updated = inventoryService.getItems().find((i) => i.id === created.id)!;
  assert.equal(updated.currentStock, 3);
  assert.equal(updated.status, "Low Stock");
});

test("Document add, verify, replace version, archive, and delete workflows work cleanly", async () => {
  const doc = await documentService.addDocument({
    name: "Test Rent Lease",
    entityType: "Student",
    entityId: "STU-94821",
    entityName: "Ramesh Kumar",
    type: "Agreement",
    fileName: "lease_v1.pdf",
    fileSize: "1.2 MB",
    uploadedBy: "Operations Staff",
    tags: ["Lease"],
  });

  assert.equal(doc.verificationStatus, "Pending");

  await documentService.verifyDocument(doc.id, "Verified", "Approved", "Owner");
  let loaded = documentService.getDocuments().find((d) => d.id === doc.id)!;
  assert.equal(loaded.verificationStatus, "Verified");

  documentService.replaceDocumentVersion(doc.id, "lease_v2.pdf", "1.5 MB", "Operations Staff");
  loaded = documentService.getDocuments().find((d) => d.id === doc.id)!;
  assert.equal(loaded.versions.length, 2);
  assert.equal(loaded.verificationStatus, "Pending");

  documentService.archiveDocument(doc.id);
  loaded = documentService.getDocuments().find((d) => d.id === doc.id)!;
  assert.equal(loaded.archived, true);

  documentService.deleteDocument(doc.id);
  assert.equal(documentService.getDocuments().some((d) => d.id === doc.id), false);
});
