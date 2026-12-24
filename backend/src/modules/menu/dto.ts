import { Type } from 'class-transformer';
import { Dietary } from '@prisma/client';
import { IsEnum } from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  IsArray,
  ArrayMaxSize,
  IsObject,
  ValidateNested,
  IsBoolean,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { Name, Optional, Page } from '../../common/input';

class DishOption {
  @Name(30) @Matches(/^[^\r\n/]+$/) name!: string;
  @ApiProperty()
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/)
  price!: string;
}
export class CategoryInput {
  @Name() name!: string;
}
export class ItemInput extends CategoryInput {
  @Optional()
  @ApiProperty({ type: [DishOption], required: false })
  @IsArray()
  @ArrayMaxSize(5)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => DishOption)
  sizes?: DishOption[];
  @Optional()
  @ApiProperty({ type: [DishOption], required: false })
  @IsArray()
  @ArrayMaxSize(8)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => DishOption)
  extras?: DishOption[];
  @ApiProperty() @IsUUID() categoryId!: string;
  @ApiProperty({ example: '125.50', type: String })
  @IsString()
  @Matches(/^(?!0(?:\.0{1,2})?$)(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
  price!: string;
  @Optional() @IsString() @MaxLength(500) description?: string;
  @Optional()
  @MaxLength(2048)
  @Matches(
    /^(?:\/api\/v1\/menu\/photos\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s]*)?)?$/i,
  )
  imageUrl?: string;
  @Optional()
  @ApiProperty({ enum: Dietary, required: false })
  @IsEnum(Dietary)
  dietary?: Dietary;
  @Optional() @IsBoolean() available?: boolean;
}
export class EditItem extends PartialType(ItemInput, {
  skipNullProperties: false,
}) {}
export class ItemQuery extends Page {
  @Optional() @IsUUID() categoryId?: string;
}
