import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsInt, Matches, Min, Max } from 'class-validator';
import { Name, Optional } from '../../common/input';

export class CreateTable {
  @Name(80) name!: string;
  @ApiProperty({ minimum: 1, maximum: 100, example: 4 })
  @IsInt()
  @Min(1)
  @Max(100)
  capacity!: number;
}
export class UpdateTable extends PartialType(CreateTable, {
  skipNullProperties: false,
}) {
  @Optional() @IsBoolean() enabled?: boolean;
}
export class Scan {
  @Optional() @Matches(/^(?=.{1,63}$)[a-z0-9]+(?:-[a-z0-9]+)*$/) slug?: string;
  @ApiProperty({ description: 'Code from the QR link fragment' })
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  code!: string;
}
