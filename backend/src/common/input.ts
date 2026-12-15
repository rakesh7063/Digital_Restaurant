import { applyDecorators, BadRequestException } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsString, Length, IsInt, Min, Max, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export function Name(max = 100) {
  return applyDecorators(
    ApiProperty({ maxLength: max }),
    Transform(({ value }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    Length(1, max),
  );
}
export function Optional() {
  return applyDecorators(
    ApiPropertyOptional(),
    ValidateIf((_, v) => v !== undefined),
  );
}
export function requireChanges(input: object) {
  if (!Object.values(input).some((value) => value !== undefined))
    throw new BadRequestException('At least one field is required');
}
export class Page {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page: number = 1;
  @ApiPropertyOptional({ default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}
export function windowFor({ page, limit }: Page) {
  return { skip: (page - 1) * limit, take: limit + 1 };
}
export function paginate<T>(rows: T[], { page, limit }: Page) {
  return {
    items: rows.slice(0, limit),
    page,
    limit,
    hasMore: rows.length > limit,
  };
}
