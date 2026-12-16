import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  DynamicModule,
  Header,
  Inject,
  Injectable,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { Equals, IsString, IsUUID, MaxLength, isEmail } from 'class-validator';
import { smtp } from '../../common/mail';
import { Database, DatabaseModule } from '../../database/database.module';
import { Name, Optional } from '../../common/input';
import { Environment } from '../../config/env';
import { Public } from '../auth';

class RequestDemo {
  @ApiProperty() @IsUUID() requestId!: string;
  @Name() name!: string;
  @Name() restaurantName!: string;
  @Name() city!: string;
  @Name(254) contact!: string;
  @Optional() @IsString() @MaxLength(400) message?: string;
  @ApiProperty() @Equals(true) consent!: boolean;
}

@Injectable()
class Enquiries implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;
  constructor(
    private db: Database,
    @Inject('MAIL_CONFIG') private env: Environment,
  ) {}
  onModuleInit() {
    if (this.env.SMTP_URL) {
      this.timer = setInterval(() => this.flush(), 30000);
      this.timer.unref();
      void this.flush();
    }
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async save(input: RequestDemo) {
    const { requestId: id, name, restaurantName, city, contact } = input;
    if (
      !isEmail(contact) &&
      !(
        /^\+?[\d ()-]+$/.test(contact) &&
        /^\d{7,15}$/.test(contact.replace(/\D/g, ''))
      )
    )
      throw new BadRequestException(
        'Enter a valid email address or phone number.',
      );
    const data = {
      id,
      name,
      restaurantName,
      city,
      contact,
      message: input.message?.trim() ?? '',
    };
    await this.db.$transaction(async (tx) => {
      await tx.demoEnquiry.createMany({ data: [data], skipDuplicates: true });
      const saved = await tx.demoEnquiry.findUniqueOrThrow({ where: { id } });
      if (
        Object.entries(data).some(
          ([key, value]) => saved[key as keyof typeof data] !== value,
        )
      )
        throw new ConflictException('Request already used');
    });
    void this.flush();
    return { id };
  }
  // Claim after commit. Expired leases can be retried after a process restart.
  private async flush() {
    if (this.busy || !this.env.SMTP_URL) return;
    this.busy = true;
    try {
      const transport = smtp(this.env);
      for (let i = 0; i < 10; i++) {
        const due = { notifiedAt: null, nextAttempt: { lte: new Date() } };
        const row = await this.db.demoEnquiry.findFirst({
          where: due,
          orderBy: { nextAttempt: 'asc' },
        });
        if (!row) break;
        const { id } = row;
        const claim = await this.db.$transaction((tx) =>
          tx.demoEnquiry.updateMany({
            where: { id, ...due },
            data: {
              attempts: { increment: 1 },
              nextAttempt: new Date(
                Date.now() + Math.min(3600000, 120000 * 2 ** row.attempts),
              ),
            },
          }),
        );
        if (!claim.count) continue;
        await transport.sendMail({
          from: this.env.SMTP_FROM,
          to: this.env.DEMO_NOTIFY_TO,
          subject: 'Restaurant demo request ' + id,
          text: [
            'Name: ' + row.name,
            'Restaurant: ' + row.restaurantName,
            'City: ' + row.city,
            'Contact: ' + row.contact,
            'Message: ' + row.message,
          ].join('\n'),
        });
        await this.db.$transaction((tx) =>
          tx.demoEnquiry.update({
            where: { id },
            data: { notifiedAt: new Date() },
          }),
        );
      }
    } catch {
      console.warn(
        'Demo notification pending. Check SMTP and database availability.',
      );
    } finally {
      this.busy = false;
    }
  }
}
@ApiTags('Demo enquiries')
@Controller('public/demo-requests')
class EnquiryController {
  constructor(private service: Enquiries) {}
  @Public()
  @Post()
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  submit(@Body() body: RequestDemo) {
    return this.service.save(body);
  }
}
@Module({})
export class EnquiryModule {
  static register(env: Environment): DynamicModule {
    return {
      module: EnquiryModule,
      imports: [
        DatabaseModule,
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 10 }]),
      ],
      providers: [Enquiries, { provide: 'MAIL_CONFIG', useValue: env }],
      controllers: [EnquiryController],
    };
  }
}
