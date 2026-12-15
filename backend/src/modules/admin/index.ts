import {
  Controller,
  Get,
  Post,
  Body,
  Injectable,
  Module,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiProperty } from '@nestjs/swagger';
import { IsEmail, Length, Matches, MaxLength } from 'class-validator';
import { hash } from 'argon2';
import { Page, Name, windowFor, paginate } from '../../common/input';
import { Database, DatabaseModule } from '../../database/database.module';
import { Roles, CurrentUser, Principal } from '../auth';

class Provision {
  @Name(150) name!: string;
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({ format: 'password' })
  @Length(12, 256)
  @Matches(/\S/)
  password!: string;
}
@Injectable()
class AdminService {
  constructor(private db: Database) {}
  // Platform directory only. No access to another tenant's operational records.
  async directory(page: Page) {
    const rows = await this.db.restaurant.findMany({
      select: { id: true, name: true, createdAt: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...windowFor(page),
    });
    return paginate(
      rows.map(({ id, name, createdAt }) => ({ id, name, createdAt })),
      page,
    );
  }
  async create(actor: Principal, input: Provision) {
    const passwordHash = await hash(input.password);
    return this.db.$transaction(async (tx) => {
      const row = await tx.restaurant.create({
        data: {
          name: input.name,
          settings: { create: {} },
          users: {
            create: {
              email: input.email.toLowerCase(),
              passwordHash,
              roles: {
                create: { role: { connect: { name: 'RESTAURANT_OWNER' } } },
              },
            },
          },
        },
      });
      await tx.auditLog.create({
        data: {
          restaurantId: actor.restaurantId,
          actorId: actor.id,
          action: 'TENANT_CREATED',
          resourceId: row.id,
        },
      });
      return { id: row.id, name: row.name };
    });
  }
}
@ApiTags('Platform administration')
@ApiBearerAuth()
@Roles('SUPER_ADMIN')
@Controller('admin/restaurants')
class Admin {
  constructor(private service: AdminService) {}
  @Get() directory(@Query() page: Page) {
    return this.service.directory(page);
  }
  @Post() provision(@CurrentUser() a: Principal, @Body() body: Provision) {
    return this.service.create(a, body);
  }
}
@Module({
  imports: [DatabaseModule],
  controllers: [Admin],
  providers: [AdminService],
})
export class AdminModule {}
