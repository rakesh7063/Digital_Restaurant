export { summary } from './service';
import { Optional, Name } from '../../common/input';
import {
  Body,
  Controller,
  Delete,
  DynamicModule,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import {
  IsUUID,
  Matches,
  IsArray,
  ArrayUnique,
  ArrayMaxSize,
  IsString,
  Length,
  IsInt,
  Max,
  Min,
} from 'class-validator';
import { Public } from '../auth';
import { MenuModule } from '../menu';
import {
  CurrentDining,
  DiningContext,
  RequiresDining,
  Scan,
  TableModule,
} from '../table';
import { DiningService } from './service';
import { CartRepository } from './repository';

export { DiningService };
export class Quantity {
  @Optional() @IsUUID() replaceLineId?: string;
  @Optional() @Matches(/^[a-f0-9]{64}$/) quote?: string;
  @Optional() @Name(30) size?: string;
  @Optional()
  @ApiProperty({ type: [String], required: false })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Length(1, 30, { each: true })
  extras?: string[];
  @ApiProperty({ minimum: 1, maximum: 99, example: 1 })
  @IsInt()
  @Min(1)
  @Max(99)
  quantity!: number;
}
@ApiTags('Customer menu')
@Controller('dining')
class CustomerController {
  constructor(private service: DiningService) {}
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('menu')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  browse(@Body() input: Scan) {
    return this.service.browse(input.code, input.slug);
  }
}
@ApiTags('Dining cart')
@Controller('dining/cart')
@RequiresDining()
class CartController {
  constructor(private service: DiningService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  current(@CurrentDining() session: DiningContext) {
    return this.service.current(session);
  }
  @Put('items/:id')
  @Header('Cache-Control', 'no-store')
  set(
    @CurrentDining() session: DiningContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: Quantity,
  ) {
    return this.service.set(
      session,
      id,
      input.quantity,
      input.size,
      input.extras,
      input.replaceLineId,
      input.quote,
    );
  }
  @Delete('lines/:lineId')
  @Header('Cache-Control', 'no-store')
  removeLine(
    @CurrentDining() session: DiningContext,
    @Param('lineId', ParseUUIDPipe) lineId: string,
  ) {
    return this.service.remove(session, undefined, lineId);
  }
  @Delete('items/:id')
  @Header('Cache-Control', 'no-store')
  remove(
    @CurrentDining() session: DiningContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(session, id);
  }
  @Delete()
  @Header('Cache-Control', 'no-store')
  clear(@CurrentDining() session: DiningContext) {
    return this.service.remove(session);
  }
}
@Module({})
export class DiningModule {
  static register(base: string): DynamicModule {
    return {
      module: DiningModule,
      global: true,
      exports: [DiningService],
      imports: [
        MenuModule,
        TableModule.register(base),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
      ],
      providers: [DiningService, CartRepository],
      controllers: [CustomerController, CartController],
    };
  }
}
