import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength, ValidateIf, IsDateString, IsEnum } from 'class-validator';

// These fields may be patched. Omitted values are unchanged; null may
// clear nullable fields, but must never reach non-nullable fullName/phone columns.
import { Gender } from '@prisma/client';

export class UpdatePatientDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsDateString({ strict: true })
  @ApiPropertyOptional({ type: 'string', description: 'Admin-only correction. ISO8601 validated date/date-time; null is rejected.' })
  dateOfBirth?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(Gender)
  @ApiPropertyOptional({ enum: Gender, description: 'Admin-only correction; null is rejected.' })
  gender?: Gender;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MinLength(3)
  @ApiPropertyOptional({ type: 'string', minLength: 3 })
  fullName?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @ApiPropertyOptional({ type: 'string' })
  phone?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ type: 'string', nullable: true })
  nationalId?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ type: 'string', nullable: true })
  address?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ type: 'string', nullable: true })
  emergencyContactName?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ type: 'string', nullable: true })
  emergencyContactPhone?: string;
}

