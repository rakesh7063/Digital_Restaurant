import { Controller, Get, Module } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
  TerminusModule,
} from '@nestjs/terminus';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Database, DatabaseModule } from '../../database/database.module';

import { Public } from '../auth';
@Public()
@ApiTags('Health')
@Controller('health')
class HealthController {
  constructor(
    private checks: HealthCheckService,
    private sql: PrismaHealthIndicator,
    private db: Database,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Check process responsiveness' })
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.checks.check([
      () => this.sql.pingCheck('database', this.db, { timeout: 3000 }),
    ]);
  }
}

@Module({
  imports: [DatabaseModule, TerminusModule],
  controllers: [HealthController],
})
export class HealthModule {}
