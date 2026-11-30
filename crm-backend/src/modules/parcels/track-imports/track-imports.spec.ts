import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ParcelStatus } from "../../../prisma/generated";
import { TrackImportsService } from "./track-imports.service";

function setup() {
  const rows = new Map<string, Record<string, unknown>>();
  const statusCalls: Array<{ tracks: string[]; status: ParcelStatus }> = [];
  const prisma = {
    trackImport: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: "import-1", status: null, statusAppliedAt: null, ...data };
        rows.set(row.id, row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        rows.get(where.id) ?? null,
      update: async ({
        data,
        where,
      }: {
        data: Record<string, unknown>;
        where: { id: string };
      }) => {
        const row = { ...rows.get(where.id), ...data };
        rows.set(where.id, row);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => rows.delete(where.id),
    },
  };
  const parcels = {
    upsertStatus: async (tracks: string[], status: ParcelStatus) => {
      statusCalls.push({ tracks, status });
      return { created: [], skipped: ["ISSUED-1"], updated: tracks.slice(1), unchanged: 0 };
    },
  };
  const service = new TrackImportsService(prisma as never, parcels as never);
  return { rows, service, statusCalls };
}

describe("TrackImportsService", () => {
  it("saves the file's tracks once, normalized, and applies the chosen status", async () => {
    const { service, statusCalls } = setup();

    const { result, trackImport } = await service.create(
      "  партия 12.xlsx ",
      [" yt123 ", "YT123", "issued-1", ""],
      ParcelStatus.shipped,
    );

    assert.equal(trackImport.fileName, "партия 12.xlsx");
    assert.deepEqual(trackImport.trackNumbers, ["YT123", "ISSUED-1"]);
    assert.equal(trackImport.trackCount, 2);
    assert.equal(trackImport.status, ParcelStatus.shipped);
    assert.ok(trackImport.statusAppliedAt instanceof Date);
    assert.deepEqual(statusCalls, [
      { tracks: ["YT123", "ISSUED-1"], status: ParcelStatus.shipped },
    ]);
    assert.deepEqual(result?.skipped, ["ISSUED-1"]);
  });

  it("only saves the list without a status, and changes it later from the list", async () => {
    const { service, statusCalls } = setup();

    const saved = await service.create("list.csv", ["A1", "B2"]);
    assert.equal(saved.result, null);
    assert.equal(saved.trackImport.status, null);
    assert.equal(statusCalls.length, 0);

    const applied = await service.applyStatus("import-1", ParcelStatus.koksh);
    assert.equal(applied.trackImport.status, ParcelStatus.koksh);
    assert.deepEqual(statusCalls, [
      { tracks: ["A1", "B2"], status: ParcelStatus.koksh },
    ]);
  });

  it("rejects an empty list and an unknown import", async () => {
    const { service } = setup();

    await assert.rejects(service.create("empty.xlsx", [" ", ""]), /track numbers are required/);
    await assert.rejects(service.applyStatus("missing", ParcelStatus.added), /track import not found/);
  });
});
