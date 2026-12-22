import {
  Controller,
  Module,
  Get,
  Patch,
  Post,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DatabaseModule } from '../../database/database.module';
import { Page } from '../../common/input';
import { AccountsModule, Roles, CurrentUser, Principal } from '../auth';
import { StaffService } from './service';
import { StaffRepository } from './repository';
import { Contact, NewStaff, EditStaff } from './dto';

@ApiBearerAuth()
@ApiTags('Staff')
@Controller('staff')
@Roles('RESTAURANT_OWNER', 'MANAGER')
class StaffController {
  constructor(private service: StaffService) {}
  @Get() list(@CurrentUser() actor: Principal, @Query() page: Page) {
    return this.service.list(actor, page);
  }
  @Roles('RESTAURANT_OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF', 'WAITER')
  @Get('me')
  mine(@CurrentUser() actor: Principal) {
    return this.service.mine(actor);
  }
  @Roles('RESTAURANT_OWNER') @Patch('me') contact(
    @CurrentUser() actor: Principal,
    @Body() input: Contact,
  ) {
    return this.service.contact(actor, input);
  }
  @Get(':id') get(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.get(actor, id);
  }
  @Post() create(@CurrentUser() actor: Principal, @Body() body: NewStaff) {
    return this.service.create(actor, body);
  }
  @Patch(':id') edit(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditStaff,
  ) {
    return this.service.edit(actor, id, body);
  }
}
@Module({
  imports: [DatabaseModule, AccountsModule],
  controllers: [StaffController],
  providers: [StaffService, StaffRepository],
})
export class StaffModule {}
