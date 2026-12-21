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
import {
  IsString,
  Matches,
  MaxLength,
  IsTimeZone,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { DatabaseModule, Database } from '../../database/database.module';
import { Name, Optional, requireChanges } from '../../common/input';
import { Roles, CurrentTenant, PlatformSafe } from '../auth';

class BillingRates {
  @Optional()
  @ApiProperty({ required: false })
  @Matches(/^\d{1,8}(?:\.\d{1,2})?$/)
  waterPrice?: string;
  @ApiProperty() @IsInt() @Min(0) @Max(10000) taxBps!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(10000) discountBps!: number;
}
class RestaurantDetails {
  @ApiProperty() @IsString() @MaxLength(300) address!: string;
  @ApiProperty()
  @MaxLength(2048)
  @Matches(/^(?:https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s]*)?)?$/i)
  logoUrl!: string;
  @Name(150) name!: string;
  @ApiProperty({ example: 'Asia/Kolkata' }) @IsTimeZone() timeZone!: string;
}
class UpdateRestaurant extends PartialType(RestaurantDetails, {
  skipNullProperties: false,
}) {}
const select = {
  id: true,
  name: true,
  address: true,
  logoUrl: true,
  settings: { select: { timeZone: true } },
};
@Injectable()
class RestaurantRepository {
  constructor(private db: Database) {}
  async rates(restaurantId: string, values?: BillingRates) {
    const select = { waterPrice: true, taxBps: true, discountBps: true };
    if (!values) {
      const saved = (await this.db.restaurantSettings.findUnique({
        where: { restaurantId },
        select,
      })) ?? { waterPrice: 0, taxBps: 0, discountBps: 0 };
      return { ...saved, waterPrice: saved.waterPrice.toFixed(2) };
    }
    const { taxBps, discountBps, waterPrice } = values;
    const saved = await this.db.restaurantSettings.upsert({
      where: { restaurantId },
      create: { restaurantId, waterPrice, taxBps, discountBps },
      update: { waterPrice, taxBps, discountBps },
      select,
    });
    return { ...saved, waterPrice: saved.waterPrice.toFixed(2) };
  }
  get(id: string) {
    return this.db.restaurant.findUniqueOrThrow({ where: { id }, select });
  }
  update(id: string, { name, timeZone, address, logoUrl }: UpdateRestaurant) {
    return this.db.restaurant.update({
      where: { id },
      data: {
        name,
        address,
        logoUrl,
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
  rates(id: string, values?: BillingRates) {
    return this.repo.rates(id, values);
  }
  private view(row: {
    id: string;
    name: string;
    address: string | null;
    logoUrl: string | null;
    settings: { timeZone: string } | null;
  }) {
    return {
      id: row.id,
      name: row.name,
      ...(row.address ? { address: row.address } : {}),
      ...(row.logoUrl ? { logoUrl: row.logoUrl } : {}),
      timeZone: row.settings?.timeZone ?? 'Asia/Kolkata',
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
  @PlatformSafe() @Get() get(@CurrentTenant() tenant: string) {
    return this.service.get(tenant);
  }
  @Get('billing')
  @Roles('RESTAURANT_OWNER')
  rates(@CurrentTenant() id: string) {
    return this.service.rates(id);
  }
  @Patch('billing')
  @Roles('RESTAURANT_OWNER')
  setRates(@CurrentTenant() id: string, @Body() values: BillingRates) {
    return this.service.rates(id, values);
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
