import { Module, DynamicModule } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { DatabaseModule } from '../../database/database.module';
import { TableController, DiningController } from './controller';
import { TableService } from './service';
import { TableRepository } from './repository';
import { DiningGuard } from './dining';
export { TableService } from './service';
export { Scan } from './dto';
export { RequiresDining, CurrentDining } from './dining';
export type { DiningContext } from './service';

@Module({})
export class TableModule {
  static register(base: string): DynamicModule {
    return {
      module: TableModule,
      global: true,
      imports: [
        DatabaseModule,
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 60 }]),
      ],
      controllers: [TableController, DiningController],
      providers: [
        { provide: 'TABLE_BASE_URL', useValue: base },
        TableRepository,
        TableService,
        DiningGuard,
      ],
      exports: [DiningGuard, TableService],
    };
  }
}
