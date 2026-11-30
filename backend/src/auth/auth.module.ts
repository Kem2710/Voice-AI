import { AdminMonitoringController } from "./admin-monitoring.controller";
import { AdminOverviewController } from "./admin-overview.controller";
import { AdminController } from './admin.controller';
import { AccessGuard, AdminGuard } from './access.guard';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppUser, AppSession, OAuthIdentity, OAuthState, AdminAudit } from './auth.entities';
import { AuthController } from './auth.controller';
import { OAuthController } from './oauth.controller';
import { OAuthService } from './oauth.service';
import { AuthService } from './auth.service';

@Module({ imports: [TypeOrmModule.forFeature([AppUser, AppSession, OAuthIdentity, OAuthState, AdminAudit])], controllers: [AuthController, AdminController, OAuthController, AdminOverviewController, AdminMonitoringController], providers: [OAuthService, AuthService, AccessGuard, AdminGuard], exports: [AuthService, AccessGuard, AdminGuard] })
export class AuthModule {}
