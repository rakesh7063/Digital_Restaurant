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
import {
  AccountsModule,
  Roles,
  CurrentTenant,
  CurrentUser,
  Principal,
} from '../auth';
import { StaffService } from './service';
import { StaffRepository } from './repository';
import { NewStaff, EditStaff } from './dto';

@ApiBearerAuth()
@ApiTags('Staff')
@Controller('staff')
@Roles('RESTAURANT_OWNER', 'MANAGER')
class StaffController {
  constructor(private service: StaffService) {}
  @Get() list(@CurrentTenant() t: string, @Query() page: Page) {
    return this.service.list(t, page);
  }
  @Get(':id') get(
    @CurrentTenant() t: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.get(t, id);
  }
  @Roles('RESTAURANT_OWNER') @Post() create(
    @CurrentTenant() t: string,
    @Body() body: NewStaff,
  ) {
    return this.service.create(t, body);
  }
  @Roles('RESTAURANT_OWNER') @Patch(':id') edit(
    @CurrentTenant() t: string,
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditStaff,
  ) {
    return this.service.edit(t, actor.id, id, body);
  }
}
@Module({
  imports: [DatabaseModule, AccountsModule],
  controllers: [StaffController],
  providers: [StaffService, StaffRepository],
})
export class StaffModule {}
