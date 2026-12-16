import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  IsObject,
  IsInt,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ConflictException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Name, Optional } from '../../common/input';
import { MenuService, priceChoice, variantKey } from '../menu';
class Line {
  @ApiProperty() @IsUUID() menuItemId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(99) quantity!: number;
  @ApiProperty() @Matches(/^\d{1,10}\.\d{2}$/) expectedPrice!: string;
}
export class ManualOrder {
  @ApiProperty() @IsUUID() sessionId!: string;
  @ApiProperty() @IsUUID() requestId!: string;
  @Optional() @Name(300) notes?: string;
  @ApiProperty({ type: [Line] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => Line)
  items!: Line[];
}
export class Reject {
  @Optional() @Name(200) reason?: string;
}
export async function priceManual(
  tx: Prisma.TransactionClient,
  menu: MenuService,
  tenant: string,
  lines: Line[],
) {
  const items = [];
  let total = new Prisma.Decimal(0);
  const seen = new Set<string>();
  for (const line of lines) {
    const menuItemId = line.menuItemId.toLowerCase();
    if (seen.has(menuItemId)) throw new BadRequestException('Duplicate dish');
    seen.add(menuItemId);
    const dish = await menu.requireAvailable(tx, tenant, menuItemId);
    const variant = variantKey(dish);
    const { name, price } = priceChoice(dish, variant);
    if (!price.equals(line.expectedPrice))
      throw new ConflictException('Menu price changed');
    const lineTotal = price.times(line.quantity);
    total = total.plus(lineTotal);
    items.push({
      name,
      variant,
      menuItemId,
      quantity: line.quantity,
      unitPrice: price.toFixed(2),
      lineTotal: lineTotal.toFixed(2),
    });
  }
  return { subtotal: total.toFixed(2), items };
}
