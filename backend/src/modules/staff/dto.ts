import { ApiProperty, PartialType, OmitType } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsIn, Matches, MaxLength } from 'class-validator';
import { Name, Optional } from '../../common/input';
import { staffRoles } from '../auth';
export class NewStaff {
  @Name() displayName!: string;
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @Matches(/^(?:[+]91)?[6-9][0-9]{9}$/) mobile!: string;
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

export class Contact {
  @Name() fullName!: string;
  @ApiProperty() @Matches(/^(?:[+]91)?[6-9][0-9]{9}$/) mobile!: string;
}
