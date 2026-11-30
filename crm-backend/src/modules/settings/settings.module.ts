import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { SettingsController } from "./settings.controller";
import { SettingsService } from "./settings.service";

@Module({
  controllers: [SettingsController],
  imports: [AuthModule],
  providers: [SettingsService],
})
export class SettingsModule {}
