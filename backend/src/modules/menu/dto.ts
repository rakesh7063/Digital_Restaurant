import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { Name, Optional, Page } from '../../common/input';

export class CategoryInput {
  @Name() name!: string;
}
export class ItemInput extends CategoryInput {
  @ApiProperty() @IsUUID() categoryId!: string;
  @ApiProperty({ example: '125.50', type: String })
  @IsString()
  @Matches(/^(?!0(?:\.0{1,2})?$)(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
  price!: string;
  @Optional() @IsString() @MaxLength(500) description?: string;
  @Optional() @IsBoolean() available?: boolean;
}
export class EditItem extends PartialType(ItemInput, {
  skipNullProperties: false,
}) {}
export class ItemQuery extends Page {
  @Optional() @IsUUID() categoryId?: string;
}
