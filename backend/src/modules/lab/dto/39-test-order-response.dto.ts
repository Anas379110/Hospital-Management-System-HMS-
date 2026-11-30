import { ApiProperty } from '@nestjs/swagger';

export class TestOrderResponseDto {
  @ApiProperty({ type: String })
  workspaceId!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  patientId!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  encounterId!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  orderedBy!: string;

  @ApiProperty({ enum: ['lab', 'radiology'] })
  testType!: string;

  @ApiProperty({ type: String })
  testName!: string;

  @ApiProperty({ enum: ['pending', 'completed', 'cancelled'] })
  status!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  orderedAt!: string;

  @ApiProperty({ type: String, nullable: true })
  result!: string | null;

  @ApiProperty({ type: String, nullable: true })
  resultNotes!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  completedBy!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt!: string | null;

}

export class TestPatientIdentityResponseDto {
  @ApiProperty({ type: String })
  fullName!: string;

  @ApiProperty({ type: String })
  mrn!: string;

}

export class OrderingUserIdentityResponseDto {
  @ApiProperty({ type: String })
  fullName!: string;

}

export class PendingTestOrderResponseDto extends TestOrderResponseDto {
  @ApiProperty({ type: TestPatientIdentityResponseDto })
  patient!: TestPatientIdentityResponseDto;

  @ApiProperty({ type: OrderingUserIdentityResponseDto })
  orderedByUser!: OrderingUserIdentityResponseDto;

}


export class PendingTestOrderPageResponseDto {
  @ApiProperty({ type: [PendingTestOrderResponseDto], maxItems: 20 })
  items!: PendingTestOrderResponseDto[];

  @ApiProperty({ type: Boolean })
  hasMore!: boolean;

  @ApiProperty({ type: String, nullable: true, maxLength: 1024, description: 'Opaque nonsecret continuation. Null on the final page; live read, no snapshot guarantee.' })
  nextCursor!: string | null;

  @ApiProperty({ type: Number, minimum: 0, description: 'All currently pending orders in the workspace at read time, so a viewer can see how many are not yet shown.' })
  pendingTotal!: number;
}

export class PatientResultsPageResponseDto {
  @ApiProperty({ type: [TestOrderResponseDto], maxItems: 20 })
  items!: TestOrderResponseDto[];

  @ApiProperty({ type: Boolean })
  hasMore!: boolean;

  @ApiProperty({ type: String, nullable: true, maxLength: 1024, description: 'Opaque nonsecret continuation. Null on the final page; live read, no snapshot guarantee.' })
  nextCursor!: string | null;

  @ApiProperty({ type: Number, minimum: 0, description: 'All completed results for this patient at read time, so a viewer can see how many are not yet shown.' })
  resultsTotal!: number;
}
