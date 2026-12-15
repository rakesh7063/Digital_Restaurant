import {
  Controller,
  Module,
  Get,
  Patch,
  Body,
  Injectable,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiProperty,
  ApiTags,
  PartialType,
} from '@nestjs/swagger';
import { IsTimeZone } from 'class-validator';
import { DatabaseModule, Database } from '../../database/database.module';
import { Name, requireChanges } from '../../common/input';
import { Roles, CurrentTenant } from '../auth';

class RestaurantDetails {
  @Name(150) name!: string;
  @ApiProperty({ example: 'Asia/Kolkata' }) @IsTimeZone() timeZone!: string;
}
class UpdateRestaurant extends PartialType(RestaurantDetails, {
  skipNullProperties: false,
}) {}
const select = {
  id: true,
  name: true,
  settings: { select: { timeZone: true } },
};
@Injectable()
class RestaurantRepository {
  constructor(private db: Database) {}
  get(id: string) {
    return this.db.restaurant.findUniqueOrThrow({ where: { id }, select });
  }
  update(id: string, { name, timeZone }: UpdateRestaurant) {
    return this.db.restaurant.update({
      where: { id },
      data: {
        name,
        settings:
          timeZone === undefined
            ? undefined
            : { upsert: { create: { timeZone }, update: { timeZone } } },
      },
      select,
    });
  }
}
@Injectable()
class RestaurantService {
  constructor(private repo: RestaurantRepository) {}
  private view(row: {
    id: string;
    name: string;
    settings: { timeZone: string } | null;
  }) {
    return {
      id: row.id,
      name: row.name,
      timeZone: row.settings?.timeZone ?? 'UTC',
    };
  }
  async get(id: string) {
    return this.view(await this.repo.get(id));
  }
  async update(id: string, changes: UpdateRestaurant) {
    requireChanges(changes);
    return this.view(await this.repo.update(id, changes));
  }
}
@ApiTags('Restaurant')
@ApiBearerAuth()
@Controller('restaurant')
class RestaurantController {
  constructor(private service: RestaurantService) {}
  @Get() get(@CurrentTenant() tenant: string) {
    return this.service.get(tenant);
  }
  @Patch()
  @Roles('RESTAURANT_OWNER')
  update(@CurrentTenant() tenant: string, @Body() changes: UpdateRestaurant) {
    return this.service.update(tenant, changes);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [RestaurantController],
  providers: [RestaurantService, RestaurantRepository],
})
export class RestaurantModule {}
