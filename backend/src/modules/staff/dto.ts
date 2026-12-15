import { ApiProperty, PartialType, OmitType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { Name, Optional } from '../../common/input';
import { staffRoles } from '../auth';
export class NewStaff {
  @Name() displayName!: string;
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({ format: 'password', minLength: 12 })
  @IsString()
  @Length(12, 256)
  @Matches(/\S/)
  password!: string;
  @ApiProperty({ enum: [...staffRoles] })
  @IsIn(staffRoles)
  role!: (typeof staffRoles)[number];
}
export class EditStaff extends PartialType(
  OmitType(NewStaff, ['email'] as const),
  { skipNullProperties: false },
) {
  @Optional() @IsBoolean() active?: boolean;
}
