import { ApiProperty, OmitType } from '@nestjs/swagger';
import { PatientResponseDto } from './patient-response.dto';
// Patient ids are TEXT, not a database UUID invariant. Legacy response wire shape unchanged.
export class PatientSearchItemResponseDto extends OmitType(PatientResponseDto, ['id'] as const) {
  @ApiProperty({ type: String })
  id!: string;
}
export class PatientSearchPageResponseDto {
  @ApiProperty({ type: [PatientSearchItemResponseDto], maxItems: 20 })
  items!: PatientSearchItemResponseDto[];
  @ApiProperty({ type: Boolean })
  hasMore!: boolean;
  @ApiProperty({ type: String, nullable: true, maxLength: 9216, description: 'Opaque nonsecret continuation. Null at the current end; no snapshot guarantee.' })
  nextCursor!: string | null;
}
