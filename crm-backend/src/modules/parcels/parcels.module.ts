import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { ParcelsController } from "./parcels.controller";
import { ParcelsService } from "./parcels.service";
import { TrackImportsController } from "./track-imports/track-imports.controller";
import { TrackImportsService } from "./track-imports/track-imports.service";

@Module({
  controllers: [ParcelsController, TrackImportsController],
  imports: [AuthModule],
  providers: [ParcelsService, TrackImportsService],
})
export class ParcelsModule {}
