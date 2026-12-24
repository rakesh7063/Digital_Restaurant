import { checkPhotos } from './photos';
import type {} from 'multer';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { ApiTags, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import {
  ArrayUnique,
  Equals,
  IsArray,
  IsIn,
  IsInt,
  IsJWT,
  IsUUID,
  isUUID,
  Min,
} from 'class-validator';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { CurrentUser, CurrentTenant, Principal, Roles } from '../auth';
import { Database } from '../../database/database.module';
import { maxBytes, readWorkbook } from './read-workbook';
import { samples, workbook } from './workbook';
import { digest, plan } from './import-plan';

class Selection {
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  categoryIds!: string[];
  @IsInt() @Min(0) batch = 0;
}
class Approval {
  @IsJWT() token!: string;
  @Equals('true') confirmed!: string;
  @IsIn(['true', 'false']) createCategories!: string;
}
const audience = 'menu-import';
const type =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const upload = FileInterceptor('file', {
  limits: {
    files: 1,
    fileSize: maxBytes,
    fields: 3,
    fieldSize: 2048,
    parts: 5,
  },
});
function fileData(file: Express.Multer.File) {
  if (
    !file?.originalname.toLowerCase().endsWith('.xlsx') ||
    ![type, 'application/octet-stream', 'application/zip'].includes(
      file.mimetype,
    )
  )
    throw new BadRequestException('Choose an XLSX workbook.');
  return file.buffer;
}
async function download(rows: (string | number)[][], name: string) {
  return new StreamableFile(await workbook(rows), {
    type,
    disposition: 'attachment; filename="' + name + '.xlsx"',
  });
}
async function snapshot(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  rows: Awaited<ReturnType<typeof readWorkbook>>,
) {
  const where = { restaurantId },
    orderBy = { id: 'asc' as const };
  return plan(
    rows,
    await tx.menuCategory.findMany({ where, orderBy }),
    await tx.menuItem.findMany({ where, orderBy }),
  );
}

@ApiTags('Menu')
@ApiBearerAuth()
@Roles('RESTAURANT_OWNER')
@Controller('menu/excel')
export class BulkMenu {
  constructor(
    private db: Database,
    private jwt: JwtService,
  ) {}
  @Get('template')
  template() {
    return download(samples, 'menu-template');
  }
  @Post('export')
  async export(@CurrentTenant() restaurantId: string, @Body() body: Selection) {
    const ids = body.categoryIds;
    if (
      ids.length &&
      (await this.db.menuCategory.count({
        where: { restaurantId, id: { in: ids } },
      })) !== ids.length
    )
      throw new BadRequestException('Invalid category selection.');
    const dishes = await this.db.menuItem.findMany({
      where: { restaurantId, categoryId: ids.length ? { in: ids } : undefined },
      include: { category: true },
      orderBy: [{ categoryId: 'asc' }, { displayOrder: 'asc' }, { id: 'asc' }],
      skip: body.batch * 500,
      take: 500,
    });
    if (!dishes.length) throw new BadRequestException('No dishes to export.');
    return download(
      dishes.map((d) => [
        d.itemCode,
        d.category.name,
        d.name,
        d.description,
        d.price.toNumber(),
        d.dietary,
        d.available ? 'YES' : 'NO',
        d.imageUrl ?? '',
        d.preparationMinutes ?? '',
        d.displayOrder,
      ]),
      'restaurant-menu',
    );
  }
  @Post('preview')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(upload)
  async preview(
    @CurrentTenant() tenant: string,
    @CurrentUser() user: Principal,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const data = fileData(file),
      rows = await readWorkbook(data);
    const { preview, revision, missing } = await this.db.$transaction(
      (tx) => snapshot(tx, tenant, rows),
      { isolationLevel: 'RepeatableRead' },
    );
    const valid =
      !preview.some((r) => r.errors.length) &&
      preview.some((r) => r.status !== 'unchanged');
    return {
      rows: preview,
      missing: [...missing.values()],
      token: valid
        ? this.jwt.sign(
            { tenant, actor: user.id, revision, hash: digest(data) },
            {
              issuer: 'restaurant-api',
              algorithm: 'HS256',
              audience,
              expiresIn: '15m',
              jwtid: randomUUID(),
            },
          )
        : null,
    };
  }
  @Post('confirm')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(upload)
  async confirm(
    @CurrentTenant() restaurantId: string,
    @CurrentUser() user: Principal,
    @Body() body: Approval,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const data = fileData(file),
      actorId = user.id;
    let proof: {
      tenant: string;
      actor: string;
      revision: string;
      hash: string;
      jti: string;
      exp: number;
    };
    try {
      proof = this.jwt.verify(body.token, {
        audience,
        issuer: 'restaurant-api',
        algorithms: ['HS256'],
      });
    } catch {
      throw new ForbiddenException(
        'Preview expired or invalid. Preview the file again.',
      );
    }
    if (
      !Number.isInteger(proof.exp) ||
      !isUUID(proof.jti) ||
      proof.tenant !== restaurantId ||
      proof.actor !== actorId ||
      proof.hash !== digest(data)
    )
      throw new ForbiddenException(
        'This preview does not match the restaurant, owner or file.',
      );
    const rows = await readWorkbook(data);
    return this.db.$transaction(
      async (tx) => {
        // Serialize confirmations for one tenant and block concurrent edits until the revision check and writes finish.
        await tx.$queryRaw`SELECT id FROM "Restaurant" WHERE id=${restaurantId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "MenuCategory" WHERE "restaurantId"=${restaurantId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "MenuItem" WHERE "restaurantId"=${restaurantId}::uuid FOR UPDATE`;
        const { changes, revision, missing } = await snapshot(
          tx,
          restaurantId,
          rows,
        );
        await checkPhotos(
          tx,
          restaurantId,
          changes.map((c) => c.data.imageUrl),
        );
        if (
          revision !== proof.revision ||
          changes.some((c) => c.errors.length) ||
          (await tx.auditLog.findFirst({
            where: { restaurantId, id: proof.jti },
          }))
        )
          throw new ConflictException(
            'Menu changed or already imported. Preview again.',
          );
        if (missing.size && body.createCategories !== 'true')
          throw new BadRequestException(
            'Confirm creation of missing categories.',
          );
        const categories = new Map<string, string>();
        const logs: Prisma.AuditLogCreateManyInput[] = [
          {
            id: proof.jti,
            restaurantId,
            actorId,
            action: 'MENU_IMPORTED',
            resourceId: proof.jti,
          },
        ];
        for (const key of missing.keys()) {
          const id = randomUUID();
          categories.set(key, id);
          logs.push({
            restaurantId,
            actorId,
            action: 'MENU_CATEGORY_IMPORTED',
            resourceId: id,
          });
        }
        if (categories.size)
          await tx.menuCategory.createMany({
            data: Array.from(categories, ([key, id]) => ({
              id,
              restaurantId,
              name: missing.get(key)!,
            })),
          });
        const inserts: Prisma.MenuItemCreateManyInput[] = [];
        let updated = 0;
        for (const c of changes) {
          if (c.status === 'unchanged') continue;
          const id = c.id ?? randomUUID();
          const data = {
            ...c.data,
            categoryId: c.categoryId ?? categories.get(c.key)!,
          };
          if (c.id) {
            await tx.menuItem.update({
              where: { restaurantId_id: { restaurantId, id } },
              data,
            });
            updated++;
          } else inserts.push({ ...data, id, restaurantId });
          logs.push({
            restaurantId,
            actorId,
            action: c.id ? 'MENU_ITEM_UPDATED' : 'MENU_ITEM_IMPORTED',
            resourceId: id,
          });
        }
        if (inserts.length) await tx.menuItem.createMany({ data: inserts });
        await tx.auditLog.createMany({ data: logs });
        return {
          created: inserts.length,
          updated,
          unchanged: changes.length - inserts.length - updated,
          categories: categories.size,
        };
      },
      { timeout: 30000 },
    );
  }
}
