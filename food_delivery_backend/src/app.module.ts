import { Controller, Get, Module } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import { PrismaService } from './prisma.service'
import { AuthGuard } from './common/auth'
import { AuditInterceptor } from './common/audit'
import { AuthController } from './modules/auth.controller'
import { AccountController } from './modules/account.controller'
import {
  CategoriesController,
  FoodsController,
  RestaurantsController,
  VouchersController,
} from './modules/catalog.controller'
import { CartController } from './modules/cart.controller'
import { OrdersController } from './modules/orders.controller'
import { PaymentsController } from './modules/payments.controller'
import { CustomersController, FavoritesController, ReviewsController } from './modules/customer.controllers'
import { SupportController, AdminSupportController } from './modules/support.controller'
import {
  AdminController,
  AdminCustomersController,
  AdminEnterprisesController,
  AdminOrdersController,
  AdminReviewsController,
  AdminVouchersController,
} from './modules/admin.controller'
import { AdminInvitationsController, EnterpriseActivationController } from './modules/invitations.controller'
import { CommissionFeesController, TransactionFeesController } from './modules/fees.controller'
import { AuditLogsController } from './modules/audit.controller'
import { SearchController } from './modules/search.controller'
import { SettingsController } from './modules/settings.controller'
import { AdminAccessController } from './modules/admin-access.controller'
import {
  AdminBulkOrdersController,
  AdminPaymentChannelsController,
  AdminReturnsController,
  PublicPaymentChannelsController,
} from './modules/admin-ops.controller'
import { EnterpriseContext, EnterpriseController } from './modules/enterprise.controller'

@Controller('health')
class HealthController {
  @Get()
  health() {
    return { status: 'ok', time: new Date().toISOString() }
  }
}

@Module({
  controllers: [
    HealthController,
    // auth & account
    AuthController,
    AccountController,
    SettingsController,
    // public catalog
    RestaurantsController,
    FoodsController,
    SearchController,
    CategoriesController,
    VouchersController,
    // customer
    CartController,
    OrdersController,
    PaymentsController,
    ReviewsController,
    FavoritesController,
    CustomersController,
    SupportController,
    // admin
    AdminController,
    AdminAccessController,
    AdminCustomersController,
    AdminEnterprisesController,
    AdminBulkOrdersController,
    AdminOrdersController,
    AdminReturnsController,
    AdminPaymentChannelsController,
    PublicPaymentChannelsController,
    AdminVouchersController,
    AdminReviewsController,
    AdminSupportController,
    AdminInvitationsController,
    CommissionFeesController,
    TransactionFeesController,
    AuditLogsController,
    // enterprise (activation first: it is public, the portal routes require the Enterprise role)
    EnterpriseActivationController,
    EnterpriseController,
  ],
  providers: [
    PrismaService,
    AuthGuard,
    EnterpriseContext,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
