import { Injectable, NotFoundException } from "@nestjs/common";

import { ParcelStatus, TrackImport } from "../../../prisma/generated";
import { PrismaService } from "../../../prisma/prisma.service";
import { createPaginationParams } from "../../../shared/pagination";
import {
  normalizeTrackNumbers,
  trackNumbersFromJson,
} from "../../../shared/track-numbers";
import { InvalidParcelRequestException } from "../exceptions/invalid-parcel-request.exception";
import { ParcelsService } from "../parcels.service";
import { UpsertParcelsStatusResult } from "../types/parcel-types";

export type ApplyTrackImportResult = {
  trackImport: TrackImport;
  /** null when the list was only saved. */
  result: UpsertParcelsStatusResult | null;
};

export class TrackImportNotFoundException extends NotFoundException {
  constructor() {
    super("track import not found");
  }
}

@Injectable()
export class TrackImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly parcels: ParcelsService,
  ) {}

  /** Saves the list first: if the status change fails, retry it from the list. */
  async create(
    fileName: string,
    trackNumbers: string[],
    status?: ParcelStatus,
  ): Promise<ApplyTrackImportResult> {
    const normalized = normalizeTrackNumbers(trackNumbers);
    const name = fileName.trim().slice(0, 255);
    if (normalized.length === 0) {
      throw new InvalidParcelRequestException("track numbers are required");
    }
    if (!name) {
      throw new InvalidParcelRequestException("file name is required");
    }

    const trackImport = await this.prisma.trackImport.create({
      data: {
        fileName: name,
        trackCount: normalized.length,
        trackNumbers: normalized,
      },
    });

    return status
      ? this.applyStatus(trackImport.id, status)
      : { result: null, trackImport };
  }

  /** Bulk status change for every track of the list, same rules as PUT /parcels/status. */
  async applyStatus(
    id: string,
    status: ParcelStatus,
  ): Promise<ApplyTrackImportResult> {
    const trackImport = await this.get(id);
    const result = await this.parcels.upsertStatus(
      trackNumbersFromJson(trackImport.trackNumbers),
      status,
    );
    const updated = await this.prisma.trackImport.update({
      data: { status, statusAppliedAt: new Date() },
      where: { id },
    });

    return { result, trackImport: updated };
  }

  async get(id: string): Promise<TrackImport> {
    const trackImport = await this.prisma.trackImport.findUnique({
      where: { id },
    });
    if (!trackImport) {
      throw new TrackImportNotFoundException();
    }
    return trackImport;
  }

  async list(page?: number, limit?: number) {
    const params = createPaginationParams(page, limit);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.trackImport.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.offset,
        take: params.limit,
      }),
      this.prisma.trackImport.count(),
    ]);

    return { items, limit: params.limit, page: params.page, total };
  }

  /** Removes the list only; parcels keep their statuses. */
  async delete(id: string): Promise<TrackImport> {
    const trackImport = await this.get(id);
    await this.prisma.trackImport.delete({ where: { id } });
    return trackImport;
  }
}
